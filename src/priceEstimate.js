// Otomatik fiyat tahmini: bölge m² fiyatı + dairenin özellikleri -> fiyat.
// Kullanıcı emsal-tek-tek ekleme ekranını istemedi ("Endeksa gibi, bölge ve
// daire özellikleri girilince fiyat versin"). Bölge fiyatı danışmanın KENDİ
// ekranından kopyaladığı portal arama sonuç sayfasından hesaplanır (robot/kazıma
// yok). Sonuç sayfası ilanların yaş/kat/asansör gibi özelliklerini göstermediği
// için mahalle fiyatı "tipik daire" sayılır; konu daire ona göre düzeltilir.
// Oranlar veriden ÖĞRENİLMİŞ değil, sektörde yaygın kabul görmüş varsayımlar -
// her biri ayarlanabilir ve raporda tek tek yazılır.

import {
  LAND_FACTOR_DEFAULTS,
  LAND_FACTOR_LABELS,
  classifyLandTitle,
  isLandType,
  landAdjustments,
  landDistance,
  landSubjectKey,
  listingPlanRank,
  planLabel,
  planPremium,
  zoningClass,
  zoningFromFilter,
} from "./landValue.js";

const MONTHS_TR = [
  "Ocak",
  "Şubat",
  "Mart",
  "Nisan",
  "Mayıs",
  "Haziran",
  "Temmuz",
  "Ağustos",
  "Eylül",
  "Ekim",
  "Kasım",
  "Aralık",
];

const ROOM_PATTERN = /^(Stüdyo(?: \(1\+0\))?|\d+(?:\.5)?\+\d+|10 Üzeri)$/;

const toNumber = (s) => Number(String(s).replace(/\./g, "").replace(",", "."));

export function normalizePlace(s) {
  return String(s || "")
    .replace(/\s+(Mah\.?|Mahallesi|Mh\.?)$/i, "")
    .trim()
    .toLocaleLowerCase("tr");
}

// "Yeni İlan" öneki ve "Videolu İlan" gibi rozet ekleri ofis adı sayılmaz.
const LISTING_BADGES = /\s*(Videolu İlan|Acil|Fiyatı Düştü|Sanal Tur|Fırsat)\s*$/i;
export function storeFromSecondLine(line, title) {
  let s = String(line || "")
    .replace(/^Yeni İlan\s+/i, "")
    .trim();
  const t = String(title || "").trim();
  if (t && s.startsWith(t)) s = s.slice(t.length);
  for (let k = 0; k < 3; k++) s = s.replace(LISTING_BADGES, "");
  return s.trim();
}

function displayPlace(s) {
  return String(s || "")
    .replace(/\s+(Mah\.?|Mahallesi|Mh\.?)$/i, "")
    .trim();
}

// Sahibinden arama sonuç sayfası (liste görünümü) Ctrl+A/Ctrl+C metni. Her ilan
// "... #<ilanNo>" satırıyla başlar, ardından "m²<tab>oda" ve "<fiyat> TL"
// satırları gelir. Kopyalama tarayıcıya göre sekmeleri boşluğa çevirebildiği
// için ayraç olarak her türlü boşluk kabul edilir.
// Arama başlığındaki tip ("... Satılık Ev" aramanızda) bölge kaydının tipi
// olur ve findRegion birebir eşleştirir. Eşlenmeyen bir ad ("Ev", "Konut")
// kaydedilirse bölge hiçbir analizde bulunamıyordu - tanınmayan tip null döner,
// çağıran analizdeki tipi kullanır.
const SEARCH_PROPERTY_TYPES = [
  [/^daire$/i, "Daire"],
  [/^rezidans$/i, "Rezidans"],
  [/^müstakil(\s*ev)?$/i, "Müstakil Ev"],
  [/^villa$/i, "Villa"],
  [/^yazlık$/i, "Yazlık"],
  [/^arsa$/i, "Arsa"],
  [/^(dükkan|mağaza|dükkan\s*[&/]\s*mağaza)$/i, "Dükkan / Mağaza"],
  [/^(ofis|büro|büro\s*[&/]\s*ofis)$/i, "Ofis"],
  [/^depo/i, "Depo"],
  [/^bina$/i, "Bina"],
];
export const searchPropertyType = (raw) =>
  SEARCH_PROPERTY_TYPES.find(([re]) => re.test(String(raw || "").trim()))?.[1] || null;

export function parseSearchResults(raw) {
  const text = String(raw || "").replace(/\r/g, "");
  const lines = text.split("\n").map((l) => l.trim());
  const out = { listings: [], skipped: 0 };

  const quote = text.match(/"([^"\n]+?)\s+(Satılık|Kiralık)\s+([^"\n]+)"\s*\n?\s*aramanızda/);
  if (quote) {
    out.neighborhood = displayPlace(quote[1]);
    out.transactionType = quote[2] === "Kiralık" ? "kiralik" : "satilik";
    out.propertyTypeRaw = quote[3].trim();
    out.propertyType = searchPropertyType(out.propertyTypeRaw);
  }
  const address = text.match(/Adres\s*([^\n]+?)\s*Tümünü Temizle/);
  if (address) {
    const parts = address[1].split(",").map((s) => s.trim());
    out.city = parts[0] || "";
    out.district = parts[1] || "";
    // Seçili filtreler adresin arkasına bitişik yazılıyor ("Atakent Mah.Bina
    // Yaşı31 ve üzeri") - mahalle arama başlığından alınır, yoksa "Mah."ta kesilir.
    if (parts.length >= 3 && !out.neighborhood)
      out.neighborhood = displayPlace(
        parts[parts.length - 1].replace(/(Mah\.|Mahallesi|Mh\.).*$/, "$1"),
      );
  }
  out.ageBand = detectAgeBand(text);
  out.filterText = (text.match(/Seçtiklerimi Gizle([\s\S]*?)Tümünü Temizle/) || [])[1] || "";
  // Arsa listesinde oda sütunu yok: m² satırı tek başına (yanında m² fiyatı gibi
  // başka sayılar olabilir) okunur, imar bilgisi başlık ve filtreden çıkarılır.
  const land = isLandType(out.propertyType);
  const pageZoning = land ? zoningFromFilter(out.filterText) : null;
  const total = text.match(/(\d[\d.]*)\s*ilan\s*bulundu/);
  if (total) out.totalCount = toNumber(total[1]);
  const pages = text.match(/Toplam (\d+) sayfa içerisinde (\d+)\. sayfa/);
  if (pages) out.page = { total: Number(pages[1]), current: Number(pages[2]) };

  let cur = null;
  const flush = () => {
    if (!cur) return;
    if (cur.m2 && cur.price) {
      if (land) {
        // Yanında başka sayı (m² fiyatı) varsa ilk sütun alandır - aradaki çarpım
        // iki sırada da fiyatı verdiği için sıradan başka ayırt edilemez.
        const { nums: _nums, column, ...rest } = cur;
        out.listings.push({ ...rest, ...classifyLandTitle(rest.title, pageZoning, column) });
      } else out.listings.push(cur);
    } else out.skipped += 1;
    cur = null;
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const id = line.match(/#(\d{7,})$/);
    if (id) {
      flush();
      cur = { id: id[1], title: line.replace(/#\d+$/, "").trim() };
      continue;
    }
    if (!cur) continue;
    // İlan başlığının altındaki satır: "<başlık> <ofis/mağaza adı>". Ofis adı
    // yoksa ilan sahibinden verilmiştir (aracısız satıcı - portföy adayı).
    if (!cur.m2 && cur.store === undefined && line && !/^\d/.test(line) && line !== "Rozet") {
      cur.store = storeFromSecondLine(line, cur.title);
      continue;
    }
    if (land && !cur.m2) {
      const nums = line.match(/^(\d{1,3}(?:\.\d{3})+|\d{2,7})((?:\s+[\d.,]+)*)$/);
      if (nums) {
        cur.m2 = toNumber(nums[1]);
        cur.nums = [cur.m2, ...nums[2].trim().split(/\s+/).filter(Boolean).map(toNumber)];
        continue;
      }
    }
    if (land && cur.m2 && !cur.price && zoningFromLabelSafe(line)) {
      cur.column = line;
      continue;
    }
    if (!land && !cur.m2) {
      const cols = line.split(/\s+/);
      if (
        cols.length >= 2 &&
        /^\d{2,5}$/.test(cols[0]) &&
        ROOM_PATTERN.test(cols.slice(1).join(" "))
      ) {
        cur.m2 = Number(cols[0]);
        cur.rooms = cols.slice(1).join(" ");
        continue;
      }
      if (/^\d{2,5}$/.test(line) && ROOM_PATTERN.test(lines[i + 1] || "")) {
        cur.m2 = Number(line);
        cur.rooms = lines[i + 1];
        i += 1;
        continue;
      }
    }
    if (cur.m2 && !cur.price) {
      const price = line.match(/^([\d.]+(?:,\d+)?)\s*(TL|USD|EUR|GBP)$/);
      if (price) {
        // Döviz ilanı TL'ye çevirmek için kur gerekir; ortalamayı bozmasın diye alınmaz.
        if (price[2] === "TL") cur.price = toNumber(price[1]);
        else cur.currency = price[2];
        continue;
      }
    }
    if (cur.price && !cur.date) {
      const d = line.match(/^(\d{1,2})\s+([A-Za-zÇĞİÖŞÜçğıöşü]+)$/);
      const y = (lines[i + 1] || "").match(/^(\d{4})/);
      const month = d ? MONTHS_TR.indexOf(d[2]) : -1;
      if (d && y && month >= 0) {
        cur.date = `${y[1]}-${String(month + 1).padStart(2, "0")}-${d[1].padStart(2, "0")}`;
        // Listede her ilanın kendi mahallesi yazar ("2026<tab>Atakent Mah.") -
        // semt ya da çoklu mahalle aramasında ilanları mahallesine ayırmak için.
        const sameLine = (lines[i + 1] || "").match(/^\d{4}\s+(.+?(?:Mah\.?|Mahallesi|Mh\.?))$/i);
        const nextLine = (lines[i + 2] || "").match(/^(.+?(?:Mah\.?|Mahallesi|Mh\.?))$/i);
        const nb = sameLine?.[1] || nextLine?.[1];
        if (nb) cur.neighborhood = displayPlace(nb);
        i += 1;
      }
    }
  }
  flush();
  return out;
}

const zoningFromLabelSafe = (line) =>
  /^(Konut|Ticari|Tarla|Zeytinlik|Villa|Sanayi|Turizm|Bağ)/.test(line) && line.length < 30;

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = (sorted.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}

// Başlığında "kelepir" geçen ilan genelde bakımsız/sorunlu, piyasanın altında
// fiyatlanmış evdir (kullanıcı örneği: ısıtması yok, krediye uygun değil,
// harap müstakil) - emsal ve mahalle ortancasına katılmaz. Diğer ifadeler
// ("acil", "tadilatlı" vb.) bilerek dahil değil: kullanıcı kararı, sadece kelepir.
export const isBargainTitle = (title) =>
  String(title || "")
    .toLocaleLowerCase("tr")
    .includes("kelepir");

// Uç değerler (Tukey 1.5×IQR) atılır: "18.000.000 TL'lik sıfır bina" ya da
// yanlış girilmiş m² ortalamayı tek başına kaydırmasın.
export function summarizeListings(listings) {
  const valid = listings.filter((l) => l.m2 >= 20 && l.price > 0 && !l.bargain);
  const units = valid.map((l) => l.price / l.m2).sort((a, b) => a - b);
  if (units.length === 0) return null;
  const q1 = percentile(units, 0.25);
  const q3 = percentile(units, 0.75);
  const iqr = q3 - q1;
  const kept = valid.filter((l) => {
    const u = l.price / l.m2;
    return units.length < 5 || (u >= q1 - 1.5 * iqr && u <= q3 + 1.5 * iqr);
  });
  const keptUnits = kept.map((l) => l.price / l.m2).sort((a, b) => a - b);
  const areas = kept.map((l) => l.m2).sort((a, b) => a - b);
  return {
    medianM2: Math.round(percentile(keptUnits, 0.5)),
    q1M2: Math.round(percentile(keptUnits, 0.25)),
    q3M2: Math.round(percentile(keptUnits, 0.75)),
    medianArea: Math.round(percentile(areas, 0.5)),
    listingCount: kept.length,
    outliers: valid.length - kept.length,
    bargainCount: listings.filter((l) => l.bargain).length,
    ...ageStats(kept),
  };
}

// Aynı aramanın 2. sayfası ayrıca yapıştırılınca ilan numarasıyla birleştirilir.
// Aynı ilan önce filtresiz, sonra bina yaşı filtresiyle yapıştırılabilir -
// yaş bilgisi bir kez öğrenildiyse kaybolmaz.
// Arama sonucundaki ilanları mahallelerine göre gruplar. Tek mahalleyse null.
export function groupByNeighborhood(listings) {
  const groups = new Map();
  for (const l of listings) {
    if (!l.neighborhood) continue;
    const key = normalizePlace(l.neighborhood);
    const g = groups.get(key) || { neighborhood: l.neighborhood, listings: [] };
    g.listings.push(l);
    groups.set(key, g);
  }
  if (groups.size < 2) return null;
  return [...groups.values()].sort((a, b) => b.listings.length - a.listings.length);
}

export function mergeListings(existing, incoming) {
  const byId = new Map((existing || []).map((l) => [l.id, l]));
  for (const l of incoming) {
    const old = byId.get(l.id);
    byId.set(l.id, {
      ...old,
      ...l,
      age: l.age ?? old?.age ?? null,
      ageBand: l.ageBand ?? old?.ageBand ?? null,
    });
  }
  return [...byId.values()];
}

// Sahibinden "Bina Yaşı" filtresinin seçenekleri; aralıklar orta noktayla
// temsil edilir ("31 ve üzeri" için 35 - üst sınır yok, temkinli bir değer).
export const AGE_BANDS = [
  { label: "0 (Oturuma Hazır)", age: 0, lo: 0, hi: 0 },
  { label: "0 (Yapım Aşamasında)", age: 0, lo: 0, hi: 0 },
  { label: "1", age: 1, lo: 1, hi: 1 },
  { label: "2", age: 2, lo: 2, hi: 2 },
  { label: "3", age: 3, lo: 3, hi: 3 },
  { label: "4", age: 4, lo: 4, hi: 4 },
  { label: "5", age: 5, lo: 5, hi: 5 },
  { label: "6-10 arası", age: 8, lo: 6, hi: 10 },
  { label: "11-15 arası", age: 13, lo: 11, hi: 15 },
  { label: "16-20 arası", age: 18, lo: 16, hi: 20 },
  { label: "21-25 arası", age: 23, lo: 21, hi: 25 },
  { label: "26-30 arası", age: 28, lo: 26, hi: 30 },
  { label: "31 ve üzeri", age: 35, lo: 31, hi: 200 },
];

// Yaş en belirleyici etken - rapor, dairenin yaşına yakın emsal ilanlara
// dayanmalı. İlan yaşı Sahibinden'de aralık olarak bilinir; daire yaşı
// aralığın ±NEAR_AGE_YEARS yakınındaysa "yakın" sayılır.
export const NEAR_AGE_YEARS = 3;
export const MIN_NEAR_AGE_LISTINGS = 5;
// Hedef sayı: 5 ile de hesaplanır ama ortanca birkaç uç ilanla kolayca
// kayar; kullanıcı 15'i "gereken" olarak göstermek istedi.
export const RECOMMENDED_NEAR_AGE_LISTINGS = 15;
// Benzer büyüklük: dairenin brüt m²'sinin 0,7-1,4 katı (55 m² için 39-77 m²).
export const SIZE_MATCH_MIN = 0.7;
export const SIZE_MATCH_MAX = 1.4;
export const CLOSED_BLEND_MAX = 0.6;
export const NEAREST_K = 8;

const roomsNumber = (r) => {
  const m = String(r || "").match(/(\d+)\s*\+/);
  if (m) return Number(m[1]);
  return /stüdyo/i.test(String(r || "")) ? 1 : null;
};

// Konu daireye en benzer K ilan. Mesafe: büyüklük farkı (log oran / 0,25 -
// %25 büyüklük farkı = 1 birim), yaş farkı / 8 yıl, oda farkı × 0,5. Yaşı ya
// da odası bilinmeyen ilan sabit ceza alır. Ağırlık 1 / (0,3 + mesafe).
export function nearestComps(listings, subject, k = NEAREST_K) {
  const m2 = Number(subject.m2);
  const age = subject.age === "" || subject.age == null ? null : Number(subject.age);
  const rooms = roomsNumber(subject.rooms);
  return (listings || [])
    .filter((l) => l.m2 >= 20 && l.price > 0)
    .map((l) => {
      const lr = roomsNumber(l.rooms);
      const d =
        Math.abs(Math.log(l.m2 / m2)) / 0.25 +
        (age != null && l.age != null ? Math.abs(l.age - age) / 8 : 1) +
        (rooms != null && lr != null ? Math.abs(lr - rooms) * 0.5 : 0.5);
      return { listing: l, distance: d, weight: 1 / (0.3 + d) };
    })
    .sort((a, b) => a.distance - b.distance)
    .slice(0, k);
}

// Bu daire için yöntemin ölçülmüş isabeti: daireye en benzer N ilanın her
// birinin fiyatı, kendisi dışarıda bırakılıp aynı yöntemle tahmin edilir.
// p80: benzer dairelerin %80'inde tahmin bu yüzde içinde kaldı. İlan fiyatına
// göre ölçülür; gerçek satışlar ilanlardan daha az dağınık olduğu için temkinli.
export function measuredAccuracy(pool, subject, n = 12) {
  const tests = nearestComps(pool, subject, n);
  if (tests.length < MIN_NEAR_AGE_LISTINGS) return null;
  const errs = tests
    .map(({ listing: t }) => {
      const comps = nearestComps(
        pool.filter((l) => l.id !== t.id),
        { m2: t.m2, age: t.age, rooms: t.rooms },
      );
      if (comps.length < MIN_NEAR_AGE_LISTINGS) return null;
      const pred = weightedMedian(
        comps.map((c) => c.listing.price / c.listing.m2),
        comps.map((c) => c.weight),
      );
      return Math.abs(pred / (t.price / t.m2) - 1);
    })
    .filter((e) => e != null)
    .sort((a, b) => a - b);
  if (errs.length < MIN_NEAR_AGE_LISTINGS) return null;
  return {
    tested: errs.length,
    p50: percentile(errs, 0.5),
    p80: percentile(errs, 0.8),
    within7: errs.filter((e) => e <= 0.07).length / errs.length,
  };
}

// Eşikler kullanıcının hedefinden: "5,35 çıkan ev en az 5'e satılmalı" (~%7).
// %12, fiyat aralığının (hızlı satış - üst fiyat) olabileceği en geniş yarı
// genişlik - isabet bunu aşınca aralık belirsizliği artık kapsamıyor.
export const ACCURACY_HIGH = 0.07;
export const ACCURACY_MID = 0.12;
export const accuracyLevel = (acc) =>
  !acc ? null : acc.p80 <= ACCURACY_HIGH ? "high" : acc.p80 <= ACCURACY_MID ? "mid" : "low";
const UNCERTAINTY_MAX = 0.6;

export function weightedMedian(values, weights) {
  const rows = values.map((v, i) => [v, weights[i]]).sort((a, b) => a[0] - b[0]);
  const total = rows.reduce((s, r) => s + r[1], 0);
  let acc = 0;
  for (const [v, w] of rows) {
    acc += w;
    if (acc >= total / 2) return v;
  }
  return rows.length ? rows[rows.length - 1][0] : null;
}
export const CLOSED_BLEND_MIN = 3;

export function nearAgeListings(listings, subjectAge) {
  const a = subjectAge === "" || subjectAge == null ? null : Number(subjectAge);
  if (a == null || Number.isNaN(a)) return [];
  return (listings || []).filter((l) => {
    if (l.age == null) return false;
    const band = AGE_BANDS.find((b) => b.label === l.ageBand);
    const lo = band ? band.lo : l.age;
    const hi = band ? band.hi : l.age;
    return a >= lo - NEAR_AGE_YEARS && a <= hi + NEAR_AGE_YEARS;
  });
}

// Seçili filtreler sayfada "Seçtiklerimi Gizle ... Tümünü Temizle" arasında
// bitişik metin olarak duruyor. Birden fazla yaş seçiliyse aralık belirsiz -
// null döner, kullanıcı menüden seçer.
export function detectAgeBand(raw) {
  const seg = String(raw || "").match(/Seçtiklerimi Gizle([\s\S]*?)Tümünü Temizle/);
  if (!seg || !seg[1].includes("Bina Yaşı")) return null;
  const after = seg[1].split("Bina Yaşı")[1].slice(0, 80);
  const longFirst = [...AGE_BANDS].sort((a, b) => b.label.length - a.label.length);
  const found = [];
  let rest = after.replace(/^[\s:]+/, "");
  for (;;) {
    const band = longFirst.find((b) => rest.startsWith(b.label));
    if (!band) break;
    found.push(band);
    rest = rest.slice(band.label.length).replace(/^[\s,]+/, "");
  }
  return found.length === 1 ? found[0].label : null;
}

function solve3(A, b) {
  const m = A.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < 3; c++) {
    let piv = c;
    for (let r = c + 1; r < 3; r++) if (Math.abs(m[r][c]) > Math.abs(m[piv][c])) piv = r;
    if (Math.abs(m[piv][c]) < 1e-12) return null;
    [m[c], m[piv]] = [m[piv], m[c]];
    for (let r = 0; r < 3; r++) {
      if (r === c) continue;
      const f = m[r][c] / m[c][c];
      for (let k = c; k < 4; k++) m[r][k] -= f * m[c][k];
    }
  }
  return m.map((row, i) => row[3] / m[i][i]);
}

// Yaşı bilinen ilanlardan: tipik yaş (ortanca) ve yaşın m² fiyatına etkisi.
// Etki, ln(m² fiyatı) ~ yaş + ln(alan) regresyonuyla ölçülür (büyük dairelerin
// m² fiyatı düşük olduğu için alan da modelde - yoksa yaş etkisine karışırdı).
// En az 12 ilan ve 2 farklı yaş aralığı yoksa ölçülmez, varsayılan eğri kullanılır.
export function ageStats(listings) {
  const aged = (listings || []).filter((l) => l.age != null && l.m2 >= 20 && l.price > 0);
  const ages = aged.map((l) => l.age).sort((a, b) => a - b);
  const out = { agedCount: aged.length, typicalAge: null, ageSlope: null };
  if (aged.length >= 5) out.typicalAge = Math.round(percentile(ages, 0.5));
  if (aged.length >= 12 && new Set(ages).size >= 2) {
    const X = aged.map((l) => [1, l.age, Math.log(l.m2)]);
    const y = aged.map((l) => Math.log(l.price / l.m2));
    const XtX = [0, 1, 2].map((i) => [0, 1, 2].map((j) => X.reduce((s, r) => s + r[i] * r[j], 0)));
    const Xty = [0, 1, 2].map((i) => X.reduce((s, r, k) => s + r[i] * y[k], 0));
    const beta = solve3(XtX, Xty);
    if (beta) {
      const pct = (Math.exp(beta[1]) - 1) * 100;
      out.ageSlope = Math.round(Math.max(-2, Math.min(0.5, pct)) * 100) / 100;
    }
  }
  return out;
}

export function regionKey(r) {
  return [
    normalizePlace(r.city),
    normalizePlace(r.district),
    normalizePlace(r.neighborhood),
    String(r.propertyType || "Daire").toLocaleLowerCase("tr"),
    r.transactionType || "satilik",
  ].join("|");
}

// Tapudaki resmi mahalle adı ile ilanlarda kullanılan ad farklı olabilir
// (ör. tapuda Şemikler, Sahibinden'de Atakent). Ekip bir kez bağlar.
export function aliasFor(aliases, subject) {
  const n = normalizePlace(subject?.neighborhood);
  if (!n) return null;
  const d = normalizePlace(subject.district);
  return (
    (aliases || []).find(
      (a) =>
        normalizePlace(a.from) === n && (!a.district || !d || normalizePlace(a.district) === d),
    ) || null
  );
}

export function findRegion(regions, subject, transactionType = "satilik", aliases = null) {
  const direct = findRegionExact(regions, subject, transactionType);
  if (direct || !aliases?.length) return direct;
  const alias = aliasFor(aliases, subject);
  if (!alias) return null;
  const viaAlias = findRegionExact(
    regions,
    { ...subject, neighborhood: alias.to },
    transactionType,
  );
  return viaAlias ? { ...viaAlias, aliasFrom: subject.neighborhood } : null;
}

function findRegionExact(regions, subject, transactionType) {
  const n = normalizePlace(subject.neighborhood);
  if (!n) return null;
  const type = String(subject.propertyType || "Daire").toLocaleLowerCase("tr");
  // Ofiste aynı mahalle için birden fazla danışmanın kaydı olabilir - en güncel önce.
  const candidates = regions
    .filter(
      (r) =>
        normalizePlace(r.neighborhood) === n &&
        r.transactionType === transactionType &&
        String(r.propertyType).toLocaleLowerCase("tr") === type,
    )
    .sort((a, b) => String(b.asOf || "").localeCompare(String(a.asOf || "")));
  if (candidates.length <= 1) return candidates[0] || null;
  const d = normalizePlace(subject.district);
  return candidates.find((r) => normalizePlace(r.district) === d) || candidates[0];
}

// TCMB endeksi ~2 ay geriden gelir ve il/bölge ortalamasıdır; yüksek
// enflasyonda mahalle fiyatı ondan hızlı kayabilir. Bu yüzden ilan verisi
// 30 günden eskiyse yenisi istenir.
export const REGION_STALE_DAYS = 30;
export const REGION_OLD_DAYS = 60;

export function regionAgeDays(region) {
  if (!region?.asOf) return 0;
  return Math.floor(
    (Date.now() - new Date(`${String(region.asOf).slice(0, 10)}T00:00:00`)) / 86400000,
  );
}

// Sadece portföyde aktif ilanı olan bölgeler - takip edilmeyen mahalle için
// uyarı gürültü olur.
export function staleRegionAlerts(regions, properties, aliases = null) {
  const byRegion = new Map();
  for (const p of properties) {
    if (!["aktif", "opsiyonlu"].includes(p.status)) continue;
    if (!["satilik", "kiralik"].includes(p.transactionType)) continue;
    const r = findRegion(regions, p, p.transactionType, aliases);
    if (!r) continue;
    const days = regionAgeDays(r);
    if (days <= REGION_STALE_DAYS) continue;
    const entry = byRegion.get(r.id) || { region: r, days, properties: [] };
    entry.properties.push(p);
    byRegion.set(r.id, entry);
  }
  return [...byRegion.values()].sort((a, b) => b.days - a.days);
}

// TCMB Konut Fiyat Endeksi bölge serileri (İBBS Düzey 2). Sadece değişim oranı
// için kullanılır - endeks resmi değerleme ortalamalarından gelir, seviyesi
// piyasa ilan fiyatının altındadır ama aylık değişimi güvenilirdir.
const KFE_REGIONS = {
  TR10: ["İstanbul"],
  TR21: ["Tekirdağ", "Edirne", "Kırklareli"],
  TR22: ["Balıkesir", "Çanakkale"],
  TR31: ["İzmir"],
  TR32: ["Aydın", "Denizli", "Muğla"],
  TR33: ["Manisa", "Afyonkarahisar", "Kütahya", "Uşak"],
  TR41: ["Bursa", "Eskişehir", "Bilecik"],
  TR42: ["Kocaeli", "Sakarya", "Düzce", "Bolu", "Yalova"],
  TR51: ["Ankara"],
  TR52: ["Konya", "Karaman"],
  TR61: ["Antalya", "Isparta", "Burdur"],
  TR62: ["Adana", "Mersin"],
  TR63: ["Hatay", "Kahramanmaraş", "Osmaniye"],
  // TCMB küçük bölgeleri Düzey 1'de birleştirip yayımlıyor (TR71/TR72 yok, TR7 var).
  TR7: ["Kırıkkale", "Aksaray", "Niğde", "Nevşehir", "Kırşehir", "Kayseri", "Sivas", "Yozgat"],
  TR8: [
    "Zonguldak",
    "Karabük",
    "Bartın",
    "Kastamonu",
    "Çankırı",
    "Sinop",
    "Samsun",
    "Tokat",
    "Çorum",
    "Amasya",
  ],
  TR9: ["Trabzon", "Ordu", "Giresun", "Rize", "Artvin", "Gümüşhane"],
  TRA: ["Erzurum", "Erzincan", "Bayburt", "Ağrı", "Kars", "Iğdır", "Ardahan"],
  TRB: ["Malatya", "Elazığ", "Bingöl", "Tunceli", "Van", "Muş", "Bitlis", "Hakkari"],
  TRC: [
    "Gaziantep",
    "Adıyaman",
    "Kilis",
    "Şanlıurfa",
    "Diyarbakır",
    "Mardin",
    "Batman",
    "Şırnak",
    "Siirt",
  ],
};
export const KFE_SERIES = ["TP.KFE.TR", ...Object.keys(KFE_REGIONS).map((r) => `TP.KFE.${r}`)];

export function kfeSeriesForCity(city) {
  const c = normalizePlace(city);
  const region = Object.entries(KFE_REGIONS).find(([, cities]) =>
    cities.some((x) => x.toLocaleLowerCase("tr") === c),
  );
  return region ? `TP.KFE.${region[0]}` : "TP.KFE.TR";
}

// Bölge fiyatının alındığı aydan bu yana endeks değişimi. Endeks ~2 ay gecikmeli
// yayımlandığı için yakın tarihli kayıtta oran 1 çıkar (güncellenecek bir şey yok).
export function indexFactor(marketIndex, city, asOf) {
  const series = kfeSeriesForCity(city);
  const points = marketIndex
    .filter((p) => p.series === series)
    .sort((a, b) => a.period.localeCompare(b.period));
  if (points.length === 0 || !asOf) return { factor: 1, series };
  const latest = points[points.length - 1];
  const asOfMonth = `${String(asOf).slice(0, 7)}-01`;
  const base = points.filter((p) => p.period <= asOfMonth).pop();
  if (!base || base.period >= latest.period) return { factor: 1, series, latest: latest.period };
  return {
    factor: latest.value / base.value,
    series,
    from: base.period,
    latest: latest.period,
  };
}

export const AVM_FACTOR_DEFAULTS = {
  askingDiscountPercent: 8,
  areaElasticity: 0.15,
  age0to2: 12,
  age3to5: 8,
  age6to10: 4,
  age11to20: 0,
  age21to30: -4,
  age31plus: -7,
  floorBasement: -15,
  floorGround: -7,
  floorHighEntrance: -4,
  floorGarden: -3,
  floorTop: -2,
  noElevatorHigh: -7,
  parkingClosed: 4,
  parkingOpen: 1,
  inSite: 5,
  facadeSouth: 2,
  facadeNorthOnly: -3,
  viewSea: 10,
  viewNature: 3,
  conditionNew: 4,
  conditionRenovated: 6,
  conditionWellKept: 2,
  conditionNeedsWork: -10,
  heatingWeak: -6,
  heatingFloor: 2,
  // Hukuki/kullanım durumu - başlangıç varsayımları, ayardan değiştirilebilir.
  // Kredi çekilemeyen daire alıcı havuzunu daraltır; hisseli/iskansız/irtifaklı
  // tapu çoğu zaman krediye engel olduğundan bunlardan en ağırı tek kalem uygulanır.
  deedShared: -15,
  deedEasement: -3,
  noOccupancyPermit: -7,
  noCredit: -10,
  tenantNoEviction: -12,
  tenantWithEviction: -3,
  cornerPlot: 2,
  // Müstakil/villada arsa en belirleyici etken ama emsal ilanlarda görünmüyor -
  // ölçülmüş değil, kullanıcının belirlediği başlangıç (büyük +%8, 1 Ara 2026).
  gardenNone: -4,
  gardenLarge: 8,
  // Dairede yazılı bahçe kullanım hakkı ve tapulu eklenti - ölçülmüş değil,
  // başlangıç varsayımı (12 Ara 2026). Eklenti konut değil, m²'si düşük değerlenir.
  gardenUseRight: 5,
  annexValuePercent: 30,
  rentDiscountPercent: 3,
  ...LAND_FACTOR_DEFAULTS,
};

export const AVM_FACTOR_LABELS = {
  askingDiscountPercent: "İlan pazarlık payı (%)",
  areaElasticity: "Büyüklük etkisi (0-0,3)",
  age0to2: "Bina 0-2 yaş",
  age3to5: "Bina 3-5 yaş",
  age6to10: "Bina 6-10 yaş",
  age11to20: "Bina 11-20 yaş",
  age21to30: "Bina 21-30 yaş",
  age31plus: "Bina 31+ yaş",
  floorBasement: "Bodrum / kot",
  floorGround: "Giriş / zemin kat",
  floorHighEntrance: "Yüksek giriş",
  floorGarden: "Bahçe katı",
  floorTop: "En üst kat",
  noElevatorHigh: "Asansörsüz 3. kat ve üstü",
  parkingClosed: "Kapalı otopark",
  parkingOpen: "Açık otopark",
  inSite: "Site içinde",
  facadeSouth: "Güney cephe",
  facadeNorthOnly: "Sadece kuzey cephe",
  viewSea: "Deniz manzarası",
  viewNature: "Doğa / park manzarası",
  conditionNew: "Durum: yeni / sıfır",
  conditionRenovated: "Durum: yeni tadilatlı",
  conditionWellKept: "Durum: bakımlı",
  conditionNeedsWork: "Durum: tadilat gerekli",
  heatingWeak: "Isıtma: soba / yok",
  heatingFloor: "Isıtma: yerden",
  deedShared: "Hisseli / kooperatif tapu",
  deedEasement: "Kat irtifaklı tapu",
  noOccupancyPermit: "İskan yok",
  noCredit: "Krediye uygun değil",
  tenantNoEviction: "Kiracılı, tahliye taahhüdü yok",
  tenantWithEviction: "Kiracılı, tahliye taahhüdü var",
  cornerPlot: "Köşe konum",
  gardenNone: "Müstakil/villa: bahçe yok / çok küçük",
  gardenLarge: "Müstakil/villa: büyük bahçe",
  gardenUseRight: "Daire: yazılı bahçe kullanım hakkı",
  annexValuePercent: "Tapulu eklenti m² değeri (konut m²'nin %'si)",
  rentDiscountPercent: "Kira ilanı pazarlık payı (%)",
  ...LAND_FACTOR_LABELS,
};

export const CONDITION_OPTIONS = [
  "Yeni / sıfır",
  "Yeni tadilatlı",
  "Bakımlı",
  "Standart",
  "Tadilat gerekli",
];
export const VIEW_OPTIONS = ["Deniz", "Doğa / Park", "Şehir"];

// Bant değerleri bant ortalarına konup aradaki yaşlar doğrusal ara değerlenir:
// basamaklı tabloda 30 yaşla 31 yaş arasında %3 sıçrama oluyordu.
function ageBand(age, f) {
  if (age == null || Number.isNaN(age)) return null;
  const pts = [
    [1, f.age0to2],
    [4, f.age3to5],
    [8, f.age6to10],
    [15, f.age11to20],
    [25, f.age21to30],
    [35, f.age31plus],
  ].map(([x, y]) => [x, Number(y) || 0]);
  if (age <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) {
    if (age <= pts[i][0]) {
      const [x0, y0] = pts[i - 1];
      const [x1, y1] = pts[i];
      return Math.round((y0 + ((y1 - y0) * (age - x0)) / (x1 - x0)) * 10) / 10;
    }
  }
  return pts[pts.length - 1][1];
}

function floorAdjustment(floor, totalFloors, f) {
  const s = String(floor || "").toLocaleLowerCase("tr");
  if (!s) return null;
  if (/bodrum|kot/.test(s)) return { label: "Kat: bodrum / kot", percent: f.floorBasement };
  if (/bahçe/.test(s)) return { label: "Kat: bahçe katı", percent: f.floorGarden };
  if (/yüksek giriş/.test(s)) return { label: "Kat: yüksek giriş", percent: f.floorHighEntrance };
  if (/giriş|zemin/.test(s)) return { label: "Kat: giriş / zemin", percent: f.floorGround };
  if (/çatı/.test(s)) return { label: "Kat: çatı katı", percent: f.floorTop };
  const n = Number(s);
  if (n && totalFloors && n >= Number(totalFloors) && Number(totalFloors) > 1)
    return { label: "Kat: en üst kat", percent: f.floorTop };
  return null;
}

// realEstate.js'teki GARDEN_PROPERTY_TYPES ile aynı; api/ bu dosyayı Node'da
// import ettiği için buradan uzantısız import yapılamıyor.
const GARDEN_PROPERTY_TYPES = ["Müstakil Ev", "Villa"];
const FLAT_PROPERTY_TYPES = ["Daire", "Rezidans", "Yazlık"];
const GARDEN_USE_WRITTEN = "Tapuda / yönetim planında yazılı";
const ANNEX_WRITTEN = "Tapuda eklenti olarak yazılı";

const asList = (v) => (Array.isArray(v) ? v : v ? String(v).split(/,\s*/) : []);

// Konu dairenin tipik daireden farkları - her kalem ayrı, raporda gösterilir.
export function featureAdjustments(subject, region, rawFactors, { forRent = false } = {}) {
  const f = { ...AVM_FACTOR_DEFAULTS, ...(rawFactors || {}) };
  const d = subject.details || {};
  const adj = [];
  const area = Number(subject.grossM2) || null;
  if (area && region?.medianArea && f.areaElasticity) {
    const p = (Math.pow(area / region.medianArea, -Number(f.areaElasticity)) - 1) * 100;
    const clamped = Math.max(-12, Math.min(12, p));
    if (Math.abs(clamped) >= 0.5)
      adj.push({
        label: `Büyüklük (${area} m², bölgede tipik ${region.medianArea} m²)`,
        percent: Math.round(clamped * 10) / 10,
      });
  }
  const age =
    subject.buildingAge != null && subject.buildingAge !== "" ? Number(subject.buildingAge) : null;
  // Yaş filtreli yapıştırmalardan gelen veri öncelikli; yoksa elle girilen tipik yaş.
  const stats = ageStats(region?.listings);
  const slope = stats.ageSlope ?? region?.fallbackAgeSlope ?? null;
  const typical = stats.typicalAge ?? (region?.typicalAge != null ? Number(region.typicalAge) : 20);
  const typicalLabel = region?.nearAge ? "yakın emsallerde tipik" : "bölgede tipik";
  if (age != null && slope != null && age !== typical) {
    const p = Math.max(-25, Math.min(25, slope * (age - typical)));
    adj.push({
      label: `Bina yaşı (${age}, ${typicalLabel} ${typical}; bölge verisinden yılda %${slope})`,
      percent: Math.round(p * 10) / 10,
    });
  } else {
    const a1 = ageBand(age, f);
    const a0 = ageBand(typical, f);
    if (a1 != null && a0 != null && a1 !== a0)
      adj.push({
        label: `Bina yaşı (${age}, ${typicalLabel} ${typical})`,
        percent: Math.round((a1 - a0) * 10) / 10,
      });
  }
  const fl = floorAdjustment(subject.floor, subject.totalFloors, f);
  if (fl && fl.percent) adj.push(fl);
  const floorNo = Number(subject.floor);
  if (d.elevator === "Yok" && floorNo >= 3)
    adj.push({ label: `Asansörsüz ${floorNo}. kat`, percent: f.noElevatorHigh });
  if (/Kapalı/.test(d.parking || ""))
    adj.push({ label: "Kapalı otopark", percent: f.parkingClosed });
  else if (d.parking === "Açık Otopark")
    adj.push({ label: "Açık otopark", percent: f.parkingOpen });
  if (d.in_site === "Evet") adj.push({ label: "Site içinde", percent: f.inSite });
  const facade = asList(d.facade);
  if (facade.includes("Güney")) adj.push({ label: "Güney cephe", percent: f.facadeSouth });
  else if (facade.length === 1 && facade[0] === "Kuzey")
    adj.push({ label: "Sadece kuzey cephe", percent: f.facadeNorthOnly });
  const view = asList(d.view);
  if (view.includes("Deniz")) adj.push({ label: "Deniz manzarası", percent: f.viewSea });
  else if (view.includes("Doğa / Park"))
    adj.push({ label: "Doğa / park manzarası", percent: f.viewNature });
  const cond = {
    "Yeni / sıfır": f.conditionNew,
    "Yeni tadilatlı": f.conditionRenovated,
    Bakımlı: f.conditionWellKept,
    "Tadilat gerekli": f.conditionNeedsWork,
  }[d.condition];
  if (cond) adj.push({ label: `Durum: ${d.condition.toLocaleLowerCase("tr")}`, percent: cond });
  if (["Soba", "Yok"].includes(d.heating))
    adj.push({ label: `Isıtma: ${d.heating.toLocaleLowerCase("tr")}`, percent: f.heatingWeak });
  else if (d.heating === "Yerden Isıtma")
    adj.push({ label: "Yerden ısıtma", percent: f.heatingFloor });
  if (d.corner === "Evet") adj.push({ label: "Köşe konum", percent: f.cornerPlot });
  // Tip değişince eski seçim details'te kalabilir - daireye bahçe düzeltmesi sızmasın.
  if (GARDEN_PROPERTY_TYPES.includes(subject.propertyType)) {
    if (d.garden === "Büyük") adj.push({ label: "Büyük bahçe", percent: f.gardenLarge });
    else if (d.garden === "Yok / çok küçük")
      adj.push({ label: "Bahçe yok / çok küçük", percent: f.gardenNone });
  }
  // Sadece yazılı hak değere girer; fiili kullanım kasıtlı olarak sıfır sayılır.
  if (FLAT_PROPERTY_TYPES.includes(subject.propertyType)) {
    if (d.garden_use === GARDEN_USE_WRITTEN)
      adj.push({ label: "Bahçe kullanım hakkı (yazılı)", percent: f.gardenUseRight });
    const annexM2 = Number(d.annex_m2) || 0;
    if (d.annex === ANNEX_WRITTEN && annexM2 > 0 && area) {
      const p = Math.min(20, (annexM2 * (Number(f.annexValuePercent) || 0)) / area);
      if (p >= 0.5)
        adj.push({
          label: `Tapulu eklenti ${annexM2} m² (konut m² fiyatı × %${f.annexValuePercent})`,
          percent: Math.round(p * 10) / 10,
        });
    }
  }

  // Piyasa kirası (boş teslim) tapu ve mevcut kiracıdan etkilenmez - sadece satışta.
  if (!forRent) {
    // Tapu/iskan/kredi aynı kökten (yasal eksik -> kredi çıkmaz) - toplanırsa
    // aynı kusur iki üç kez düşülürdü. En ağır olan tek kalem, sebepleriyle.
    const legal = [
      ["Hisseli Tapu", "Kooperatif Hisseli Tapu", "Tapu Kaydı Yok"].includes(d.deed_status) && {
        why: d.deed_status.toLocaleLowerCase("tr"),
        percent: Number(f.deedShared),
      },
      d.deed_status === "Kat İrtifaklı" && {
        why: "kat irtifaklı",
        percent: Number(f.deedEasement),
      },
      d.occupancy_permit === "Yok" && { why: "iskan yok", percent: Number(f.noOccupancyPermit) },
      d.credit_eligible === "Hayır" && { why: "krediye uygun değil", percent: Number(f.noCredit) },
    ].filter((x) => x && x.percent);
    if (legal.length) {
      const worst = Math.min(...legal.map((x) => x.percent));
      adj.push({ label: `Yasal durum: ${legal.map((x) => x.why).join(", ")}`, percent: worst });
    }
    // Kiracılı daire boş teslim edilemez: taahhüt yoksa alıcı sadece yatırımcı.
    if (d.usage === "Kiracılı")
      adj.push(
        d.eviction_commitment === "Var"
          ? { label: "Kiracılı (tahliye taahhüdü var)", percent: f.tenantWithEviction }
          : {
              label:
                d.eviction_commitment === "Yok"
                  ? "Kiracılı (tahliye taahhüdü yok)"
                  : "Kiracılı (tahliye taahhüdü belirtilmedi - yok sayıldı)",
              percent: f.tenantNoEviction,
            },
      );
  }
  return adj.filter((a) => Number(a.percent));
}

const roundTo = (n, step) => Math.round(n / step) * step;

export function estimateValue({
  subject,
  saleRegion,
  rentRegion,
  marketIndex,
  factors,
  extraSpread = 0,
  closedComps = [],
  excludeIds = [],
}) {
  const f = { ...AVM_FACTOR_DEFAULTS, ...(factors || {}) };
  const excluded = new Set(excludeIds || []);
  // Sonuç sayfası brüt m² gösteriyor; sadece net bilinen dairede brüt ≈ net×1,2
  // (raporda açıkça yazılır).
  const gross =
    Number(subject.grossM2) || (Number(subject.netM2) ? Number(subject.netM2) * 1.2 : 0);
  if (!gross) return { error: "Dairenin m² bilgisini girin." };
  if (!saleRegion) return { error: "Bu mahalle için bölge fiyatı yok - aşağıdan ekleyin." };
  const bargainCount = (saleRegion.listings || []).filter((l) => l.bargain).length;
  if (bargainCount)
    saleRegion = { ...saleRegion, listings: saleRegion.listings.filter((l) => !l.bargain) };
  const s = { ...subject, grossM2: Math.round(gross) };
  if (isLandType(subject.propertyType))
    return estimateLandValue({
      s,
      gross,
      saleRegion,
      f,
      closedComps,
      excluded,
      bargainCount,
      extraSpread,
    });
  // Dairenin yaşına yakın yeterli emsal varsa baz fiyat sadece onlardan
  // hesaplanır; yaş düzeltmesi yalnızca kalan küçük farkı kapatır.
  const near = nearAgeListings(saleRegion.listings, subject.buildingAge);
  // Yaşa yakın emsaller büyüklükçe de benzer olmalı: küçük dairenin m² fiyatı
  // belirgin yüksek (Mevlana'da 1+1 ~82 bin, aynı yaştaki 3+1 ~48 bin TL/m²);
  // büyüklük düzeltmesi ±%12 ile sınırlı olduğu için karışık emsalle eski bir
  // 1+1 %28 düşük çıkıyordu. Yeterliyse sadece benzer büyüklüktekiler alınır.
  // Gerçek ilanlarla birini-dışarıda-bırak testinde sistematik sapmayı çoğu
  // grupta azalttı (1 Ara 2026).
  const sized = near.filter(
    (l) => l.m2 >= gross * SIZE_MATCH_MIN && l.m2 <= gross * SIZE_MATCH_MAX,
  );
  const useSized = sized.length >= MIN_NEAR_AGE_LISTINGS;
  // Yeterli veri varsa baz: tüm mahalleden en benzer K ilan (büyüklük + yaş +
  // oda), benzerlikle ağırlıklı ortanca. Sert filtreye göre birini-dışarıda-
  // bırak testinde ortanca hata Atatürk %8,4->%6,7, Atakent %12,7->%8,3,
  // Bostanlı %19,4->%14,5 (1 Ara 2026). Danışmanın çıkardığı ilanlar katılmaz.
  const pool = (saleRegion.listings || []).filter(
    (l) => l.m2 >= 20 && l.price > 0 && !excluded.has(l.id),
  );
  const knn =
    near.length >= MIN_NEAR_AGE_LISTINGS && pool.length >= MIN_NEAR_AGE_LISTINGS
      ? nearestComps(pool, { m2: gross, age: subject.buildingAge, rooms: subject.roomCount })
      : null;
  const basis = knn ? knn.map((c) => c.listing) : useSized ? sized : near;
  const nearSummary =
    basis.length >= MIN_NEAR_AGE_LISTINGS
      ? {
          ...summarizeListings(basis),
          ...(knn
            ? {
                medianM2: Math.round(
                  weightedMedian(
                    knn.map((c) => c.listing.price / c.listing.m2),
                    knn.map((c) => c.weight),
                  ),
                ),
              }
            : {}),
        }
      : null;
  const fullRegion = saleRegion;
  if (nearSummary) {
    saleRegion = {
      ...saleRegion,
      medianM2: nearSummary.medianM2,
      q1M2: nearSummary.q1M2,
      q3M2: nearSummary.q3M2,
      medianArea: nearSummary.medianArea,
      listingCount: nearSummary.listingCount,
      listings: basis,
      nearAge: true,
      sizeMatched: useSized,
      fallbackAgeSlope: ageStats(fullRegion.listings).ageSlope,
    };
  }
  const ageBasis = {
    subjectAge:
      subject.buildingAge === "" || subject.buildingAge == null
        ? null
        : Number(subject.buildingAge),
    nearCount: near.length,
    sizeMatched: useSized && !knn,
    nearest: !!knn,
    comps: knn
      ? knn.map((c) => ({ ...c.listing, unit: c.listing.price / c.listing.m2, weight: c.weight }))
      : null,
    excludedCount: excluded.size,
    bargainCount,
    accuracy: knn
      ? measuredAccuracy(pool, {
          m2: gross,
          age: subject.buildingAge,
          rooms: subject.roomCount,
        })
      : null,
    basisCount: basis.length,
    sizeRange:
      useSized && !knn
        ? [Math.round(gross * SIZE_MATCH_MIN), Math.round(gross * SIZE_MATCH_MAX)]
        : null,
    enough: !!nearSummary,
    bands: [...new Set(basis.map((l) => l.ageBand).filter(Boolean))],
  };
  const idx = indexFactor(marketIndex || [], saleRegion.city || subject.city, saleRegion.asOf);
  const askingUnit = saleRegion.medianM2 * idx.factor;
  const saleUnit = askingUnit * (1 - Number(f.askingDiscountPercent || 0) / 100);
  const adj = featureAdjustments(s, saleRegion, f);
  const total = Math.max(
    -40,
    Math.min(
      40,
      adj.reduce((t, a) => t + a.percent, 0),
    ),
  );
  const listingUnit = saleUnit * (1 + total / 100);
  // İlan fiyatı istenen fiyattır; ofisin aynı mahallede benzer büyüklükte
  // gerçekleşen satışı varsa değere ağırlıkla katılır. Ağırlık işlem sayısıyla
  // artar (3 işlem %50, 6 işlem %60 sınırı). En az 3 işlem şart: raporda ilan
  // bazlı hesap da göründüğü için 1-2 işlemle tek bir satışın fiyatı geri
  // hesaplanabilirdi - tek işlem fiyatı başkasının bilgisidir.
  const comps = (closedComps || []).filter(
    (c) => c.unitToday > 0 && (!c.gross || (c.gross >= gross * 0.6 && c.gross <= gross * 1.6)),
  );
  let closedBlend = null;
  let unit = listingUnit;
  if (comps.length >= CLOSED_BLEND_MIN) {
    const cu = percentile(
      comps.map((c) => c.unitToday).sort((a, b) => a - b),
      0.5,
    );
    const w = Math.min(CLOSED_BLEND_MAX, comps.length / (comps.length + 3));
    unit = listingUnit * (1 - w) + cu * w;
    closedBlend = { count: comps.length, unit: cu, weight: w, listingUnit };
  }
  const mid = roundTo(unit * gross, 10000);
  // Bant, bölgedeki fiyat dağınıklığından gelir; az ilanla daha geniş tutulur.
  const dispersion =
    saleRegion.q1M2 && saleRegion.q3M2
      ? (saleRegion.q3M2 - saleRegion.q1M2) / saleRegion.medianM2
      : 0.2;
  const spread =
    Math.max(0.05, Math.min(0.12, dispersion * 0.35)) +
    (saleRegion.listingCount < 8 ? 0.03 : 0) +
    extraSpread;
  const result = {
    gross,
    grossEstimated: !Number(subject.grossM2),
    region: saleRegion,
    index: idx,
    askingUnit,
    saleUnit,
    unit,
    adjustments: adj,
    totalPercent: total,
    listingUnit,
    closedBlend,
    spread,
    extraSpread,
    ageBasis,
    fullRegion,
    lowConfidence: saleRegion.listingCount < 8,
    value: {
      low: roundTo(mid * (1 - spread), 10000),
      mid,
      high: roundTo(mid * (1 + spread), 10000),
    },
    factors: f,
  };
  // Hızlı satış / üst fiyat bir fiyatlama stratejisi; bilinemeyen değer onlara
  // yayılırsa "hızlı satış" gereksiz düşük çıkar. Ölçülen hata aralığı aşıyorsa
  // ayrıca "olası değer aralığı" verilir: benzer evlerin %80'inde hata bu kadar.
  const acc = ageBasis.accuracy;
  if (acc && acc.p80 > spread) {
    const u = Math.min(UNCERTAINTY_MAX, acc.p80);
    result.uncertainty = {
      low: roundTo(mid * (1 - u), 10000),
      high: roundTo(mid * (1 + u), 10000),
      p80: acc.p80,
      p50: acc.p50,
      tested: acc.tested,
      level: accuracyLevel(acc),
    };
  }
  if (rentRegion) {
    const rIdx = indexFactor(marketIndex || [], rentRegion.city || subject.city, rentRegion.asOf);
    const rentUnit =
      rentRegion.medianM2 * rIdx.factor * (1 - Number(f.rentDiscountPercent || 0) / 100);
    const rentAdj = featureAdjustments(s, rentRegion, f, { forRent: true });
    const rentTotal = Math.max(
      -40,
      Math.min(
        40,
        rentAdj.reduce((t, a) => t + a.percent, 0),
      ),
    );
    const rent = roundTo(rentUnit * (1 + rentTotal / 100) * gross, 500);
    // Gelir yaklaşımı: mahallenin kira çarpanı (satış m² / kira m², ay). Daire
    // kiracılıysa mevcut kirayla yatırımcı değeri ayrıca hesaplanır - boş teslim
    // edilemeyen dairenin alıcısı onu kirasına göre fiyatlar. Bağımsız bir kontrol
    // olduğu için değere karıştırılmaz, yanında gösterilir.
    const multiplierMonths = rentUnit > 0 ? saleUnit / rentUnit : null;
    const currentRent = Number(subject.details?.current_rent) || null;
    result.rent = {
      monthly: rent,
      region: rentRegion,
      paybackYears: rent ? mid / (rent * 12) : null,
      multiplierMonths,
      currentRent,
      incomeValue:
        currentRent && multiplierMonths ? roundTo(currentRent * multiplierMonths, 10000) : null,
    };
  }
  return result;
}

// Arsa/tarla: bina yaşı yok, TCMB konut endeksi araziyi temsil etmez. Baz,
// imar türü, plan sırası, büyüklük ve hisseye göre en benzer emsallerin
// ağırlıklı ortancası; farklı imar türü (tarla - imarlı) yeterli emsal varsa hiç
// katılmaz.
function nearestLand(listings, key, k = NEAREST_K) {
  return (listings || [])
    .filter((l) => l.m2 >= 20 && l.price > 0)
    .map((l) => {
      const d = landDistance(l, key);
      return { listing: l, distance: d, weight: 1 / (0.3 + d) };
    })
    .sort((a, b) => a.distance - b.distance)
    .slice(0, k);
}

function landAccuracy(pool, key, n = 12) {
  const tests = nearestLand(pool, key, n);
  if (tests.length < MIN_NEAR_AGE_LISTINGS) return null;
  const errs = tests
    .map(({ listing: t }) => {
      const comps = nearestLand(
        pool.filter((l) => l.id !== t.id),
        { m2: t.m2, zoning: t.zoning, planRank: listingPlanRank(t), shared: !!t.shared },
      );
      if (comps.length < MIN_NEAR_AGE_LISTINGS) return null;
      const pred = weightedMedian(
        comps.map((c) => c.listing.price / c.listing.m2),
        comps.map((c) => c.weight),
      );
      return Math.abs(pred / (t.price / t.m2) - 1);
    })
    .filter((e) => e != null)
    .sort((a, b) => a - b);
  if (errs.length < MIN_NEAR_AGE_LISTINGS) return null;
  return {
    tested: errs.length,
    p50: percentile(errs, 0.5),
    p80: percentile(errs, 0.8),
    within7: errs.filter((e) => e <= 0.07).length / errs.length,
  };
}

function estimateLandValue({
  s,
  gross,
  saleRegion,
  f,
  closedComps,
  excluded,
  bargainCount,
  extraSpread,
}) {
  const key = landSubjectKey(s);
  const sc = zoningClass(key.zoning);
  const all = (saleRegion.listings || []).filter(
    (l) => l.m2 >= 20 && l.price > 0 && !excluded.has(l.id),
  );
  const sameClass = sc ? all.filter((l) => zoningClass(l.zoning) === sc) : [];
  const notOther = sc
    ? all.filter((l) => !zoningClass(l.zoning) || zoningClass(l.zoning) === sc)
    : all;
  const pool = sameClass.length >= MIN_NEAR_AGE_LISTINGS ? sameClass : notOther;
  const knn = pool.length >= MIN_NEAR_AGE_LISTINGS ? nearestLand(pool, key) : [];
  if (!sc)
    return {
      error:
        "Arsanın imar durumunu seçin (konut imarlı, tarla, zeytinlik...) - tarla ile imarlı arsa birbirine emsal olamaz.",
    };
  if (knn.length < MIN_NEAR_AGE_LISTINGS)
    return {
      error: `Bu mahallede ${sc === "imarli" ? "imarlı arsa" : "tarım arazisi (tarla, bağ-bahçe, zeytinlik)"} türünde en az ${MIN_NEAR_AGE_LISTINGS} emsal ilan gerekli, şu an ${pool.length} var. Sahibinden'de İmar Durumu filtresiyle (${sc === "imarli" ? "Konut, Ticari..." : "Tarla, Zeytinlik, Bağ & Bahçe"}) arayıp sayfayı yapıştırın.`,
    };
  const enough = true;
  const basis = knn.map((c) => c.listing);
  const units = basis.map((l) => l.price / l.m2).sort((a, b) => a - b);
  const weights = knn.map((c) => c.weight);
  const medianM2 = Math.round(
    weightedMedian(
      knn.map((c) => c.listing.price / c.listing.m2),
      weights,
    ),
  );
  // Tarım arazisi: her emsal arsanın plan durumuna çevrilip ortanca yeniden alınır.
  let planAdj = null;
  if (sc === "tarim" && key.planRank != null) {
    const target = 1 + planPremium(key.planRank, f) / 100;
    const norm = weightedMedian(
      knn.map(
        (c) =>
          ((c.listing.price / c.listing.m2) * target) /
          (1 + planPremium(listingPlanRank(c.listing) ?? 0, f) / 100),
      ),
      weights,
    );
    const pct = (norm / medianM2 - 1) * 100;
    const differing = knn.filter((c) => (listingPlanRank(c.listing) ?? 0) !== key.planRank).length;
    if (Math.abs(pct) >= 0.5)
      planAdj = {
        label: `İmar planı: ${planLabel(key.planRank).toLocaleLowerCase("tr")} (planı farklı ${differing} emsal tek tek düzeltildi)`,
        percent: Math.round(pct * 10) / 10,
      };
  }
  const region = {
    ...saleRegion,
    medianM2,
    q1M2: units.length ? Math.round(percentile(units, 0.25)) : saleRegion.q1M2,
    q3M2: units.length ? Math.round(percentile(units, 0.75)) : saleRegion.q3M2,
    medianArea: basis.length
      ? Math.round(
          percentile(
            basis.map((l) => l.m2).sort((a, b) => a - b),
            0.5,
          ),
        )
      : saleRegion.medianArea,
    listingCount: basis.length || saleRegion.listingCount,
    listings: basis.length ? basis : saleRegion.listings,
    nearAge: true,
  };
  const askingUnit = medianM2;
  const discount = Number(f.landAskingDiscountPercent ?? 12);
  const saleUnit = askingUnit * (1 - discount / 100);
  const adjustments = [...(planAdj ? [planAdj] : []), ...landAdjustments(s, knn, f)];
  const totalPercent = Math.max(
    -50,
    Math.min(
      50,
      adjustments.reduce((t, a) => t + a.percent, 0),
    ),
  );
  const listingUnit = saleUnit * (1 + totalPercent / 100);
  const comps = (closedComps || []).filter(
    (c) => c.unitToday > 0 && (!c.gross || (c.gross >= gross * 0.5 && c.gross <= gross * 2)),
  );
  let unit = listingUnit;
  let closedBlend = null;
  if (comps.length >= CLOSED_BLEND_MIN) {
    const cu = percentile(
      comps.map((c) => c.unitToday).sort((a, b) => a - b),
      0.5,
    );
    const w = Math.min(CLOSED_BLEND_MAX, comps.length / (comps.length + 3));
    unit = listingUnit * (1 - w) + cu * w;
    closedBlend = { count: comps.length, unit: cu, weight: w, listingUnit };
  }
  const mid = roundTo(unit * gross, 10000);
  const dispersion =
    region.q1M2 && region.q3M2 ? (region.q3M2 - region.q1M2) / region.medianM2 : 0.25;
  const spread =
    Math.max(0.06, Math.min(0.15, dispersion * 0.35)) +
    (basis.length < 8 ? 0.03 : 0) +
    (extraSpread || 0);
  const accuracy = enough ? landAccuracy(pool, key) : null;
  const result = {
    land: true,
    gross,
    grossEstimated: false,
    region,
    index: { factor: 1, series: null, land: true },
    askingUnit,
    saleUnit,
    unit,
    adjustments,
    totalPercent,
    listingUnit,
    closedBlend,
    spread,
    extraSpread,
    ageBasis: {
      land: true,
      zoningMissing: !sc,
      subjectAge: null,
      nearCount: sameClass.length,
      poolCount: pool.length,
      mixedZoning: sameClass.length < MIN_NEAR_AGE_LISTINGS,
      unknownZoning: all.filter((l) => !l.zoning).length,
      nearest: knn.length > 0,
      comps: knn.map((c) => ({
        ...c.listing,
        unit: c.listing.price / c.listing.m2,
        weight: c.weight,
      })),
      excludedCount: excluded.size,
      bargainCount,
      accuracy,
      basisCount: basis.length,
      enough,
      bands: [],
    },
    fullRegion: saleRegion,
    lowConfidence: basis.length < 8,
    value: {
      low: roundTo(mid * (1 - spread), 10000),
      mid,
      high: roundTo(mid * (1 + spread), 10000),
    },
    factors: { ...f, askingDiscountPercent: discount },
  };
  if (accuracy && accuracy.p80 > spread) {
    const u = Math.min(UNCERTAINTY_MAX, accuracy.p80);
    result.uncertainty = {
      low: roundTo(mid * (1 - u), 10000),
      high: roundTo(mid * (1 + u), 10000),
      p80: accuracy.p80,
      p50: accuracy.p50,
      tested: accuracy.tested,
      level: accuracyLevel(accuracy),
    };
  }
  return result;
}

// Ofisin kendi kapanan işlemleri (portföyde "Satıldı/Kiralandı" + gerçekleşen
// fiyat). İlan fiyatı değil gerçek bedel olduğu için bölge verisinden değerli;
// her biri kapanış ayından bugüne TCMB endeksiyle taşınır.
const CLOSED_LOOKBACK_DAYS = 730;

function closedRecords(properties, transactionType, marketIndex) {
  const status = transactionType === "kiralik" ? "kiralandi" : "satildi";
  const cutoff = Date.now() - CLOSED_LOOKBACK_DAYS * 86400000;
  return properties
    .filter((p) => p.status === status && p.transactionType === transactionType)
    .map((p) => {
      const closedPrice = Number(p.details?.closed_price);
      const gross = Number(p.grossM2) || (Number(p.netM2) ? Number(p.netM2) * 1.2 : 0);
      const on = p.details?.closed_on || String(p.createdAt || "").slice(0, 10);
      if (!(closedPrice > 0) || !on || new Date(`${on}T00:00:00`) < cutoff) return null;
      const idx = indexFactor(marketIndex || [], p.city, on);
      return {
        property: p,
        closedPrice,
        closedOn: on,
        listPrice: Number(p.price) || null,
        unit: gross ? closedPrice / gross : null,
        unitToday: gross ? (closedPrice / gross) * idx.factor : null,
      };
    })
    .filter(Boolean);
}

export function closedTransactions(properties, subject, transactionType, marketIndex) {
  const n = normalizePlace(subject.neighborhood);
  if (!n) return { count: 0, items: [] };
  const type = String(subject.propertyType || "Daire").toLocaleLowerCase("tr");
  const items = closedRecords(properties, transactionType, marketIndex).filter(
    (r) =>
      r.unitToday &&
      normalizePlace(r.property.neighborhood) === n &&
      String(r.property.propertyType || "Daire").toLocaleLowerCase("tr") === type,
  );
  const units = items.map((r) => r.unitToday).sort((a, b) => a - b);
  return {
    count: items.length,
    items,
    medianUnitToday: units.length ? percentile(units, 0.5) : null,
  };
}

// Pazarlık payı = ilan fiyatından gerçekleşene iniş. Mahalle şartı yok - ofisin
// genel pazarlık alışkanlığı. Fiyat sonradan gerçekleşene çekilmişse (fark 0)
// veya ilan fiyatı yoksa o kayıt sayılmaz.
// Kabul edilen teklif de gerçek işlem sinyalidir (gerçekleşen fiyatı henüz
// girilmemiş portföylerde): anlaşılan tutar / ilan fiyatı. Aynı portföy iki kez
// sayılmaz - gerçekleşen fiyat varsa o kullanılır.
export function officeAskingDiscount(properties, transactionType = "satilik", offers = []) {
  const closed = closedRecords(properties, transactionType, []).filter(
    (r) => r.listPrice && r.closedPrice < r.listPrice * 1.05,
  );
  const counted = new Set(closed.map((r) => r.property.id));
  const cutoff = Date.now() - CLOSED_LOOKBACK_DAYS * 86400000;
  const byId = new Map(properties.map((p) => [p.id, p]));
  const fromOffers = (offers || [])
    .filter((o) => o.status === "kabul" && !counted.has(o.propertyId))
    .map((o) => {
      const p = byId.get(o.propertyId);
      const amount = Number(o.counterAmount || o.amount);
      const list = Number(p?.price);
      const at = new Date(o.respondedAt || o.offeredAt || o.createdAt || 0).getTime();
      if (!p || p.transactionType !== transactionType || !(amount > 0) || !(list > 0)) return null;
      if (at && at < cutoff) return null;
      return amount < list * 1.05 ? (1 - amount / list) * 100 : null;
    })
    .filter((d) => d != null);
  const ds = [...closed.map((r) => (1 - r.closedPrice / r.listPrice) * 100), ...fromOffers]
    .filter((d) => d > 0.1 && d < 40)
    .sort((a, b) => a - b);
  const out = { count: ds.length, closedCount: closed.length, offerCount: fromOffers.length };
  if (ds.length < 3) return { ...out, percent: null };
  return { ...out, percent: Math.round(percentile(ds, 0.5) * 10) / 10 };
}

// Birden fazla arama sayfası aynı kutuya peş peşe yapıştırılabilir (ör. önce
// "26-30 arası", sonra "31 ve üzeri"). Her sayfa kendi bina yaşı filtresiyle
// ayrı okunur, ilanlara kendi aralığının yaşı yazılır.
export function parseSearchPages(raw) {
  const text = String(raw || "").replace(/\r/g, "");
  const re = /"[^"\n]+"\s*\n?\s*aramanızda/g;
  const starts = [];
  let m;
  while ((m = re.exec(text))) starts.push(m.index);
  if (starts.length < 2) return { ...parseSearchResults(text), pages: null };
  const pages = starts.map((st, i) => {
    const chunk = text.slice(st, starts[i + 1] ?? text.length);
    const parsed = parseSearchResults(chunk);
    const band = AGE_BANDS.find((b) => b.label === parsed.ageBand) || null;
    return {
      parsed,
      ageBand: band?.label || null,
      listings: parsed.listings.map((l) => ({
        ...l,
        age: band ? band.age : null,
        ageBand: band ? band.label : null,
      })),
    };
  });
  const first = pages[0].parsed;
  // Aynı aramanın 1. ve 2. sayfası aynı "N ilan bulundu"yu yazar - toplam bir
  // kez sayılır; farklı yaş aralıkları ise ayrı aramalardır, toplanır.
  const totalsBySearch = new Map();
  for (const p of pages) {
    const key = `${p.ageBand || ""}|${p.parsed.filterText}`;
    totalsBySearch.set(key, Math.max(totalsBySearch.get(key) || 0, p.parsed.totalCount || 0));
  }
  return {
    ...first,
    ageBand: null,
    filterText: null,
    totalCount: [...totalsBySearch.values()].reduce((s, n) => s + n, 0) || undefined,
    page: null,
    skipped: pages.reduce((s, p) => s + p.parsed.skipped, 0),
    listings: mergeListings(
      [],
      pages.flatMap((p) => p.listings),
    ),
    pages: pages.map((p) => ({
      ageBand: p.ageBand,
      count: p.listings.length,
      neighborhood: p.parsed.neighborhood,
      totalCount: p.parsed.totalCount ?? null,
      filterText: p.parsed.filterText,
    })),
  };
}

// Mahallenin tamamını kapsayan (yaş/oda/fiyat... filtresiz) aramada Sahibinden'in
// yazdığı toplam ilan sayısı; filtreli aramada "listede yok" kalktı demek değildir.
const COMPLETENESS_BLOCKING_FILTERS =
  /(Bina Yaşı|Oda Sayısı|Fiyat|m² \(|Bulunduğu Kat|Kat Sayısı|Isıtma|Site İçerisinde|Kimden|İmar Durumu)/;
export function unfilteredSearchTotal(parsed) {
  const totals = (parsed?.pages || [parsed || {}])
    .filter(
      (p) => !p.ageBand && p.totalCount && !COMPLETENESS_BLOCKING_FILTERS.test(p.filterText || ""),
    )
    .map((p) => p.totalCount);
  return totals.length ? Math.max(...totals) : null;
}

// Bugün yapıştırılan sayfalar (tek tek ya da birlikte) aramanın tamamını
// kapsıyor mu? Danışman sayfaları ayrı ayrı yapıştırmaya devam eder; bugün
// görülen ilan sayısı filtresiz toplama ulaşınca arama "eksiksiz" sayılır ve
// önceki kayıtta olup bugün hiç görülmeyen ilanlar "yayından kalktı" olur.
// m²/fiyatı okunamayan ilanlar (skipped) da görülmüş sayılır - kayıtta
// olmadıkları için yanlışlıkla "kalktı" da sayılamazlar.
export function todayCoverage({ total, listings, incoming, skipped = 0, today }) {
  const seenIds = new Set((incoming || []).map((l) => l.id));
  for (const l of listings || []) if (l.lastSeen === today) seenIds.add(l.id);
  const seen = seenIds.size + skipped;
  return {
    total: total ?? null,
    seen,
    seenIds,
    complete: total != null && seen >= total,
  };
}

// Sahibinden "Bina Yaşı" filtresinin URL kodu (a812). Kullanıcının gönderdiği
// bağlantılarla doğrulanan: 31 ve üzeri=43904, 26-30 arası=43903, 16-20
// arası=43901 (ardışık sıra tahminini doğruladı); kalan 6-25 aynı sıradan.
// Yanlış çıksa veri bozulmaz - yaş, yapıştırılan sayfadaki filtre yazısından
// okunur; bağlantı yalnızca kolaylık. 0-5 yaşların sırası belirsiz, filtresiz açılır.
export const SAHIBINDEN_AGE_CODES = {
  "31 ve üzeri": "43904",
  "26-30 arası": "43903",
  "21-25 arası": "43902",
  "16-20 arası": "43901",
  "11-15 arası": "43900",
  "6-10 arası": "43899",
};

export function normalizeSahibindenUrl(raw) {
  try {
    const u = new URL(String(raw || "").trim());
    if (!/(^|\.)sahibinden\.com$/.test(u.hostname)) return null;
    u.searchParams.delete("a812");
    u.searchParams.delete("pagingOffset");
    return u.toString();
  } catch {
    return null;
  }
}

export function sahibindenBandUrl(base, bandLabel) {
  const clean = normalizeSahibindenUrl(base);
  if (!clean) return null;
  const code = SAHIBINDEN_AGE_CODES[bandLabel];
  if (!code) return clean;
  const u = new URL(clean);
  u.searchParams.set("a812", code);
  return u.toString();
}

// Daire yaşı için yakın sayılan Sahibinden aralıkları (rapor şartı bunlardan).
export function nearBandsFor(age) {
  const a = age === "" || age == null ? null : Number(age);
  if (a == null || Number.isNaN(a)) return [];
  return AGE_BANDS.filter(
    (b) =>
      b.label !== "0 (Yapım Aşamasında)" &&
      a >= b.lo - NEAR_AGE_YEARS &&
      a <= b.hi + NEAR_AGE_YEARS,
  );
}

// Türkiye takvim günü. toISOString() UTC'dir - gece yarısından sonraki ilk
// saatlerde günü bir geri kaydırır (görev "dün" tarihli açılıyordu).
export const istanbulToday = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Istanbul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());

// Eksiksiz arama yeniden yapıştırılınca önceki kayıtta olup artık olmayan
// ilanlar: satılmış ya da geri çekilmiş. Son fiyatları ve yayın süreleri
// "piyasanın kabul ettiği fiyat"ın tek ilan-dışı izi - birikerek saklanır.
const REMOVED_KEEP = 300;
export function appendRemovedListings(prevRemoved, previous, incoming, today) {
  const seen = new Set((incoming || []).map((l) => l.id));
  const fresh = (previous || [])
    .filter((l) => !seen.has(l.id))
    .map((l) => ({
      id: l.id,
      m2: l.m2,
      rooms: l.rooms,
      age: l.age ?? null,
      ageBand: l.ageBand ?? null,
      lastPrice: l.price,
      firstPrice: l.firstPrice ?? l.price,
      firstSeen: l.firstSeen ?? null,
      removedOn: today,
    }));
  const known = new Set(fresh.map((l) => l.id));
  return [...(prevRemoved || []).filter((l) => !known.has(l.id)), ...fresh].slice(-REMOVED_KEEP);
}

// Bölge güncellenirken önceki ilanlarla karşılaştırma. "Kalkan" sayısı sadece
// arama eksiksizse (tek sayfa, filtresiz, toplam = okunan) hesaplanır - aksi
// halde sayfada olmamak kalktı demek değildir.
export function marketMoves(previous, incoming, { complete = false, today } = {}) {
  const prev = new Map((previous || []).map((l) => [l.id, l]));
  const inc = incoming || [];
  const drops = [];
  let newCount = 0;
  for (const l of inc) {
    const old = prev.get(l.id);
    if (!old) {
      newCount += 1;
      continue;
    }
    if (old.price && l.price && l.price < old.price * 0.995)
      drops.push({ id: l.id, from: old.price, to: l.price });
  }
  const seen = new Set(inc.map((l) => l.id));
  const removedRows = complete ? (previous || []).filter((l) => !seen.has(l.id)) : null;
  const removed = removedRows ? removedRows.length : null;
  const ref = today ? new Date(`${today}T00:00:00`) : new Date();
  const ages = inc
    .filter((l) => l.date)
    .map((l) => Math.max(0, Math.floor((ref - new Date(`${l.date}T00:00:00`)) / 86400000)))
    .sort((a, b) => a - b);
  return {
    date: today || null,
    comparedWith: previous?.length || 0,
    newCount,
    dropCount: drops.length,
    dropAvgPct: drops.length
      ? Math.round((drops.reduce((s, d) => s + (1 - d.to / d.from), 0) / drops.length) * 1000) / 10
      : null,
    removedCount: removed,
    medianDaysOnMarket: ages.length ? percentile(ages, 0.5) : null,
  };
}
