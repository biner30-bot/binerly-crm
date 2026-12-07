import React, { useMemo, useState } from "react";
import { Modal, formatTL } from "./shared";
import { RegionPaste } from "./AutoValuation";
import {
  AVM_FACTOR_DEFAULTS,
  REGION_OLD_DAYS,
  REGION_STALE_DAYS,
  normalizePlace,
} from "./priceEstimate";
import {
  analyzeNeighborhood,
  districtOptions,
  estimateForSize,
  MIN_GROUP,
  NEIGHBORHOOD_SELECTED_KEY,
  moneyShort,
  neighborhoodOptions,
  priceRange,
} from "./neighborhoodStats";
import { buildNeighborhoodReportHtml } from "./NeighborhoodReport";

const DISCLAIMER =
  "Bu rapor, bölgedeki güncel ilan fiyatlarından hazırlanan otomatik bir piyasa özetidir; Sermaye Piyasası Kurulu (SPK) mevzuatı kapsamında lisanslı değerleme uzmanınca hazırlanan bir gayrimenkul değerleme raporu DEĞİLDİR. Tek bir dairenin değeri için o daireye özel piyasa analizi yapılmalıdır.";

const SELECTED_KEY = NEIGHBORHOOD_SELECTED_KEY;
const nf = (n) => new Intl.NumberFormat("tr-TR").format(Math.round(n));
const fmtUnit = (n) => `${nf(n)} TL/m²`;
const fmtDate = (d) =>
  d ? new Date(`${String(d).slice(0, 10)}T00:00:00`).toLocaleDateString("tr-TR") : "";
const dec = (n, d = 1) => String(Math.round(n * 10 ** d) / 10 ** d).replace(".", ",");
const roundPrice = (n) => Math.round(n / 10000) * 10000;
const roundRent = (n) => Math.round(n / 500) * 500;
// Kira m² fiyatı birkaç yüz TL - "0 bin" yazmasın.
const short = (n) => (n >= 10000 ? `${nf(n / 1000)} bin` : nf(n));
const moneyShortTL = (n) => `${moneyShort(n)} TL`;
const MODE_KEY = "binerly.neighborhood.mode";
function readMode() {
  try {
    return sessionStorage.getItem(MODE_KEY) === "kiralik" ? "kiralik" : "satilik";
  } catch {
    return "satilik";
  }
}
const box = {
  border: "0.5px solid var(--border)",
  borderRadius: 8,
  padding: 12,
  marginBottom: 12,
};

function readSelected() {
  try {
    return sessionStorage.getItem(SELECTED_KEY) || "";
  } catch {
    return "";
  }
}

function Head({ icon, title, children }) {
  return (
    <div className="val-section-head">
      <i className={`ti ${icon}`} aria-hidden="true" />
      <span className="val-section-title">{title}</span>
      {children && <span style={{ marginLeft: "auto" }}>{children}</span>}
    </div>
  );
}

// Grup satırı: m² fiyatı çubuğu (en yüksek grup tam genişlik) + mahalleye göre fark.
// Orta yarı aralığı gerçek ilan fiyatlarından gelir (çarpım değil); az ilanda ortanca.
const groupPrice = (g, rent) =>
  g.priceLo != null
    ? priceRange(g.priceLo, g.priceHi, rent)
    : rent
      ? `${formatTL(roundRent(g.price))}/ay`
      : moneyShortTL(g.price);

function GroupRows({ rows, overall, showPrice, rent = false }) {
  const max = Math.max(...rows.map((g) => g.unit));
  return (
    <div className="nb-rows">
      {rows.map((g) => {
        const diff = overall ? (g.unit / overall - 1) * 100 : 0;
        return (
          <div key={g.label} className={`nb-row${g.thin ? " is-thin" : ""}`}>
            <span className="nb-row-label">
              <b>{g.label}</b>
              <small>
                {g.count} ilan{showPrice ? ` · ${nf(g.m2)} m²` : ""}
              </small>
            </span>
            <span className="nb-row-bar">
              <span style={{ width: `${(g.unit / max) * 100}%` }} />
            </span>
            <span className="nb-row-val">
              {showPrice ? (
                <>
                  <b>{groupPrice(g, rent)}</b>
                  <small>{fmtUnit(g.unit)}</small>
                </>
              ) : (
                <b>{fmtUnit(g.unit)}</b>
              )}
            </span>
            <span className={`nb-row-diff ${diff >= 0 ? "is-pos" : "is-neg"}`}>
              {diff >= 0 ? "+" : ""}
              {dec(diff, 0)}%
            </span>
          </div>
        );
      })}
    </div>
  );
}

// İlçe raporunda yer adı ve karşılaştırma kelimesi değişir.
export const placeTitle = (o) => (o.isDistrict ? `${o.district} (ilçe geneli)` : o.neighborhood);
export const areaWord = (o) => (o.isDistrict ? "ilçe" : "mahalle");

function whatsappText(a, agentName) {
  if (a.isRent) return whatsappRentText(a, agentName);
  const o = a.option;
  const lines = [
    `${o.isDistrict ? `${o.district} ilçesi` : `${o.neighborhood}${o.district ? ` (${o.district})` : ""}`} - satılık ${String(o.propertyType || "daire").toLocaleLowerCase("tr")} piyasası, ${fmtDate(a.asOf)}`,
    "",
    a.medianUnit && `Ortanca ilan fiyatı: ${fmtUnit(a.medianUnit)}`,
    a.saleUnit && `Tahmini satış fiyatı: ${fmtUnit(a.saleUnit)} (pazarlık payı düşülerek)`,
    a.medianM2 && a.medianPrice
      ? `Tipik ilan: ${nf(a.medianM2)} m², ${formatTL(roundPrice(a.medianPrice))}`
      : null,
    ...a.byRooms
      .filter((g) => !g.thin)
      .slice(0, 4)
      .map((g) => `${g.label}: ${groupPrice(g, false)} (${fmtUnit(g.unit)})`),
    ...(a.bySize.length
      ? [
          "",
          "Büyüklüğe göre ilan fiyatı:",
          ...a.bySize.map((r) => `${nf(r.m2)} m²: ${priceRange(r.lo, r.hi)}`),
        ]
      : []),
    ...(a.isDistrict
      ? [
          "",
          "Mahallelere göre (m² ilan fiyatı):",
          ...a.byNeighborhood.filter((g) => !g.thin).map((g) => `${g.label}: ${fmtUnit(g.unit)}`),
        ]
      : []),
    a.days?.tracked && `İlanlar ortanca en az ${nf(a.days.median)} gündür yayında`,
    a.trend?.enough && a.trend.total.pct != null
      ? `${fmtDate(a.trend.total.from)} tarihinden bu yana m² fiyatı: ${a.trend.total.pct >= 0 ? "+" : ""}%${dec(a.trend.total.pct)}`
      : null,
    a.rent?.yieldPct && `Brüt kira getirisi: yıllık %${dec(a.rent.yieldPct)}`,
    "",
    `${a.count} güncel ilandan hesaplanmıştır; ilan fiyatı gerçekleşen satış fiyatı değildir.`,
    agentName ? `- ${agentName}` : null,
  ];
  return lines.filter((l) => l !== null && l !== undefined && l !== false).join("\n");
}

function whatsappRentText(a, agentName) {
  const o = a.option;
  const lines = [
    `${o.isDistrict ? `${o.district} ilçesi` : `${o.neighborhood}${o.district ? ` (${o.district})` : ""}`} - kiralık ${String(o.propertyType || "daire").toLocaleLowerCase("tr")} piyasası, ${fmtDate(a.asOf)}`,
    "",
    a.medianUnit && `Ortanca kira: ${fmtUnit(a.medianUnit)} (aylık)`,
    a.medianM2 && a.medianPrice
      ? `Tipik ilan: ${nf(a.medianM2)} m², ${formatTL(roundRent(a.medianPrice))}/ay`
      : null,
    ...a.byRooms
      .filter((g) => !g.thin)
      .slice(0, 4)
      .map((g) => `${g.label}: ${groupPrice(g, true)}`),
    ...(a.bySize.length
      ? [
          "",
          "Büyüklüğe göre aylık kira:",
          ...a.bySize.map((r) => `${nf(r.m2)} m²: ${priceRange(r.lo, r.hi, true)}`),
        ]
      : []),
    ...(a.isDistrict
      ? [
          "",
          "Mahallelere göre (aylık m² kirası):",
          ...a.byNeighborhood.filter((g) => !g.thin).map((g) => `${g.label}: ${fmtUnit(g.unit)}`),
        ]
      : []),
    a.days?.tracked && `İlanlar ortanca en az ${nf(a.days.median)} gündür yayında`,
    a.sale?.yieldPct && `Brüt kira getirisi: yıllık %${dec(a.sale.yieldPct)}`,
    "",
    `${a.count} güncel kiralık ilandan hesaplanmıştır; ilandaki kira anlaşılan kira değildir.`,
    agentName ? `- ${agentName}` : null,
  ];
  return lines.filter((l) => l !== null && l !== undefined && l !== false).join("\n");
}

// Ortanca m² fiyatı zaman çizgisi; ilk ve son nokta etiketli.
function TrendChart({ points }) {
  const W = 640;
  const H = 170;
  const pad = { l: 8, r: 8, t: 22, b: 24 };
  const t = points.map((p) => new Date(`${p.asOf}T00:00:00`).getTime());
  const v = points.map((p) => p.medianM2);
  const tMin = Math.min(...t);
  const tMax = Math.max(...t);
  const vMin = Math.min(...v) * 0.97;
  const vMax = Math.max(...v) * 1.03;
  const x = (i) => pad.l + ((t[i] - tMin) / (tMax - tMin || 1)) * (W - pad.l - pad.r);
  const y = (val) => pad.t + ((vMax - val) / (vMax - vMin || 1)) * (H - pad.t - pad.b);
  const line = points.map((p, i) => `${x(i).toFixed(1)},${y(p.medianM2).toFixed(1)}`).join(" ");
  const area = `${x(0)},${H - pad.b} ${line} ${x(points.length - 1)},${H - pad.b}`;
  const last = points.length - 1;
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      width="100%"
      className="nb-trend"
      role="img"
      aria-label="Ortanca m² fiyatının zaman içindeki değişimi"
    >
      <polygon points={area} className="nb-trend-area" />
      <polyline points={line} className="nb-trend-line" />
      {points.map((p, i) => (
        <circle
          key={p.asOf}
          cx={x(i)}
          cy={y(p.medianM2)}
          r={i === last ? 4.5 : 3}
          className="nb-trend-dot"
        >
          <title>
            {fmtDate(p.asOf)}: {fmtUnit(p.medianM2)} ({p.listingCount} ilan)
          </title>
        </circle>
      ))}
      {[0, last].map((i) => (
        <g key={i}>
          <text
            x={x(i)}
            y={y(points[i].medianM2) - 9}
            textAnchor={i === 0 ? "start" : "end"}
            className="nb-trend-val"
          >
            {short(points[i].medianM2)}
          </text>
          <text x={x(i)} y={H - 6} textAnchor={i === 0 ? "start" : "end"} className="nb-trend-date">
            {fmtDate(points[i].asOf)}
          </text>
        </g>
      ))}
    </svg>
  );
}

function ChangeChip({ label, c }) {
  if (!c || c.pct == null) return null;
  const up = c.pct >= 0;
  return (
    <span
      className={`val-chip ${up ? "is-accent" : "is-warning"}`}
      title={`${fmtDate(c.from)} noktasına göre`}
    >
      <i className={`ti ${up ? "ti-trending-up" : "ti-trending-down"}`} aria-hidden="true" />
      {label}: {up ? "+" : ""}%{dec(c.pct)}
    </span>
  );
}

// İlan fiyatı ile piyasanın kabul ettiği fiyat arasındaki farkın izleri.
function SignalsSection({ a }) {
  const g = a.signals;
  if (!g) return null;
  const R = a.isRent;
  return (
    <div style={box}>
      <Head
        icon="ti-scale"
        title={R ? "Kiralanabilir kira sinyalleri" : "Satılabilir fiyat sinyalleri"}
      />
      {g.cutCount || g.removedCount ? (
        <div className="val-chips">
          {g.cutCount > 0 && (
            <span className="val-chip is-warning">
              <i className="ti ti-trending-down" aria-hidden="true" />
              {g.cutCount} ilan fiyat kırdı (%{Math.round(g.cutShare * 100)}), ortanca %
              {dec(g.cutMedianPct)} indirim
            </span>
          )}
          {g.removedCount > 0 && (
            <span className="val-chip">
              <i className="ti ti-circle-check" aria-hidden="true" />
              {g.removedCount} ilan yayından kalktı
              {g.removedMedianUnit
                ? ` · kalkmadan önce ortanca ${fmtUnit(g.removedMedianUnit)}`
                : ""}
            </span>
          )}
          {g.removedVsActivePct != null && (
            <span className={`val-chip ${g.removedVsActivePct < 0 ? "is-accent" : ""}`}>
              <i className="ti ti-arrows-diff" aria-hidden="true" />
              Kalkanlar aktif ilanlardan %{dec(Math.abs(g.removedVsActivePct))}{" "}
              {g.removedVsActivePct < 0 ? "ucuz" : "pahalı"}
            </span>
          )}
          {g.removedMedianDays != null && (
            <span className="val-chip">
              <i className="ti ti-clock" aria-hidden="true" />
              Kalkanlar ortanca {nf(g.removedMedianDays)} gün yayında kaldı
            </span>
          )}
        </div>
      ) : null}
      <p className="nb-note" style={g.cutCount || g.removedCount ? undefined : { margin: 0 }}>
        {g.enough
          ? R
            ? "Kira kıran ve yayından kalkan ilanlar, ev sahibi beklentisi ile kiracının kabul ettiği kira arasındaki farkı gösterir. Kalkanların bir kısmı kiralanmadan geri çekilmiş olabilir - kesin kira değildir."
            : "Fiyat kıran ve yayından kalkan ilanlar, satıcı beklentisi ile piyasanın kabul ettiği fiyat arasındaki farkı gösterir. Kalkanların bir kısmı satılmadan geri çekilmiş olabilir - kesin satış fiyatı değildir."
          : "Henüz yeterli sinyal yok (en az 5 fiyat kıran ya da yayından kalkan ilan). Aynı aramayı tek sayfa ve filtresiz olarak 1-2 haftada bir yeniden yapıştırın - fiyat kıran ve yayından kalkan ilanlar birikir; piyasanın gerçekte kabul ettiği fiyat buradan okunur."}
      </p>
    </div>
  );
}

function HistorySection({ a }) {
  const tr = a.trend;
  if (!tr) return null;
  const pts = tr.points;
  return (
    <div style={box}>
      <Head icon="ti-timeline" title="Mahalle geçmişi">
        {pts.length > 0 && (
          <span style={{ fontSize: 11.5, color: "var(--text-muted)", fontWeight: 400 }}>
            {pts.length} güncelleme · {fmtDate(pts[0].asOf)} tarihinden beri
          </span>
        )}
      </Head>
      {pts.length >= 2 ? (
        <>
          <TrendChart points={pts} />
          <div className="val-chips">
            <ChangeChip label="Takip başından beri" c={tr.total} />
            <ChangeChip label="Son 3 ay" c={tr.m3} />
            <ChangeChip label="Son 6 ay" c={tr.m6} />
            <ChangeChip label="Son 12 ay" c={tr.m12} />
            {tr.stock.from != null && tr.stock.to != null && (
              <span className="val-chip">
                <i className="ti ti-stack-2" aria-hidden="true" />
                İlan sayısı {tr.stock.from} → {tr.stock.to}
              </span>
            )}
          </div>
          {tr.rooms.length > 0 && (
            <div className="val-chips">
              {tr.rooms.map((r) => (
                <ChangeChip key={r.label} label={r.label} c={r} />
              ))}
            </div>
          )}
          <p className="nb-note">
            Her nokta bir güncellemedeki ortanca ilan m² fiyatıdır. Mahalle ortancası, ilanların oda
            dağılımı değişince de kayabilir - oda tipine göre değişim daha sağlamdır.
            {!tr.enough && " Noktalar arası 1 haftadan kısa, eğilim henüz anlamlı değil."}
          </p>
        </>
      ) : (
        <p className="nb-note" style={{ margin: 0 }}>
          {pts.length === 1
            ? `Takip ${fmtDate(pts[0].asOf)} tarihinde başladı (${fmtUnit(pts[0].medianM2)}). `
            : ""}
          Aynı aramayı 1-2 haftada bir "Güncelle" ile yeniden yapıştırın - her güncelleme bir nokta
          ekler; fiyatın mahallede nasıl değiştiği burada ve PDF raporda grafik olarak görünür.
        </p>
      )}
    </div>
  );
}

export function NeighborhoodAnalysisTab({
  regionPrices = [],
  properties = [],
  offers = [],
  prospects = [],
  marketIndex = [],
  companySettings,
  agent,
  onSaveRegion,
  notify,
}) {
  const options = useMemo(() => neighborhoodOptions(regionPrices), [regionPrices]);
  const [mode, setModeState] = useState(readMode);
  const setMode = (m) => {
    setModeState(m);
    try {
      sessionStorage.setItem(MODE_KEY, m);
    } catch {
      // sadece kolaylık
    }
  };
  const allDistricts = useMemo(() => districtOptions(regionPrices), [regionPrices]);
  const districts = allDistricts.filter(
    (o) => (mode === "kiralik" ? o.rentCount : o.saleCount) >= 2,
  );
  const [selected, setSelected] = useState(readSelected);
  const [adding, setAdding] = useState(null);
  const select = (key) => {
    setSelected(key);
    try {
      sessionStorage.setItem(SELECTED_KEY, key);
    } catch {
      // sadece kolaylık
    }
  };
  const option =
    districts.find((o) => o.key === selected) ||
    options.find((o) => o.key === selected) ||
    options[0] ||
    null;
  const factors = {
    ...AVM_FACTOR_DEFAULTS,
    ...(companySettings?.realEstateSettings?.avmFactors || {}),
  };
  const a = useMemo(
    () =>
      option
        ? analyzeNeighborhood({
            option,
            mode,
            properties,
            marketIndex,
            factors,
            offers,
            prospects,
          })
        : null,
    // factors her çizimde yeni nesne - içeriği değişmedikçe yeniden hesaplanmasın
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [option, mode, properties, offers, prospects, marketIndex, JSON.stringify(factors)],
  );

  const openReport = () => {
    const win = window.open("", "_blank");
    if (!win) {
      notify("Rapor penceresi açılamadı - tarayıcının açılır pencere iznini kontrol edin.");
      return;
    }
    win.document.open();
    win.document.write(
      buildNeighborhoodReportHtml({
        a,
        companySettings,
        agent,
        marketIndex,
        disclaimer: DISCLAIMER,
      }),
    );
    win.document.close();
  };

  return (
    <div>
      <h2 style={{ fontSize: 20, margin: "0 0 4px" }}>Mahalle Analizi</h2>
      <p style={{ fontSize: 13, color: "var(--text-muted)", margin: "0 0 12px" }}>
        Bir daire girmeden mahallenin piyasasını görün: oda tipine, bina yaşına ve büyüklüğe göre
        fiyatlar, yayında kalma süresi, kira getirisi. Mal sahibi adayına PDF rapor verin.
      </p>

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
        <div role="group" aria-label="Rapor türü" style={{ display: "flex", gap: 4 }}>
          {[
            ["satilik", "Satılık"],
            ["kiralik", "Kiralık"],
          ].map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={mode === id}
              onClick={() => setMode(id)}
              style={
                mode === id
                  ? { background: "var(--fill-accent)", color: "var(--on-accent)", border: "none" }
                  : undefined
              }
            >
              {label}
            </button>
          ))}
        </div>
        {options.length > 0 && (
          <select
            value={adding === "new" ? "__new__" : option?.key || ""}
            onChange={(e) => {
              if (e.target.value === "__new__") {
                setAdding("new");
                return;
              }
              select(e.target.value);
              setAdding(null);
            }}
            style={{ flex: "1 1 260px", maxWidth: 460 }}
            aria-label="Mahalle veya ilçe"
          >
            <optgroup label="Mahalle">
              {options.map((o) => (
                <option key={o.key} value={o.key}>
                  {o.neighborhood}
                  {o.district ? ` - ${o.district}` : ""} · {o.propertyType} · {fmtDate(o.latest)}
                </option>
              ))}
            </optgroup>
            {districts.length > 0 && (
              <optgroup label="İlçe raporu">
                {districts.map((o) => (
                  <option key={o.key} value={o.key}>
                    {o.district} - tüm ilçe (
                    {(mode === "kiralik" ? o.rentParts : o.saleParts).length} mahalle) ·{" "}
                    {o.propertyType}
                  </option>
                ))}
              </optgroup>
            )}
            <option value="__new__">+ Yeni mahalle ekle</option>
          </select>
        )}
        {options.length > 0 && (
          <button
            type="button"
            onClick={() => setAdding((v) => (v === "update" ? null : "update"))}
            title="Aynı aramayı yeniden yapıştırın - fiyat geçmişine yeni nokta eklenir"
          >
            <i className="ti ti-refresh" aria-hidden="true" /> Güncelle
          </button>
        )}
        <button
          type="button"
          className={adding === "new" ? undefined : "nb-new-btn"}
          onClick={() => setAdding((v) => (v === "new" ? null : "new"))}
        >
          <i className={`ti ${adding === "new" ? "ti-x" : "ti-plus"}`} aria-hidden="true" />{" "}
          {adding === "new" ? "Kapat" : "Yeni mahalle"}
        </button>
      </div>

      {(adding || options.length === 0) && (
        <div style={box}>
          <p style={{ fontSize: 12.5, color: "var(--text-secondary)", margin: "0 0 8px" }}>
            {adding === "update" && option?.isDistrict ? (
              <>
                <b>{option.district}</b> için Sahibinden'de ilçeyi seçip mahalle seçmeden arayın,
                tüm sayfaları yapıştırın - ilanlar mahallelere kendiliğinden ayrılır ve her mahalle
                ayrı güncellenir.
              </>
            ) : adding === "update" && option ? (
              <>
                <b>{option.neighborhood}</b> için Sahibinden'deki aynı aramayı yeniden açıp
                yapıştırın. Her güncelleme mahallenin fiyat geçmişine bir nokta ekler ve ilanların
                gerçek yayın süresi buradan ölçülür.
              </>
            ) : (
              <>
                Sahibinden'de yeni mahalleyi ve emlak tipini seçip arama sonucunu (liste görünümü)
                Ctrl+A, Ctrl+C ile kopyalayıp yapıştırın. Tüm sayfaları ve kiralık aramayı da
                eklerseniz sonuç daha doğru olur. Eklenen mahalle Piyasa Analizi'nde de kullanılır.
                İlçe raporu için mahalle seçmeden ilçe genelinde arayın - ilanlar mahallelere
                ayrılır, 2 ve üzeri mahalle olunca listede "İlçe raporu" çıkar.
              </>
            )}
          </p>
          <RegionPaste
            regionPrices={regionPrices}
            subject={{}}
            onSaveRegion={onSaveRegion}
            notify={notify}
            onParsedLocation={(r) => {
              setAdding(null);
              const key = [
                normalizePlace(r.city),
                normalizePlace(r.district),
                normalizePlace(r.neighborhood),
                String(r.propertyType || "Daire").toLocaleLowerCase("tr"),
              ].join("|");
              select(key);
            }}
          />
        </div>
      )}

      {a && (
        <Analysis
          a={a}
          agent={agent}
          onReport={openReport}
          onSwitchMode={() => setMode(mode === "kiralik" ? "satilik" : "kiralik")}
          onUpdate={() => {
            setAdding("update");
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
        />
      )}
    </div>
  );
}

const daysSince = (d) =>
  d ? Math.floor((Date.now() - new Date(`${String(d).slice(0, 10)}T00:00:00`)) / 86400000) : 0;

function SizeSection({ a }) {
  const R = a.isRent;
  const [m2, setM2] = useState("");
  const est = estimateForSize(a, m2);
  const money = (n) => (R ? `${formatTL(roundRent(n))}/ay` : `${moneyShortTL(n)}`);
  return (
    <div style={box}>
      <Head icon="ti-calculator" title="Büyüklüğe göre fiyat" />
      {a.bySize.length > 0 && (
        <div className="nb-rows">
          {a.bySize.map((r) => (
            <div key={r.m2} className="nb-row nb-port">
              <span className="nb-row-label">
                <b>{nf(r.m2)} m²</b>
                <small>{r.count} benzer ilan</small>
              </span>
              <span className="nb-row-val">
                <b>{priceRange(r.lo, r.hi, R)}</b>
                <small>
                  ortanca {money(r.mid)}
                  {r.sale ? ` · tahmini satış ${moneyShortTL(r.sale)}` : ""}
                </small>
              </span>
              <span />
            </div>
          ))}
        </div>
      )}
      <div
        style={{
          display: "flex",
          gap: 10,
          alignItems: "center",
          flexWrap: "wrap",
          marginTop: a.bySize.length ? 12 : 0,
        }}
      >
        <label htmlFor="nb-size-m2" style={{ fontSize: 13, fontWeight: 600 }}>
          Evin brüt m²'si
        </label>
        <input
          id="nb-size-m2"
          type="number"
          inputMode="numeric"
          min={20}
          value={m2}
          placeholder="örn. 120"
          onChange={(e) => setM2(e.target.value)}
          style={{ width: 110 }}
        />
        {est && (
          <span style={{ fontSize: 13 }}>
            İlanlarda <b>{priceRange(est.lo, est.hi, R)}</b> (ortanca {money(est.mid)})
            {est.sale ? (
              <>
                {" "}
                · pazarlık sonrası tahmini satış <b>{moneyShortTL(est.sale)}</b>
              </>
            ) : null}
          </span>
        )}
      </div>
      <p className="nb-note">
        Aralık, ilanların orta yarısıdır.{" "}
        {est && !est.similar
          ? `${nf(est.m2)} m² civarında yeterli ilan yok - en yakın büyüklükteki ${est.count} ilandan (${nf(est.nearFrom)}-${nf(est.nearTo)} m²) hesaplandı, daha az kesin.`
          : `Benzer büyüklükteki (-%20/+%25) ilanların m² ${R ? "kirasından" : "fiyatından"} hesaplanır; büyük evin m² ${R ? "kirası" : "fiyatı"} düştüğü için genel ortancayla çarpmaktan daha doğrudur.`}{" "}
        Tek bir evin değeri için o eve özel piyasa analizi yapın.
      </p>
    </div>
  );
}

function Analysis({ a, agent, onReport, onUpdate, onSwitchMode }) {
  const R = a.isRent;
  const o = a.option;
  const c = a.confidence;
  // Piyasa Analizi'ndeki kuralın aynısı: 30 günü geçen veriyle müşteriye bir şey
  // gitmeden önce danışmana sorulur (ilan fiyatları yüksek enflasyonda hızlı kayıyor).
  const primAge = a.asOf ? daysSince(a.asOf) : 0;
  const sec = R ? a.sale : a.rent;
  const secAge = sec?.asOf ? daysSince(sec.asOf) : 0;
  const staleDays = Math.max(primAge, secAge);
  const saleAge = R ? secAge : primAge;
  const rentAge = R ? primAge : secAge;
  const stale = staleDays > REGION_STALE_DAYS;
  const [pending, setPending] = useState(null);
  const sendWhatsApp = () =>
    window.open(
      `https://wa.me/?text=${encodeURIComponent(whatsappText(a, agent?.name))}`,
      "_blank",
      "noopener,noreferrer",
    );
  const share = (kind) => {
    if (stale) {
      setPending(kind);
      return;
    }
    if (kind === "pdf") onReport();
    else sendWhatsApp();
  };
  const toneVar = {
    success: "var(--text-success)",
    warning: "var(--text-warning)",
    danger: "var(--text-danger)",
  }[c.tone];
  // Ana veri var mı (satılık raporda satılık, kiralık raporda kiralık ilanlar).
  const hasSale = !!a.medianUnit;
  const area = areaWord(o);

  return (
    <>
      <div className="val-result" style={{ ...box, borderWidth: 1 }}>
        <div className="val-region-title" style={{ marginBottom: 12 }}>
          <i className="ti ti-map-pin" aria-hidden="true" />
          <b>{placeTitle(o)}</b>
          <span>{R ? "Kiralık" : "Satılık"}</span>
          {o.isDistrict ? (
            <span>{a.byNeighborhood.length} mahalle</span>
          ) : (
            o.district && <span>{o.district}</span>
          )}
          <span>{o.propertyType}</span>
          {a.asOf && <span>{fmtDate(a.asOf)} verisi</span>}
          <span className={`nb-conf is-${c.tone}`}>
            <i className="ti ti-shield-check" aria-hidden="true" /> Güven: {c.level}
          </span>
          {hasSale && (
            <span
              style={{
                marginLeft: "auto",
                display: "flex",
                gap: 6,
                padding: 0,
                border: 0,
                background: "none",
              }}
            >
              <button type="button" style={{ fontSize: 12.5 }} onClick={() => share("pdf")}>
                <i className={`ti ${stale ? "ti-lock" : "ti-file-type-pdf"}`} aria-hidden="true" />{" "}
                PDF rapor
              </button>
              <button
                type="button"
                className={`nb-wa${stale ? " is-locked" : ""}`}
                onClick={() => share("wa")}
              >
                <i className={`ti ${stale ? "ti-lock" : "ti-brand-whatsapp"}`} aria-hidden="true" />{" "}
                WhatsApp
              </button>
            </span>
          )}
        </div>

        {stale && (
          <div className={`nb-stale ${staleDays > REGION_OLD_DAYS ? "is-old" : ""}`}>
            <span>
              <i className="ti ti-alert-triangle" aria-hidden="true" />{" "}
              {saleAge > REGION_STALE_DAYS && `Satılık ilan verisi ${saleAge} gün önce alındı. `}
              {rentAge > REGION_STALE_DAYS && `Kiralık ilan verisi ${rentAge} gün önce alındı. `}
              Fiyatlar bu sürede değişmiş olabilir - güncellenene kadar PDF ve WhatsApp kapalı.
              Sahibinden'deki aynı aramayı yeniden yapıştırın.
              {a.todayUnit && ` TCMB endeksiyle bugüne taşınmış tahmin: ${fmtUnit(a.todayUnit)}.`}
            </span>
            <button type="button" onClick={onUpdate}>
              <i className="ti ti-refresh" aria-hidden="true" /> Şimdi güncelle
            </button>
          </div>
        )}
        {pending && (
          <Modal title="Mahalle verisi eski" onClose={() => setPending(null)}>
            <p
              style={{
                fontSize: 14,
                color: "var(--text-secondary)",
                lineHeight: 1.5,
                marginTop: 0,
              }}
            >
              Bu {pending === "pdf" ? "rapor" : "özet"} {staleDays} gün önce alınmış ilanlara
              dayanıyor. {REGION_STALE_DAYS} günden eski veriyle müşteriye rapor verilmez - fiyatlar
              bu sürede değişmiş olabilir. Sahibinden'deki aynı aramayı yeniden yapıştırın (1-2
              dakika), sonra gönderin.
            </p>
            <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", flexWrap: "wrap" }}>
              <button type="button" onClick={() => setPending(null)}>
                Kapat
              </button>
              <button
                type="button"
                onClick={() => {
                  setPending(null);
                  onUpdate();
                }}
                style={{
                  background: "var(--fill-accent)",
                  color: "var(--on-accent)",
                  border: "none",
                }}
              >
                Şimdi güncelle
              </button>
            </div>
          </Modal>
        )}

        {!hasSale ? (
          <p style={{ fontSize: 13, color: "var(--text-muted)", margin: 0 }}>
            {o.isDistrict
              ? `Bu ilçede son ${REGION_STALE_DAYS} günde güncellenmiş ${R ? "kiralık" : "satılık"} mahalle verisi yok. İlçe genelinde ${R ? "kiralık " : ""}aramayı yeniden yapıştırın.`
              : R
                ? "Bu mahalle için kiralık ilan verisi yok. Sahibinden'de Kiralık seçip aramayı yapıştırın."
                : "Bu mahalle için satılık ilan verisi yok. Satılık aramayı da yapıştırın."}{" "}
            {(R ? o.sale?.length || o.saleParts?.length : o.rent?.length || o.rentParts?.length) >
              0 && (
              <button type="button" style={{ fontSize: 12.5 }} onClick={onSwitchMode}>
                {R ? "Satılık raporunu aç" : "Kiralık raporunu aç"}
              </button>
            )}
          </p>
        ) : (
          <>
            <div className="val-stats">
              <div className="val-stat is-main">
                <span>{R ? "Ortanca kira (aylık)" : "Ortanca ilan fiyatı"}</span>
                <b>{fmtUnit(a.medianUnit)}</b>
                <small>
                  {a.todayUnit
                    ? `TCMB endeksiyle bugün ${fmtUnit(a.todayUnit)}`
                    : a.count
                      ? `${a.count} ilandan${a.outliers ? `, ${a.outliers} uç ilan hariç` : ""}`
                      : "elle girildi"}
                </small>
              </div>
              {a.saleUnit && (
                <div className="val-stat">
                  <span>Tahmini satış</span>
                  <b>{fmtUnit(a.saleUnit)}</b>
                  <small>
                    %{dec(a.discount.percent)} pazarlık payı
                    {a.discount.source === "office"
                      ? ` (ofisin ${a.discount.count} satışından)`
                      : " (ayar)"}
                  </small>
                </div>
              )}
              {a.q1 && a.q3 && (
                <div className="val-stat">
                  <span>İlanların orta yarısı</span>
                  <b>
                    {short(a.q1)}-{short(a.q3)}
                  </b>
                  <small>TL/m²</small>
                </div>
              )}
              {R && a.sale?.yieldPct && (
                <div className="val-stat">
                  <span>Brüt kira getirisi</span>
                  <b>%{dec(a.sale.yieldPct)}</b>
                  <small>yıllık · {dec(a.sale.paybackYears)} yılda geri döner</small>
                </div>
              )}
              {a.medianM2 && (
                <div className="val-stat">
                  <span>Tipik ilan</span>
                  <b>{nf(a.medianM2)} m²</b>
                  <small>
                    {a.medianPrice
                      ? R
                        ? `${formatTL(roundRent(a.medianPrice))}/ay`
                        : formatTL(roundPrice(a.medianPrice))
                      : ""}
                  </small>
                </div>
              )}
            </div>

            <div
              className={`val-need nb-conf-box is-${c.tone}${c.tone === "success" ? " is-ok" : ""}`}
            >
              <div className="val-need-head">
                <i className="ti ti-shield-check" aria-hidden="true" style={{ color: toneVar }} />
                <span>
                  Sonucun güvenilirliği: <b>{c.level}</b> - {c.reasons.join(", ")}.
                  {a.sources > 1 &&
                    !a.isDistrict &&
                    ` Ofisteki ${a.sources} ayrı kayıt ilan numarasıyla birleştirildi (aynı ilan bir kez sayıldı).`}
                </span>
              </div>
              {c.tips.length > 0 && (
                <ul className="nb-tips">
                  {c.tips.map((t) => (
                    <li key={t}>{t}</li>
                  ))}
                </ul>
              )}
            </div>
          </>
        )}
      </div>

      {hasSale && a.sizePoints.length >= MIN_GROUP && <SizeSection a={a} />}

      {hasSale && a.isDistrict && a.byNeighborhood.length > 0 && (
        <div style={box}>
          <Head icon="ti-map-2" title="Mahallelere göre" />
          <GroupRows rows={a.byNeighborhood} overall={a.medianUnit} showPrice rent={R} />
          {a.byNeighborhood.some((g) => g.yieldPct) && (
            <div className="val-chips">
              {a.byNeighborhood
                .filter((g) => g.yieldPct)
                .map((g) => (
                  <span key={g.label} className="val-chip">
                    <b>{g.label}</b> kira getirisi %{dec(g.yieldPct)}
                  </span>
                ))}
            </div>
          )}
          <p className="nb-note">
            Yüzde, mahallenin {R ? "m² kirasının" : "m² fiyatının"} ilçe ortancasından farkıdır.
            Mahalleler oda ve yaş dağılımı bakımından farklı olabilir - tek bir mahalle için o
            mahallenin raporunu açın.
            {a.staleParts.length > 0 &&
              ` Verisi ${REGION_STALE_DAYS} günden eski olduğu için dahil edilmeyen: ${a.staleParts.map((p) => p.neighborhood).join(", ")}.`}
          </p>
        </div>
      )}

      {hasSale && a.histogram.length > 0 && (
        <div style={box}>
          <Head
            icon="ti-chart-bar"
            title={R ? "m² kiralarının dağılımı" : "m² fiyatlarının dağılımı"}
          />
          <div className="val-hist nb-hist">
            {(() => {
              const max = Math.max(1, ...a.histogram.map((b) => b.count));
              return a.histogram.map((b) => {
                const isMed = a.medianUnit >= b.from && a.medianUnit <= b.to;
                return (
                  <div
                    key={b.from}
                    className={`val-hist-col${isMed ? " is-subject" : ""}${b.count ? "" : " is-empty"}`}
                    title={`${fmtUnit(b.from)} - ${fmtUnit(b.to)}: ${b.count} ilan`}
                  >
                    <span className="val-hist-n">{b.count}</span>
                    <span className="val-hist-bar">
                      <span style={{ height: `${(b.count / max) * 100}%` }} />
                    </span>
                    <span className="val-hist-label">{short(b.from)}</span>
                  </div>
                );
              });
            })()}
          </div>
          <p className="nb-note">
            Koyu sütun ortancanın bulunduğu aralık.
            {a.p10 && a.p90
              ? ` İlanların %80'i ${fmtUnit(a.p10)} ile ${fmtUnit(a.p90)} arasında.`
              : ""}
          </p>
        </div>
      )}

      {hasSale && a.byRooms.length > 0 && (
        <div style={box}>
          <Head icon="ti-layout-grid" title="Oda sayısına göre" />
          <GroupRows rows={a.byRooms} overall={a.medianUnit} showPrice rent={R} />
        </div>
      )}

      {hasSale && (a.byAge.length > 0 || a.byArea.length > 0) && (
        <div className="nb-two">
          {a.byAge.length > 0 && (
            <div style={box}>
              <Head icon="ti-building" title="Bina yaşına göre" />
              <GroupRows rows={a.byAge} overall={a.medianUnit} />
              <p className="nb-note">
                {a.agedCount}/{a.count} ilanın yaşı biliniyor.
                {a.byAge.some((g) => g.mixAdjusted) &&
                  " Oda tipine göre düzeltildi: 1+1'i çok olan grup, küçük dairenin m² fiyatı yüksek olduğu için pahalı görünmesin."}
              </p>
            </div>
          )}
          {a.byArea.length > 0 && (
            <div style={box}>
              <Head icon="ti-ruler-measure" title="Büyüklüğe göre" />
              <GroupRows rows={a.byArea} overall={a.medianUnit} />
              <p className="nb-note">
                Büyük dairelerde m² {R ? "kirası" : "fiyatı"} genelde düşer.
              </p>
            </div>
          )}
        </div>
      )}
      {hasSale && (
        <p className="nb-note" style={{ margin: "-4px 0 12px" }}>
          Soluk satırlar {MIN_GROUP} ilandan azdır - ortancası tek tük ilana dayanır. Yüzde, grubun{" "}
          {R ? "m² kirasının" : "m² fiyatının"} {area} ortancasından farkıdır.
        </p>
      )}

      {(a.days || a.moves) && (
        <div style={box}>
          <Head icon="ti-activity" title="Piyasa nabzı">
            {a.direction && (
              <span className={`val-chip nb-dir is-${a.direction.tone}`} title={a.direction.why}>
                {a.direction.label}
              </span>
            )}
          </Head>
          <div className="val-chips">
            {a.days && (
              <>
                <span className="val-chip">
                  <i className="ti ti-clock" aria-hidden="true" />
                  {a.days.tracked
                    ? `Ortanca en az ${nf(a.days.median)} gündür yayında`
                    : `İlan tarihi ortanca ${nf(a.days.median)} gün önce`}
                </span>
                {a.days.over90 != null && (
                  <span
                    className={`val-chip${a.days.over90 / a.days.total >= 0.3 ? " is-warning" : ""}`}
                  >
                    <i className="ti ti-hourglass" aria-hidden="true" />
                    {a.days.over90} ilan 90 günü geçti
                  </span>
                )}
              </>
            )}
            {a.moves && (
              <>
                <span className="val-chip is-accent">
                  <i className="ti ti-plus" aria-hidden="true" />
                  {a.moves.newCount} yeni ilan
                </span>
                <span className={`val-chip${a.moves.dropCount ? " is-warning" : ""}`}>
                  <i className="ti ti-trending-down" aria-hidden="true" />
                  {a.moves.dropCount
                    ? `${a.moves.dropCount} ilan fiyat düşürdü (ort. %${dec(a.moves.dropAvgPct)})`
                    : "Fiyat düşüren yok"}
                </span>
                {a.moves.removedCount != null && (
                  <span className="val-chip">
                    <i className="ti ti-circle-x" aria-hidden="true" />
                    {a.moves.removedCount} ilan yayından kalktı
                  </span>
                )}
              </>
            )}
          </div>
          {a.direction && (
            <p className="nb-note">
              {a.direction.label}: {a.direction.why}.
            </p>
          )}
          {a.days && (
            <p className="nb-note">
              {a.days.tracked
                ? `Yayın süresi ilanın ilk görüldüğü günden sayılır (takip ${fmtDate(a.days.trackedSince)} tarihinden beri). Sahibinden'deki tarih ilan yenilenince değiştiği için ona bakılmaz.`
                : `Sahibinden'deki tarih ilan yenilenince değişir - bu sayı "evler ${nf(a.days.median)} günde ${R ? "kiralanıyor" : "satılıyor"}" demek değildir. Aynı arama 2 hafta boyunca güncellenince gerçek yayın süresi görünür.`}
            </p>
          )}
          {!a.moves && (
            <p className="nb-note">
              Aynı aramayı birkaç gün sonra tekrar yapıştırınca yeni gelen, fiyat düşüren ve kalkan
              ilanlar burada görünür.
            </p>
          )}
        </div>
      )}

      <SignalsSection a={a} />

      <HistorySection a={a} />

      <div className="nb-two">
        <div style={box}>
          <Head icon="ti-key" title={R ? "Satış ve getiri" : "Kira ve getiri"} />
          {R ? (
            a.sale ? (
              <div className="val-stats nb-stats-3">
                <div className="val-stat">
                  <span>Satılık ilan</span>
                  <b>{fmtUnit(a.sale.unit)}</b>
                  <small>
                    {a.sale.count} ilan · pazarlık sonrası {fmtUnit(a.sale.saleUnit)}
                  </small>
                </div>
                {a.sale.yieldPct && (
                  <div className="val-stat is-main">
                    <span>Brüt kira getirisi</span>
                    <b>%{dec(a.sale.yieldPct)}</b>
                    <small>yıllık</small>
                  </div>
                )}
                {a.sale.paybackYears && (
                  <div className="val-stat">
                    <span>Geri dönüş</span>
                    <b>{dec(a.sale.paybackYears)} yıl</b>
                    <small>kirayla</small>
                  </div>
                )}
              </div>
            ) : (
              <p className="nb-note" style={{ margin: 0 }}>
                Aynı {area === "ilçe" ? "ilçenin" : "mahallenin"} satılık arama sonucunu da
                yapıştırın; brüt kira getirisi ve geri dönüş süresi hesaplanır.
              </p>
            )
          ) : a.rent ? (
            <>
              <div className="val-stats nb-stats-3">
                <div className="val-stat">
                  <span>Ortanca kira</span>
                  <b>{nf(a.rent.unit)} TL/m²</b>
                  <small>aylık · {a.rent.count} ilan</small>
                </div>
                {a.rent.yieldPct && (
                  <div className="val-stat is-main">
                    <span>Brüt kira getirisi</span>
                    <b>%{dec(a.rent.yieldPct)}</b>
                    <small>yıllık</small>
                  </div>
                )}
                {a.rent.paybackYears && (
                  <div className="val-stat">
                    <span>Geri dönüş</span>
                    <b>{dec(a.rent.paybackYears)} yıl</b>
                    <small>kirayla</small>
                  </div>
                )}
              </div>
              {a.rent.byRooms.filter((g) => !g.thin).length > 0 && (
                <div className="val-chips">
                  {a.rent.byRooms
                    .filter((g) => !g.thin)
                    .map((g) => (
                      <span key={g.label} className="val-chip">
                        <b>{g.label}</b> {formatTL(Math.round(g.price / 500) * 500)}/ay
                      </span>
                    ))}
                </div>
              )}
            </>
          ) : (
            <p className="nb-note" style={{ margin: 0 }}>
              Aynı {area === "ilçe" ? "ilçenin" : "mahallenin"} kiralık arama sonucunu da yapıştırın
              (yukarıdaki "Güncelle" ile, Sahibinden'de Kiralık seçerek); kira, getiri ve geri dönüş
              süresi hesaplanır.
            </p>
          )}
        </div>

        <div style={box}>
          <Head
            icon="ti-receipt"
            title={R ? "Gerçekleşen kiralamalarınız" : "Gerçekleşen satışlarınız"}
          />
          {a.closed.count > 0 ? (
            <>
              <div className="val-stats nb-stats-3">
                <div className="val-stat">
                  <span>İşlem</span>
                  <b>{a.closed.count}</b>
                  <small>son 2 yıl</small>
                </div>
                <div className="val-stat is-main">
                  <span>Ortanca gerçekleşen</span>
                  <b>{fmtUnit(a.closed.medianUnitToday)}</b>
                  <small>{R ? "anlaşılan kira, m²" : "bugüne taşınmış"}</small>
                </div>
                {a.medianUnit && (
                  <div className="val-stat">
                    <span>İlana göre</span>
                    <b>
                      {a.closed.medianUnitToday >= a.medianUnit ? "+" : ""}
                      {dec((a.closed.medianUnitToday / a.medianUnit - 1) * 100, 0)}%
                    </b>
                    <small>{R ? "kira pazarlığı" : "gerçek pazarlık"}</small>
                  </div>
                )}
              </div>
              {a.closed.count < 3 && (
                <p className="nb-note">
                  Tek tek {R ? "kira" : "satış fiyatı"} başkasının bilgisidir - PDF raporda en az 3
                  işlem olunca ortanca olarak görünür.
                </p>
              )}
            </>
          ) : (
            <p className="nb-note" style={{ margin: 0 }}>
              {R
                ? `Bu ${area}de anlaşılan kirası girilmiş kiralamanız yok. Portföy "Kiralandı" olunca anlaşılan kirayı girin - ilandaki kira ile gerçek kira arasındaki fark burada ölçülür.`
                : `Bu ${area}de gerçekleşen fiyatı girilmiş satışınız yok. Portföy "Satıldı" olunca gerçekleşen fiyatı girin - ilan ile gerçek satış arasındaki fark burada ölçülür.`}
            </p>
          )}
        </div>
      </div>

      {a.portfolio.length > 0 && (
        <div style={box}>
          <Head
            icon="ti-building-estate"
            title={`Bu ${area}deki ${R ? "kiralık " : ""}portföyünüz`}
          />
          <div className="nb-rows">
            {a.portfolio.map(({ property: p, unit, diffPct }) => (
              <div key={p.id} className="nb-row nb-port">
                <span className="nb-row-label">
                  <b>{p.title}</b>
                  <small>
                    {p.roomCount || ""} {p.grossM2 ? `· ${p.grossM2} m²` : ""} ·{" "}
                    {formatTL(Number(p.price))}
                  </small>
                </span>
                <span className="nb-row-val">
                  <b>{fmtUnit(unit)}</b>
                </span>
                <span
                  className={`nb-row-diff ${diffPct > 10 ? "is-neg" : diffPct < -10 ? "is-pos" : ""}`}
                >
                  {diffPct >= 0 ? "+" : ""}
                  {dec(diffPct, 0)}%
                </span>
              </div>
            ))}
          </div>
          <p className="nb-note">
            Yüzde, ilan {R ? "m² kiranızın" : "m² fiyatınızın"} {area} ortancasından farkıdır. Yaş,
            kat ve özellik farkı hesaba katılmaz - tek bir dairenin doğru fiyatı için Piyasa
            Analizi'ni kullanın.
          </p>
        </div>
      )}
      <p className="nb-note">{DISCLAIMER}</p>
    </>
  );
}
