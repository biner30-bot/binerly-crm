// Piyasa fiyat tahmini raporu - yazdırma penceresinde A4 sayfalar halinde açılır,
// kullanıcı "PDF olarak kaydet" ile PDF alır (ek kütüphane yok, metin seçilebilir
// kalır). Kullanıcı Endeksa raporundaki bilgi zenginliğini istedi; düzen ve metin
// bize ait, yalnızca elimizde gerçekten olan veriler gösterilir (demografi/seçim
// gibi verimiz olmayan bölümler uydurulmaz).
import { formatTL } from "./shared";
import { isValidLocation, mapsUrl, streetViewUrl } from "./geo";
import { ageStats, kfeSeriesForCity } from "./priceEstimate";
import { officeNameWithoutAgent } from "./realEstate";
import { LAND_PLAN_SHORT, PLAN_OPTIONS, zoningClass } from "./landValue.js";

const esc = (s) =>
  String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
const nf = (n) => new Intl.NumberFormat("tr-TR").format(Math.round(n));
const unit = (n) => `${nf(n)} TL/m²`;
const monthLabel = (period) =>
  new Date(`${String(period).slice(0, 7)}-01T00:00:00`).toLocaleDateString("tr-TR", {
    month: "long",
    year: "numeric",
  });
const fmtDate = (d) =>
  d ? new Date(`${String(d).slice(0, 10)}T00:00:00`).toLocaleDateString("tr-TR") : "";
const MONTHS = ["Oca", "Şub", "Mar", "Nis", "May", "Haz", "Tem", "Ağu", "Eyl", "Eki", "Kas", "Ara"];

export function kfeChart(marketIndex, city) {
  const series = kfeSeriesForCity(city);
  const pts = (marketIndex || [])
    .filter((p) => p.series === series)
    .sort((a, b) => a.period.localeCompare(b.period))
    .slice(-24);
  if (pts.length < 6) return null;
  const W = 640;
  const H = 170;
  const pad = { l: 44, r: 10, t: 10, b: 26 };
  const vals = pts.map((p) => p.value);
  const min = Math.min(...vals) * 0.97;
  const max = Math.max(...vals) * 1.02;
  const x = (i) => pad.l + (i * (W - pad.l - pad.r)) / (pts.length - 1);
  const y = (v) => pad.t + ((max - v) * (H - pad.t - pad.b)) / (max - min);
  const line = pts.map((p, i) => `${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join(" ");
  const area = `${pad.l},${H - pad.b} ${line} ${x(pts.length - 1).toFixed(1)},${H - pad.b}`;
  const grid = [0, 0.5, 1]
    .map((f) => {
      const v = min + (max - min) * f;
      return `<line x1="${pad.l}" x2="${W - pad.r}" y1="${y(v)}" y2="${y(v)}" stroke="#e5e7eb"/><text x="${pad.l - 6}" y="${y(v) + 4}" font-size="10" text-anchor="end" fill="#6b7280">${Math.round(v)}</text>`;
    })
    .join("");
  const labels = pts
    .map((p, i) => {
      if (i % 4 !== 0 && i !== pts.length - 1) return "";
      const [yy, mm] = p.period.split("-");
      return `<text x="${x(i)}" y="${H - 8}" font-size="10" text-anchor="${i === pts.length - 1 ? "end" : i === 0 ? "start" : "middle"}" fill="#6b7280">${MONTHS[Number(mm) - 1]} ${yy.slice(2)}</text>`;
    })
    .join("");
  const last = pts[pts.length - 1];
  const change = (months) => {
    const base = pts[pts.length - 1 - months];
    return base ? ((last.value / base.value - 1) * 100).toFixed(1) : null;
  };
  return {
    svg: `<svg viewBox="0 0 ${W} ${H}" width="100%" xmlns="http://www.w3.org/2000/svg">${grid}<polygon points="${area}" fill="#dbeafe"/><polyline points="${line}" fill="none" stroke="#1d4ed8" stroke-width="2"/>${labels}</svg>`,
    latest: last.period,
    y1: change(12),
    m6: change(6),
    series,
  };
}

function landFeatureRows(subject, result) {
  const d = subject.details || {};
  const cls = zoningClass(d.land_zoning);
  const plan =
    cls === "imarli"
      ? "1/1000 uygulama imar planında"
      : cls === "tarim"
        ? PLAN_OPTIONS.find((o) => o.label === d.land_plan || o.value === d.land_plan)?.label ||
          "Plan dışı (tarım alanı)"
        : "";
  return [
    ["Emlak tipi", subject.propertyType],
    ["Arsa alanı", result.gross ? `${Math.round(result.gross)} m²` : ""],
    ["İmar durumu", d.land_zoning],
    ["İmar planı", plan],
    ["Emsal (KAKS)", cls === "imarli" ? d.land_emsal : ""],
    ["Tapu", d.land_share],
    ["Yola cephe", d.land_road],
    ["Elektrik / su", d.land_utilities],
    ["Eğim", d.land_slope],
    ["Köşe parsel", d.corner],
    ["Manzara", (d.view || []).join(", ")],
  ].filter(([, v]) => v !== "" && v != null);
}

function featureRows(subject, result, property) {
  if (result.land) return landFeatureRows(subject, result);
  const d = subject.details || {};
  const rows = [
    ["Emlak tipi", subject.propertyType],
    ["Oda sayısı", subject.roomCount],
    [
      "Brüt alan",
      result.gross
        ? `${Math.round(result.gross)} m²${result.grossEstimated ? " (tahmini)" : ""}`
        : "",
    ],
    ["Net alan", subject.netM2 ? `${subject.netM2} m²` : ""],
    ["Bina yaşı", subject.buildingAge !== "" ? subject.buildingAge : ""],
    ["Bulunduğu kat", subject.floor],
    ["Bina kat sayısı", subject.totalFloors],
    ["Durum", d.condition],
    ["Isıtma", d.heating],
    ["Asansör", d.elevator],
    ["Otopark", d.parking],
    ["Site içinde", d.in_site],
    ["Cephe", (d.facade || []).join(", ")],
    ["Manzara", (d.view || []).join(", ")],
    ["Banyo sayısı", property?.details?.bathrooms],
    ["Kullanım durumu", property?.details?.usage],
    ["Tapu durumu", property?.details?.deed_status],
  ].filter(([, v]) => v !== "" && v != null && v !== undefined);
  return rows;
}

export function buildValuationReportHtml({
  subject,
  result,
  property,
  companySettings,
  agent,
  marketIndex,
  photoUrl,
  closed,
  missing,
  fullAddress,
  mapImage,
  disclaimer,
}) {
  const loc = isValidLocation(subject.location) ? subject.location : null;
  const mapHtml = mapImage
    ? `<img class="map-img${photoUrl ? " half" : ""}" src="${esc(mapImage)}" alt="Konum haritası"/>`
    : "";
  const parcel = [
    subject.address?.parcelBlock || property?.parcelBlock,
    subject.address?.parcelNo || property?.parcelNo,
  ].filter(Boolean);
  const r = result.region;
  const land = !!result.land;
  const noun = land ? "arsa" : "daire";
  const Noun = land ? "Arsa" : "Daire";
  const nounDat = land ? "arsaya" : "daireye";
  const nounGen = land ? "arsanın" : "dairenin";
  const nounCom = land ? "arsayla" : "daireyle";
  const subjectClass = land ? zoningClass(subject.details?.land_zoning) : null;
  const office = officeNameWithoutAgent(companySettings?.companyName, agent?.name);
  const today = new Date().toLocaleDateString("tr-TR");
  const location = [subject.neighborhood, subject.district, subject.city]
    .filter(Boolean)
    .join(", ");
  const contact = [
    agent?.name,
    agent?.phone || companySettings?.phone,
    agent?.email || companySettings?.email,
  ]
    .filter(Boolean)
    .map(esc)
    .join(" · ");
  const licenseNo = companySettings?.realEstateSettings?.licenseNo || "";
  const agentPhone = agent?.phone || companySettings?.phone || "";
  const agentEmail = agent?.email || companySettings?.email || "";
  // Mal sahibi raporu danışmanın kartvizitidir: fotoğraf, ad, unvan, iletişim.
  const agentCard =
    agent?.name || office
      ? `<div class="agent">${agent?.photoUrl ? `<img src="${esc(agent.photoUrl)}" alt=""/>` : ""}<div><div class="an">${esc(agent?.name || office)}</div>${agent?.title ? `<div class="at">${esc(agent.title)}</div>` : ""}${agent?.name && office ? `<div class="at">${esc(office)}</div>` : ""}<div class="ac">${[agentPhone, agentEmail].filter(Boolean).map(esc).join(" · ")}</div>${licenseNo ? `<div class="at">Yetki belgesi no: ${esc(licenseNo)}</div>` : ""}</div></div>`
      : "";
  let totalPages = 3;
  const footer = (n) =>
    `<div class="foot"><span>${contact}${office ? ` · ${esc(office)}` : ""}</span><span>Sayfa ${n}/__TOTAL__</span></div>`;
  const features = featureRows(subject, result, property);
  const half = Math.ceil(features.length / 2);
  const featTable = (rows) =>
    `<table class="kv">${rows.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join("")}</table>`;

  // Emsal sıralaması: kayıtlı ilanlar m² fiyatına göre, konu daire tahmini piyasa
  // değeriyle (ilan seviyesine çevrilmiş) araya yerleştirilir.
  const subjectAskingUnit =
    result.unit / (1 - Number(result.factors.askingDiscountPercent || 0) / 100);
  // Arsada tarla ile imarlı arsa aynı sıralamaya girmez.
  const comps = (r.listings || [])
    .filter((l) => l.m2 && l.price && (!land || zoningClass(l.zoning) === subjectClass))
    .map((l) => ({ ...l, unit: l.price / l.m2 }))
    .sort((a, b) => a.unit - b.unit);
  // Tek A4 sayfaya sığsın diye konu dairenin çevresindeki 12 ilan gösterilir;
  // sıra numarası tüm listedeki gerçek sırasıdır.
  const ranked = [...comps, { subject: true, unit: subjectAskingUnit }].sort(
    (a, b) => a.unit - b.unit,
  );
  const meIdx = ranked.findIndex((l) => l.subject);
  const from = Math.max(0, Math.min(meIdx - 6, ranked.length - 12));
  const subjectAskingPrice =
    Math.round(
      result.value.mid / (1 - Number(result.factors.askingDiscountPercent || 0) / 100) / 10000,
    ) * 10000;
  const rankRows = ranked
    .slice(from, from + 12)
    .map((l, j) => {
      const i = from + j;
      return l.subject
        ? `<tr class="me"><td>${i + 1}</td><td>${esc((land ? subject.details?.land_zoning : subject.roomCount) || "-")}</td><td>${Math.round(result.gross)}</td><td>${esc(formatTL(subjectAskingPrice))}</td><td>${unit(l.unit)}</td><td>${esc(land ? "-" : subject.buildingAge !== "" ? subject.buildingAge : "-")}</td><td>Bu ${noun} (ilan seviyesinde)</td></tr>`
        : `<tr><td>${i + 1}</td><td>${esc((land ? l.zoning : l.rooms) || "-")}</td><td>${esc(l.m2)}</td><td>${esc(formatTL(l.price))}</td><td>${unit(l.unit)}</td><td>${esc((land ? LAND_PLAN_SHORT[l.plan] : l.ageBand) || "-")}</td><td>${esc(fmtDate(l.date))}</td></tr>`;
    })
    .join("");
  const rankNote =
    ranked.length > 12
      ? ` ${ranked.length} kayıttan bu ${nounDat} en yakın 12'si gösteriliyor.`
      : "";
  const ages = comps
    .filter((l) => l.date)
    .map((l) => (Date.now() - new Date(`${l.date}T00:00:00`)) / 86400000);
  const avgListingAge = ages.length
    ? Math.round(ages.reduce((s, a) => s + a, 0) / ages.length)
    : null;
  const chart = kfeChart(marketIndex, r.city || subject.city);

  // ---- 4. sayfa: satış süresi, bekleyen ve yeni emsaller, piyasa yönü ----
  // Süreler bölge verisinin tarihine göre sayılır - sabitlenmiş analizin raporu
  // sonradan açılınca da aynı kalsın. Sahibinden'deki ilan tarihi yayın ya da
  // son güncelleme tarihidir; gerçek bekleme süresi daha uzun olabilir.
  const refDate = r.asOf ? new Date(`${String(r.asOf).slice(0, 10)}T00:00:00`) : new Date();
  const withDays = comps
    .filter((l) => l.date)
    .map((l) => ({
      ...l,
      days: Math.max(
        0,
        Math.floor((refDate - new Date(`${String(l.date).slice(0, 10)}T00:00:00`)) / 86400000),
      ),
    }));
  const med = (arr) => {
    if (!arr.length) return null;
    const s = [...arr].sort((a, b) => a - b);
    const m = Math.floor(s.length / 2);
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  };
  const disc = 1 - Number(result.factors.askingDiscountPercent || 0) / 100;
  const askUnitOf = (v) => (result.gross ? v / disc / result.gross : null);
  const lowAsk = askUnitOf(result.value.low);
  const highAsk = askUnitOf(result.value.high);
  const bandDefs =
    lowAsk && highAsk
      ? [
          ["Hızlı satış seviyesi ve altı", (u) => u <= lowAsk],
          ["Piyasa değeri civarı", (u) => u > lowAsk && u < highAsk],
          ["Üst fiyat seviyesi ve üzeri", (u) => u >= highAsk],
        ]
      : [];
  const speedRows = bandDefs
    .map(([label, test]) => {
      const g = withDays.filter((l) => test(l.unit));
      return g.length >= 2 ? [label, g.length, Math.round(med(g.map((l) => l.days)))] : null;
    })
    .filter(Boolean);
  const waiting = withDays
    .filter((l) => l.days >= 90)
    .sort((a, b) => b.days - a.days)
    .slice(0, 8);
  const waitingMedUnit = med(waiting.map((l) => l.unit));
  const fresh = withDays
    .filter((l) => l.days <= 30)
    .sort((a, b) => a.days - b.days)
    .slice(0, 6);
  const mv = (result.fullRegion || r).marketMoves;
  let direction = null;
  if (mv && mv.comparedWith > 0) {
    const dropShare = (mv.dropCount || 0) / mv.comparedWith;
    const removed = mv.removedCount;
    if (dropShare >= 0.15 || (removed != null && mv.newCount >= 3 && mv.newCount > removed * 1.5))
      direction = [
        "Alıcı lehine",
        "stok artıyor veya fiyat düşüren ilan çok - alıcı pazarlık gücüne sahip",
      ];
    else if (removed != null && removed > mv.newCount && dropShare < 0.05)
      direction = ["Satıcı lehine", "yayından kalkan ilan yeni gelenden fazla, fiyat düşüren az"];
    else direction = ["Dengeli", "yeni gelen ve yayından kalkan ilanlar birbirine yakın"];
  }
  const marketBoxes = [
    mv?.comparedWith > 0 ? ["Son güncellemede yeni ilan", `${mv.newCount}`] : null,
    mv?.comparedWith > 0
      ? [
          "Fiyat düşüren ilan",
          mv.dropCount
            ? `${mv.dropCount} (ort. %${String(mv.dropAvgPct).replace(".", ",")})`
            : "yok",
        ]
      : null,
    mv?.removedCount != null ? ["Yayından kalkan ilan", `${mv.removedCount}`] : null,
    withDays.length
      ? ["Emsallerin ortanca yayın süresi", `${Math.round(med(withDays.map((l) => l.days)))} gün`]
      : null,
    direction ? ["Piyasa yönü", direction[0]] : null,
  ].filter(Boolean);
  const listRow = (l) =>
    `<tr><td>${esc((land ? l.zoning : l.rooms) || "-")}</td><td>${esc(l.m2)}</td><td>${esc((land ? LAND_PLAN_SHORT[l.plan] : l.ageBand || l.age) ?? "-")}</td><td>${esc(formatTL(l.price))}</td><td>${unit(l.unit)}</td><td class="num">${l.days} gün</td></tr>`;
  const listHead = `<thead><tr><th>${land ? "İmar" : "Oda"}</th><th>${land ? "Arsa m²" : "Brüt m²"}</th><th>${land ? "Plan" : "Bina yaşı"}</th><th>İlan fiyatı</th><th>m² fiyatı</th><th class="num">Yayında</th></tr></thead>`;
  const aboutBlock =
    agent?.about && agent.about.trim()
      ? `<div class="band">Danışmanınız</div><div class="agent">${agent?.photoUrl ? `<img src="${esc(agent.photoUrl)}" alt=""/>` : ""}<div><div class="an">${esc(agent.name || office)}</div>${agent?.title ? `<div class="at">${esc(agent.title)}</div>` : ""}<div class="ac">${[agentPhone, agentEmail].filter(Boolean).map(esc).join(" · ")}</div></div></div><p style="margin:4px 0 0;white-space:pre-line">${esc(agent.about.trim())}</p>`
      : "";
  const page4 =
    speedRows.length || waiting.length || fresh.length || marketBoxes.length || aboutBlock;
  if (page4) totalPages = 4;

  const ages2 = ageStats(r.listings);
  const metrics = [
    result.ageBasis?.enough
      ? [
          "Baz alınan emsal",
          land
            ? `imar durumu, plan ve büyüklüğe en benzer ${result.ageBasis.basisCount} ilan (benzerlikle ağırlıklı)`
            : result.ageBasis.nearest
              ? `büyüklük, yaş ve oda sayısına en benzer ${result.ageBasis.basisCount} ilan (benzerlikle ağırlıklı)`
              : result.ageBasis.sizeMatched
                ? `yaşa ve büyüklüğe (${result.ageBasis.sizeRange[0]}-${result.ageBasis.sizeRange[1]} m²) yakın ${result.ageBasis.basisCount} ilan (${result.ageBasis.bands.join(", ")})`
                : `yaşa yakın ${result.ageBasis.nearCount} ilan (${result.ageBasis.bands.join(", ")})`,
        ]
      : ["Değerlendirilen ilan", r.source === "elle" ? "elle girildi" : `${r.listingCount} ilan`],
    result.ageBasis?.enough && result.fullRegion
      ? ["Mahallede kayıtlı toplam ilan", `${result.fullRegion.listingCount} ilan`]
      : null,
    // Arsada ortanca, plana en benzer emsallere ağırlık verir; orta yarı ise
    // plan farkı düzeltilmemiş ham ilanlardır - yan yana çelişkili görünmesin.
    [
      land ? "Ortanca ilan fiyatı (benzerlikle ağırlıklı)" : "Ortanca ilan fiyatı",
      unit(r.medianM2),
    ],
    r.q1M2 && r.q3M2
      ? [
          land ? "Emsallerin orta yarısı (plan farkı düzeltilmeden)" : "İlanların orta yarısı",
          `${nf(r.q1M2)} - ${unit(r.q3M2)}`,
        ]
      : null,
    r.medianArea && !land ? ["Bölgede tipik daire", `${r.medianArea} m² brüt`] : null,
    ages2.typicalAge != null
      ? ["Bölgede tipik bina yaşı", `${ages2.typicalAge} (${ages2.agedCount} ilandan)`]
      : r.typicalAge != null
        ? ["Bölgede tipik bina yaşı", `${r.typicalAge} (danışman tahmini)`]
        : null,
    ages2.ageSlope != null ? ["Yaşın m² fiyatına etkisi", `yılda %${ages2.ageSlope}`] : null,
    avgListingAge != null ? ["İlanların ortalama yayın süresi", `${avgListingAge} gün`] : null,
    // Tek tek işlem fiyatı başka müşterilerin bilgisidir - sadece en az 3
    // işlemin ortancası gösterilir.
    closed?.count >= 3
      ? [
          "Ofisin bölgede gerçekleşen satışları",
          `${closed.count} işlem, ortanca ${unit(closed.medianUnitToday)}`,
        ]
      : null,
    r.aliasFrom
      ? ["Tapudaki mahalle", `${r.aliasFrom} (ilanlarda ${r.neighborhood} olarak geçiyor)`]
      : null,
    r.marketMoves?.comparedWith > 0 && r.marketMoves.dropCount
      ? [
          "Son güncellemede fiyat düşüren ilan",
          `${r.marketMoves.dropCount} ilan (ort. %${String(r.marketMoves.dropAvgPct).replace(".", ",")})`,
        ]
      : null,
    r.marketMoves?.removedCount
      ? ["Son güncellemede yayından kalkan", `${r.marketMoves.removedCount} ilan`]
      : null,
    ["İlan verisi tarihi", fmtDate(r.asOf)],
    result.index.factor !== 1 && result.index.latest
      ? [
          "TCMB endeksiyle güncelleme",
          `${monthLabel(result.index.latest)} verisine kadar %${((result.index.factor - 1) * 100).toFixed(1).replace(".", ",")}`,
        ]
      : null,
  ].filter(Boolean);

  const adjRows = result.adjustments
    .map(
      (a) =>
        `<tr><td>${esc(a.label)}</td><td class="num ${a.percent > 0 ? "up" : "down"}">${a.percent > 0 ? "+" : ""}${esc(a.percent)}%</td></tr>`,
    )
    .join("");

  const html = `<!doctype html><html lang="tr"><head><meta charset="utf-8"/>
<title>Piyasa Değer Raporu - ${esc(location)}</title>
<style>
@page{size:A4;margin:0}
*{box-sizing:border-box}
body{margin:0;font-family:Arial,Helvetica,sans-serif;color:#111827;font-size:11.5px;line-height:1.45;background:#e5e7eb}
.page{width:210mm;min-height:297mm;padding:16mm 15mm 22mm;margin:0 auto 8mm;background:#fff;position:relative;page-break-after:always}
.page:last-child{page-break-after:auto}
@media print{body{background:#fff}.page{margin:0;box-shadow:none}}
.band{background:#1e3a8a;color:#fff;padding:5px 10px;border-radius:4px;font-size:12.5px;font-weight:700;margin:14px 0 8px}
h1{font-size:30px;line-height:1.15;margin:0 0 6px;color:#1e3a8a}
.sub{font-size:14px;color:#374151}
.cover-photo{width:100%;height:95mm;object-fit:cover;border-radius:8px;margin:14mm 0 8mm;background:#f3f4f6}
.cover-row{display:flex;gap:10px;margin:10mm 0 7mm;align-items:stretch}
.cover-row .cover-photo.half{flex:1 1 0;min-width:0;width:auto;height:86mm;margin:0}
.map-img{width:100%;height:86mm;object-fit:cover;border-radius:8px}
.map-img.half{width:86mm;flex:0 0 86mm;min-width:0}
.info a{color:#1d4ed8;text-decoration:none}
.cover-ph{width:100%;height:60mm;border-radius:8px;margin:14mm 0 8mm;background:#eff6ff;display:flex;align-items:center;justify-content:center;color:#1e3a8a;font-size:15px}
.info{font-size:13px}.info b{display:inline-block;width:34mm;color:#374151}
.info div{margin-bottom:5px}
.agent{display:flex;gap:4mm;align-items:center;border:1px solid #e5e7eb;border-radius:3mm;padding:3mm 4mm;margin:3mm 0}
.agent img{width:18mm;height:18mm;border-radius:50%;object-fit:cover;flex-shrink:0}
.agent .an{font-weight:700;font-size:12pt}.agent .at{font-size:9pt;color:#6b7280}.agent .ac{font-size:10pt;margin-top:1mm}
.logo{position:absolute;top:16mm;right:15mm;max-height:16mm;max-width:50mm}
.cards{display:flex;gap:8px}
.card{flex:1;border:1px solid #d1d5db;border-radius:8px;padding:10px;text-align:center}
.card.mid{border:2px solid #1d4ed8;background:#eff6ff}
.card .l{font-size:11px;color:#4b5563}.card .v{font-size:19px;font-weight:700;margin:4px 0}.card .s{font-size:10px;color:#6b7280}
.cols{display:flex;gap:10px}.cols>*{flex:1}
table{width:100%;border-collapse:collapse}
.kv th{text-align:left;font-weight:600;color:#374151;width:45%;padding:4px 6px;border-bottom:1px solid #f3f4f6}
.kv td{padding:4px 6px;border-bottom:1px solid #f3f4f6}
.list th{background:#f3f4f6;text-align:left;padding:4px 6px;font-size:10.5px}
.list td{padding:3px 6px;border-bottom:1px solid #f3f4f6;font-size:10.5px}
.list tr.me td{background:#1d4ed8;color:#fff;font-weight:700}
.num{text-align:right;white-space:nowrap}.up{color:#15803d}.down{color:#b91c1c}
.metrics{display:flex;flex-wrap:wrap;gap:6px}
.metric{flex:1 1 30%;border:1px solid #e5e7eb;border-radius:6px;padding:4px 8px;break-inside:avoid}
.metric div:first-child{color:#4b5563;font-size:10.5px}.metric div:last-child{font-weight:700}
.note{font-size:10px;color:#6b7280;margin-top:4px}
.disc{margin-top:10px;padding:8px;border:1px solid #fecaca;background:#fef2f2;font-size:10px;border-radius:6px}
.foot{position:absolute;left:15mm;right:15mm;bottom:9mm;display:flex;justify-content:space-between;font-size:10px;color:#6b7280;border-top:1px solid #e5e7eb;padding-top:5px}
</style></head><body>

<section class="page">
${companySettings?.logoUrl ? `<img class="logo" src="${esc(companySettings.logoUrl)}" alt=""/>` : ""}
<h1>Piyasa Değer Raporu</h1>
<div class="sub">${esc(r.transactionType === "kiralik" ? "Kiralık" : "Satılık")} ${esc(subject.propertyType || "Konut")}${subject.roomCount ? ` · ${esc(subject.roomCount)}` : ""}${result.gross ? ` · ${Math.round(result.gross)} m²` : ""}</div>
${
  photoUrl && mapHtml
    ? `<div class="cover-row"><img class="cover-photo half" src="${esc(photoUrl)}" alt=""/>${mapHtml}</div>`
    : photoUrl
      ? `<img class="cover-photo" src="${esc(photoUrl)}" alt=""/>`
      : mapHtml
        ? `<div class="cover-row">${mapHtml}</div>`
        : `<div class="cover-ph">${esc(location)}</div>`
}
<div class="info">
${property?.title ? `<div><b>Portföy</b>${esc(property.title)}</div>` : ""}
<div><b>Konum</b>${esc(location)}</div>
${fullAddress && fullAddress !== location ? `<div><b>Adres</b>${esc(fullAddress)}</div>` : property?.address ? `<div><b>Adres</b>${esc(property.address)}</div>` : ""}
${parcel.length ? `<div><b>Ada / Parsel</b>${esc(parcel.join(" / "))}</div>` : ""}
${loc ? `<div><b>Harita</b><a href="${esc(mapsUrl(loc))}">Haritada aç</a> · <a href="${esc(streetViewUrl(loc))}">Sokak görünümü</a> <span style="color:#6b7280">(${Number(loc.lat).toFixed(5)}, ${Number(loc.lng).toFixed(5)})</span></div>` : ""}
<div><b>Rapor tarihi</b>${esc(today)}</div>
</div>
${agentCard}
<div class="disc">${esc(disclaimer)}</div>
${footer(1)}
</section>

<section class="page">
<div class="band">Tahmini değer</div>
<div class="cards">
<div class="card"><div class="l">Hızlı satış</div><div class="v">${esc(formatTL(result.value.low))}</div><div class="s">kısa sürede alıcı bulma ihtimali yüksek</div></div>
<div class="card mid"><div class="l">Piyasa değeri</div><div class="v">${esc(formatTL(result.value.mid))}</div><div class="s">${unit(result.unit)}</div></div>
<div class="card"><div class="l">Üst fiyat</div><div class="v">${esc(formatTL(result.value.high))}</div><div class="s">pazarlama süresi uzayabilir</div></div>
</div>
${result.uncertainty ? `<p class="note" style="margin-top:8px"><b>Olası değer aralığı: ${esc(formatTL(result.uncertainty.low))} - ${esc(formatTL(result.uncertainty.high))}.</b> Bu bölgede karşılaştırılabilir ilanların fiyatları birbirinden çok farklı: benzer ${esc(result.uncertainty.tested)} ilanın her biri diğerlerinden tahmin edildiğinde tahminlerin %80'i ±%${esc(String(Math.round(result.uncertainty.p80 * 1000) / 10).replace(".", ","))} içinde kaldı. Bu yüzden ilan verisine dayalı değer bu aralıktan daha kesin verilemez; hızlı satış ve üst fiyat fiyatlama önerisidir. ${land ? "Kesin değer için imar durum belgesi (belediyeden), tapu kaydı ve arazinin yerinde incelenmesi gerekir." : "Kesin değer için konutun yerinde incelenmesi (arsa, bakım durumu, iç özellikler) gerekir."}</p>` : ""}
${result.rent ? `<div class="cards" style="margin-top:8px"><div class="card"><div class="l">Tahmini aylık kira</div><div class="v">${esc(formatTL(result.rent.monthly))}</div></div>${result.rent.paybackYears ? `<div class="card"><div class="l">Kira ile geri dönüş süresi</div><div class="v">${esc(result.rent.paybackYears.toFixed(1).replace(".", ","))} yıl</div></div>` : ""}${result.rent.incomeValue ? `<div class="card"><div class="l">Mevcut kirayla yatırımcı değeri</div><div class="v">${esc(formatTL(result.rent.incomeValue))}</div><div class="s">${esc(formatTL(result.rent.currentRent))} × ${Math.round(result.rent.multiplierMonths)} ay</div></div>` : ""}</div>` : ""}
<div class="band">${land ? "Arsa özellikleri" : "Konut özellikleri"}</div>
<div class="cols">${featTable(features.slice(0, half))}${featTable(features.slice(half))}</div>
<div class="band">Değere etki eden özellikler</div>
<p class="note" style="margin:0 0 6px">Bölgedeki ortanca ilan fiyatı ${unit(result.askingUnit)}; ilan fiyatlarından %${esc(result.factors.askingDiscountPercent)} pazarlık payı düşülerek ${unit(result.saleUnit)} bulundu. ${land ? "Arsanın emsal arsalardan farkları aşağıdaki gibi yansıtıldı." : "Dairenin bölgedeki tipik daireden farkları aşağıdaki gibi yansıtıldı."}</p>
${adjRows ? `<table class="list"><tbody>${adjRows}<tr><td><b>Toplam</b></td><td class="num"><b>${result.totalPercent > 0 ? "+" : ""}${esc(Math.round(result.totalPercent * 10) / 10)}%</b></td></tr></tbody></table>` : `<p class="note">${Noun} bölgedeki tipik ${nounCom} aynı özellikte kabul edildi.</p>`}
${result.closedBlend ? `<p class="note" style="margin-top:6px">İlan verisinden bulunan değer, ofisin bu mahallede benzer büyüklükte son 2 yılda gerçekleşen ${esc(result.closedBlend.count)} satışının ortancasıyla (bugüne taşınmış) birleştirildi; gerçek satış verisinin ağırlığı %${Math.round(result.closedBlend.weight * 100)}. Sonuç m² fiyatı ${unit(result.unit)}.</p>` : ""}
${
  missing?.length
    ? `<p class="note" style="margin-top:8px">Bilinmeyen özellikler (bölgedeki tipik ${noun} gibi kabul edildi): ${esc(missing.map((m) => m.label.toLocaleLowerCase("tr")).join(", "))}.${result.extraSpread ? ` Bu belirsizlik nedeniyle değer aralığı %${esc(String(Math.round(result.extraSpread * 1000) / 10).replace(".", ","))} genişletildi.` : ""}</p>`
    : ""
}
${footer(2)}
</section>

<section class="page">
<div class="band">Bölge piyasa göstergeleri - ${esc(r.neighborhood)}</div>
<div class="metrics">${metrics.map(([k, v]) => `<div class="metric"><div>${esc(k)}</div><div>${esc(v)}</div></div>`).join("")}</div>
${
  chart && !land
    ? `<div class="band">${esc(r.city || subject.city || "Türkiye")} konut fiyat endeksi (TCMB)</div>${chart.svg}<p class="note">Son 6 ay: %${esc(chart.m6)}${chart.y1 ? ` · son 12 ay: %${esc(chart.y1)}` : ""} · son veri ${esc(fmtDate(chart.latest))} (${esc(chart.series)}). Endeks bölge geneli için fiyat değişimini gösterir; tek tek dairelerin fiyatı değildir.</p>`
    : ""
}
${
  rankRows
    ? `<div class="band">${land ? "Arsanın aynı imar durumundaki emsaller arasındaki yeri" : "Dairenin emsal ilanlar arasındaki yeri"} (m² fiyatına göre)</div><table class="list"><thead><tr><th>#</th><th>${land ? "İmar" : "Oda"}</th><th>${land ? "Arsa m²" : "Brüt m²"}</th><th>İlan fiyatı</th><th>m² fiyatı</th><th>${land ? "Plan" : "Bina yaşı"}</th><th>İlan tarihi</th></tr></thead><tbody>${rankRows}</tbody></table><p class="note">İlanlar istenen fiyattır, gerçekleşen satış fiyatı değildir. Bu ${nounGen} satırı, tahmini piyasa değerinin ilan seviyesine (pazarlık payı eklenerek) çevrilmiş halidir.${rankNote}</p>`
    : ""
}
<div class="disc">${esc(disclaimer)}</div>
${footer(3)}
</section>
${
  page4
    ? `<section class="page">
${marketBoxes.length ? `<div class="band">Piyasa nabzı - ${esc(r.neighborhood)}</div><div class="metrics">${marketBoxes.map(([k, v]) => `<div class="metric"><div>${esc(k)}</div><div>${esc(v)}</div></div>`).join("")}</div>${direction ? `<p class="note">Piyasa yönü son iki ilan güncellemesinin karşılaştırmasından çıkarılır: ${esc(direction[1])}.</p>` : ""}` : ""}
${speedRows.length ? `<div class="band">Fiyat seviyesine göre yayında kalma süresi</div><table class="list"><thead><tr><th>Fiyat seviyesi</th><th class="num">Emsal ilan</th><th class="num">Ortanca yayın süresi</th></tr></thead><tbody>${speedRows.map(([l, n, d]) => `<tr><td>${esc(l)}</td><td class="num">${n}</td><td class="num">${d} gün</td></tr>`).join("")}</tbody></table><p class="note">Seviyeler bu raporun hızlı satış ve üst fiyat değerlerinin ilan fiyatı karşılığına göre ayrılmıştır. Yüksek fiyatlı ilanların daha uzun süre yayında kalması, fiyatın satış süresine etkisini gösterir.</p>` : ""}
${waiting.length ? `<div class="band">Uzun süredir satılmayı bekleyen emsaller (90 gün ve üzeri)</div><table class="list">${listHead}<tbody>${waiting.map(listRow).join("")}</tbody></table>${waitingMedUnit ? `<p class="note">Bu ilanların ortanca m² fiyatı ${unit(waitingMedUnit)}; bu ${nounGen} ilan seviyesindeki m² fiyatı ${unit(subjectAskingUnit)}.</p>` : ""}` : ""}
${fresh.length ? `<div class="band">Son 30 günde yayına giren emsaller</div><table class="list">${listHead}<tbody>${fresh.map(listRow).join("")}</tbody></table>` : ""}
${aboutBlock}
<p class="note" style="margin-top:8px">Yayın süreleri ${esc(fmtDate(r.asOf))} tarihli ilan verisine göredir; Sahibinden'deki ilan tarihi yayın veya son güncelleme tarihi olabilir.</p>
${footer(4)}
</section>`
    : ""
}
<script>window.onload=function(){setTimeout(function(){window.print()},300)}</script>
</body></html>`;
  return html.replaceAll("__TOTAL__", String(totalPages));
}
