import React, { useMemo, useState } from "react";
import { formatTL } from "./shared";
import { RegionPaste } from "./AutoValuation";
import { AVM_FACTOR_DEFAULTS, normalizePlace } from "./priceEstimate";
import { analyzeNeighborhood, MIN_GROUP, neighborhoodOptions } from "./neighborhoodStats";
import { buildNeighborhoodReportHtml } from "./NeighborhoodReport";

const DISCLAIMER =
  "Bu rapor, mahalledeki güncel ilan fiyatlarından hazırlanan otomatik bir piyasa özetidir; Sermaye Piyasası Kurulu (SPK) mevzuatı kapsamında lisanslı değerleme uzmanınca hazırlanan bir gayrimenkul değerleme raporu DEĞİLDİR. Tek bir dairenin değeri için o daireye özel piyasa analizi yapılmalıdır.";

const SELECTED_KEY = "binerly.neighborhood.selected";
const nf = (n) => new Intl.NumberFormat("tr-TR").format(Math.round(n));
const fmtUnit = (n) => `${nf(n)} TL/m²`;
const fmtDate = (d) =>
  d ? new Date(`${String(d).slice(0, 10)}T00:00:00`).toLocaleDateString("tr-TR") : "";
const dec = (n, d = 1) => String(Math.round(n * 10 ** d) / 10 ** d).replace(".", ",");
const roundPrice = (n) => Math.round(n / 10000) * 10000;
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
function GroupRows({ rows, overall, showPrice }) {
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
              <b>{fmtUnit(g.unit)}</b>
              {showPrice && <small>{formatTL(roundPrice(g.price))}</small>}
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

function whatsappText(a, agentName) {
  const o = a.option;
  const lines = [
    `${o.neighborhood}${o.district ? ` (${o.district})` : ""} - satılık ${String(o.propertyType || "daire").toLocaleLowerCase("tr")} piyasası, ${fmtDate(a.asOf)}`,
    "",
    a.medianUnit && `Ortanca ilan fiyatı: ${fmtUnit(a.medianUnit)}`,
    a.saleUnit && `Tahmini satış fiyatı: ${fmtUnit(a.saleUnit)} (pazarlık payı düşülerek)`,
    a.medianM2 && a.medianPrice
      ? `Tipik ilan: ${nf(a.medianM2)} m², ${formatTL(roundPrice(a.medianPrice))}`
      : null,
    ...a.byRooms
      .filter((g) => !g.thin)
      .slice(0, 4)
      .map((g) => `${g.label}: ortanca ${formatTL(roundPrice(g.price))} (${fmtUnit(g.unit)})`),
    a.days && `İlanlar ortalama ${nf(a.days.median)} gündür yayında`,
    a.rent?.yieldPct && `Brüt kira getirisi: yıllık %${dec(a.rent.yieldPct)}`,
    "",
    `${a.count} güncel ilandan hesaplanmıştır; ilan fiyatı gerçekleşen satış fiyatı değildir.`,
    agentName ? `- ${agentName}` : null,
  ];
  return lines.filter((l) => l !== null && l !== undefined && l !== false).join("\n");
}

export function NeighborhoodAnalysisTab({
  regionPrices = [],
  properties = [],
  marketIndex = [],
  companySettings,
  agent,
  onSaveRegion,
  notify,
}) {
  const options = useMemo(() => neighborhoodOptions(regionPrices), [regionPrices]);
  const [selected, setSelected] = useState(readSelected);
  const [adding, setAdding] = useState(false);
  const select = (key) => {
    setSelected(key);
    try {
      sessionStorage.setItem(SELECTED_KEY, key);
    } catch {
      // sadece kolaylık
    }
  };
  const option = options.find((o) => o.key === selected) || options[0] || null;
  const factors = {
    ...AVM_FACTOR_DEFAULTS,
    ...(companySettings?.realEstateSettings?.avmFactors || {}),
  };
  const a = useMemo(
    () => (option ? analyzeNeighborhood({ option, properties, marketIndex, factors }) : null),
    // factors her çizimde yeni nesne - içeriği değişmedikçe yeniden hesaplanmasın
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [option, properties, marketIndex, JSON.stringify(factors)],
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
        {options.length > 0 && (
          <select
            value={option?.key || ""}
            onChange={(e) => {
              select(e.target.value);
              setAdding(false);
            }}
            style={{ flex: "1 1 260px", maxWidth: 460 }}
            aria-label="Mahalle"
          >
            {options.map((o) => (
              <option key={o.key} value={o.key}>
                {o.neighborhood}
                {o.district ? ` - ${o.district}` : ""} · {o.propertyType} · {fmtDate(o.latest)}
              </option>
            ))}
          </select>
        )}
        <button type="button" onClick={() => setAdding((v) => !v)}>
          <i className="ti ti-clipboard-text" aria-hidden="true" />{" "}
          {adding ? "Kapat" : options.length ? "Mahalle ekle / güncelle" : "Mahalle ekle"}
        </button>
      </div>

      {(adding || options.length === 0) && (
        <div style={box}>
          <p style={{ fontSize: 12.5, color: "var(--text-secondary)", margin: "0 0 8px" }}>
            Sahibinden'de mahalleyi ve emlak tipini seçip arama sonucunu (liste görünümü) Ctrl+A,
            Ctrl+C ile kopyalayıp yapıştırın. Tüm sayfaları ve kiralık aramayı da eklerseniz sonuç
            daha doğru olur. Eklenen mahalle Piyasa Analizi'nde de kullanılır.
          </p>
          <RegionPaste
            regionPrices={regionPrices}
            subject={{}}
            onSaveRegion={onSaveRegion}
            notify={notify}
            onParsedLocation={(r) => {
              setAdding(false);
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

      {a && <Analysis a={a} agent={agent} onReport={openReport} />}
    </div>
  );
}

function Analysis({ a, agent, onReport }) {
  const o = a.option;
  const c = a.confidence;
  const toneVar = {
    success: "var(--text-success)",
    warning: "var(--text-warning)",
    danger: "var(--text-danger)",
  }[c.tone];
  const hasSale = !!a.medianUnit;

  return (
    <>
      <div className="val-result" style={{ ...box, borderWidth: 1 }}>
        <div className="val-region-title" style={{ marginBottom: 12 }}>
          <i className="ti ti-map-pin" aria-hidden="true" />
          <b>{o.neighborhood}</b>
          {o.district && <span>{o.district}</span>}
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
              <button type="button" style={{ fontSize: 12.5 }} onClick={onReport}>
                <i className="ti ti-file-type-pdf" aria-hidden="true" /> PDF rapor
              </button>
              <a
                className="nb-wa"
                href={`https://wa.me/?text=${encodeURIComponent(whatsappText(a, agent?.name))}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                <i className="ti ti-brand-whatsapp" aria-hidden="true" /> WhatsApp
              </a>
            </span>
          )}
        </div>

        {!hasSale ? (
          <p style={{ fontSize: 13, color: "var(--text-muted)", margin: 0 }}>
            Bu mahalle için satılık ilan verisi yok (sadece kiralık kayıtlı). Satılık aramayı da
            yapıştırın.
          </p>
        ) : (
          <>
            <div className="val-stats">
              <div className="val-stat is-main">
                <span>Ortanca ilan fiyatı</span>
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
                    {nf(a.q1 / 1000)}-{nf(a.q3 / 1000)} bin
                  </b>
                  <small>TL/m²</small>
                </div>
              )}
              {a.medianM2 && (
                <div className="val-stat">
                  <span>Tipik ilan</span>
                  <b>{nf(a.medianM2)} m²</b>
                  <small>{a.medianPrice ? formatTL(roundPrice(a.medianPrice)) : ""}</small>
                </div>
              )}
            </div>

            <div className={`val-need nb-conf-box is-${c.tone}`}>
              <div className="val-need-head">
                <i className="ti ti-shield-check" aria-hidden="true" style={{ color: toneVar }} />
                <span>
                  Sonucun güvenilirliği: <b>{c.level}</b> - {c.reasons.join(", ")}.
                  {a.sources > 1 &&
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

      {hasSale && a.histogram.length > 0 && (
        <div style={box}>
          <Head icon="ti-chart-bar" title="m² fiyatlarının dağılımı" />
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
                    <span className="val-hist-label">{nf(b.from / 1000)} bin</span>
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
          <GroupRows rows={a.byRooms} overall={a.medianUnit} showPrice />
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
              </p>
            </div>
          )}
          {a.byArea.length > 0 && (
            <div style={box}>
              <Head icon="ti-ruler-measure" title="Büyüklüğe göre" />
              <GroupRows rows={a.byArea} overall={a.medianUnit} />
              <p className="nb-note">Büyük dairelerde m² fiyatı genelde düşer.</p>
            </div>
          )}
        </div>
      )}
      {hasSale && (
        <p className="nb-note" style={{ margin: "-4px 0 12px" }}>
          Soluk satırlar {MIN_GROUP} ilandan azdır - ortancası tek tük ilana dayanır. Yüzde, grubun
          m² fiyatının mahalle ortancasından farkıdır.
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
                  Ortanca {nf(a.days.median)} gündür yayında
                </span>
                <span
                  className={`val-chip${a.days.over90 / a.days.total >= 0.3 ? " is-warning" : ""}`}
                >
                  <i className="ti ti-hourglass" aria-hidden="true" />
                  {a.days.over90} ilan 90 günü geçti
                </span>
                <span className="val-chip">
                  <i className="ti ti-sparkles" aria-hidden="true" />
                  {a.days.last30} ilan son 30 günde girdi
                </span>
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
          {!a.moves && (
            <p className="nb-note">
              Aynı aramayı birkaç gün sonra tekrar yapıştırınca yeni gelen, fiyat düşüren ve kalkan
              ilanlar burada görünür.
            </p>
          )}
        </div>
      )}

      <div className="nb-two">
        <div style={box}>
          <Head icon="ti-key" title="Kira ve getiri" />
          {a.rent ? (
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
              Aynı mahallenin kiralık arama sonucunu da yapıştırın (yukarıdaki "Mahalle ekle");
              kira, getiri ve geri dönüş süresi hesaplanır.
            </p>
          )}
        </div>

        <div style={box}>
          <Head icon="ti-receipt" title="Gerçekleşen satışlarınız" />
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
                  <small>bugüne taşınmış</small>
                </div>
                {a.medianUnit && (
                  <div className="val-stat">
                    <span>İlana göre</span>
                    <b>
                      {a.closed.medianUnitToday >= a.medianUnit ? "+" : ""}
                      {dec((a.closed.medianUnitToday / a.medianUnit - 1) * 100, 0)}%
                    </b>
                    <small>gerçek pazarlık</small>
                  </div>
                )}
              </div>
              {a.closed.count < 3 && (
                <p className="nb-note">
                  Tek tek satış fiyatı başkasının bilgisidir - PDF raporda en az 3 işlem olunca
                  ortanca olarak görünür.
                </p>
              )}
            </>
          ) : (
            <p className="nb-note" style={{ margin: 0 }}>
              Bu mahallede gerçekleşen fiyatı girilmiş satışınız yok. Portföy "Satıldı" olunca
              gerçekleşen fiyatı girin - ilan ile gerçek satış arasındaki fark burada ölçülür.
            </p>
          )}
        </div>
      </div>

      {a.portfolio.length > 0 && (
        <div style={box}>
          <Head icon="ti-building-estate" title="Bu mahalledeki portföyünüz" />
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
            Yüzde, ilan m² fiyatınızın mahalle ortancasından farkıdır. Yaş, kat ve özellik farkı
            hesaba katılmaz - tek bir dairenin doğru fiyatı için Piyasa Analizi'ni kullanın.
          </p>
        </div>
      )}
      <p className="nb-note">{DISCLAIMER}</p>
    </>
  );
}
