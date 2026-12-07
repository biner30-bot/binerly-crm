// Mahalle piyasa raporu - Piyasa Değer Raporu ile aynı yöntem: yazdırma
// penceresinde A4 sayfalar, kullanıcı "PDF olarak kaydet" der. Mal sahibi
// adayına verilir: karşı ofis adı, ilan numarası, tek tek gerçek satış fiyatı
// gibi başkasına ait bilgi yazılmaz (gerçek satışlar sadece 3+ işlemin ortancası).
import { formatTL } from "./shared";
import { BRAND_FOOT_CSS, brandFooter } from "./reportBrand";
import { kfeChart } from "./ValuationReport";
import { officeNameWithoutAgent } from "./realEstate";
import { moneyShort, priceRange } from "./neighborhoodStats";

const esc = (s) =>
  String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
const nf = (n) => new Intl.NumberFormat("tr-TR").format(Math.round(n));
const unit = (n) => `${nf(n)} TL/m²`;
const fmtDate = (d) =>
  d ? new Date(`${String(d).slice(0, 10)}T00:00:00`).toLocaleDateString("tr-TR") : "";
// Kira m² fiyatı birkaç yüz TL - "0 bin" yazmasın.
const short = (n) => (n >= 10000 ? nf(n / 1000) : nf(n));
const shortUnit = (n) => (n >= 10000 ? " bin" : "");
const dec = (n, d = 1) => String(Math.round(n * 10 ** d) / 10 ** d).replace(".", ",");

function histogramSvg(h, medianUnit) {
  if (!h.length) return "";
  const W = 640;
  const H = 150;
  const pad = { l: 8, r: 8, t: 14, b: 26 };
  const max = Math.max(...h.map((b) => b.count));
  const bw = (W - pad.l - pad.r) / h.length;
  const bars = h
    .map((b, i) => {
      const bh = ((H - pad.t - pad.b) * b.count) / max;
      const x = pad.l + i * bw;
      const y = H - pad.b - bh;
      const isMed = medianUnit >= b.from && medianUnit <= b.to;
      return `<rect x="${(x + 3).toFixed(1)}" y="${y.toFixed(1)}" width="${(bw - 6).toFixed(1)}" height="${bh.toFixed(1)}" rx="3" fill="${isMed ? "#1d4ed8" : "#bfdbfe"}"/>${b.count ? `<text x="${(x + bw / 2).toFixed(1)}" y="${(y - 3).toFixed(1)}" font-size="10" text-anchor="middle" fill="#374151">${b.count}</text>` : ""}${i % 2 === 0 ? `<text x="${(x + bw / 2).toFixed(1)}" y="${H - 8}" font-size="9.5" text-anchor="middle" fill="#6b7280">${short(b.from)}-${short(b.to)}${shortUnit(b.to)}</text>` : ""}`;
    })
    .join("");
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" xmlns="http://www.w3.org/2000/svg">${bars}</svg>`;
}

const signed = (p) => `${p >= 0 ? "+" : ""}%${dec(p)}`;

function trendSvg(points) {
  const W = 640;
  const H = 160;
  const pad = { l: 10, r: 10, t: 20, b: 24 };
  const t = points.map((p) => new Date(`${p.asOf}T00:00:00`).getTime());
  const v = points.map((p) => p.medianM2);
  const tMin = Math.min(...t);
  const tMax = Math.max(...t);
  const vMin = Math.min(...v) * 0.97;
  const vMax = Math.max(...v) * 1.03;
  const x = (i) => pad.l + ((t[i] - tMin) / (tMax - tMin || 1)) * (W - pad.l - pad.r);
  const y = (val) => pad.t + ((vMax - val) / (vMax - vMin || 1)) * (H - pad.t - pad.b);
  const line = points.map((p, i) => `${x(i).toFixed(1)},${y(p.medianM2).toFixed(1)}`).join(" ");
  const last = points.length - 1;
  const label = (i) =>
    `<text x="${x(i)}" y="${y(points[i].medianM2) - 8}" font-size="11" font-weight="700" fill="#1e3a8a" text-anchor="${i === 0 ? "start" : "end"}">${nf(points[i].medianM2)} TL/m²</text><text x="${x(i)}" y="${H - 6}" font-size="10" fill="#6b7280" text-anchor="${i === 0 ? "start" : "end"}">${fmtDate(points[i].asOf)}</text>`;
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" xmlns="http://www.w3.org/2000/svg"><polygon points="${x(0)},${H - pad.b} ${line} ${x(last)},${H - pad.b}" fill="#dbeafe"/><polyline points="${line}" fill="none" stroke="#1d4ed8" stroke-width="2.5"/>${points.map((p, i) => `<circle cx="${x(i)}" cy="${y(p.medianM2)}" r="3" fill="#fff" stroke="#1d4ed8" stroke-width="2"/>`).join("")}${label(0)}${label(last)}</svg>`;
}

function sizeTable(rows, rent, hasSale) {
  if (!rows.length) return "";
  const money = (n) => (rent ? `${formatTL(Math.round(n / 500) * 500)}/ay` : `${moneyShort(n)} TL`);
  const body = rows
    .map(
      (r) =>
        `<tr><td>${nf(r.m2)} m²</td><td class="num"><b>${esc(priceRange(r.lo, r.hi, rent))}</b></td><td class="num">${esc(money(r.mid))}</td>${hasSale ? `<td class="num">${r.sale ? esc(`${moneyShort(r.sale)} TL`) : ""}</td>` : ""}<td class="num">${r.count}</td></tr>`,
    )
    .join("");
  return `<div class="band">Evinizin büyüklüğüne göre</div><table class="list"><thead><tr><th>Büyüklük</th><th class="num">${rent ? "İlanlardaki kira" : "İlan fiyatı"}</th><th class="num">Ortanca</th>${hasSale ? '<th class="num">Tahmini satış</th>' : ""}<th class="num">Benzer ilan</th></tr></thead><tbody>${body}</tbody></table><p class="note">Bölgede en sık görülen büyüklükler. Aralık, benzer büyüklükteki (-%20/+%25) ilanların orta yarısıdır; büyük evin m² ${rent ? "kirası" : "fiyatı"} düştüğü için m² ortancasıyla çarpmaktan daha doğrudur.${hasSale ? " Tahmini satış, ortancadan pazarlık payı düşülerek bulunur." : ""} Tek bir evin değeri için o eve özel analiz gerekir.</p>`;
}

function groupTable(
  title,
  rows,
  overall,
  { showPrice = true, diffHead = "Mahalleye göre", rent = false } = {},
) {
  if (!rows.length) return "";
  const body = rows
    .map((g) => {
      const diff = overall ? (g.unit / overall - 1) * 100 : null;
      return `<tr${g.thin ? ' class="thin"' : ""}><td>${esc(g.label)}</td><td class="num">${g.count}</td><td class="num">${unit(g.unit)}</td>${showPrice ? `<td class="num">${esc(g.priceLo != null ? priceRange(g.priceLo, g.priceHi, rent) : rent ? `${formatTL(Math.round(g.price / 500) * 500)}/ay` : formatTL(Math.round(g.price / 10000) * 10000))}</td><td class="num">${nf(g.m2)} m²</td>` : ""}<td class="num ${diff > 0 ? "up" : "down"}">${diff == null ? "" : `${diff > 0 ? "+" : ""}${dec(diff, 0)}%`}</td></tr>`;
    })
    .join("");
  return `<div class="band">${esc(title)}</div><table class="list"><thead><tr><th></th><th class="num">İlan</th><th class="num">${rent ? "Ortanca m² kirası" : "Ortanca m² fiyatı"}</th>${showPrice ? `<th class="num">${rent ? "Tipik aylık kira" : "Tipik ilan fiyatı"}</th><th class="num">Ortanca alan</th>` : ""}<th class="num">${esc(diffHead)}</th></tr></thead><tbody>${body}</tbody></table>`;
}

export function buildNeighborhoodReportHtml({
  a,
  companySettings,
  agent,
  marketIndex,
  disclaimer,
}) {
  const o = a.option;
  const isDistrict = !!a.isDistrict;
  const R = !!a.isRent;
  const tOpt = { diffHead: "", rent: R };
  const area = isDistrict ? "ilçe" : "mahalle";
  const diffHead = isDistrict ? "İlçeye göre" : "Mahalleye göre";
  const reportTitle = `${isDistrict ? "İlçe" : "Mahalle"} ${R ? "Kira" : "Piyasa"} Raporu`;
  tOpt.diffHead = diffHead;
  const place = (
    isDistrict ? [`${o.district} ilçesi`, o.city] : [o.neighborhood, o.district, o.city]
  )
    .filter(Boolean)
    .join(", ");
  const nbRows = isDistrict ? a.byNeighborhood : [];
  const office = officeNameWithoutAgent(companySettings?.companyName, agent?.name);
  const agentPhone = agent?.phone || companySettings?.phone || "";
  const agentEmail = agent?.email || companySettings?.email || "";
  const licenseNo = companySettings?.realEstateSettings?.licenseNo || "";
  const today = new Date().toLocaleDateString("tr-TR");
  const agentCard =
    agent?.name || office
      ? `<div class="agent">${agent?.photoUrl ? `<img src="${esc(agent.photoUrl)}" alt=""/>` : ""}<div><div class="an">${esc(agent?.name || office)}</div>${agent?.title ? `<div class="at">${esc(agent.title)}</div>` : ""}${agent?.name && office ? `<div class="at">${esc(office)}</div>` : ""}<div class="ac">${[agentPhone, agentEmail].filter(Boolean).map(esc).join(" · ")}</div>${licenseNo ? `<div class="at">Yetki belgesi no: ${esc(licenseNo)}</div>` : ""}</div></div>`
      : "";
  // TCMB konut fiyat endeksi satış fiyatı içindir - kira raporuna konmaz.
  const chart = R ? null : kfeChart(marketIndex, o.city);
  const mv = a.moves;
  const pulse = [
    // Takip yoksa Sahibinden tarihi yenilenmeyle değiştiği için yayın süresi
    // raporda hiç yazılmaz - müşteri "evler 8 günde satılıyor" diye okuyordu.
    a.days?.tracked ? ["İlanların ortanca yayın süresi", `en az ${nf(a.days.median)} gün`] : null,
    a.days?.over90 != null ? ["90 günü geçen ilan", `${a.days.over90} / ${a.days.total}`] : null,
    mv ? ["Son güncellemede yeni ilan", `${mv.newCount}`] : null,
    mv
      ? [
          "Fiyat düşüren ilan",
          mv.dropCount ? `${mv.dropCount} (ort. %${dec(mv.dropAvgPct)})` : "yok",
        ]
      : null,
    mv?.removedCount != null ? ["Yayından kalkan ilan", `${mv.removedCount}`] : null,
    a.direction ? ["Piyasa yönü", a.direction.label] : null,
  ].filter(Boolean);
  const rentRows = R
    ? a.sale
      ? [
          ["Satılık ilan m² fiyatı", unit(a.sale.unit)],
          ["Pazarlık sonrası tahmini satış", unit(a.sale.saleUnit)],
          a.sale.yieldPct ? ["Brüt kira getirisi", `yıllık %${dec(a.sale.yieldPct)}`] : null,
          a.sale.paybackYears ? ["Kira ile geri dönüş", `${dec(a.sale.paybackYears)} yıl`] : null,
          ["Satılık ilan", `${a.sale.count} ilan · ${fmtDate(a.sale.asOf)}`],
        ].filter(Boolean)
      : []
    : a.rent
      ? [
          ["Ortanca kira", `${nf(a.rent.unit)} TL/m² (aylık)`],
          ["Tipik aylık kira", formatTL(Math.round(a.rent.monthly / 500) * 500)],
          a.rent.yieldPct ? ["Brüt kira getirisi", `yıllık %${dec(a.rent.yieldPct)}`] : null,
          a.rent.paybackYears ? ["Kira ile geri dönüş", `${dec(a.rent.paybackYears)} yıl`] : null,
          ["Kiralık ilan", `${a.rent.count} ilan · ${fmtDate(a.rent.asOf)}`],
        ].filter(Boolean)
      : [];
  // Değer başlığın altında: sağa yaslı ayrı sütundayken PDF'ten metin okuyan
  // araçlar değeri başlığından koparıp sonraki bölüme yazıyordu.
  const metrics = (rows) =>
    `<div class="metrics${[2, 4].includes(rows.length) ? " two" : ""}">${rows.map(([k, v]) => `<div class="metric"><div>${esc(k)}</div><div>${esc(v)}</div></div>`).join("")}</div>`;
  const tr = a.trend;
  const hist = tr && tr.points.length >= 2 ? trendSvg(tr.points) : "";
  const histChanges = hist
    ? [
        tr.total?.pct != null
          ? [`${fmtDate(tr.total.from)} tarihinden bu yana`, signed(tr.total.pct)]
          : null,
        tr.m3?.pct != null ? ["Son 3 ay", signed(tr.m3.pct)] : null,
        tr.m6?.pct != null ? ["Son 6 ay", signed(tr.m6.pct)] : null,
        tr.m12?.pct != null ? ["Son 12 ay", signed(tr.m12.pct)] : null,
        ...tr.rooms.map((r) => [`${r.label} m² fiyatı`, signed(r.pct)]),
      ].filter(Boolean)
    : [];
  const page3 = pulse.length || rentRows.length || chart || hist || a.closed.count >= 3;
  // Hepsi doluyken tek sayfa A4'ü aşıyor, altbilgi numarasız bir sayfaya taşıyordu.
  const page4 = !!(hist && chart && (rentRows.length || a.closed.count >= 3));
  // İlçede mahalle tablosu kendi sayfasında - mahalle sayısı arttıkça 2. sayfayı taşırırdı.
  const nbPage = nbRows.length > 0 ? 1 : 0;
  const totalPages = (page4 ? 4 : page3 ? 3 : 2) + nbPage;
  const yields = nbRows.filter((g) => g.yieldPct);
  const footer = (n) =>
    brandFooter({
      name: esc(agent?.name || office),
      lines: [esc(agentPhone), esc(agentEmail), agent?.name && office ? esc(office) : ""],
      showAgent: n !== 1,
      page: n,
      total: totalPages,
    });

  return `<!doctype html><html lang="tr"><head><meta charset="utf-8"/>
<title>${reportTitle} - ${esc(place)}</title>
<style>
@page{size:A4;margin:0}${BRAND_FOOT_CSS}
*{box-sizing:border-box}
body{margin:0;font-family:Arial,Helvetica,sans-serif;color:#111827;font-size:11.5px;line-height:1.45;background:#e5e7eb}
.page{width:210mm;min-height:297mm;padding:16mm 15mm 24mm;margin:0 auto 8mm;background:#fff;position:relative;page-break-after:always}
.page:last-child{page-break-after:auto}
@media print{body{background:#fff}.page{margin:0;box-shadow:none}}
.band{background:#1e3a8a;color:#fff;padding:5px 10px;border-radius:4px;font-size:12.5px;font-weight:700;margin:14px 0 8px}
h1{font-size:30px;line-height:1.15;margin:0 0 6px;color:#1e3a8a}
.sub{font-size:14px;color:#374151}
.hero{margin:12mm 0 8mm;padding:8mm;border-radius:10px;background:linear-gradient(135deg,#1e3a8a,#2563eb);color:#fff}
.hero .l{font-size:12px;opacity:.85}.hero .v{font-size:34px;font-weight:800;margin:2px 0}.hero .s{font-size:12px;opacity:.9}
.cards{display:flex;gap:8px}
.card{flex:1;border:1px solid #d1d5db;border-radius:8px;padding:10px;text-align:center}
.card .l{font-size:11px;color:#4b5563}.card .v{font-size:17px;font-weight:700;margin:4px 0}.card .s{font-size:10px;color:#6b7280}
.agent{display:flex;gap:4mm;align-items:center;border:1px solid #e5e7eb;border-radius:3mm;padding:3mm 4mm;margin:6mm 0 3mm}
.agent img{width:18mm;height:18mm;border-radius:50%;object-fit:cover;flex-shrink:0}
.agent .an{font-weight:700;font-size:12pt}.agent .at{font-size:9pt;color:#6b7280}.agent .ac{font-size:10pt;margin-top:1mm}
.logo{position:absolute;top:16mm;right:15mm;max-height:16mm;max-width:50mm}
table{width:100%;border-collapse:collapse}
.list th{background:#f3f4f6;text-align:left;padding:4px 6px;font-size:10.5px}
.list td{padding:4px 6px;border-bottom:1px solid #f3f4f6;font-size:10.5px}
.list tr.thin td{color:#9ca3af}
.num{text-align:right;white-space:nowrap}.up{color:#15803d}.down{color:#b91c1c}
.metrics{display:flex;flex-wrap:wrap;gap:6px}
.metric{flex:1 1 30%;border:1px solid #e5e7eb;border-radius:6px;padding:4px 8px;break-inside:avoid}
.metrics.two .metric{flex-basis:45%}
.metric div:first-child{color:#4b5563;font-size:10.5px}.metric div:last-child{font-weight:700}
.note{font-size:10px;color:#6b7280;margin-top:4px}
.disc{margin-top:10px;padding:8px;border:1px solid #fecaca;background:#fef2f2;font-size:10px;border-radius:6px}
.foot{position:absolute;left:15mm;right:15mm;bottom:9mm;display:flex;justify-content:space-between;font-size:10px;color:#6b7280;border-top:1px solid #e5e7eb;padding-top:5px}
</style></head><body>

<section class="page">
${companySettings?.logoUrl ? `<img class="logo" src="${esc(companySettings.logoUrl)}" alt=""/>` : ""}
<h1>${reportTitle}</h1>
<div class="sub">${esc(place)} · ${R ? "Kiralık" : "Satılık"} ${esc(o.propertyType || "Konut")}</div>
<div class="hero">
<div class="l">${R ? "Ortanca aylık kira, m² başına (brüt)" : "Ortanca ilan m² fiyatı (brüt)"}</div>
<div class="v">${a.medianUnit ? unit(a.medianUnit) : "-"}</div>
<div class="s">${a.count ? `${a.count} güncel ilandan` : "danışman girişi"} · ${esc(fmtDate(a.asOf))} verisi${a.todayUnit ? ` · TCMB endeksiyle bugün ${unit(a.todayUnit)}` : ""}</div>
</div>
<div class="cards">
${R && a.medianPrice ? `<div class="card"><div class="l">Tipik aylık kira</div><div class="v">${esc(formatTL(Math.round(a.medianPrice / 500) * 500))}</div><div class="s">${a.medianM2 ? `ortanca ${nf(a.medianM2)} m²` : ""}</div></div>` : ""}
${R && a.sale?.yieldPct ? `<div class="card"><div class="l">Brüt kira getirisi</div><div class="v">yıllık %${dec(a.sale.yieldPct)}</div><div class="s">${dec(a.sale.paybackYears)} yılda geri döner</div></div>` : ""}
${a.saleUnit ? `<div class="card"><div class="l">Tahmini satış m² fiyatı</div><div class="v">${unit(a.saleUnit)}</div><div class="s">ilan fiyatından %${dec(a.discount.percent)} pazarlık payı düşülerek</div></div>` : ""}
${a.q1 && a.q3 ? `<div class="card"><div class="l">İlanların orta yarısı</div><div class="v">${nf(a.q1)} - ${nf(a.q3)}</div><div class="s">TL/m²</div></div>` : ""}
${!R && a.medianM2 ? `<div class="card"><div class="l">Tipik ilan</div><div class="v">${nf(a.medianM2)} m²</div><div class="s">${a.medianPrice ? `ortanca ${esc(formatTL(Math.round(a.medianPrice / 10000) * 10000))}` : ""}</div></div>` : ""}
</div>
${sizeTable(a.bySize || [], R, !R && !!a.saleUnit)}
${agentCard}
${isDistrict ? `<div class="note">Rapordaki mahalleler (${nbRows.length}): ${esc(nbRows.map((g) => g.label).join(", "))}. Tarih, verisi en eski mahallenin tarihidir.</div>` : ""}
<div class="note">Rapor tarihi ${esc(today)}. ${R ? "İlandaki kiralar ev sahibinin istediği kiradır, anlaşılan kira değildir. Kira m² fiyatı aylık kiranın brüt alana bölünmesiyle bulunur." : "İlan fiyatları istenen fiyattır, gerçekleşen satış fiyatı değildir; tahmini satış fiyatı ilan fiyatından pazarlık payı düşülerek bulunur."}</div>
<div class="disc">${esc(disclaimer)}</div>
${footer(1)}
</section>

${
  nbPage
    ? `<section class="page">
${groupTable("Mahallelere göre", nbRows, a.medianUnit, tOpt)}
${yields.length ? `<div class="band">Mahallelere göre brüt kira getirisi</div>${metrics(yields.map((g) => [g.label, `yıllık %${dec(g.yieldPct)}`]))}` : ""}
<p class="note">"İlçeye göre" sütunu mahallenin ortanca ${R ? "m² kirasının" : "m² fiyatının"} ilçe ortancasından farkıdır. Soluk satırlar 3 ilandan azdır. Mahalleler oda ve bina yaşı dağılımı bakımından farklı olabilir; tek bir mahalle için o mahallenin raporu daha doğrudur.</p>
${footer(2)}
</section>
`
    : ""
}<section class="page">
${a.histogram.length ? `<div class="band">${R ? "m² kiralarının dağılımı" : "m² fiyatlarının dağılımı"}</div>${histogramSvg(a.histogram, a.medianUnit)}<p class="note">Koyu sütun ${area}nin ortanca ${R ? "m² kirasının" : "m² fiyatının"} bulunduğu aralık. Uç değerdeki ${a.outliers ? `${a.outliers} ilan` : "ilanlar"} hesaba katılmadı.</p>` : ""}
${groupTable("Oda sayısına göre", a.byRooms, a.medianUnit, tOpt)}
${groupTable("Bina yaşına göre", a.byAge, a.medianUnit, { ...tOpt, showPrice: false })}
${groupTable("Daire büyüklüğüne göre", a.byArea, a.medianUnit, { ...tOpt, showPrice: false })}
<p class="note">Soluk satırlar 3 ilandan azdır, ortancası tek tük ilana dayanır. Fiyat aralığı o gruptaki ilanların orta yarısıdır. "${diffHead}" sütunu grubun ${R ? "m² kirasının" : "m² fiyatının"} ${area} ortancasından farkıdır.${a.byAge.some((g) => g.mixAdjusted) ? " Bina yaşı tablosu oda tipine göre düzeltilmiştir: küçük dairelerin m² fiyatı yüksek olduğundan, 1+1 ağırlıklı bir yaş grubu aksi halde olduğundan pahalı görünürdü." : ""}</p>
${footer(2 + nbPage)}
</section>
${
  page3
    ? `<section class="page">
${hist ? `<div class="band">Mahallenin fiyat geçmişi</div>${hist}${histChanges.length ? metrics(histChanges) : ""}<p class="note">Her nokta bir güncellemedeki ortanca ilan m² fiyatıdır (${tr.points.length} güncelleme). Mahalle ortancası ilanların oda dağılımı değişince de kayabilir; oda tipine göre değişim daha sağlamdır.</p>` : ""}
${pulse.length ? `<div class="band">Piyasa nabzı</div>${metrics(pulse)}${a.direction ? `<p class="note">Piyasa yönü son iki ilan güncellemesinin karşılaştırmasından çıkarılır: ${esc(a.direction.why)}.</p>` : ""}` : ""}
${page4 ? `${footer(3 + nbPage)}</section><section class="page">` : ""}
${rentRows.length ? `<div class="band">${R ? "Satış ve getiri" : "Kira ve getiri"}</div>${metrics(rentRows)}<p class="note">Getiri, ortanca kiranın tahmini satış m² fiyatına oranıdır; aidat, vergi ve boş kalma süresi düşülmemiştir.</p>` : ""}
${
  a.closed.count >= 3
    ? `<div class="band">${R ? "Gerçekleşen kiralamalar" : "Gerçekleşen satışlar"}</div>${metrics([
        [
          `Ofisin bölgedeki ${R ? "kiralamaları" : "satışları"} (son 2 yıl)`,
          `${a.closed.count} işlem`,
        ],
        [
          R ? "Ortanca anlaşılan kira, m²" : "Ortanca gerçekleşen m² fiyatı (bugüne taşınmış)",
          unit(a.closed.medianUnitToday),
        ],
      ])}`
    : ""
}
${chart ? `<div class="band">${esc(o.city || "Türkiye")} konut fiyat endeksi (TCMB)</div>${chart.svg}<p class="note">Son 6 ay: %${esc(String(chart.m6).replace(".", ","))}${chart.y1 ? ` · son 12 ay: %${esc(String(chart.y1).replace(".", ","))}` : ""}. Endeks il/bölge geneli içindir; ${area} fiyatı farklı hızda değişebilir.</p>` : ""}
<div class="disc">${esc(disclaimer)}</div>
${footer(totalPages)}
</section>`
    : ""
}
<script>window.onload=function(){setTimeout(function(){window.print()},300)}</script>
</body></html>`;
}
