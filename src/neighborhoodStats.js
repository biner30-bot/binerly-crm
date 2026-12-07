// Mahalle piyasa analizi: tek bir daire değil, mahallenin kendisi. Veri,
// danışmanın (ve ofisteki diğer danışmanların) yapıştırdığı Sahibinden arama
// sonuçlarıdır; uydurulmuş ya da dışarıdan tahmin edilmiş veri kullanılmaz.
import {
  closedTransactions,
  indexFactor,
  mergeListings,
  normalizePlace,
  officeAskingDiscount,
  REGION_STALE_DAYS,
  regionAgeDays,
} from "./priceEstimate";
import { isLandType } from "./landValue.js";

// Aynı mahallenin ayrı kayıtları (farklı danışman ya da eski güncelleme)
// birleştirilirken en yeni kayıttan bu kadar gün eski olanlar alınmaz - o
// ilanların çoğu çoktan satılmış ya da fiyat değiştirmiş olabilir.
const MERGE_WINDOW_DAYS = REGION_STALE_DAYS;
// Alt grupta (oda tipi, yaş, alan) bundan az ilan varsa ortanca tek tük ilanla
// kayar - gösterilir ama "az veri" diye işaretlenir.
export const MIN_GROUP = 3;

function pct(sorted, p) {
  if (!sorted.length) return null;
  const idx = (sorted.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}
const median = (arr) =>
  pct(
    [...arr].sort((a, b) => a - b),
    0.5,
  );

const dayDiff = (from, to) =>
  Math.max(
    0,
    Math.floor(
      (new Date(`${String(to).slice(0, 10)}T00:00:00`) -
        new Date(`${String(from).slice(0, 10)}T00:00:00`)) /
        86400000,
    ),
  );

// Seçim listesi: kayıtlı bölgelerden mahalle + emlak tipi çiftleri.
export const neighborhoodKey = (r) =>
  [
    normalizePlace(r.city),
    normalizePlace(r.district),
    normalizePlace(r.neighborhood),
    String(r.propertyType || "Daire").toLocaleLowerCase("tr"),
  ].join("|");

// Mahalle Analizi'nin seçili mahallesi; Pano hatırlatmasından tıklanınca da
// doğru mahalle açılsın diye dışarıdan yazılabilir.
export const NEIGHBORHOOD_SELECTED_KEY = "binerly.neighborhood.selected";
export function preselectNeighborhood(region) {
  try {
    sessionStorage.setItem(NEIGHBORHOOD_SELECTED_KEY, neighborhoodKey(region));
  } catch {
    // sadece kolaylık
  }
}

export function neighborhoodOptions(regions) {
  const map = new Map();
  for (const r of regions || []) {
    // Mahalle analizi konut göstergeleri (kira getirisi, bina yaşı) üzerine kurulu.
    if (!r.neighborhood || isLandType(r.propertyType)) continue;
    const key = neighborhoodKey(r);
    const o = map.get(key) || {
      key,
      city: r.city,
      district: r.district,
      neighborhood: r.neighborhood,
      propertyType: r.propertyType || "Daire",
      sale: [],
      rent: [],
      latest: null,
    };
    (r.transactionType === "kiralik" ? o.rent : o.sale).push(r);
    if (!o.latest || String(r.asOf || "") > String(o.latest)) o.latest = r.asOf;
    map.set(key, o);
  }
  return [...map.values()].sort((a, b) =>
    String(a.neighborhood).localeCompare(String(b.neighborhood), "tr"),
  );
}

// İlçe raporu: ilçede kayıtlı en az 2 mahalle varsa ilçe geneli seçeneği.
// Veri yine mahalle mahalle tutulur (ilçe genelinde yapıştırılan arama zaten
// mahallelere ayrılarak kaydedilir). 30 günden eski mahalle müşteri raporuna
// girmez - tek mahalle raporundaki kuralın aynısı; rapordan düşülür ve listelenir.
const latestAsOf = (records) =>
  records.reduce((m, r) => (String(r.asOf || "") > m ? String(r.asOf || "") : m), "");
export function districtOptions(regions) {
  const parts = neighborhoodOptions(regions);
  const map = new Map();
  for (const p of parts) {
    if (!p.district) continue;
    const key = [
      "ilce",
      normalizePlace(p.city),
      normalizePlace(p.district),
      String(p.propertyType || "Daire").toLocaleLowerCase("tr"),
    ].join("|");
    const o = map.get(key) || {
      key,
      isDistrict: true,
      city: p.city,
      district: p.district,
      neighborhood: "",
      propertyType: p.propertyType,
      parts: [],
      latest: null,
    };
    o.parts.push(p);
    if (!o.latest || String(p.latest || "") > String(o.latest)) o.latest = p.latest;
    map.set(key, o);
  }
  return [...map.values()]
    .filter(
      (o) =>
        o.parts.filter((p) => p.sale.length).length >= 2 ||
        o.parts.filter((p) => p.rent.length).length >= 2,
    )
    .map((o) => {
      const fresh = (records) =>
        records.length && regionAgeDays({ asOf: latestAsOf(records) }) <= REGION_STALE_DAYS;
      const saleParts = o.parts.filter((p) => fresh(p.sale));
      return {
        ...o,
        saleParts,
        rentParts: o.parts.filter((p) => fresh(p.rent)),
        staleParts: o.parts
          .filter((p) => p.sale.length && !fresh(p.sale))
          .map((p) => ({ neighborhood: p.neighborhood, asOf: latestAsOf(p.sale) })),
        staleRentParts: o.parts
          .filter((p) => p.rent.length && !fresh(p.rent))
          .map((p) => ({ neighborhood: p.neighborhood, asOf: latestAsOf(p.rent) })),
        saleCount: o.parts.filter((p) => p.sale.length).length,
        rentCount: o.parts.filter((p) => p.rent.length).length,
        sale: saleParts.flatMap((p) => p.sale),
        rent: o.parts.filter((p) => fresh(p.rent)).flatMap((p) => p.rent),
      };
    })
    .sort((a, b) => String(a.district).localeCompare(String(b.district), "tr"));
}

// Mahalle mahalle birleştirip toplar - birleştirme penceresi her mahallenin
// kendi en yeni kaydına göre işler (yoksa ilçede en yeni mahalle diğerlerini
// pencere dışına iterdi).
function combineParts(groups) {
  const parts = groups.map((records) => combine(records)).filter((c) => c.latest);
  if (!parts.length) return { listings: [], latest: null, used: [], oldest: null };
  const byAsOf = [...parts].sort((a, b) =>
    String(a.latest.asOf || "").localeCompare(String(b.latest.asOf || "")),
  );
  return {
    listings: parts.flatMap((c) => c.listings),
    latest: byAsOf[byAsOf.length - 1].latest,
    oldest: byAsOf[0].latest,
    used: parts.flatMap((c) => c.used),
  };
}

// Aynı mahallenin kayıtlarını ilan numarasıyla birleştirir; yeni kayıttaki
// fiyat eskisini ezer (sıra eskiden yeniye).
function combine(records) {
  if (!records.length) return { listings: [], latest: null, used: [] };
  const sorted = [...records].sort((a, b) =>
    String(a.asOf || "").localeCompare(String(b.asOf || "")),
  );
  const latest = sorted[sorted.length - 1];
  const used = sorted.filter(
    (r) => r.source !== "elle" && dayDiff(r.asOf || latest.asOf, latest.asOf) <= MERGE_WINDOW_DAYS,
  );
  let listings = [];
  for (const r of used) listings = mergeListings(listings, r.listings || []);
  return { listings, latest, used };
}

// Tukey 1.5×IQR ile uç m² fiyatları atılır (yanlış girilmiş m², lüks tek ilan).
function clean(listings) {
  const valid = listings
    .filter((l) => l.m2 >= 20 && l.price > 0 && !l.bargain)
    .map((l) => ({ ...l, unit: l.price / l.m2 }));
  const units = valid.map((l) => l.unit).sort((a, b) => a - b);
  if (units.length < 5) return { kept: valid, outliers: 0 };
  const q1 = pct(units, 0.25);
  const q3 = pct(units, 0.75);
  const iqr = q3 - q1;
  const kept = valid.filter((l) => l.unit >= q1 - 1.5 * iqr && l.unit <= q3 + 1.5 * iqr);
  return { kept, outliers: valid.length - kept.length };
}

function groupStats(rows) {
  const units = rows.map((l) => l.unit).sort((a, b) => a - b);
  const prices = rows.map((l) => l.price).sort((a, b) => a - b);
  const range = rows.length >= 4;
  return {
    count: rows.length,
    unit: pct(units, 0.5),
    price: median(prices),
    priceLo: range ? pct(prices, 0.25) : null,
    priceHi: range ? pct(prices, 0.75) : null,
    m2: median(rows.map((l) => l.m2)),
    thin: rows.length < MIN_GROUP,
  };
}

const nfInt = (n) => new Intl.NumberFormat("tr-TR").format(Math.round(n));
// Danışman m² ile çarpmakla uğraşmasın diye toplam fiyat kısa yazılır.
export function moneyShort(n, rent = false) {
  if (rent) return nfInt(Math.round(n / 500) * 500);
  if (n >= 1e6) return `${String(Math.round(n / 1e5) / 10).replace(".", ",")} milyon`;
  return `${nfInt(Math.round(n / 1e4) * 10)} bin`;
}
export function priceRange(lo, hi, rent = false) {
  const a = moneyShort(lo, rent);
  const b = moneyShort(hi, rent);
  // "4,6 milyon - 6,5 milyon" yerine "4,6 - 6,5 milyon"
  const unitWord = !rent && / milyon$/.test(a) && / milyon$/.test(b);
  return `${unitWord ? a.replace(/ milyon$/, "") : a} - ${b} TL${rent ? "/ay" : ""}`;
}

// Büyük evin m² fiyatı düşer: genel ortancayla çarpmak büyük evi pahalı,
// küçüğü ucuz gösterir. Bu yüzden benzer büyüklükteki (-%20/+%25) ilanlara
// bakılır; yeterli yoksa en yakın büyüklükteki 10 ilana (genel ortanca 400 m²
// evi şişirir) bakılır ve bu belirtilir.
export function estimateForSize(a, m2) {
  const pts = a?.sizePoints || [];
  const size = Number(m2);
  if (!(size >= 20) || pts.length < MIN_GROUP) return null;
  let near = pts.filter((p) => p.m2 >= size * 0.8 && p.m2 <= size * 1.25);
  const similar = near.length >= 5;
  if (!similar) {
    const gap = (p) => Math.abs(Math.log(p.m2 / size));
    near = [...pts].sort((x, y) => gap(x) - gap(y)).slice(0, 10);
  }
  const units = near.map((p) => p.unit).sort((x, y) => x - y);
  const m2s = near.map((p) => p.m2);
  const mid = pct(units, 0.5) * size;
  return {
    m2: size,
    count: near.length,
    similar,
    nearFrom: Math.min(...m2s),
    nearTo: Math.max(...m2s),
    lo: pct(units, 0.25) * size,
    mid,
    hi: pct(units, 0.75) * size,
    sale: a.saleUnit && a.medianUnit ? mid * (a.saleUnit / a.medianUnit) : null,
  };
}

// Bölgede en sık görülen büyüklükler (ilanların m² dağılımından), müşteri
// kendi evini en yakın satırda bulsun.
function sizeTable(a, kept) {
  if (kept.length < 8) return [];
  const m2s = kept.map((l) => l.m2).sort((x, y) => x - y);
  const sizes = [];
  for (const p of [0.1, 0.35, 0.65, 0.9]) {
    const s = Math.round(pct(m2s, p) / 10) * 10;
    if (!sizes.length || s - sizes[sizes.length - 1] >= 15) sizes.push(s);
  }
  const rows = sizes.map((s) => estimateForSize(a, s)).filter((r) => r?.similar);
  return rows.length >= 2 ? rows : [];
}

function roomsKey(r) {
  const s = String(r || "").trim();
  if (!s) return null;
  if (/stüdyo|1\+0/i.test(s)) return "1+0";
  const m = s.match(/(\d+)\s*\+\s*(\d+)/);
  if (!m) return s;
  // 5+1 ve üstü tek grup: o daireler azdır, ayrı ayrı ortanca anlamsız kalır.
  return Number(m[1]) >= 5 ? "5+ oda" : `${m[1]}+${m[2]}`;
}
const roomsOrder = (k) => {
  const m = String(k).match(/^(\d+)/);
  return m ? Number(m[1]) * 10 + (Number(String(k).split("+")[1]) || 0) : 999;
};

const AGE_GROUPS = [
  { label: "0-5", test: (a) => a <= 5 },
  { label: "6-10", test: (a) => a >= 6 && a <= 10 },
  { label: "11-15", test: (a) => a >= 11 && a <= 15 },
  { label: "16-20", test: (a) => a >= 16 && a <= 20 },
  { label: "21-30", test: (a) => a >= 21 && a <= 30 },
  { label: "31+", test: (a) => a >= 31 },
];
const AREA_GROUPS = [
  { label: "90 m² altı", test: (m) => m < 90 },
  { label: "90-119 m²", test: (m) => m >= 90 && m < 120 },
  { label: "120-159 m²", test: (m) => m >= 120 && m < 160 },
  { label: "160 m² ve üzeri", test: (m) => m >= 160 },
];

function histogram(units, bins = 8) {
  if (units.length < 4) return [];
  const lo = units[0];
  const hi = units[units.length - 1];
  if (hi <= lo) return [];
  const w = (hi - lo) / bins;
  const out = Array.from({ length: bins }, (_, i) => ({
    from: lo + i * w,
    to: lo + (i + 1) * w,
    count: 0,
  }));
  for (const u of units) out[Math.min(bins - 1, Math.floor((u - lo) / w))].count += 1;
  return out;
}

// İki ilan güncellemesinin karşılaştırmasından piyasa yönü (rapordaki kuralın aynısı).
export function marketDirection(mv) {
  if (!mv || !(mv.comparedWith > 0)) return null;
  const dropShare = (mv.dropCount || 0) / mv.comparedWith;
  const removed = mv.removedCount;
  if (dropShare >= 0.15 || (removed != null && mv.newCount >= 3 && mv.newCount > removed * 1.5))
    return {
      label: "Alıcı lehine",
      tone: "warning",
      why: "stok artıyor veya fiyat düşüren ilan çok - alıcının pazarlık gücü yüksek",
    };
  if (removed != null && removed > mv.newCount && dropShare < 0.05)
    return {
      label: "Satıcı lehine",
      tone: "success",
      why: "yayından kalkan ilan yeni gelenden fazla, fiyat düşüren az",
    };
  return {
    label: "Dengeli",
    tone: "info",
    why: "yeni gelen ve yayından kalkan ilanlar birbirine yakın",
  };
}

export function analyzeNeighborhood({
  option,
  mode = "satilik",
  properties = [],
  marketIndex = [],
  factors = {},
  offers = [],
  prospects = [],
}) {
  const isDistrict = !!option.isDistrict;
  // Kiralık raporda roller yer değiştirir: ana veri kiralık ilanlar, satılık
  // ilanlar sadece getiri için. Pazarlık payı ve TCMB konut fiyat endeksi
  // satış fiyatına ait olduğundan kirada uygulanmaz.
  const isRent = mode === "kiralik";
  const tx = isRent ? "kiralik" : "satilik";
  const pick = (p, primary) => (primary === isRent ? p.rent : p.sale);
  const primParts = isDistrict ? (isRent ? option.rentParts : option.saleParts) : [];
  const secParts = isDistrict ? (isRent ? option.saleParts : option.rentParts) : [];
  const primRecords = isRent ? option.rent : option.sale;
  const secRecords = isRent ? option.sale : option.rent;
  const prim = isDistrict
    ? combineParts(primParts.map((p) => pick(p, true)))
    : combine(primRecords);
  const sec = isDistrict ? combineParts(secParts.map((p) => pick(p, false))) : combine(secRecords);
  const { kept, outliers } = clean(prim.listings);
  const units = kept.map((l) => l.unit).sort((a, b) => a - b);
  // İlçede tarih en eski dahil mahallenin verisi - rapordaki tarih abartılmasın.
  const asOf = (isDistrict ? prim.oldest?.asOf : prim.latest?.asOf) || sec.latest?.asOf || null;
  const manual = !kept.length && prim.latest?.source === "elle" ? prim.latest : null;

  const idx = isRent
    ? { factor: 1, series: null }
    : indexFactor(marketIndex || [], option.city, asOf);
  const medianUnit = units.length ? pct(units, 0.5) : manual ? manual.medianM2 : null;

  // Pazarlık payı: ofisin en az 3 gerçek satışı varsa onunki, yoksa ayardaki.
  const office = officeAskingDiscount(properties, "satilik", offers);
  const discount =
    office.percent != null
      ? { percent: office.percent, source: "office", count: office.count }
      : { percent: Number(factors.askingDiscountPercent ?? 8), source: "setting" };
  const afterDiscount = (u) => (u ? u * (1 - discount.percent / 100) : null);
  const saleUnit = isRent ? null : afterDiscount(medianUnit);

  const ref = asOf || new Date().toISOString().slice(0, 10);
  // Farklı mahallelerin geçmişi tek seride anlamsız (gün gün hangi mahalle
  // yapıştırıldıysa ortanca ona kayar) - ilçede geçmiş/trend gösterilmez.
  const history = isDistrict ? [] : mergeHistory(primRecords);
  const trackedSince = history.length ? history[0].asOf : null;
  const trackedDays = trackedSince ? dayDiff(trackedSince, ref) : 0;
  // Sahibinden tarihi ilan yenilenince değişir; gerçek yayın süresi ancak takip
  // başladıktan sonra ilk görülme gününden ölçülebilir. Takip 14 günden kısaysa
  // sadece ilan tarihi gösterilir ve öyle olduğu açıkça yazılır.
  const tracked = trackedDays >= 14;
  const days = kept
    .map((l) => {
      const start = tracked ? [l.firstSeen, l.date].filter(Boolean).sort()[0] : l.date;
      return start ? dayDiff(start, ref) : null;
    })
    .filter((d) => d != null);

  const byRooms = [...new Set(kept.map((l) => roomsKey(l.rooms)).filter(Boolean))]
    .sort((a, b) => roomsOrder(a) - roomsOrder(b))
    .map((k) => ({ label: k, ...groupStats(kept.filter((l) => roomsKey(l.rooms) === k)) }));

  // Yaş grubu oda dağılımına göre düzeltilir: 1+1 ağırlıklı bir yaş grubu, m²
  // fiyatı yüksek olduğu için "yaşlı bina daha pahalı" gibi görünüyordu (gerçek
  // rapor geri bildirimi). Her ilan kendi oda tipinin ortancasına oranlanır, grup
  // değeri = mahalle ortancası × bu oranların ortancası.
  const roomMedian = new Map(byRooms.filter((g) => !g.thin).map((g) => [g.label, g.unit]));
  const aged = kept.filter((l) => l.age != null);
  const byAge = AGE_GROUPS.map((g) => {
    const rows = aged.filter((l) => g.test(l.age));
    if (!rows.length) return null;
    const ratios = rows
      .map((l) => {
        const base = roomMedian.get(roomsKey(l.rooms));
        return base ? l.unit / base : null;
      })
      .filter((r) => r != null);
    const stats = groupStats(rows);
    return {
      label: g.label,
      ...stats,
      rawUnit: stats.unit,
      unit: ratios.length >= Math.ceil(rows.length / 2) ? medianUnit * median(ratios) : stats.unit,
      mixAdjusted: ratios.length >= Math.ceil(rows.length / 2),
    };
  }).filter(Boolean);

  const byArea = AREA_GROUPS.map((g) => {
    const rows = kept.filter((l) => g.test(l.m2));
    return rows.length ? { label: g.label, ...groupStats(rows) } : null;
  }).filter(Boolean);

  // İkincil veri: satılık raporda kira, kiralık raporda satış. Getiri her iki
  // raporda aynı formül: yıllık kira / pazarlık sonrası satış m² fiyatı.
  const secClean = clean(sec.listings).kept;
  const secUnits = secClean.map((l) => l.unit).sort((a, b) => a - b);
  const secUnit = secUnits.length >= MIN_GROUP ? pct(secUnits, 0.5) : null;
  const yieldOf = (rentU, saleListU) => {
    const s = afterDiscount(saleListU);
    return rentU && s ? { yieldPct: ((rentU * 12) / s) * 100, paybackYears: s / (rentU * 12) } : {};
  };
  const rentInfo =
    !isRent && secUnit
      ? {
          count: secClean.length,
          unit: secUnit,
          monthly: median(secClean.map((l) => l.price)),
          asOf: sec.latest?.asOf,
          ...yieldOf(secUnit, medianUnit),
          byRooms: [...new Set(secClean.map((l) => roomsKey(l.rooms)).filter(Boolean))]
            .sort((a, b) => roomsOrder(a) - roomsOrder(b))
            .map((k) => ({
              label: k,
              ...groupStats(secClean.filter((l) => roomsKey(l.rooms) === k)),
            })),
        }
      : null;
  const saleInfo =
    isRent && secUnit
      ? {
          count: secClean.length,
          unit: secUnit,
          saleUnit: afterDiscount(secUnit),
          asOf: sec.latest?.asOf,
          ...yieldOf(medianUnit, secUnit),
        }
      : null;

  // Kirada gerçekleşen kira bugüne taşınmaz (KFE konut fiyat endeksidir).
  const closedIdx = isRent ? [] : marketIndex;
  const closedFor = (nb) =>
    closedTransactions(
      properties,
      { neighborhood: nb, propertyType: option.propertyType },
      tx,
      closedIdx,
    );
  const closed = isDistrict
    ? (() => {
        const items = primParts.flatMap((p) => closedFor(p.neighborhood).items);
        const u = items.map((r) => r.unitToday).sort((a, b) => a - b);
        return { count: items.length, items, medianUnitToday: u.length ? pct(u, 0.5) : null };
      })()
    : closedFor(option.neighborhood);

  // Portföydeki aktif ilanlar mahalle ortancasına göre nerede.
  const n = normalizePlace(option.neighborhood);
  const dn = normalizePlace(option.district);
  const type = String(option.propertyType || "Daire").toLocaleLowerCase("tr");
  const portfolio = medianUnit
    ? properties
        .filter(
          (p) =>
            p.transactionType === tx &&
            ["aktif", "opsiyonlu"].includes(p.status) &&
            (isDistrict
              ? normalizePlace(p.district) === dn
              : normalizePlace(p.neighborhood) === n) &&
            String(p.propertyType || "Daire").toLocaleLowerCase("tr") === type &&
            Number(p.price) > 0 &&
            Number(p.grossM2) > 0,
        )
        .map((p) => {
          const unit = Number(p.price) / Number(p.grossM2);
          return { property: p, unit, diffPct: (unit / medianUnit - 1) * 100 };
        })
    : [];

  const mv = isDistrict ? null : prim.latest?.marketMoves || null;
  const age = isDistrict
    ? prim.oldest
      ? regionAgeDays(prim.oldest)
      : null
    : prim.latest
      ? regionAgeDays(prim.latest)
      : null;

  // İlçe raporunun asıl katkısı: mahalleler yan yana.
  const byNeighborhood = isDistrict
    ? primParts
        .map((p) => {
          const c = combine(pick(p, true));
          const rows = clean(c.listings).kept;
          if (!rows.length) return null;
          const stats = groupStats(rows);
          const sp = secParts.find((x) => x.key === p.key);
          const secRows = sp ? clean(combine(pick(sp, false)).listings).kept : [];
          const secU = secRows.length >= MIN_GROUP ? median(secRows.map((l) => l.unit)) : null;
          const y = isRent ? yieldOf(stats.unit, secU) : yieldOf(secU, stats.unit);
          return {
            label: p.neighborhood,
            ...stats,
            asOf: c.latest?.asOf || null,
            yieldPct: y.yieldPct ?? null,
          };
        })
        .filter(Boolean)
        .sort((x, y) => y.unit - x.unit)
    : [];
  const staleParts = (isRent ? option.staleRentParts : option.staleParts) || [];

  // Güven: ilan sayısı, verinin tazeliği, yaşı bilinen ilan oranı, gerçek işlem.
  const reasons = [];
  const tips = [];
  let score = 0;
  if (isDistrict) {
    reasons.push(`${byNeighborhood.length} mahalle`);
    if (staleParts.length)
      tips.push(
        `${staleParts.map((p) => p.neighborhood).join(", ")}: verisi ${REGION_STALE_DAYS} günden eski, rapora alınmadı - bu mahalleleri güncelleyin.`,
      );
    if (byNeighborhood.some((g) => g.thin))
      tips.push(
        `${byNeighborhood.filter((g) => g.thin).length} mahallede ${MIN_GROUP}'ten az ilan var - ilçe genelinde (mahalle seçmeden) tüm sayfaları yapıştırın.`,
      );
  }
  if (kept.length >= 30) {
    score += 2;
    reasons.push(`${kept.length} ilan`);
  } else if (kept.length >= 15) {
    score += 1;
    reasons.push(`${kept.length} ilan (30 ve üzeri daha doğru)`);
    tips.push("Arama sonucunun diğer sayfalarını da yapıştırın - 30 ve üzeri ilan hedefleyin.");
  } else {
    reasons.push(`sadece ${kept.length} ilan`);
    tips.push(
      "İlan az: aramanın tüm sayfalarını yapıştırın; mahalle küçükse komşu mahalleyle karşılaştırarak yorumlayın.",
    );
  }
  if (age != null && age <= REGION_STALE_DAYS) {
    score += 1;
    reasons.push(age === 0 ? "bugünkü veri" : `${age} günlük veri`);
  } else if (age != null) {
    reasons.push(`${age} gün önceki veri`);
    tips.push("Veri 30 günden eski - Sahibinden'deki aynı aramayı yeniden yapıştırın.");
  }
  if (kept.length && aged.length / kept.length >= 0.5) {
    score += 1;
    reasons.push("bina yaşı bilinen ilan çoğunlukta");
  } else if (kept.length) {
    tips.push(
      `Bina yaşına göre ${isRent ? "kira" : "fiyat"} için aramayı Bina Yaşı filtresiyle (aralık aralık) yapıştırın.`,
    );
  }
  if (closed.count >= 3) {
    score += 1;
    reasons.push(`ofisin ${closed.count} gerçek ${isRent ? "kiralaması" : "satışı"}`);
  } else {
    tips.push(
      isRent
        ? 'Portföy "Kiralandı" olunca gerçekleşen kirayı girin - ilandaki kira ile anlaşılan kira arasındaki fark ölçülür.'
        : 'Portföy "Satıldı" olunca gerçekleşen fiyatı girin - ilan fiyatı ile gerçek satış arasındaki fark ölçülür.',
    );
  }
  if (!isDistrict && history.length < 2)
    tips.push(
      `Aynı aramayı 1-2 haftada bir yeniden yapıştırın - mahallenin ${isRent ? "kira" : "fiyat"} geçmişi ve ilanların gerçek yayın süresi birikir.`,
    );
  const place = isDistrict ? "ilçenin" : "mahallenin";
  if (!isRent && !rentInfo)
    tips.push(`Kira getirisi için aynı ${place} kiralık aramasını da yapıştırın.`);
  if (isRent && !saleInfo)
    tips.push(`Getiri ve geri dönüş süresi için aynı ${place} satılık aramasını da yapıştırın.`);
  const confidence =
    score >= 4
      ? { level: "Yüksek", tone: "success" }
      : score >= 2
        ? { level: "Orta", tone: "warning" }
        : { level: "Düşük", tone: "danger" };

  const sizePoints = kept.map((l) => ({ m2: l.m2, unit: l.unit }));
  const bySize = sizeTable({ sizePoints, saleUnit, medianUnit }, kept);

  return {
    option,
    mode,
    isRent,
    asOf,
    sizePoints,
    bySize,
    ageDays: age,
    manual,
    count: kept.length,
    outliers,
    sources: prim.used.length,
    medianUnit,
    q1: units.length ? pct(units, 0.25) : null,
    q3: units.length ? pct(units, 0.75) : null,
    p10: units.length >= 10 ? pct(units, 0.1) : null,
    p90: units.length >= 10 ? pct(units, 0.9) : null,
    medianM2: kept.length ? median(kept.map((l) => l.m2)) : null,
    medianPrice: kept.length ? median(kept.map((l) => l.price)) : null,
    index: idx,
    todayUnit: medianUnit && idx.factor && idx.factor !== 1 ? medianUnit * idx.factor : null,
    discount,
    saleUnit,
    histogram: histogram(units),
    byRooms,
    byAge,
    agedCount: aged.length,
    byArea,
    days: days.length
      ? {
          median: median(days),
          tracked,
          trackedSince,
          trackedDays,
          // "90 günü geçen" ancak 90 gündür takip ediliyorsa anlamlı.
          over90: tracked && trackedDays >= 90 ? days.filter((d) => d >= 90).length : null,
          total: days.length,
        }
      : null,
    trend: isDistrict ? null : trendOf(history, isRent ? [] : option.rent),
    isDistrict,
    byNeighborhood,
    staleParts,
    moves: mv && mv.comparedWith > 0 ? mv : null,
    signals: marketClearingSignals(
      [
        ...primRecords,
        // Portföy Adayları sadece satılık ilan sinyali taşır.
        ...(isRent
          ? []
          : isDistrict
            ? primParts.map((p) => prospectSignalRecord(prospects, p, asOf))
            : [prospectSignalRecord(prospects, option, asOf)]),
      ],
      asOf,
    ),
    direction: marketDirection(mv),
    rent: rentInfo,
    sale: saleInfo,
    closed,
    portfolio,
    confidence: { ...confidence, reasons, tips },
  };
}

// ---- Mahalle geçmişi ----
// Her bölge güncellemesinde saklanan özet. Oda tipine göre ortanca da tutulur:
// mahalle ortancası 1+1 oranı değişince kayabilir, oda bazında trend daha sağlam.
export function historySnapshot(region) {
  const { kept } = clean(region.listings || []);
  const rooms = {};
  for (const k of new Set(kept.map((l) => roomsKey(l.rooms)).filter(Boolean))) {
    const rows = kept.filter((l) => roomsKey(l.rooms) === k);
    if (rows.length >= MIN_GROUP) rooms[k] = Math.round(median(rows.map((l) => l.unit)));
  }
  return {
    asOf: region.asOf,
    medianM2: region.medianM2 ?? null,
    q1M2: region.q1M2 ?? null,
    q3M2: region.q3M2 ?? null,
    listingCount: region.listingCount ?? 0,
    ...(Object.keys(rooms).length ? { rooms } : {}),
  };
}

// Portföyde ilanı olmayan ama danışmanın takip ettiği mahalleler (en az iki
// ayrı gün güncellenmiş) için Pano hatırlatması: 30. günde müşteri raporu
// kilitlenmeden 5 gün önce uyarır - danışman engeli müşterinin yanında
// öğrenmesin. 90 günü geçen mahalle bırakılmış sayılır, hatırlatılmaz.
const TRACK_WARN_DAYS = REGION_STALE_DAYS - 5;
const TRACK_GIVE_UP_DAYS = 90;
export function trackedNeighborhoodAlerts(regions, { userId, skipIds = [] } = {}) {
  const skip = new Set(skipIds);
  return (regions || [])
    .filter((r) => (!userId || r.userId === userId) && !skip.has(r.id))
    .filter((r) => (r.history || []).length >= 2)
    .map((r) => ({ region: r, days: regionAgeDays(r) }))
    .filter(({ days }) => days >= TRACK_WARN_DAYS && days <= TRACK_GIVE_UP_DAYS)
    .map((a) => ({
      ...a,
      locked: a.days > REGION_STALE_DAYS,
      daysLeft: REGION_STALE_DAYS - a.days,
    }))
    .sort((a, b) => b.days - a.days);
}

// Aynı gün ikinci kez yapıştırılırsa (2. sayfa vb.) o günün noktası güncellenir.
const HISTORY_MAX = 120;
export function appendHistory(prev, region) {
  if (!region?.asOf || !region.medianM2) return prev || [];
  const snap = historySnapshot(region);
  const rest = (prev || []).filter((h) => h.asOf !== snap.asOf);
  return [...rest, snap]
    .sort((a, b) => String(a.asOf).localeCompare(String(b.asOf)))
    .slice(-HISTORY_MAX);
}

// İlanın Binerly'de ilk görüldüğü gün. Sahibinden'deki tarih ilan yenilenince
// değişir ("8 gündür yayında" diye her ilan taze görünüyordu) - gerçek yayın
// süresi ilk görülme gününden sayılır. Ofisteki tüm kayıtlarda aynı ilan no aranır.
export function stampFirstSeen(listings, regions, today) {
  // İlk görülme günü ve o günkü fiyat (firstPrice): fiyat düşüren ilanların ne
  // kadar indiği buradan ölçülür - piyasanın kabul ettiği fiyata dair sinyal.
  const known = new Map();
  for (const r of regions || [])
    for (const l of r.listings || []) {
      if (!l.firstSeen) continue;
      const cur = known.get(l.id);
      if (!cur || l.firstSeen < cur.firstSeen)
        known.set(l.id, { firstSeen: l.firstSeen, firstPrice: l.firstPrice ?? l.price });
    }
  return listings.map((l) => {
    const k = known.get(l.id);
    const seen = [l.firstSeen, k?.firstSeen].filter(Boolean).sort()[0];
    const isOld = seen && seen < today;
    return {
      ...l,
      firstSeen: isOld ? seen : today,
      firstPrice: isOld ? (k?.firstPrice ?? l.firstPrice ?? l.price) : (l.firstPrice ?? l.price),
    };
  });
}

// Ofisteki aynı mahalle kayıtlarının geçmişleri tek seride: aynı gün birden
// fazla kayıt varsa daha çok ilana dayanan alınır.
export function mergeHistory(records) {
  const byDate = new Map();
  for (const r of records || [])
    for (const h of r.history || []) {
      if (!h?.asOf || !h.medianM2) continue;
      const d = String(h.asOf).slice(0, 10);
      const cur = byDate.get(d);
      if (!cur || (h.listingCount || 0) > (cur.listingCount || 0)) byDate.set(d, { ...h, asOf: d });
    }
  return [...byDate.values()].sort((a, b) => a.asOf.localeCompare(b.asOf));
}

const pctChange = (from, to) => (from && to ? (to / from - 1) * 100 : null);

function trendOf(history, rentRecords) {
  const rentHistory = mergeHistory(rentRecords);
  if (history.length < 2) return { points: history, rentPoints: rentHistory, enough: false };
  const first = history[0];
  const last = history[history.length - 1];
  const span = dayDiff(first.asOf, last.asOf);
  // Son noktadan ~N gün önceki en yakın nokta; aralık N'nin yarısından kısaysa yok.
  const back = (n) => {
    const target = new Date(`${last.asOf}T00:00:00`).getTime() - n * 86400000;
    const cand = history
      .slice(0, -1)
      .map((h) => ({ h, gap: Math.abs(new Date(`${h.asOf}T00:00:00`).getTime() - target) }))
      .sort((a, b) => a.gap - b.gap)[0];
    // Takip başlangıcına denk gelen dönem "başından beri" ile aynı - tekrar yazılmaz.
    if (!cand || dayDiff(cand.h.asOf, last.asOf) < n * 0.75 || cand.h.asOf === first.asOf)
      return null;
    return { from: cand.h.asOf, pct: pctChange(cand.h.medianM2, last.medianM2) };
  };
  const rooms = Object.keys(last.rooms || {})
    .map((k) => {
      const base = history.find((h) => h.rooms?.[k] && h.asOf !== last.asOf);
      return base
        ? { label: k, from: base.asOf, pct: pctChange(base.rooms[k], last.rooms[k]) }
        : null;
    })
    .filter(Boolean);
  return {
    points: history,
    rentPoints: rentHistory,
    enough: span >= 7,
    span,
    total: { from: first.asOf, pct: pctChange(first.medianM2, last.medianM2) },
    m3: back(90),
    m6: back(180),
    m12: back(365),
    stock: { from: first.listingCount, to: last.listingCount },
    rooms,
  };
}

// ---- Satılabilir fiyat sinyalleri ----
// İlan fiyatı satıcının beklentisi; piyasanın kabul ettiği fiyata dair ilan
// verisindeki iki iz: (1) fiyat kıran ilanlar ne kadar indi, (2) yayından
// kalkan (satılan/geri çekilen) ilanlar kalkmadan önce hangi fiyattaydı ve
// aktif ilanlardan ne kadar ucuzdu. Kalkanlar arasında geri çekilenler de
// olduğu için kesin satış değil - yeterli sayı birikince yorumlanır.
const SIGNAL_MIN = 5;
const SIGNAL_LOOKBACK_DAYS = 180;

// Portföy Adayları (aracısız ilanlar) da aynı izi taşır: ilk görülen fiyat,
// güncel fiyat ve "yayından kalktı" durumu. Bölge kaydına benzer bir kayda
// çevrilir; ilan no ortak olduğu için bölge ilanlarıyla çift sayılmaz.
// "Yetki alındı" kalkış sayılmaz - ev satılmadı, ofise geçti.
const PROSPECT_ACTIVE_DAYS = 45;
export function prospectSignalRecord(prospects, place, refDate) {
  const ref = refDate || new Date().toISOString().slice(0, 10);
  const nb = normalizePlace(place?.neighborhood);
  const dist = normalizePlace(place?.district);
  const type = String(place?.propertyType || "Daire").toLocaleLowerCase("tr");
  const mine = (prospects || []).filter(
    (p) =>
      p.transactionType === "satilik" &&
      p.listingNo &&
      p.m2 >= 20 &&
      p.price > 0 &&
      normalizePlace(p.neighborhood) === nb &&
      (!dist || !p.district || normalizePlace(p.district) === dist) &&
      String(p.propertyType || "Daire").toLocaleLowerCase("tr") === type,
  );
  const listings = mine
    .filter(
      (p) =>
        !["yayindan_kalkti", "yetki_alindi"].includes(p.status) &&
        p.lastSeen &&
        dayDiff(p.lastSeen, ref) <= PROSPECT_ACTIVE_DAYS,
    )
    .map((p) => ({ id: p.listingNo, m2: p.m2, price: p.price, firstPrice: p.firstPrice }));
  const removedListings = mine
    .filter((p) => p.status === "yayindan_kalkti" && p.lastSeen)
    .map((p) => ({
      id: p.listingNo,
      m2: p.m2,
      lastPrice: p.price,
      firstPrice: p.firstPrice ?? p.price,
      firstSeen: p.firstSeen ?? null,
      removedOn: p.lastSeen,
    }));
  return { listings, removedListings };
}
export function marketClearingSignals(records, refDate) {
  const ref = refDate || new Date().toISOString().slice(0, 10);
  const active = new Map();
  const removed = new Map();
  for (const r of records || []) {
    for (const l of r.listings || []) if (l.m2 >= 20 && l.price > 0) active.set(l.id, l);
    for (const l of r.removedListings || [])
      if (l.m2 >= 20 && l.lastPrice > 0 && dayDiff(l.removedOn, ref) <= SIGNAL_LOOKBACK_DAYS)
        removed.set(l.id, l);
  }
  for (const id of active.keys()) removed.delete(id);
  const act = [...active.values()];
  const cuts = act
    .filter((l) => l.firstPrice && l.firstPrice > l.price * 1.005)
    .map((l) => (1 - l.price / l.firstPrice) * 100);
  const rem = [...removed.values()];
  const remUnits = rem.map((l) => l.lastPrice / l.m2);
  const actUnits = act.map((l) => l.price / l.m2);
  const remDays = rem
    .filter((l) => l.firstSeen && l.removedOn)
    .map((l) => dayDiff(l.firstSeen, l.removedOn));
  const remCut = rem
    .filter((l) => l.firstPrice > l.lastPrice * 1.005)
    .map((l) => (1 - l.lastPrice / l.firstPrice) * 100);
  return {
    activeCount: act.length,
    cutCount: cuts.length,
    cutShare: act.length ? cuts.length / act.length : 0,
    cutMedianPct: cuts.length ? median(cuts) : null,
    removedCount: rem.length,
    removedMedianUnit: remUnits.length ? median(remUnits) : null,
    removedVsActivePct:
      remUnits.length >= SIGNAL_MIN && actUnits.length
        ? (median(remUnits) / median(actUnits) - 1) * 100
        : null,
    removedMedianDays: remDays.length ? median(remDays) : null,
    removedCutCount: remCut.length,
    removedCutMedianPct: remCut.length ? median(remCut) : null,
    enough: cuts.length >= SIGNAL_MIN || rem.length >= SIGNAL_MIN,
  };
}
