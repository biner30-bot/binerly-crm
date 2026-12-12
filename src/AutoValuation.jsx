import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from "react";
import { ConfirmDialog, InfoTip, Modal, discardFormDraft, formatTL, useFormDraft } from "./shared";
import { buildValuationReportHtml } from "./ValuationReport";
import { LocationFields, resolveOfficialPlace } from "./LocationFields";
import {
  TKGM_PARSEL_SORGU_URL,
  geocodeArea,
  googleStreetSearchUrl,
  isValidLocation,
  mapsUrl,
  parseCoordinates,
  suggestPlaces,
  searchPlaceOnce,
  renderMapImage,
  streetViewUrl,
} from "./geo";
import { ageCoverage, bandForAge, pasteChecks, subjectChecks } from "./valuationChecks";
import { marketClearingSignals, prospectSignalRecord, stampFirstSeen } from "./neighborhoodStats";
import {
  GARDEN_PROPERTY_TYPES,
  FLAT_PROPERTY_TYPES,
  ANNEX_WRITTEN,
  PROPERTY_DETAIL_FIELDS,
  PROPERTY_TYPE_OPTIONS,
  ROOM_COUNT_OPTIONS,
} from "./realEstate";
import { LAND_PLAN_SHORT, isLandType, zoningClass } from "./landValue.js";
import {
  AGE_BANDS,
  AVM_FACTOR_DEFAULTS,
  MIN_NEAR_AGE_LISTINGS,
  RECOMMENDED_NEAR_AGE_LISTINGS,
  CLOSED_BLEND_MAX,
  NEAR_AGE_YEARS,
  ageStats,
  aliasFor,
  groupByNeighborhood,
  closedTransactions,
  officeAskingDiscount,
  AVM_FACTOR_LABELS,
  accuracyLevel,
  CONDITION_OPTIONS,
  VIEW_OPTIONS,
  estimateValue,
  findRegion,
  mergeListings,
  REGION_OLD_DAYS,
  REGION_STALE_DAYS,
  regionAgeDays,
  parseSearchPages,
  nearBandsFor,
  normalizeSahibindenUrl,
  sahibindenBandUrl,
  marketMoves,
  istanbulToday,
  regionKey,
  summarizeListings,
  appendRemovedListings,
  normalizePlace,
  unfilteredSearchTotal,
  todayCoverage,
  isBargainTitle,
} from "./priceEstimate";

const DISCLAIMER =
  "Bu çalışma, bölgedeki güncel ilan fiyatları ve dairenin özelliklerinden hesaplanan otomatik bir piyasa fiyat tahminidir; Sermaye Piyasası Kurulu (SPK) mevzuatı kapsamında lisanslı değerleme uzmanınca hazırlanan bir gayrimenkul değerleme raporu DEĞİLDİR. Kredi, mahkeme, kamulaştırma veya resmi işlemlerde kullanılamaz.";

const labelStyle = {
  fontSize: 12,
  color: "var(--text-secondary)",
  display: "block",
  marginBottom: 4,
};
const box = {
  border: "0.5px solid var(--border)",
  borderRadius: 8,
  padding: 12,
  marginBottom: 12,
};
const fmtUnit = (n) => `${new Intl.NumberFormat("tr-TR").format(Math.round(n))} TL/m²`;

function SectionHead({ num, icon, title, children }) {
  return (
    <div className="val-section-head">
      <span className="val-step">{num}</span>
      <i className={`ti ${icon}`} aria-hidden="true" />
      <span className="val-section-title">{title}</span>
      {children && <span style={{ marginLeft: "auto" }}>{children}</span>}
    </div>
  );
}

// Üç değer + aralık bandı: işaret piyasa değerinin düşük-üst arasındaki yeri.
function UncertaintyNote({ u }) {
  return (
    <div
      className={`val-acc is-${u.level === "low" ? "danger" : "warning"}`}
      style={{ marginTop: 10 }}
    >
      <i className="ti ti-arrows-horizontal" aria-hidden="true" />
      <span>
        <b>
          Olası değer aralığı: {formatTL(u.low)} - {formatTL(u.high)}
        </b>
        <br />
        Neden geniş: bu mahallede benzer {u.tested} ilanın her biri diğerlerinden tahmin edildiğinde
        tahminlerin %80&apos;i ±%{pct1(u.p80)} içinde kaldı. Eldeki ilan verisi bu evin değerini
        daha dar bir aralıkta bilemiyor. Hızlı satış ve üst fiyat fiyatlama önerisidir; gerçek değer
        bu aralığın herhangi bir yerinde olabilir. Benzemeyen emsalleri çıkarmak ve evin
        özelliklerini (durum, bahçe, köşe vb.) girmek aralığı daraltır.
      </span>
      <InfoTip text="İsabet nasıl ölçülüyor: mahalledeki en benzer ilanların her biri, kendisi dışarıda bırakılıp aynı yöntemle tahmin ediliyor ve tahmin o ilanın gerçek fiyatıyla karşılaştırılıyor. Tahminlerin %80'i ±%7 içindeyse isabet yüksek (hedef: 5,35 milyon çıkan ev en az 5 milyona satılmalı), ±%12'ye kadar orta (hızlı satış - üst fiyat aralığının en geniş hali), daha fazlası düşük. Aralık ancak ölçülen hata hızlı satış - üst fiyat aralığını aşınca gösterilir." />
    </div>
  );
}

function ValueBand({ value, unit }) {
  const span = value.high - value.low;
  const pos = span > 0 ? ((value.mid - value.low) / span) * 100 : 50;
  return (
    <div className="val-band">
      <div className="val-band-tiles">
        <div className="val-band-tile">
          <span>Hızlı satış</span>
          <b>{formatTL(value.low)}</b>
          <small>kısa sürede alıcı bulur</small>
        </div>
        <div className="val-band-tile is-mid">
          <span>Piyasa değeri</span>
          <b>{formatTL(value.mid)}</b>
          <small>{fmtUnit(unit)}</small>
        </div>
        <div className="val-band-tile">
          <span>Üst fiyat</span>
          <b>{formatTL(value.high)}</b>
          <small>pazarlama süresi uzar</small>
        </div>
      </div>
      <div className="val-band-track" aria-hidden="true">
        <span style={{ left: `${Math.min(96, Math.max(4, pos))}%` }} />
      </div>
    </div>
  );
}

const sahibindenSearchUrl = (no) =>
  `https://www.sahibinden.com/arama?query_text=${encodeURIComponent(no)}`;
const pct1 = (x) => String(Math.round(x * 1000) / 10).replace(".", ",");

// Baz fiyatın dayandığı en benzer emsaller + yöntemin bu dairedeki ölçülmüş
// isabeti. Liste verisinde kat/cephe/tadilat yok; danışman ilanı açıp
// benzemeyeni çıkarınca hem değer hem isabet yeniden hesaplanır.
function CompsPanel({ ageBasis, excludeIds, onToggle, onResetExcluded, fullListings }) {
  const acc = ageBasis.accuracy;
  const tone = { high: "success", mid: "warning", low: "danger" }[accuracyLevel(acc)] || "info";
  const maxW = Math.max(...ageBasis.comps.map((c) => c.weight));
  const excludedRows = fullListings.filter((l) => excludeIds.includes(l.id));
  const land = !!ageBasis.land;
  const what = land ? "arsada" : "dairede";
  return (
    <div className="val-comps">
      {acc && (
        <div className={`val-acc is-${tone}`}>
          <i
            className={`ti ${tone === "success" ? "ti-target-arrow" : "ti-alert-triangle"}`}
            aria-hidden="true"
          />
          <span>
            <b>
              Ölçülen isabet:{" "}
              {tone === "success" ? "yüksek" : tone === "warning" ? "orta" : "düşük"}
            </b>{" "}
            - bu mahallede benzer {acc.tested} {what} tahminlerin %80&apos;i ±%{pct1(acc.p80)},
            yarısı ±%{pct1(acc.p50)} içinde kaldı.
            {tone !== "success" &&
              (land
                ? " Aşağıdaki emsalleri ilanından kontrol edip benzemeyenleri (yolu olmayan, hisseli, farklı plan vb.) çıkarın - isabet yeniden ölçülür."
                : " Aşağıdaki emsalleri ilanından kontrol edip benzemeyenleri (tadilatsız, bodrum, manzara farkı vb.) çıkarın - isabet yeniden ölçülür.")}
          </span>
          <InfoTip text="Her benzer ilanın fiyatı, kendisi dışarıda bırakılıp aynı yöntemle tahmin edildi ve gerçek ilan fiyatıyla karşılaştırıldı. İlan fiyatlarına göre ölçülür; gerçek satış fiyatları ilanlardan daha az dağınık olduğu için gerçek isabet genelde bundan iyidir. ±%7 ve altı yüksek isabet sayılır." />
        </div>
      )}
      <div className="val-subhead" style={{ marginTop: 10 }}>
        Baz alınan {ageBasis.comps.length} emsal (
        {land ? "imar durumu, plan ve büyüklüğe" : "büyüklük, yaş ve oda sayısına"} en benzer)
      </div>
      <div className="val-comps-table" role="table">
        <div className="val-comps-row is-head" role="row">
          <span>{land ? "İmar" : "Oda"}</span>
          <span>m²</span>
          <span>{land ? "Plan" : "Yaş"}</span>
          <span>İlan fiyatı</span>
          <span>m² fiyatı</span>
          <span>Benzerlik</span>
          <span />
        </div>
        {ageBasis.comps.map((c) => (
          <div key={c.id} className="val-comps-row" role="row">
            <span>{land ? c.zoning || "-" : c.rooms || "-"}</span>
            <span>{c.m2}</span>
            <span>
              {land
                ? LAND_PLAN_SHORT[c.plan] || "-"
                : c.ageBand
                  ? c.ageBand.replace(" arası", "")
                  : (c.age ?? "-")}
            </span>
            <span>{formatTL(c.price)}</span>
            <span>
              <b>{fmtUnit(c.unit)}</b>
            </span>
            <span
              className="val-comps-sim"
              title="Ağırlık: daha benzer emsal hesaba daha çok katılır"
            >
              <i style={{ width: `${(c.weight / maxW) * 100}%` }} />
            </span>
            <span className="val-comps-actions">
              <a href={sahibindenSearchUrl(c.id)} target="_blank" rel="noopener noreferrer">
                İlan
              </a>
              <button type="button" onClick={() => onToggle(c.id)} title="Bu emsali hesaptan çıkar">
                Çıkar
              </button>
            </span>
          </div>
        ))}
      </div>
      {excludeIds.length > 0 && (
        <div style={{ fontSize: 12, color: "var(--text-secondary)", marginTop: 6 }}>
          Çıkarılan {excludeIds.length} emsal:{" "}
          {excludedRows.map((l, i) => (
            <span key={l.id}>
              {i > 0 && " · "}
              {land ? l.zoning || "Arsa" : l.rooms} {l.m2} m² {formatTL(l.price)}{" "}
              <button type="button" style={{ fontSize: 11 }} onClick={() => onToggle(l.id)}>
                geri al
              </button>
            </span>
          ))}{" "}
          <button type="button" style={{ fontSize: 11 }} onClick={onResetExcluded}>
            Tümünü geri al
          </button>
        </div>
      )}
      {ageBasis.bargainCount > 0 && (
        <div style={{ fontSize: 12, color: "var(--text-secondary)", marginTop: 6 }}>
          Başlığında &quot;kelepir&quot; geçen {ageBasis.bargainCount} ilan emsal alınmadı - bu
          ilanlar genelde bakımsız ya da sorunlu, piyasanın altında fiyatlanmış evlerdir.
        </div>
      )}
      {land && ageBasis.unknownZoning > 0 && (
        <p style={{ fontSize: 12, color: "var(--text-secondary)", margin: "6px 0 0" }}>
          İmar durumu okunamayan {ageBasis.unknownZoning} ilan emsal alınmadı.
        </p>
      )}
      {!land && ageBasis.nearCount < RECOMMENDED_NEAR_AGE_LISTINGS && (
        <p style={{ fontSize: 12, color: "var(--text-warning)", margin: "6px 0 0" }}>
          Dairenin yaşına yakın {ageBasis.nearCount} ilan var - {RECOMMENDED_NEAR_AGE_LISTINGS} ve
          üzeri daha doğru sonuç verir.
        </p>
      )}
    </div>
  );
}

// Düzeltmeler ortadan iki yana çubuk: sağ artı, sol eksi; en büyük mutlak
// değer tam genişlik.
function AdjustmentBars({ adjustments, totalPercent }) {
  const max = Math.max(1, ...adjustments.map((a) => Math.abs(a.percent)));
  return (
    <div className="val-adj">
      {adjustments.map((a) => {
        const w = (Math.abs(a.percent) / max) * 100;
        const pos = a.percent > 0;
        return (
          <div key={a.label} className="val-adj-row">
            <span className="val-adj-label">{a.label}</span>
            <span className="val-adj-bar">
              <span className="val-adj-half">
                {!pos && <i className="is-neg" style={{ width: `${w}%` }} />}
              </span>
              <span className="val-adj-half">
                {pos && <i className="is-pos" style={{ width: `${w}%` }} />}
              </span>
            </span>
            <span className={`val-adj-pct ${pos ? "is-pos" : "is-neg"}`}>
              {pos ? "+" : ""}
              {a.percent}%
            </span>
          </div>
        );
      })}
      <div className="val-adj-row is-total">
        <span className="val-adj-label">Toplam düzeltme</span>
        <span />
        <span className="val-adj-pct">
          {totalPercent > 0 ? "+" : ""}
          {Math.round(totalPercent * 10) / 10}%
        </span>
      </div>
    </div>
  );
}
const fmtDate = (d) =>
  d ? new Date(`${String(d).slice(0, 10)}T00:00:00`).toLocaleDateString("tr-TR") : "";
const daysSince = (d) => (d ? Math.floor((Date.now() - new Date(`${d}T00:00:00`)) / 86400000) : 0);

const MIN_GROUP_LISTINGS = 3;
const normalizeName = (s) =>
  String(s || "")
    .replace(/\s+(Mah\.?|Mahallesi|Mh\.?)$/i, "")
    .trim()
    .toLocaleLowerCase("tr");

// Panodaki metin bir Sahibinden arama sonuç sayfası mı? Değilse hiç
// işlenmez (danışmanın panosundaki başka bir şey okunup tutulmaz).
function looksLikeSahibindenSearch(raw) {
  const t = String(raw || "");
  return /aramanızda/.test(t) && /#\d{7,}/.test(t) && /(sahibinden|İlan Başlığı)/i.test(t);
}

// Ofiste aynı mahalle için birden fazla kayıt olabilir - en günceline eklenir.
const latestRegion = (regions, base) =>
  regions
    .filter((r) => regionKey(r) === regionKey(base))
    .sort((a, b) => String(b.asOf || "").localeCompare(String(a.asOf || "")))[0];

const optionsFor = (key) => PROPERTY_DETAIL_FIELDS.find((f) => f.key === key)?.options || [];

function subjectFrom(p) {
  const d = p?.details || {};
  return {
    city: p?.city || "",
    district: p?.district || "",
    neighborhood: p?.neighborhood || "",
    propertyType: p?.propertyType || "Daire",
    grossM2: p?.grossM2 ?? "",
    netM2: p?.netM2 ?? "",
    roomCount: p?.roomCount || "",
    buildingAge: p?.buildingAge ?? "",
    floor: p?.floor || "",
    totalFloors: p?.totalFloors ?? "",
    details: {
      elevator: d.elevator || "",
      parking: d.parking || "",
      in_site: d.in_site || "",
      facade: Array.isArray(d.facade) ? d.facade : d.facade ? String(d.facade).split(/,\s*/) : [],
      view: Array.isArray(d.view) ? d.view : d.view ? String(d.view).split(/,\s*/) : [],
      condition: d.condition || "",
      heating: d.heating || "",
      usage: d.usage || "",
      eviction_commitment: d.eviction_commitment || "",
      deed_status: d.deed_status || "",
      occupancy_permit: d.occupancy_permit || "",
      credit_eligible: d.credit_eligible || "",
      corner: d.corner || "",
      garden: d.garden || "",
      garden_use: d.garden_use || "",
      annex: d.annex || "",
      annex_m2: d.annex_m2 ?? "",
      land_zoning: d.land_zoning || "",
      land_plan: d.land_plan || "",
      land_emsal: d.land_emsal ?? "",
      land_share: d.land_share || "",
      land_road: d.land_road || "",
      land_utilities: d.land_utilities || "",
      land_slope: d.land_slope || "",
      current_rent: d.current_rent ?? "",
    },
    address: {
      street: p?.address || "",
      buildingNo: "",
      unitNo: p?.unitNo || "",
      siteName: "",
      parcelBlock: p?.parcelBlock || "",
      parcelNo: p?.parcelNo || "",
    },
    location: isValidLocation(d.geo) ? { lat: d.geo.lat, lng: d.geo.lng } : null,
    photo: null,
  };
}

// Kayıtlı analizin konusu, eski kayıtlarda olmayan alanlar boş kalacak
// şekilde güncel şablonla birleştirilir.
function subjectFromValuation(v, property) {
  const base = subjectFrom(property);
  const sub = v?.subject || {};
  return {
    ...base,
    ...sub,
    details: { ...base.details, ...(sub.details || {}) },
    address: { ...base.address, ...(sub.address || {}) },
  };
}

export function fullAddress(s) {
  const a = s.address || {};
  const line1 = [
    a.siteName,
    a.street,
    a.buildingNo && `No: ${a.buildingNo}`,
    a.unitNo && `Daire: ${a.unitNo}`,
  ]
    .filter(Boolean)
    .join(" ");
  const place = [s.neighborhood && `${s.neighborhood} Mah.`, s.district, s.city]
    .filter(Boolean)
    .join(", ");
  return [line1, place].filter(Boolean).join(", ");
}

function valuationTitle(s, property) {
  if (s.name && s.name.trim()) return s.name.trim();
  const a = s.address || {};
  const street = [a.street, a.buildingNo && `No: ${a.buildingNo}`, a.unitNo && `D: ${a.unitNo}`]
    .filter(Boolean)
    .join(" ");
  return [street, s.neighborhood].filter(Boolean).join(", ") || property?.title || "Adsız analiz";
}

// Fotoğraf analiz kaydının içinde (kişiye özel tablo) tutulur - küçültülür ki
// kayıt şişmesin.
async function resizeImage(file, max = 1280) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = reject;
      i.src = url;
    });
    const scale = Math.min(1, max / Math.max(img.width, img.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.width * scale);
    canvas.height = Math.round(img.height * scale);
    canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.8);
  } finally {
    URL.revokeObjectURL(url);
  }
}

const LocationMap = lazy(() => import("./LocationMap"));

// Analiz açıkken yeni sürüm yayınlanırsa otomatik yenileme ertelenir; bu arada
// eski harita dosyası sunucudan silinmiş olur. Hata bütün uygulamayı değil sadece
// harita kutusunu etkilesin - girilenler taslakta, yenileyince geri gelir.
class MapErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { failed: false };
  }
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div
        style={{
          ...box,
          fontSize: 12.5,
          display: "flex",
          gap: 8,
          alignItems: "center",
          flexWrap: "wrap",
        }}
      >
        <span style={{ flex: "1 1 240px" }}>
          Harita yüklenemedi - büyük olasılıkla Binerly'nin yeni sürümü yayınlandı. Girdiğiniz
          bilgiler korunuyor, sayfayı yenileyin.
        </span>
        <button type="button" style={{ fontSize: 12.5 }} onClick={() => window.location.reload()}>
          Sayfayı yenile
        </button>
      </div>
    );
  }
}

// Google Haritalar gibi yazarken öneren arama: aynı adlı mahalle/sokak başka
// ilçelerde de olduğu için tek sonuca atlamak yanlış yere götürüyordu.
function PlaceSearch({ bias, district, city, onPick }) {
  const [q, setQ] = useState("");
  const [items, setItems] = useState([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  // idle | loading | slow | error | fallback
  const [status, setStatus] = useState("idle");
  const biasRef = useRef(bias);
  biasRef.current = bias;
  // Enter'la yedek servisten sonuç geldiyse geç dönen boş Photon cevabı silmesin.
  const fallbackRef = useRef(false);
  useEffect(() => {
    fallbackRef.current = false;
    if (q.trim().length < 3) {
      setItems([]);
      setStatus("idle");
      return undefined;
    }
    let alive = true;
    // Yazmaya devam edilince eski istek iptal: Photon yavaşken her tuş ayrı
    // 5-8 sn'lik istek bırakıyordu.
    const ctrl = new AbortController();
    let slowTimer;
    const t = setTimeout(async () => {
      setStatus("loading");
      slowTimer = setTimeout(() => alive && setStatus("slow"), 2500);
      try {
        const res = await suggestPlaces(q, {
          bias: biasRef.current,
          district,
          city,
          signal: ctrl.signal,
        });
        if (!alive || fallbackRef.current) return;
        setItems(res);
        setStatus("idle");
        setActive(0);
      } catch {
        if (!alive || fallbackRef.current) return;
        setItems([]);
        setStatus("error");
      } finally {
        clearTimeout(slowTimer);
      }
    }, 500);
    return () => {
      alive = false;
      clearTimeout(t);
      clearTimeout(slowTimer);
      ctrl.abort();
    };
  }, [q, district, city]);
  const searchFallback = async () => {
    fallbackRef.current = true;
    setStatus("fallback");
    try {
      const res = await searchPlaceOnce(
        [
          q,
          district && !q.toLocaleLowerCase("tr").includes(district.toLocaleLowerCase("tr"))
            ? district
            : null,
          city,
        ]
          .filter(Boolean)
          .join(" "),
      );
      setItems(res);
      setActive(0);
      setStatus(res.length ? "idle" : "none");
    } catch {
      setStatus("error");
    }
  };
  const pick = (it) => {
    onPick(it);
    setQ(it.title);
    setOpen(false);
  };
  return (
    <div style={{ position: "relative", marginBottom: 6 }}>
      <i
        className="ti ti-search"
        aria-hidden="true"
        style={{
          position: "absolute",
          left: 9,
          top: "50%",
          transform: "translateY(-50%)",
          color: "var(--text-muted)",
          fontSize: 14,
          pointerEvents: "none",
        }}
      />
      <input
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !items.length && q.trim().length >= 3 && status !== "fallback") {
            e.preventDefault();
            searchFallback();
            return;
          }
          if (!items.length) return;
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setActive((i) => Math.min(i + 1, items.length - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((i) => Math.max(i - 1, 0));
          } else if (e.key === "Enter") {
            e.preventDefault();
            pick(items[active] || items[0]);
          } else if (e.key === "Escape") setOpen(false);
        }}
        placeholder="Haritada ara: mahalle, sokak, site, okul, cami... (ör. Mevlana Bornova)"
        aria-autocomplete="list"
        style={{ width: "100%", fontSize: 12.5, paddingLeft: 28 }}
      />
      {open && q.trim().length >= 3 && (
        <div
          role="listbox"
          style={{
            position: "absolute",
            top: "calc(100% + 2px)",
            left: 0,
            right: 0,
            zIndex: 1000,
            background: "var(--surface-1)",
            border: "0.5px solid var(--border)",
            borderRadius: "var(--radius)",
            boxShadow: "var(--shadow-md)",
            maxHeight: 280,
            overflowY: "auto",
          }}
        >
          {items.length === 0 ? (
            <p
              style={{ margin: 0, padding: "8px 10px", fontSize: 12.5, color: "var(--text-muted)" }}
            >
              {status === "loading" || status === "fallback"
                ? "Aranıyor…"
                : status === "slow"
                  ? "Harita servisi yavaş yanıt veriyor, bekleyin - ya da Enter'a basın, diğer servisle arayalım."
                  : status === "error"
                    ? "Harita servisi yanıt vermedi - Enter'a basın, diğer servisle arayalım."
                    : "Sonuç yok - sokak bu haritada kayıtlı olmayabilir. İlçe adını ekleyin, yakındaki okul/cami adını deneyin ya da aşağıya koordinat yapıştırın."}
            </p>
          ) : (
            items.map((it, i) => (
              <button
                key={`${it.title}|${it.subtitle}`}
                type="button"
                role="option"
                aria-selected={i === active}
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => setActive(i)}
                onClick={() => pick(it)}
                style={{
                  display: "block",
                  width: "100%",
                  textAlign: "left",
                  padding: "7px 10px",
                  border: "none",
                  borderRadius: 0,
                  boxShadow: "none",
                  background: i === active ? "var(--surface-2)" : "none",
                  fontSize: 12.5,
                }}
              >
                {it.kind && (
                  <span
                    style={{
                      fontSize: 10.5,
                      padding: "1px 6px",
                      marginRight: 6,
                      borderRadius: 4,
                      border: "0.5px solid var(--border)",
                      color: "var(--text-secondary)",
                    }}
                  >
                    {it.kind}
                  </span>
                )}
                <span style={{ fontWeight: 600 }}>{it.title}</span>
                {it.subtitle && (
                  <span style={{ color: "var(--text-muted)" }}> - {it.subtitle}</span>
                )}
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}

function AddressSection({ s, setS, hasPropertyPhoto, notify, focus, top }) {
  const a = s.address || {};
  const setA = (k) => (e) =>
    setS((p) => ({ ...p, address: { ...(p.address || {}), [k]: e.target.value } }));
  const [center, setCenter] = useState(null);
  const [coordText, setCoordText] = useState("");
  const applyCoords = () => {
    const c = parseCoordinates(coordText);
    if (!c) {
      notify("Koordinat okunamadı - örnek: 38.4664, 27.0880");
      return;
    }
    if (c.outsideTurkey) notify("Bu koordinat Türkiye dışında görünüyor - kontrol edin.");
    setS((p) => ({ ...p, location: { lat: c.lat, lng: c.lng } }));
    setCoordText("");
  };
  const [showMap, setShowMap] = useState(true);
  const hasLoc = isValidLocation(s.location);

  // Pin yoksa harita mahalleye götürülür (sadece mahalle/ilçe/il gönderilir).
  useEffect(() => {
    if (hasLoc || (!s.neighborhood && !s.district)) return undefined;
    let alive = true;
    const t = setTimeout(() => {
      geocodeArea({
        street: a.street,
        neighborhood: s.neighborhood,
        district: s.district,
        city: s.city,
      }).then((c) => alive && c && setCenter(c));
    }, 900);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [a.street, s.neighborhood, s.district, s.city, hasLoc]);

  // İl/ilçe/mahalle her değiştirildiğinde harita oraya gider - iğne olsa bile
  // (kullanıcı isteği). Açılışta çalışmaz: kayıtlı iğneden uzaklaşmasın. Adres
  // aramasından bina seçildiyse (focus) alanlar da dolar; o zaman binada kalır.
  const [areaFocus, setAreaFocus] = useState(null);
  const lastArea = useRef(`${s.city}|${s.district}|${s.neighborhood}`);
  const focusRef = useRef(focus);
  focusRef.current = focus;
  useEffect(() => {
    const key = `${s.city}|${s.district}|${s.neighborhood}`;
    if (key === lastArea.current) return undefined;
    lastArea.current = key;
    if (!s.city && !s.district && !s.neighborhood) return undefined;
    let alive = true;
    const t = setTimeout(() => {
      if (focusRef.current?.at && Date.now() - focusRef.current.at < 4000) return;
      geocodeArea({ neighborhood: s.neighborhood, district: s.district, city: s.city }).then(
        (c) => alive && c && setAreaFocus({ ...c, at: Date.now() }),
      );
    }, 500);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [s.city, s.district, s.neighborhood]);
  const mapFocus = !areaFocus ? focus : !focus || areaFocus.at > focus.at ? areaFocus : focus;

  const field = (k, label, flex = "1 1 120px") => (
    <div style={{ flex }}>
      <label style={labelStyle}>{label}</label>
      <input value={a[k] ?? ""} onChange={setA(k)} style={{ width: "100%" }} />
    </div>
  );
  return (
    <div style={box}>
      {/* Konumla ilgili her şey tek yerde: arama -> il/ilçe/mahalle (fiyat için
          gerekli) -> harita -> isteğe bağlı adres ayrıntıları (rapor/harita için;
          danışmanlar ada/parseli zorunlu sanıyordu). */}
      <SectionHead num={1} icon="ti-map-pin" title="Konum" />
      {top}
      <div
        style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", fontSize: 12.5 }}
      >
        <span style={{ color: hasLoc ? "var(--text-success)" : "var(--text-warning)" }}>
          <i className={`ti ${hasLoc ? "ti-map-pin-check" : "ti-map-pin"}`} aria-hidden="true" />{" "}
          {hasLoc
            ? "Konum işaretlendi - iğneyi sürükleyerek düzeltebilirsiniz."
            : "Haritada binaya tıklayarak konumu işaretleyin."}
        </span>
        {hasLoc && (
          <>
            <a href={streetViewUrl(s.location)} target="_blank" rel="noopener noreferrer">
              Sokak görünümünde aç
            </a>
            <a href={mapsUrl(s.location)} target="_blank" rel="noopener noreferrer">
              Haritada aç
            </a>
            <button
              type="button"
              style={{ fontSize: 12 }}
              onClick={() => setS((p) => ({ ...p, location: null }))}
            >
              Konumu kaldır
            </button>
          </>
        )}
        <button
          type="button"
          style={{ fontSize: 12, marginLeft: "auto" }}
          onClick={() => setShowMap((v) => !v)}
        >
          {showMap ? "Haritayı gizle" : "Haritayı göster"}
        </button>
      </div>
      {showMap && (
        <div style={{ marginTop: 8 }}>
          <MapErrorBoundary>
            <Suspense
              fallback={
                <div style={{ height: 280, fontSize: 12, color: "var(--text-muted)" }}>
                  Harita yükleniyor…
                </div>
              }
            >
              <LocationMap
                location={s.location}
                center={center}
                focus={mapFocus}
                onChange={(loc) => setS((p) => ({ ...p, location: loc }))}
              />
            </Suspense>
          </MapErrorBoundary>
          {!hasLoc && a.street && center?.streetMissing && (
            <p style={{ fontSize: 12.5, color: "var(--text-warning)", margin: "6px 0 0" }}>
              <i className="ti ti-alert-triangle" aria-hidden="true" /> {center.streetMissing} bu
              haritada bulunamadı, harita mahallede bırakıldı.{" "}
              <a
                href={googleStreetSearchUrl({
                  street: a.street,
                  neighborhood: s.neighborhood,
                  district: s.district,
                  city: s.city,
                })}
                target="_blank"
                rel="noopener noreferrer"
              >
                Google Haritalar&apos;da aç
              </a>
              , binaya sağ tıklayıp (telefonda basılı tutup) koordinatı kopyalayın ve aşağıdaki
              &quot;Koordinat yapıştır&quot; kutusuna yapıştırın.
            </p>
          )}
          <p style={{ fontSize: 11.5, color: "var(--text-muted)", margin: "4px 0 0" }}>
            Harita OpenStreetMap; bazı sokakların adı bu haritada yazmayabilir. Haritayı konumlamak
            için dış servise sokak, mahalle, ilçe, il ve arama kutusuna yazdığınız gönderilir; bina
            ve daire numarası gönderilmez.
          </p>
        </div>
      )}
      <p style={{ fontSize: 12.5, fontWeight: 600, margin: "12px 0 6px" }}>
        Adres ayrıntıları{" "}
        <span style={{ fontWeight: 400, color: "var(--text-muted)" }}>
          - isteğe bağlı, fiyatı etkilemez; raporda ve haritada görünür
        </span>
      </p>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
        {field("street", "Cadde / sokak", "2 1 220px")}
        {field("buildingNo", "Bina no", "0 1 90px")}
        {field("unitNo", "Daire no", "0 1 90px")}
        {field("siteName", "Site / apartman adı", "1 1 160px")}
        {field("parcelBlock", "Ada", "0 1 80px")}
        {field("parcelNo", "Parsel", "0 1 80px")}
      </div>
      <div
        style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap", marginBottom: 8 }}
      >
        <a
          href={TKGM_PARSEL_SORGU_URL}
          target="_blank"
          rel="noopener noreferrer"
          style={{
            fontSize: 12.5,
            padding: "4px 10px",
            border: "0.5px solid var(--border)",
            borderRadius: "var(--radius)",
            textDecoration: "none",
          }}
        >
          <i className="ti ti-map-search" aria-hidden="true" /> Parsel Sorgu'da aç
        </a>
        <input
          value={coordText}
          onChange={(e) => setCoordText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              applyCoords();
            }
          }}
          placeholder="Koordinat yapıştır: 38.4664, 27.0880"
          style={{ flex: "1 1 220px", fontSize: 12.5 }}
        />
        <button
          type="button"
          style={{ fontSize: 12.5 }}
          disabled={!coordText.trim()}
          onClick={applyCoords}
        >
          Konuma git
        </button>
        <InfoTip text="Tam konum için: Parsel Sorgu'da il/ilçe/mahalle/ada/parsel ile hangi bina olduğunu görün, sonra aynı binayı Google Haritalar'da bulup çatısına sağ tıklayın (telefonda basılı tutun) - en üstte çıkan koordinata tıklayınca kopyalanır, buraya yapıştırın. Parsel Sorgu'nun araç çubuğundaki koordinat yaklaşıktır (~10 m). Koordinat yerine aşağıdaki haritada binaya tıklayıp iğneyi sürükleyebilirsiniz de." />
      </div>
      <div
        style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginTop: 10 }}
      >
        {s.photo ? (
          <>
            <img
              src={s.photo}
              alt="Bina fotoğrafı"
              style={{ height: 70, borderRadius: 6, border: "0.5px solid var(--border)" }}
            />
            <button
              type="button"
              style={{ fontSize: 12, color: "var(--text-danger)" }}
              onClick={() => setS((p) => ({ ...p, photo: null }))}
            >
              Fotoğrafı kaldır
            </button>
          </>
        ) : (
          <label
            style={{
              fontSize: 12.5,
              padding: "4px 10px",
              border: "0.5px solid var(--border)",
              borderRadius: "var(--radius)",
              cursor: "pointer",
            }}
          >
            <i className="ti ti-camera" aria-hidden="true" /> Bina fotoğrafı ekle
            <input
              type="file"
              accept="image/*"
              style={{ display: "none" }}
              onChange={async (e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (!file) return;
                try {
                  const photo = await resizeImage(file);
                  setS((p) => ({ ...p, photo }));
                } catch {
                  notify("Fotoğraf okunamadı - JPG veya PNG deneyin.");
                }
              }}
            />
          </label>
        )}
        <span style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
          {s.photo
            ? "Rapor kapağında bu fotoğraf kullanılır."
            : hasPropertyPhoto
              ? "Eklemezseniz portföyün kapak fotoğrafı kullanılır."
              : "Raporun kapağına girer. Kendi çektiğiniz fotoğrafı kullanın - Google Haritalar görüntüleri izinsiz kullanılamaz."}
        </span>
      </div>
    </div>
  );
}

function SubjectForm({ s, setS, regionPrices = [], missing = new Set(), hideLocation = false }) {
  const lbl = (k, label) => (
    <label style={labelStyle}>
      {label}
      {missing.has(k) && (
        <span
          style={{ color: "var(--text-warning)", fontWeight: 600 }}
          title="Girilmedi - fiyatı etkiler"
        >
          {" "}
          • eksik
        </span>
      )}
    </label>
  );
  const set = (k) => (e) => setS((p) => ({ ...p, [k]: e.target.value }));
  const setD = (k, v) => setS((p) => ({ ...p, details: { ...p.details, [k]: v } }));
  const toggle = (k, opt) =>
    setD(
      k,
      s.details[k].includes(opt) ? s.details[k].filter((x) => x !== opt) : [...s.details[k], opt],
    );
  const input = (k, label, type = "text", flex = "1 1 110px") => (
    <div style={{ flex }}>
      {lbl(k, label)}
      <input type={type} value={s[k] ?? ""} onChange={set(k)} style={{ width: "100%" }} />
    </div>
  );
  const select = (k, label, options, flex = "1 1 130px") => (
    <div style={{ flex }}>
      {lbl(k, label)}
      <select
        value={s.details[k] ?? ""}
        onChange={(e) => setD(k, e.target.value)}
        style={{ width: "100%" }}
      >
        <option value="">Seçiniz</option>
        {options.map((o) => (
          <option key={o}>{o}</option>
        ))}
      </select>
    </div>
  );
  const checks = (k, label, options) => (
    <div style={{ flex: "1 1 200px" }}>
      {lbl(k, label)}
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", fontSize: 13 }}>
        {options.map((o) => (
          <label key={o} style={{ display: "flex", gap: 4, alignItems: "center" }}>
            <input
              type="checkbox"
              checked={s.details[k].includes(o)}
              onChange={() => toggle(k, o)}
            />
            {o}
          </label>
        ))}
      </div>
    </div>
  );
  const land = isLandType(s.propertyType);
  const zClass = zoningClass(s.details.land_zoning);
  return (
    <>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
        {!hideLocation && (
          <LocationFields
            value={s}
            onChange={(patch) => setS((p) => ({ ...p, ...patch }))}
            suggestions={regionPrices.map((r) => ({
              name: r.neighborhood,
              city: r.city,
              district: r.district,
              tag: "bölge fiyatı var",
            }))}
            labelStyle={labelStyle}
            fieldStyle={{ flex: "1 1 110px" }}
          />
        )}
        {/* Konum Daire'den ayrılınca Tip satırda tek kalıp tüm genişliğe yayılıyordu. */}
        <div style={{ flex: hideLocation ? "0 1 260px" : "1 1 120px" }}>
          <label style={labelStyle}>Tip</label>
          <select value={s.propertyType} onChange={set("propertyType")} style={{ width: "100%" }}>
            {PROPERTY_TYPE_OPTIONS.map((o) => (
              <option key={o}>{o}</option>
            ))}
          </select>
        </div>
      </div>
      {land ? (
        <>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
            {input("grossM2", "Arsa m²", "number")}
            {select("land_zoning", "İmar durumu", optionsFor("land_zoning"), "1 1 170px")}
            {zClass === "tarim" &&
              select("land_plan", "İmar planı", optionsFor("land_plan"), "2 1 240px")}
            {zClass === "imarli" && (
              <div style={{ flex: "0 1 110px" }}>
                {lbl("land_emsal", "Emsal (KAKS)")}
                <input
                  value={s.details.land_emsal ?? ""}
                  onChange={(e) => setD("land_emsal", e.target.value)}
                  placeholder="ör. 1,50"
                  style={{ width: "100%" }}
                />
              </div>
            )}
          </div>
          {zClass === "tarim" && (
            <p style={{ fontSize: 12, color: "var(--text-muted)", margin: "-2px 0 8px" }}>
              Plan ölçeğinde payda küçüldükçe arazi imara yaklaşır (1/100.000 - 1/25.000 çevre
              düzeni, 1/5000 nazım, 1/1000 uygulama). 1/1000 uygulama planına girmiş araziyi
              &quot;imarlı&quot; seçin - imarlı arsalarla karşılaştırılır. Tarla, bağ-bahçe ve
              zeytinlik Sahibinden&apos;de &quot;Arsa&quot; kategorisindedir.
            </p>
          )}
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
            {select("land_share", "Tapu", optionsFor("land_share"))}
            {select("land_road", "Yola cephe", optionsFor("land_road"), "0 1 110px")}
            {select("land_utilities", "Elektrik / su", optionsFor("land_utilities"), "0 1 110px")}
            {select("land_slope", "Eğim", optionsFor("land_slope"), "0 1 130px")}
            {select("corner", "Köşe parsel", optionsFor("corner"), "0 1 110px")}
            {checks("view", "Manzara", VIEW_OPTIONS)}
          </div>
        </>
      ) : (
        <>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
            {input("grossM2", "Brüt m²", "number")}
            {input("netM2", "Net m²", "number")}
            <div style={{ flex: "1 1 100px" }}>
              <label style={labelStyle}>Oda</label>
              <select value={s.roomCount} onChange={set("roomCount")} style={{ width: "100%" }}>
                <option value="">Seçiniz</option>
                {ROOM_COUNT_OPTIONS.map((o) => (
                  <option key={o}>{o}</option>
                ))}
              </select>
            </div>
            {input("buildingAge", "Bina yaşı", "number")}
            {input("floor", "Bulunduğu kat")}
            {input("totalFloors", "Kat sayısı", "number")}
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
            {select("condition", "Durum", CONDITION_OPTIONS)}
            {select("elevator", "Asansör", optionsFor("elevator"))}
            {select("parking", "Otopark", optionsFor("parking"))}
            {select("in_site", "Site içinde", optionsFor("in_site"))}
            {select("heating", "Isıtma", optionsFor("heating"))}
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
            {checks("facade", "Cephe", optionsFor("facade"))}
            {checks("view", "Manzara", VIEW_OPTIONS)}
            {select("corner", "Köşe konum", optionsFor("corner"), "0 1 120px")}
            {GARDEN_PROPERTY_TYPES.includes(s.propertyType) &&
              select("garden", "Bahçe büyüklüğü", optionsFor("garden"), "0 1 160px")}
          </div>
          {FLAT_PROPERTY_TYPES.includes(s.propertyType) && (
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
              {select("garden_use", "Bahçe kullanım hakkı", optionsFor("garden_use"), "1 1 220px")}
              {select("annex", "Eklenti (depo, garaj vb.)", optionsFor("annex"), "1 1 220px")}
              {s.details.annex === ANNEX_WRITTEN && (
                <div style={{ flex: "0 1 110px" }}>
                  {lbl("annex_m2", "Eklenti m²")}
                  <input
                    type="number"
                    min="0"
                    value={s.details.annex_m2 ?? ""}
                    onChange={(e) => setD("annex_m2", e.target.value)}
                    style={{ width: "100%" }}
                  />
                </div>
              )}
            </div>
          )}
          <div className="val-subhead" style={{ margin: "10px 0 4px" }}>
            Tapu ve kullanım durumu
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {select("deed_status", "Tapu", optionsFor("deed_status"), "1 1 160px")}
            {select("occupancy_permit", "İskan", optionsFor("occupancy_permit"), "1 1 100px")}
            {select("credit_eligible", "Krediye uygun", optionsFor("credit_eligible"), "1 1 120px")}
            {select("usage", "Kullanım", optionsFor("usage"), "1 1 120px")}
            {s.details.usage === "Kiracılı" &&
              select(
                "eviction_commitment",
                "Tahliye taahhüdü",
                optionsFor("eviction_commitment"),
                "1 1 140px",
              )}
            {s.details.usage === "Kiracılı" && (
              <div style={{ flex: "1 1 140px" }}>
                {lbl("current_rent", "Mevcut kira (TL/ay)")}
                <input
                  type="number"
                  min="0"
                  value={s.details.current_rent ?? ""}
                  onChange={(e) => setD("current_rent", e.target.value)}
                  style={{ width: "100%" }}
                />
              </div>
            )}
          </div>
        </>
      )}
    </>
  );
}

export function RegionPaste({
  regionPrices,
  subject,
  aliasTo,
  clipboardInput,
  onSaveRegion,
  onParsedLocation,
  notify,
}) {
  const [text, setText] = useState("");
  const [autoPending, setAutoPending] = useState(false);
  const [draft, setDraft] = useState(null);
  const [manual, setManual] = useState(false);
  const [manualM2, setManualM2] = useState("");
  const [typicalAge, setTypicalAge] = useState("");
  const [ageBandLabel, setAgeBandLabel] = useState("");
  const [saving, setSaving] = useState(false);
  const [searchUrl, setSearchUrl] = useState("");

  const read = (raw = text) => {
    const parsed = parseSearchPages(raw);
    if (parsed.listings.length === 0) {
      notify(
        "İlan bulunamadı - Sahibinden'de arama sonuç sayfasını (liste görünümü) Ctrl+A, Ctrl+C ile kopyalayın.",
      );
      return;
    }
    const base = {
      city: parsed.city || subject.city,
      district: parsed.district || subject.district,
      neighborhood: parsed.neighborhood || subject.neighborhood,
      propertyType: parsed.propertyType || subject.propertyType || "Daire",
      transactionType: parsed.transactionType || "satilik",
    };
    const groups = groupByNeighborhood(parsed.listings);
    if (!base.neighborhood && !groups) {
      notify("Mahalle okunamadı - aramada tek bir mahalle seçip tekrar kopyalayın.");
      return;
    }
    // Aynı aramanın diğer sayfaları (ya da diğer yaş aralıkları) 14 gün içinde
    // yapıştırılırsa birleştirilir.
    const existing = latestRegion(regionPrices, base);
    const mergeable =
      existing && existing.source === "ilan_yapistirma" && daysSince(existing.asOf) <= 14;
    setDraft({ ...base, parsed, existing, merged: mergeable, groups });
    setAgeBandLabel(parsed.ageBand || "");
    setTypicalAge(existing?.typicalAge ?? "");
    setSearchUrl(existing?.searchUrl || "");
  };
  const multiPage = !!draft?.parsed.pages;
  const band = AGE_BANDS.find((b) => b.label === ageBandLabel) || null;
  // Bir kez yaşı bilinen ilan (aynı ilan no) sonraki filtresiz güncellemelerde
  // de yaşını korur - her yaş aralığı mahalle başına bir kez yapıştırılır.
  const knownAges = new Map(
    regionPrices
      .flatMap((r) => r.listings || [])
      .filter((l) => l.age != null)
      .map((l) => [l.id, l]),
  );
  const withAge = (l) => {
    if (!multiPage && band) return { ...l, age: band.age, ageBand: band.label };
    if (l.age != null) return l;
    const known = knownAges.get(l.id);
    return known
      ? { ...l, age: known.age, ageBand: known.ageBand }
      : { ...l, age: null, ageBand: null };
  };

  // Yaş aralığı menüden değiştirilebildiği için birleştirme/özet her çizimde.
  // lastSeen: bugün hangi ilanların görüldüğü - ayrı ayrı yapıştırılan
  // sayfaların aramanın tamamını kapsayıp kapsamadığı buradan anlaşılır.
  const today = istanbulToday();
  const stampPaste = (l) => ({ ...l, lastSeen: today, bargain: isBargainTitle(l.title) });
  const incoming = draft ? draft.parsed.listings.map(withAge).map(stampPaste) : [];
  const draftListings = draft
    ? draft.merged
      ? mergeListings(draft.existing.listings, incoming)
      : incoming
    : [];
  const summary = draft ? summarizeListings(draftListings) : null;
  // Elle yaş aralığı seçildiyse arama filtreliydi - toplam mahallenin tamamı değil.
  const coverage =
    draft && !draft.groups
      ? todayCoverage({
          total: !multiPage && ageBandLabel ? null : unfilteredSearchTotal(draft.parsed),
          listings: draftListings,
          incoming,
          skipped: draft.parsed.skipped || 0,
          today,
        })
      : null;
  const removedNow = coverage?.complete
    ? (draft.existing?.listings || []).filter((l) => !coverage.seenIds.has(l.id)).length
    : 0;

  // Piyasa hareketi (yeni ilan, fiyat düşüşü) sadece önceki güncelleme başka
  // bir gündeyse hesaplanır - aynı gün aynı aramanın 2. sayfası "yeni ilan"
  // sayılmasın. Kalkan ilan sayısı ise aynı gün tamamlanan aramada da yazılır.
  const movesFor = (existingRegion, incomingRows, cov) => {
    if (!existingRegion?.listings?.length) return existingRegion?.marketMoves ?? null;
    if (String(existingRegion.asOf || "") >= today) {
      const moves = existingRegion.marketMoves ?? null;
      if (!cov?.complete || !moves) return moves;
      return {
        ...moves,
        removedCount: existingRegion.listings.filter((l) => !cov.seenIds.has(l.id)).length,
      };
    }
    return marketMoves(existingRegion.listings, incomingRows, {
      complete: !!cov?.complete,
      today,
    });
  };
  const regionFrom = (base, listings, existingRegion, summ, moves, cov) => {
    // Kalkan ilan sadece eksiksiz aramada bilinir; o zaman aktif listeden de
    // çıkarılır - satılmış ev emsal sayılmasın. Bayrak kayıttaki eski
    // marketMoves'tan çıkarılmaz: aynı gün sonra yapıştırılan filtreli bir
    // sayfa bölgeyi o sayfanın ilanlarına indiriyordu.
    const knowsRemoved = !!cov?.complete && !!existingRegion?.listings?.length;
    const activeListings = knowsRemoved ? listings.filter((l) => cov.seenIds.has(l.id)) : listings;
    const activeSummary = knowsRemoved ? summarizeListings(activeListings) || summ : summ;
    return regionRow(base, activeListings, existingRegion, activeSummary, moves, {
      removedListings: knowsRemoved
        ? appendRemovedListings(
            existingRegion.removedListings,
            existingRegion.listings,
            [...cov.seenIds].map((id) => ({ id })),
            today,
          )
        : existingRegion?.removedListings,
    });
  };
  const regionRow = (base, listings, existingRegion, summ, moves, extra) => ({
    ...extra,
    id: existingRegion?.id,
    city: base.city,
    district: base.district,
    neighborhood: base.neighborhood,
    propertyType: base.propertyType,
    transactionType: base.transactionType,
    medianM2: summ.medianM2,
    q1M2: summ.q1M2,
    q3M2: summ.q3M2,
    medianArea: summ.medianArea,
    listingCount: summ.listingCount,
    typicalAge: summ.typicalAge ?? existingRegion?.typicalAge ?? null,
    asOf: istanbulToday(),
    source: "ilan_yapistirma",
    searchUrl: normalizeSahibindenUrl(searchUrl) || existingRegion?.searchUrl || "",
    ...(moves !== undefined ? { marketMoves: moves } : {}),
    listings: stampFirstSeen(listings, regionPrices, istanbulToday()).map(
      ({
        id,
        m2,
        rooms,
        price,
        date,
        age,
        ageBand,
        neighborhood,
        firstSeen,
        firstPrice,
        lastSeen,
        bargain,
      }) => ({
        id,
        m2,
        rooms,
        price,
        date,
        age: age ?? null,
        ageBand: ageBand ?? null,
        neighborhood: neighborhood ?? null,
        firstSeen,
        firstPrice,
        lastSeen: lastSeen ?? null,
        ...(bargain ? { bargain: true } : {}),
      }),
    ),
  });

  // Semt/çoklu mahalle aramasında her mahalle kendi bölgesi olur - karışık
  // ortanca hiçbir mahalleyi doğru temsil etmez.
  const multi = draft?.groups
    ? draft.groups.map((g) => {
        const base = { ...draft, neighborhood: g.neighborhood };
        const existingG = latestRegion(regionPrices, base);
        const mergeableG =
          existingG && existingG.source === "ilan_yapistirma" && daysSince(existingG.asOf) <= 14;
        const inc = g.listings.map(withAge).map(stampPaste);
        const all = mergeableG ? mergeListings(existingG.listings, inc) : inc;
        return {
          base,
          existing: existingG,
          incoming: inc,
          incomingCount: inc.length,
          listings: all,
          summary: summarizeListings(all),
          enough: all.length >= MIN_GROUP_LISTINGS,
        };
      })
    : null;

  const saveAll = async () => {
    setSaving(true);
    let savedCount = 0;
    let last = null;
    for (const g of multi.filter((x) => x.enough && x.summary)) {
      const region = regionFrom(
        g.base,
        g.listings,
        g.existing,
        g.summary,
        movesFor(g.existing, g.incoming, null),
        null,
      );
      if (await onSaveRegion(region)) {
        savedCount += 1;
        if (!last || normalizeName(g.base.neighborhood) === normalizeName(subject.neighborhood))
          last = region;
      }
    }
    setSaving(false);
    if (savedCount) {
      notify(`${savedCount} mahallenin bölge fiyatı kaydedildi.`, "success");
      setText("");
      setDraft(null);
      onParsedLocation(last);
    }
  };

  const save = async (region) => {
    setSaving(true);
    const ok = await onSaveRegion(region);
    setSaving(false);
    if (ok) {
      setText("");
      setDraft(null);
      setManual(false);
      setManualM2("");
      onParsedLocation(region);
    }
    return ok;
  };

  const checkItems =
    draft && !multi
      ? pasteChecks({
          raw: text,
          parsed: draft.parsed,
          subject,
          existing: draft.merged ? draft.existing : null,
          mergedCount: draftListings.length,
          ageBandLabel,
          aliasTo,
        })
      : [];

  // Panodan gelen metin: okunur; uyarı yoksa ayrıca "Kaydet" beklemeden
  // bölgeye eklenir, uyarı varsa danışmana gösterilir.
  const startFrom = (raw, auto) => {
    setText(raw);
    read(raw);
    setAutoPending(auto);
  };
  useEffect(() => {
    if (clipboardInput?.text) startFrom(clipboardInput.text, clipboardInput.auto);
    // sadece yeni pano içeriği geldiğinde
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clipboardInput?.nonce]);
  useEffect(() => {
    if (!autoPending || !draft || saving) return;
    setAutoPending(false);
    if (multi || !summary || checkItems.some((c) => c.tone !== "info")) return;
    const region = regionFrom(
      draft,
      draftListings,
      draft.existing,
      summary,
      movesFor(draft.existing, incoming, coverage),
      coverage,
    );
    const added = draftListings.length - (draft.merged ? draft.existing.listings.length : 0);
    const coverageNote = coverage?.complete
      ? removedNow > 0
        ? ` Aramanın tamamı okundu - ${removedNow} ilan yayından kalkmış.`
        : " Aramanın tamamı okundu."
      : coverage?.total != null
        ? ` Bugün ${coverage.seen}/${coverage.total} ilan okundu - kalan sayfaları da yapıştırırsanız yayından kalkan ilanlar tespit edilir.`
        : "";
    save(region).then((ok) => {
      if (ok)
        notify(
          `${region.neighborhood} bölgesine ${Math.max(added, 0)} yeni ilan eklendi${draft.parsed.pages ? "" : draft.parsed.ageBand ? ` (${draft.parsed.ageBand})` : ""} - toplam ${region.listingCount} ilan.${coverageNote}`,
          "success",
        );
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoPending, draft]);

  const pasteFromClipboard = async () => {
    let raw;
    try {
      raw = await navigator.clipboard.readText();
    } catch {
      notify("Panoya erişilemedi - tarayıcıda pano iznine izin verin ya da kutuya Ctrl+V yapın.");
      return;
    }
    if (!looksLikeSahibindenSearch(raw)) {
      notify(
        "Panoda Sahibinden arama sayfası yok - Sahibinden'de sonuç sayfasında Ctrl+A, Ctrl+C yapın.",
      );
      return;
    }
    startFrom(raw, true);
  };

  return (
    <div style={{ marginTop: 8 }}>
      <textarea
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setDraft(null);
        }}
        rows={3}
        placeholder="Sahibinden'de mahalle + emlak tipi ile arama yapın (liste görünümü, sayfa başına 50), sayfada Ctrl+A, Ctrl+C yapıp buraya yapıştırın"
        style={{ width: "100%", resize: "vertical", marginBottom: 6 }}
      />
      <details style={{ fontSize: 12.5, marginBottom: 6, color: "var(--text-secondary)" }}>
        <summary style={{ cursor: "pointer" }}>En isabetli sonuç için nasıl yapıştırılır?</summary>
        {isLandType(subject.propertyType) ? (
          <ol style={{ margin: "6px 0 0", paddingLeft: 18, lineHeight: 1.6 }}>
            <li>
              Sahibinden'de Emlak &gt; Arsa &gt; Satılık'a girin (tarla ve bağ-bahçe de buradadır).
            </li>
            <li>Adres'ten il, ilçe ve sadece TEK bir mahalle / köy seçin.</li>
            <li>
              İmar durumu ilan başlığından okunamıyorsa soldaki İmar Durumu'ndan arsanızın türünü
              seçin (ör. Tarla veya Konut). m², fiyat gibi başka filtre SEÇMEYİN.
            </li>
            <li>Liste görünümünde "sayfa başına 50" seçin; Ctrl+A, Ctrl+C, buraya Ctrl+V.</li>
            <li>
              Plan ölçeği (1/5000 nazım vb.) ilan başlığında yazıyorsa otomatik okunur; yazmayan
              tarla plan dışı, imarlı arsa uygulama planında sayılır.
            </li>
          </ol>
        ) : (
          <ol style={{ margin: "6px 0 0", paddingLeft: 18, lineHeight: 1.6 }}>
            <li>Sahibinden'de Emlak &gt; Konut &gt; Satılık (veya Kiralık) &gt; Daire'ye girin.</li>
            <li>Adres'ten il, ilçe ve sadece TEK bir mahalle seçin.</li>
            <li>
              Soldaki Bina Yaşı'ndan tek bir aralık seçin - önce dairenizin aralığı
              {bandForAge(subject.buildingAge)
                ? ` ("${bandForAge(subject.buildingAge).label}")`
                : ""}
              . Oda sayısı, m², fiyat, kat gibi başka filtre SEÇMEYİN; bölge fiyatı mahallenin
              tamamını temsil etmeli.
            </li>
            <li>Liste görünümünde "sayfa başına 50" seçin.</li>
            <li>
              Sayfada Ctrl+A, Ctrl+C; buraya Ctrl+V. Birden fazla sayfa varsa her birini ayrı
              yapıştırın. Filtresiz aramanın bütün sayfaları aynı gün yapıştırılırsa yayından kalkan
              ilanlar da tespit edilir.
            </li>
            <li>
              Diğer yaş aralıklarını da (0-5, 6-10, 11-20, 21-30, 31+) aynı şekilde ekleyin - 14 gün
              içindeki yapıştırmalar birleşir; yaşı bilinen 12+ ilanla yaşın etkisi bu mahalleden
              ölçülür.
            </li>
          </ol>
        )}
      </details>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        <button
          type="button"
          style={{
            fontSize: 12.5,
            background: "var(--fill-accent)",
            color: "var(--on-accent)",
            border: "none",
          }}
          onClick={pasteFromClipboard}
        >
          <i className="ti ti-clipboard-check" aria-hidden="true" /> Panodan ekle
        </button>
        <button
          type="button"
          style={{ fontSize: 12.5 }}
          disabled={!text.trim()}
          onClick={() => read()}
        >
          İlanları oku
        </button>
        <button type="button" style={{ fontSize: 12.5 }} onClick={() => setManual((v) => !v)}>
          Elle m² fiyatı gir
        </button>
      </div>

      {draft && multi && (
        <div style={{ ...box, marginTop: 8, background: "var(--surface-1)" }}>
          <p style={{ fontSize: 13, margin: "0 0 6px" }}>
            <b>Bu arama birden fazla mahalle içeriyor</b> ({draft.parsed.listings.length} ilan).
            Bölge fiyatı mahalle bazında tutulur - ilanlar mahallelerine ayrıldı:
          </p>
          <div style={{ fontSize: 12.5, marginBottom: 6 }}>
            {multi.map((g) => (
              <div
                key={g.base.neighborhood}
                style={{
                  padding: "3px 0",
                  color: g.enough ? undefined : "var(--text-muted)",
                  fontWeight:
                    normalizeName(g.base.neighborhood) === normalizeName(subject.neighborhood)
                      ? 600
                      : 400,
                }}
              >
                {g.base.neighborhood}: {g.incomingCount} ilan
                {g.listings.length > g.incomingCount ? ` (kayıtlılarla ${g.listings.length})` : ""}
                {g.summary ? ` · ortanca ${fmtUnit(g.summary.medianM2)}` : ""}
                {!g.enough && ` · ${MIN_GROUP_LISTINGS}'ten az ilan, kaydedilmez`}
              </div>
            ))}
          </div>
          {subject.neighborhood &&
            !multi.some(
              (g) => normalizeName(g.base.neighborhood) === normalizeName(subject.neighborhood),
            ) && (
              <p style={{ fontSize: 12, color: "var(--text-warning)", margin: "0 0 6px" }}>
                Bu sayfada {subject.neighborhood} mahallesinden ilan yok.
              </p>
            )}
          <div style={{ display: "flex", gap: 8, alignItems: "flex-end", flexWrap: "wrap" }}>
            <div style={{ flex: "1 1 220px" }}>
              <label style={labelStyle}>Bu sayfadaki ilanların bina yaşı</label>
              <select
                value={ageBandLabel}
                onChange={(e) => setAgeBandLabel(e.target.value)}
                style={{ width: "100%" }}
              >
                <option value="">Filtre yok / karışık</option>
                {AGE_BANDS.map((b) => (
                  <option key={b.label} value={b.label}>
                    {b.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <p style={{ fontSize: 12, color: "var(--text-muted)", margin: "6px 0 0" }}>
            Daha isabetli sonuç için Sahibinden'de semt yerine tek bir mahalle seçip arayın - tek
            mahallede sayfa başına daha çok ilan gelir.
          </p>
          <button
            type="button"
            disabled={saving || !multi.some((g) => g.enough)}
            onClick={saveAll}
            style={{
              marginTop: 8,
              background: "var(--fill-accent)",
              color: "var(--on-accent)",
              border: "none",
            }}
          >
            {saving
              ? "Kaydediliyor…"
              : `${multi.filter((g) => g.enough).length} mahalleyi ayrı ayrı kaydet`}
          </button>
        </div>
      )}

      {draft && !multi && summary && (
        <div style={{ ...box, marginTop: 8, background: "var(--surface-1)" }}>
          <p style={{ fontSize: 13, margin: "0 0 6px" }}>
            <b>
              {draft.neighborhood}
              {draft.district ? `, ${draft.district}` : ""}
              {draft.city ? `, ${draft.city}` : ""}
            </b>{" "}
            · {draft.transactionType === "kiralik" ? "Kiralık" : "Satılık"} {draft.propertyType}
          </p>
          {draft.parsed.propertyTypeRaw && !draft.parsed.propertyType && (
            <p style={{ fontSize: 12.5, margin: "0 0 6px", color: "var(--warning, #b45309)" }}>
              <i className="ti ti-alert-triangle" aria-hidden="true" /> Aramadaki tip (&quot;
              {draft.parsed.propertyTypeRaw}&quot;) tanınmadı - {draft.propertyType} olarak
              kaydedilecek. Farklıysa yukarıda tipi değiştirip tekrar yapıştırın.
            </p>
          )}
          {multiPage && (
            <p style={{ fontSize: 12.5, margin: "0 0 6px" }}>
              <i className="ti ti-files" aria-hidden="true" /> {draft.parsed.pages.length} sayfa
              okundu:{" "}
              {draft.parsed.pages
                .map((pg) => `${pg.ageBand || "yaş filtresi yok"} (${pg.count} ilan)`)
                .join(" · ")}
            </p>
          )}
          <p style={{ fontSize: 12.5, margin: "0 0 6px", color: "var(--text-secondary)" }}>
            {multiPage ? "Toplam" : "Bu sayfadan"} {draft.parsed.listings.length} ilan okundu
            {draft.merged ? `, önceki yapıştırmalarla birlikte ${draftListings.length} ilan` : ""}
            {draft.parsed.totalCount ? ` (bu aramada toplam ${draft.parsed.totalCount} ilan)` : ""}.
            {summary.outliers > 0 && ` ${summary.outliers} uç değer hesaba katılmadı.`}
            {summary.bargainCount > 0 &&
              ` Başlığında "kelepir" geçen ${summary.bargainCount} ilan ayrı tutuldu.`}{" "}
            Ortanca ilan fiyatı <b>{fmtUnit(summary.medianM2)}</b>, tipik daire {summary.medianArea}{" "}
            m².
          </p>
          <Notices items={checkItems} />
          {coverage?.total != null &&
            (coverage.complete ? (
              <p style={{ fontSize: 12, margin: "0 0 6px", color: "var(--text-success)" }}>
                <i className="ti ti-circle-check" aria-hidden="true" /> Bu aramanın tamamı bugün
                okundu ({coverage.total} ilan)
                {removedNow > 0
                  ? ` - önceki kayıtta olup artık yayında olmayan ${removedNow} ilan "yayından kalktı" olarak saklanacak.`
                  : "."}
              </p>
            ) : (
              <p style={{ fontSize: 12, margin: "0 0 6px", color: "var(--text-secondary)" }}>
                Bugün bu aramanın {coverage.total} ilanından {coverage.seen} tanesi okundu. İsteğe
                bağlı: kalan sayfaları da bugün yapıştırırsanız yayından kalkan (büyük ihtimalle
                satılan) ilanlar da tespit edilir. Bölge fiyatı şimdiden kaydedilebilir.
              </p>
            ))}
          {coverage?.total == null &&
            draft.parsed.page &&
            draft.parsed.page.current < draft.parsed.page.total && (
              <p style={{ fontSize: 12, margin: "0 0 6px", color: "var(--text-warning)" }}>
                Aramada {draft.parsed.page.total} sayfa var. Kaydettikten sonra diğer sayfaları da
                yapıştırırsanız ilanlar birleştirilir (ya da sayfa başına 50 sonuç seçin).
              </p>
            )}
          <div style={{ display: "flex", gap: 8, alignItems: "flex-end", flexWrap: "wrap" }}>
            {!multiPage && (
              <div style={{ flex: "1 1 220px" }}>
                <label style={labelStyle}>
                  Bu sayfadaki ilanların bina yaşı
                  <InfoTip text="Sahibinden'de Bina Yaşı filtresiyle aradıysanız sayfadan okunup kendiliğinden seçilir. Filtre kullanmadıysanız boş bırakın - daha önce yaşı öğrenilmiş ilanlar yaşını korur." />
                </label>
                <select
                  value={ageBandLabel}
                  onChange={(e) => setAgeBandLabel(e.target.value)}
                  style={{ width: "100%" }}
                >
                  <option value="">Filtre yok / karışık</option>
                  {AGE_BANDS.map((b) => (
                    <option key={b.label} value={b.label}>
                      {b.label}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div style={{ flex: "2 1 260px" }}>
              <label style={labelStyle}>
                Sahibinden arama bağlantısı (isteğe bağlı)
                <InfoTip text="Sahibinden'de bu mahallenin aramasını yaptığınız sayfanın adres çubuğundaki bağlantı. Bir kez eklerseniz eksik yaş aralıklarının filtreli aramasını buradan tek tıkla açabilirsiniz." />
              </label>
              <input
                value={searchUrl}
                onChange={(e) => setSearchUrl(e.target.value)}
                placeholder="https://www.sahibinden.com/satilik-daire/..."
                style={{ width: "100%" }}
              />
              {searchUrl && !normalizeSahibindenUrl(searchUrl) && (
                <span style={{ fontSize: 11.5, color: "var(--text-warning)" }}>
                  Bu bir sahibinden.com bağlantısı değil.
                </span>
              )}
            </div>
          </div>
          {summary.agedCount > 0 && (
            <p style={{ fontSize: 12, margin: "6px 0 0", color: "var(--text-secondary)" }}>
              Yaşı bilinen ilan: {summary.agedCount}
              {summary.typicalAge != null &&
                ` · tipik bina yaşı ${summary.typicalAge} (ilanlardan)`}
              {summary.ageSlope != null
                ? ` · yaşın etkisi bölge verisinden: yılda %${summary.ageSlope}`
                : " · yaş etkisini bölge verisinden ölçmek için en az 12 ilan ve 2 farklı yaş aralığı gerekir"}
            </p>
          )}
          <button
            type="button"
            disabled={saving}
            onClick={() =>
              save(
                regionFrom(
                  draft,
                  draftListings,
                  draft.existing,
                  summary,
                  movesFor(draft.existing, incoming, coverage),
                  coverage,
                ),
              )
            }
            style={{
              marginTop: 8,
              background: "var(--fill-accent)",
              color: "var(--on-accent)",
              border: "none",
            }}
          >
            {saving ? "Kaydediliyor…" : "Bölge fiyatı olarak kaydet"}
          </button>
        </div>
      )}

      {manual && (
        <div
          style={{
            ...box,
            marginTop: 8,
            display: "flex",
            gap: 8,
            flexWrap: "wrap",
            alignItems: "flex-end",
          }}
        >
          <div style={{ flex: "1 1 160px" }}>
            <label style={labelStyle}>
              {subject.neighborhood || "Mahalle"} ortalama ilan m² fiyatı (brüt)
            </label>
            <input
              type="number"
              value={manualM2}
              onChange={(e) => setManualM2(e.target.value)}
              style={{ width: "100%" }}
            />
          </div>
          <div style={{ flex: "0 1 160px" }}>
            <label style={labelStyle}>Tipik bina yaşı</label>
            <input
              type="number"
              value={typicalAge}
              onChange={(e) => setTypicalAge(e.target.value)}
              style={{ width: "100%" }}
            />
          </div>
          <button
            type="button"
            disabled={!Number(manualM2) || !subject.neighborhood || saving}
            onClick={() => {
              const base = {
                city: subject.city,
                district: subject.district,
                neighborhood: subject.neighborhood,
                propertyType: subject.propertyType || "Daire",
                transactionType: "satilik",
              };
              const existing = latestRegion(regionPrices, base);
              save({
                ...base,
                id: existing?.id,
                medianM2: Number(manualM2),
                q1M2: null,
                q3M2: null,
                medianArea: null,
                listingCount: 0,
                typicalAge: typicalAge === "" ? null : Number(typicalAge),
                asOf: istanbulToday(),
                source: "elle",
                listings: [],
              });
            }}
          >
            Kaydet
          </button>
          {!subject.neighborhood && (
            <p style={{ fontSize: 12, color: "var(--text-warning)", margin: 0, flexBasis: "100%" }}>
              Önce yukarıda mahalleyi yazın.
            </p>
          )}
        </div>
      )}
    </div>
  );
}

// Fotoğraf imzalı URL'si async geldiği için pencere tıklama anında (popup
// engeline takılmadan) açılıp içerik sonradan yazılır.
async function printReport(args, getPhotoUrl) {
  const win = window.open("", "_blank");
  if (!win) return false;
  win.document.write("<p style='font-family:Arial;padding:24px'>Rapor hazırlanıyor…</p>");
  let photoUrl;
  try {
    photoUrl = args.subject.photo || (getPhotoUrl ? await getPhotoUrl() : null);
  } catch {
    photoUrl = null;
  }
  let mapImage = null;
  if (isValidLocation(args.subject.location)) {
    try {
      mapImage = await renderMapImage(args.subject.location, {
        width: photoUrl ? 330 : 680,
        height: 330,
      });
    } catch {
      mapImage = null; // harita olmadan da rapor çıksın
    }
  }
  win.document.open();
  win.document.write(
    buildValuationReportHtml({ ...args, photoUrl, mapImage, disclaimer: DISCLAIMER }),
  );
  win.document.close();
  return true;
}

// Piyasa analizinde girilen daire bilgileri portföy kaydına geri yazılabilsin
// (bir sonraki analizde ve ilan metninde tekrar girilmesin).
function subjectPatch(s) {
  const n = (v) => (v === "" || v == null ? null : Number(v));
  const details = Object.fromEntries(
    Object.entries(s.details).filter(([, v]) => (Array.isArray(v) ? v.length : v)),
  );
  return {
    grossM2: n(s.grossM2),
    netM2: n(s.netM2),
    roomCount: s.roomCount || "",
    buildingAge: n(s.buildingAge),
    floor: s.floor || "",
    totalFloors: n(s.totalFloors),
    details: isValidLocation(s.location)
      ? { ...details, geo: { lat: s.location.lat, lng: s.location.lng } }
      : details,
  };
}

const TONE_COLORS = {
  danger: { bg: "var(--bg-danger)", fg: "var(--text-danger)", icon: "ti-alert-octagon" },
  warning: { bg: "var(--bg-warning)", fg: "var(--text-warning)", icon: "ti-alert-triangle" },
  info: { bg: "var(--surface-1)", fg: "var(--text-secondary)", icon: "ti-info-circle" },
};

function Notices({ items }) {
  if (!items.length) return null;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 4, marginTop: 8 }}>
      {items.map((w, i) => {
        const t = TONE_COLORS[w.tone] || TONE_COLORS.info;
        return (
          <div
            key={i}
            style={{
              fontSize: 12.5,
              padding: "6px 10px",
              borderRadius: 6,
              background: t.bg,
              borderLeft: `3px solid ${t.fg}`,
              lineHeight: 1.45,
            }}
          >
            <i className={`ti ${t.icon}`} aria-hidden="true" style={{ color: t.fg }} /> {w.text}
          </div>
        );
      })}
    </div>
  );
}

// Dairenin yaşı için gereken Sahibinden yaş aralıkları, her birinden kaç
// ilan olduğu ve (bağlantı kayıtlıysa) filtreli aramayı açan düğme.
function NeededBands({ region, subjectAge, onSaveRegion }) {
  const [urlDraft, setUrlDraft] = useState("");
  const bands = nearBandsFor(subjectAge);
  if (!region || !bands.length) return null;
  const counts = new Map();
  for (const l of region.listings || []) {
    if (l.ageBand) counts.set(l.ageBand, (counts.get(l.ageBand) || 0) + 1);
  }
  const total = bands.reduce((t, b) => t + (counts.get(b.label) || 0), 0);
  const ok = total >= RECOMMENDED_NEAR_AGE_LISTINGS;
  return (
    <div className={`val-need${ok ? " is-ok" : ""}`}>
      <div className="val-need-head">
        <i className={`ti ${ok ? "ti-circle-check" : "ti-list-check"}`} aria-hidden="true" />
        <span>
          Bu daire ({subjectAge} yaş) için gereken emsal:{" "}
          <b>
            {total}/{RECOMMENDED_NEAR_AGE_LISTINGS}
          </b>
          {!ok &&
            (total >= MIN_NEAR_AGE_LISTINGS
              ? " - bu sayıyla da hesaplanıyor, emsal arttıkça sonuç daha doğru olur"
              : ` - en az ${MIN_NEAR_AGE_LISTINGS} ile hesaplanır, ${RECOMMENDED_NEAR_AGE_LISTINGS} ve üzeri daha doğru sonuç verir`)}
        </span>
      </div>
      <div className="val-need-meter" aria-hidden="true">
        <span
          style={{ width: `${Math.min(100, (total / RECOMMENDED_NEAR_AGE_LISTINGS) * 100)}%` }}
        />
      </div>
      <div className="val-chips">
        {bands.map((b) => {
          const n = counts.get(b.label) || 0;
          const url = region.searchUrl ? sahibindenBandUrl(region.searchUrl, b.label) : null;
          return (
            <span key={b.label} className={`val-chip${n ? "" : " is-warning"}`}>
              <i className={`ti ${n ? "ti-check" : "ti-x"}`} aria-hidden="true" />
              {b.label}: {n} ilan
              {url && (
                <>
                  {" · "}
                  <a href={url} target="_blank" rel="noopener noreferrer">
                    Sahibinden'de aç
                  </a>
                </>
              )}
            </span>
          );
        })}
      </div>
      {!region.searchUrl && !ok && onSaveRegion && (
        <div style={{ display: "flex", gap: 6, marginTop: 6, flexWrap: "wrap" }}>
          <input
            value={urlDraft}
            onChange={(e) => setUrlDraft(e.target.value)}
            placeholder="Sahibinden'de bu mahallenin arama bağlantısı (bir kez)"
            style={{ flex: "1 1 260px", fontSize: 12 }}
          />
          <button
            type="button"
            style={{ fontSize: 12 }}
            disabled={!normalizeSahibindenUrl(urlDraft)}
            onClick={() => {
              const { aliasFrom: _a, ...clean } = region;
              onSaveRegion({ ...clean, searchUrl: normalizeSahibindenUrl(urlDraft) });
              setUrlDraft("");
            }}
          >
            Bağlantıyı kaydet
          </button>
          <span style={{ fontSize: 11.5, color: "var(--text-muted)", flexBasis: "100%" }}>
            Kaydederseniz eksik yaş aralıklarının filtreli araması buradan tek tıkla açılır.
          </span>
        </div>
      )}
    </div>
  );
}

function RegionAgeTag({ days }) {
  if (days <= REGION_STALE_DAYS)
    return <span style={{ color: "var(--text-muted)" }}>({days} gün)</span>;
  const old = days > REGION_OLD_DAYS;
  return (
    <span
      style={{
        fontSize: 11,
        padding: "1px 6px",
        borderRadius: 4,
        background: old ? "var(--bg-danger)" : "var(--bg-warning)",
        color: old ? "var(--text-danger)" : "var(--text-warning)",
      }}
    >
      {days} gün - güncelleyin
    </span>
  );
}

export function AutoValuation({
  property,
  properties = [],
  regionPrices,
  marketIndex: liveMarketIndex,
  companySettings,
  agent,
  getPhotoUrl,
  onSaveRegion: saveRegionProp,
  onDeleteRegion,
  onSaveFactors,
  onSaveAliases,
  onApplyPrice,
  onSaveSubject,
  valuation = null,
  onSaveValuation,
  onValuationSaved,
  hasPropertyPhoto = false,
  notify,
  detailed,
  offers = [],
  prospects = [],
  seedSubject = null,
}) {
  // Sekme değişince / sürüm güncellemesiyle sayfa yenilenince girilenler
  // kaybolmasın. Portföy/kayıt sonradan değiştiyse eski taslak kullanılmaz.
  const initial = useMemo(
    () =>
      valuation
        ? subjectFromValuation(valuation, property)
        : !property && seedSubject
          ? { ...subjectFrom(null), ...seedSubject }
          : subjectFrom(property),
    // sadece açılışta
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  const draftStore = useFormDraft(
    valuation ? `valuation:v:${valuation.id}` : `valuation:${property?.id || "free"}`,
    true,
  );
  const [baseline, setBaseline] = useState(initial);
  const [s, setS] = useState(() =>
    draftStore.draft.subject &&
    JSON.stringify(draftStore.draft.baseline) === JSON.stringify(initial)
      ? draftStore.draft.subject
      : initial,
  );
  const [valuationId, setValuationId] = useState(valuation?.id || null);
  const [savedJson, setSavedJson] = useState(() => (valuation ? JSON.stringify(initial) : null));
  const [savingValuation, setSavingValuation] = useState(false);
  const [valuationStatus, setValuationStatus] = useState(valuation?.status || null);
  const [autoSavedAt, setAutoSavedAt] = useState(null);
  // Otomatik kayıt ile elle kayıt aynı anda çalışırsa iki ayrı kayıt
  // oluşmasın diye kimlik ve süren kayıt ref'te tutulur.
  const valuationIdRef = useRef(valuation?.id || null);
  const inFlightRef = useRef(null);
  const subjectUnsaved = savedJson !== JSON.stringify(s);
  const resultKeyOf = (r) => (r ? [r.low, r.mid, r.high, r.rentMonthly ?? ""].join("|") : "");
  const [savedResultKey, setSavedResultKey] = useState(() =>
    valuation ? resultKeyOf(valuation.result) : null,
  );
  const dirty = JSON.stringify(s) !== JSON.stringify(baseline);
  const { persist, clear: clearDraft } = draftStore;
  // Yeni (kaydı olmayan) analiz veritabanına bir kez yazıldıysa ortak "yeni
  // analiz" taslağı silinir ve bir daha yazılmaz: aksi halde her "Yeni analiz"
  // bir öncekinin bilgileriyle açılıyor, düzenlenince otomatik kayıt onu yeni
  // bir taslak analiz olarak çoğaltıyordu. Kayıtlı analiz zaten kendiliğinden kaydediliyor.
  // Kayıttan sonra üst bileşen valuation'ı doldurur ama taslak anahtarı açılıştaki kalır.
  const openedAsNew = useRef(!valuation).current;
  const savedFreeAnalysis = openedAsNew && !!valuationId;
  useEffect(() => {
    if (savedFreeAnalysis) clearDraft();
    else persist({ subject: s, baseline }, dirty);
  }, [s, baseline, dirty, persist, clearDraft, savedFreeAnalysis]);
  const [savingSubject, setSavingSubject] = useState(false);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [showFactors, setShowFactors] = useState(false);
  const [showRegions, setShowRegions] = useState(false);
  const [showDetailed, setShowDetailed] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [staleReportPrompt, setStaleReportPrompt] = useState(false);
  const [clipOffer, setClipOffer] = useState(null);
  const [pasteIncoming, setPasteIncoming] = useState(null);
  // Adres tek yerden girilsin: aramadan seçilen yer formun BOŞ alanlarını doldurur.
  // Başka ilçedeki bir yer seçildiyse (yakındaki okul vb.) alanlara dokunulmaz.
  const [mapFocus, setMapFocus] = useState(null);
  const pickPlace = async (p) => {
    setMapFocus({ lat: p.lat, lng: p.lng, zoom: p.zoom, at: Date.now() });
    const off = await resolveOfficialPlace(p.parts);
    const lc = (v) => String(v || "").toLocaleLowerCase("tr");
    const next = { ...s, address: { ...(s.address || {}) } };
    const filled = [];
    if (!s.city && off.city) {
      next.city = off.city;
      filled.push("il");
    }
    const cityOk = !!off.city && lc(next.city) === lc(off.city);
    if (cityOk && !s.district && off.district) {
      next.district = off.district;
      filled.push("ilçe");
    }
    const districtOk = cityOk && !!off.district && lc(next.district) === lc(off.district);
    if (!districtOk) {
      const otherDistrict = s.district && off.district && lc(s.district) !== lc(off.district);
      if (otherDistrict) {
        notify(
          `Seçilen yer ${off.district} ilçesinde, formda ${s.district} seçili - alanlar değiştirilmedi.`,
        );
        return;
      }
      // İlçesi bilinmeyen yer (OSM'de eksik): sadece il ve bina konumu.
      if (cityOk && p.parts.building && !isValidLocation(s.location)) {
        next.location = { lat: p.lat, lng: p.lng };
        filled.push("haritada konum");
      }
      if (filled.length) {
        setS(next);
        notify(`Dolduruldu: ${filled.join(", ")}. İlçe ve mahalleyi seçin.`, "success");
      }
      return;
    }
    let mahalleNote = null;
    if (!s.neighborhood) {
      if (off.neighborhood) {
        next.neighborhood = off.neighborhood;
        filled.push("mahalle");
      } else if (p.parts.neighborhood)
        mahalleNote = `"${p.parts.neighborhood}" resmi mahalle listesinde yok - mahalleyi listeden seçin.`;
    }
    if (!next.address.street && p.parts.street) {
      next.address.street = p.parts.street;
      filled.push("sokak");
    }
    if (!next.address.siteName && p.parts.siteName) {
      next.address.siteName = p.parts.siteName;
      filled.push("site/apartman adı");
    }
    if (!next.address.buildingNo && p.parts.buildingNo) {
      next.address.buildingNo = p.parts.buildingNo;
      filled.push("bina no");
    }
    if (p.parts.building && !isValidLocation(s.location)) {
      next.location = { lat: p.lat, lng: p.lng };
      filled.push("haritada konum");
    }
    if (filled.length) setS(next);
    const rest = [!next.address.buildingNo && "bina no", !next.address.unitNo && "daire no"]
      .filter(Boolean)
      .join(" ve ");
    const msg = [
      filled.length ? `Dolduruldu: ${filled.join(", ")}.` : null,
      filled.length && rest ? `Aşağıda ${rest} girin.` : null,
      mahalleNote,
    ]
      .filter(Boolean)
      .join(" ");
    if (msg) notify(msg, mahalleNote ? undefined : "success");
  };
  // Kayıtlı analiz kaydedildiği günün verileriyle açılır - mal sahibine verilen
  // rapor, bölgeye sonradan ilan eklenince (ofisteki başka biri eklese bile)
  // sessizce değişmesin. Danışman isterse "güncel verilerle güncelle" der ya da
  // analizin içinden bölgeyi kendisi günceller (kullanıcı kararı, 25 Kas).
  const frozen = valuation?.inputs || null;
  const [live, setLive] = useState(!valuation);
  const savedFactors = companySettings?.realEstateSettings?.avmFactors || {};
  const [factors, setFactors] = useState(() => ({
    ...AVM_FACTOR_DEFAULTS,
    ...(valuation && frozen?.factors ? frozen.factors : savedFactors),
  }));
  const onSaveRegion = saveRegionProp
    ? async (region) => {
        const ok = await saveRegionProp(region);
        if (ok) setLive(true);
        return ok;
      }
    : undefined;

  const aliases = companySettings?.realEstateSettings?.neighborhoodAliases || [];
  const liveSaleRegion = findRegion(regionPrices, s, "satilik", aliases);
  const liveRentRegion = findRegion(regionPrices, s, "kiralik", aliases);
  // Mahalle/ilçe/tip değiştirildiyse saklanan bölge bu daireye ait değil.
  const sameArea = ["city", "district", "neighborhood", "propertyType"].every(
    (k) => String(s[k] || "") === String(initial[k] || ""),
  );
  const useSnapshot = !live && !!frozen && sameArea;
  const saleRegion = useSnapshot && frozen.saleRegion ? frozen.saleRegion : liveSaleRegion;
  const rentRegion = useSnapshot && frozen.rentRegion ? frozen.rentRegion : liveRentRegion;
  const marketIndex = useMemo(
    () =>
      useSnapshot && frozen.asOf
        ? (liveMarketIndex || []).filter((m) => String(m.period) <= frozen.asOf)
        : liveMarketIndex,
    [useSnapshot, frozen, liveMarketIndex],
  );
  const [aliasTarget, setAliasTarget] = useState("");
  const aliasCandidates = [
    ...new Map(
      regionPrices
        .filter(
          (r) =>
            !s.district ||
            !r.district ||
            r.district.toLocaleLowerCase("tr") === s.district.toLocaleLowerCase("tr"),
        )
        .map((r) => [r.neighborhood.toLocaleLowerCase("tr"), r.neighborhood]),
    ).values(),
  ].sort((a, b) => a.localeCompare(b, "tr"));
  const linkAlias = (to) => {
    const from = s.neighborhood.trim();
    const rest = aliases.filter(
      (a) => a.from.toLocaleLowerCase("tr") !== from.toLocaleLowerCase("tr"),
    );
    onSaveAliases?.(
      to ? [...rest, { city: s.city || "", district: s.district || "", from, to }] : rest,
    );
  };
  const closed = useMemo(
    () =>
      closedTransactions(
        properties.filter((p) => p.id !== property?.id),
        s,
        "satilik",
        marketIndex,
      ),
    [properties, property?.id, s, marketIndex],
  );
  const officeDiscount = useMemo(
    () => officeAskingDiscount(properties, "satilik", offers),
    [properties, offers],
  );
  // Ofisin en az 3 gerçek işlemi (gerçekleşen satış ya da kabul edilen teklif)
  // varsa pazarlık payı ayardaki varsayım yerine ondan alınır. Kayıtlı (sabit)
  // analizde kaydedildiği günkü pay kalır.
  const [discountFromSetting, setDiscountFromSetting] = useState(false);
  // Danışmanın "benzemiyor" diye çıkardığı emsal ilanlar (ilan no). Kayıtlı
  // analizde onunla birlikte saklanır.
  const [excludeIds, setExcludeIds] = useState(() => frozen?.excludeIds || []);
  const autoDiscount = !useSnapshot && officeDiscount.percent != null && !discountFromSetting;
  const calcFactors = useMemo(
    () => (autoDiscount ? { ...factors, askingDiscountPercent: officeDiscount.percent } : factors),
    [autoDiscount, factors, officeDiscount.percent],
  );
  const closedComps = useMemo(
    () =>
      useSnapshot
        ? frozen?.closedComps || []
        : closed.items.map((c) => ({
            unitToday: c.unitToday,
            gross:
              Number(c.property.grossM2) ||
              (Number(c.property.netM2) ? Number(c.property.netM2) * 1.2 : null),
          })),
    [useSnapshot, frozen, closed],
  );
  const extraSpread = subjectChecks({
    subject: s,
    region: saleRegion,
    factors: calcFactors,
  }).extraSpread;
  const result = useMemo(
    () =>
      estimateValue({
        subject: s,
        saleRegion,
        rentRegion,
        marketIndex,
        factors: calcFactors,
        extraSpread,
        closedComps,
        excludeIds,
      }),
    [s, saleRegion, rentRegion, marketIndex, calcFactors, extraSpread, closedComps, excludeIds],
  );
  // Sabit analizde güncel verilerin vereceği değer - sadece bilgi için gösterilir.
  const liveResult = useMemo(() => {
    if (live || !valuation) return null;
    const liveFactors =
      officeDiscount.percent != null
        ? { ...factors, askingDiscountPercent: officeDiscount.percent }
        : factors;
    const r = estimateValue({
      subject: s,
      saleRegion: liveSaleRegion,
      rentRegion: liveRentRegion,
      marketIndex: liveMarketIndex,
      factors: liveFactors,
      extraSpread: subjectChecks({ subject: s, region: liveSaleRegion, factors: liveFactors })
        .extraSpread,
      closedComps: closed.items.map((c) => ({
        unitToday: c.unitToday,
        gross:
          Number(c.property.grossM2) ||
          (Number(c.property.netM2) ? Number(c.property.netM2) * 1.2 : null),
      })),
      excludeIds,
    });
    return r.error ? null : r;
  }, [
    live,
    valuation,
    s,
    liveSaleRegion,
    liveRentRegion,
    liveMarketIndex,
    factors,
    officeDiscount.percent,
    closed,
    excludeIds,
  ]);
  const shownMid = useSnapshot ? (result.error ? null : result.value.mid) : valuation?.result?.mid;
  const liveDiffers =
    !!liveResult &&
    shownMid != null &&
    Math.abs(liveResult.value.mid - shownMid) / shownMid >= 0.005;
  const resultSnapshot = result.error
    ? null
    : {
        low: result.value.low,
        mid: result.value.mid,
        high: result.value.high,
        rentMonthly: result.rent?.monthly ?? null,
        region: result.region?.neighborhood || null,
        regionAsOf: result.region?.asOf || null,
      };
  // Daire bilgisi aynı kalsa da bölgeye yeni ilan eklenince / hesap kuralı
  // değişince değer değişebilir - kayıttaki değer güncel değere çekilir
  // (kullanıcı bildirdi: fiyat düştü ama listede eski değer kaldı).
  const resultChanged = !!valuationId && live && savedResultKey !== resultKeyOf(resultSnapshot);
  const unsavedAnalysis = subjectUnsaved || resultChanged;
  const checks = subjectChecks({ subject: s, region: saleRegion, result, property, factors });
  const missingKeys = new Set(checks.missing.map((m) => m.key));
  const coverage = ageCoverage(saleRegion?.listings, s.buildingAge);
  const subjectDirty =
    property &&
    onSaveSubject &&
    JSON.stringify(subjectPatch(s)) !== JSON.stringify(subjectPatch(baseline));
  // Aynı mahallenin (ofisteki tüm kayıtları) fiyat kıran / yayından kalkan ilan izi.
  const clearing = useMemo(() => {
    if (!liveSaleRegion) return null;
    const key = (r) =>
      [
        normalizePlace(r.neighborhood),
        normalizePlace(r.district),
        String(r.propertyType || "Daire").toLocaleLowerCase("tr"),
      ].join("|");
    const k = key(liveSaleRegion);
    return marketClearingSignals([
      ...regionPrices.filter((r) => r.transactionType === "satilik" && key(r) === k),
      prospectSignalRecord(prospects, liveSaleRegion),
    ]);
  }, [regionPrices, liveSaleRegion, prospects]);
  const discountDiffers =
    officeDiscount.percent != null &&
    Math.abs(officeDiscount.percent - Number(factors.askingDiscountPercent || 0)) >= 1;
  const age = regionAgeDays(saleRegion);
  const rentAge = regionAgeDays(rentRegion);
  const stale = saleRegion && age > REGION_STALE_DAYS;
  const rentStale = rentRegion && rentAge > REGION_STALE_DAYS;
  // Kayıtlı (sabitlenmiş) analiz eski veriyle açıldıysa ama mahallenin güncel
  // kaydı varsa yeniden yapıştırmak gerekmez - analiz güncel veriye çekilir.
  const freshLiveAvailable =
    useSnapshot &&
    !!liveSaleRegion &&
    regionAgeDays(liveSaleRegion) <= REGION_STALE_DAYS &&
    (!liveRentRegion || regionAgeDays(liveRentRegion) <= REGION_STALE_DAYS);
  const askUpdate = () => {
    setStaleReportPrompt(false);
    setPasteOpen(true);
  };
  const saveValuation = async ({ quiet = false, auto = false } = {}) => {
    if (!onSaveValuation) return null;
    if (inFlightRef.current) await inFlightRef.current;
    const snapshot = s;
    const status = auto ? valuationStatus || "taslak" : "kaydedildi";
    if (!auto) setSavingValuation(true);
    const job = onSaveValuation({
      id: valuationIdRef.current,
      propertyId: property?.id || null,
      title: valuationTitle(snapshot, property),
      subject: snapshot,
      status,
      quiet: auto,
      result: resultSnapshot,
      inputs: {
        saleRegion: saleRegion || null,
        rentRegion: rentRegion || null,
        factors: calcFactors,
        closedComps,
        excludeIds,
        asOf: useSnapshot && frozen?.asOf ? frozen.asOf : istanbulToday(),
      },
    });
    inFlightRef.current = job;
    const saved = await job;
    inFlightRef.current = null;
    if (!auto) setSavingValuation(false);
    if (!saved) return null;
    // Burada hemen silinmeli: Piyasa Analizi sekmesi kayıttan sonra bileşeni
    // kayıtlı analiz olarak yeniden kuruyor, effect'teki silme hiç çalışmıyordu.
    if (openedAsNew) clearDraft();
    valuationIdRef.current = saved.id;
    setValuationId(saved.id);
    setValuationStatus(saved.status);
    setSavedJson(JSON.stringify(snapshot));
    setSavedResultKey(resultKeyOf(resultSnapshot));
    setAutoSavedAt(new Date());
    // Kayıtlı analiz artık veritabanında - yerel taslağa gerek yok (portföy
    // kaydı için baseline korunur ki "portföye kaydet" düğmesi kaybolmasın).
    if (!property) setBaseline(snapshot);
    onValuationSaved?.(saved);
    if (!quiet && !auto) notify("Analiz kaydedildi - Kayıtlı analizlerim listesinde.", "success");
    return saved;
  };
  // Kaydetmeyi unutanlar için: mahalle + m² girilmiş ve açılıştan beri
  // değişmiş bir analiz birkaç saniye sonra kendiliğinden "taslak" olarak yazılır.
  const meaningful = !!(s.neighborhood && (Number(s.grossM2) || Number(s.netM2)));
  const changedSinceOpen = JSON.stringify(s) !== JSON.stringify(initial);
  const sJson = JSON.stringify(s);
  useEffect(() => {
    if (!onSaveValuation || !meaningful || !unsavedAnalysis) return undefined;
    if (!changedSinceOpen && !resultChanged) return undefined;
    const t = setTimeout(() => saveValuation({ auto: true }), 2500);
    return () => clearTimeout(t);
    // sJson s'in içeriğini temsil eder; saveValuation her çizimde yeniden yaratılır
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sJson, meaningful, changedSinceOpen, unsavedAnalysis, resultChanged]);
  // "Güncel verilerle güncelle": değer aynı çıksa bile saklanan veri tarihi
  // yenilenmeli - yoksa bir sonraki açılışta eski verilere dönülürdü.
  const [refreshRequested, setRefreshRequested] = useState(false);
  useEffect(() => {
    if (!refreshRequested || !live) return;
    setRefreshRequested(false);
    saveValuation({ auto: true });
    // saveValuation her çizimde yeniden yaratılır
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshRequested, live]);
  const runReport = async () => {
    setStaleReportPrompt(false);
    // PDF alınan analiz kendiliğinden kaydedilir (sonradan bulunabilsin).
    if (onSaveValuation && unsavedAnalysis) saveValuation({ quiet: true });
    const ok = await printReport(
      {
        subject: s,
        result,
        property,
        companySettings,
        agent,
        marketIndex,
        closed,
        missing: checks.missing,
        fullAddress: fullAddress(s),
      },
      getPhotoUrl,
    );
    if (!ok) notify("Yazdırma penceresi açılamadı - tarayıcının açılır pencere engelini kaldırın.");
  };
  const saleAgeStats = ageStats(saleRegion?.listings);

  // Sahibinden sekmesinde Ctrl+A, Ctrl+C yapıp buraya dönünce: pano izni
  // önceden verildiyse panodaki arama sayfası fark edilir ve tek tıkla eklenir.
  // İzin yoksa hiçbir şey okunmaz (ilk izin "Panodan ekle" düğmesiyle istenir).
  const regionPricesRef = useRef(regionPrices);
  regionPricesRef.current = regionPrices;
  useEffect(() => {
    const check = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const perm = await navigator.permissions.query({ name: "clipboard-read" });
        if (perm.state !== "granted") return;
        const raw = await navigator.clipboard.readText();
        if (!looksLikeSahibindenSearch(raw)) return;
        const sig = `${raw.length}:${(raw.match(/#\d{7,}/g) || []).slice(0, 5).join(",")}`;
        if (sessionStorage.getItem("binerly.clip.handled") === sig) return;
        const parsed = parseSearchPages(raw);
        if (!parsed.listings.length) return;
        // Hepsi zaten kayıtlıysa ve yaşları biliniyorsa önermeye gerek yok.
        const known = new Map(
          regionPricesRef.current.flatMap((r) => r.listings || []).map((l) => [l.id, l]),
        );
        const fresh = parsed.listings.filter((l) => {
          const k = known.get(l.id);
          return !k || (parsed.ageBand && k.ageBand !== parsed.ageBand);
        });
        if (!fresh.length) return;
        setClipOffer({
          raw,
          sig,
          neighborhood: parsed.neighborhood,
          band: parsed.pages
            ? parsed.pages.map((pg) => pg.ageBand || "filtresiz").join(" + ")
            : parsed.ageBand || "yaş filtresi yok",
          count: parsed.listings.length,
          fresh: fresh.length,
        });
      } catch {
        // izin API'si desteklenmiyor (ör. Firefox) - düğme yine çalışır
      }
    };
    window.addEventListener("focus", check);
    document.addEventListener("visibilitychange", check);
    return () => {
      window.removeEventListener("focus", check);
      document.removeEventListener("visibilitychange", check);
    };
  }, []);
  const dismissClip = () => {
    try {
      sessionStorage.setItem("binerly.clip.handled", clipOffer.sig);
    } catch {
      // sadece kolaylık
    }
    setClipOffer(null);
  };
  // Yaş en belirleyici etken: daire yaşı ve ona yakın en az
  // MIN_NEAR_AGE_LISTINGS emsal olmadan mal sahibine rapor verilmez.
  const ageBasis = result.ageBasis;
  const reportBlock = result.error
    ? null
    : ageBasis?.land
      ? null
      : ageBasis?.subjectAge == null
        ? "Bina yaşını girin - yaş fiyatı en çok belirleyen bilgi."
        : !ageBasis.enough
          ? `Dairenin yaşına (${ageBasis.subjectAge}) yakın en az ${MIN_NEAR_AGE_LISTINGS} emsal ilan gerekli (${RECOMMENDED_NEAR_AGE_LISTINGS} ve üzeri daha doğru sonuç verir), şu an ${ageBasis.nearCount} var. Sahibinden'de Bina Yaşı ${AGE_BANDS.filter(
              (b) =>
                b.label !== "0 (Yapım Aşamasında)" &&
                ageBasis.subjectAge >= b.lo - NEAR_AGE_YEARS &&
                ageBasis.subjectAge <= b.hi + NEAR_AGE_YEARS,
            )
              .map((b) => `"${b.label}"`)
              .join(" / ")} filtresiyle arayıp yapıştırın.`
          : null;

  return (
    <div data-unsaved-work={dirty ? "" : undefined}>
      <p
        style={{
          fontSize: 12,
          margin: "0 0 12px",
          padding: "8px 10px",
          background: "var(--bg-warning)",
          borderRadius: 6,
          lineHeight: 1.5,
        }}
      >
        <i className="ti ti-info-circle" aria-hidden="true" /> {DISCLAIMER}
      </p>

      {onSaveValuation && (
        <div style={{ marginBottom: 12, maxWidth: 520 }}>
          <label style={labelStyle}>
            Analiz adı (isteğe bağlı)
            <InfoTip text="Kayıtlı analizlerim listesinde bu adla görünür ve aranır - ör. mal sahibinin adı. Boş bırakırsanız adresten oluşturulur." />
          </label>
          <input
            value={s.name || ""}
            onChange={(e) => setS((p) => ({ ...p, name: e.target.value }))}
            placeholder={valuationTitle({ ...s, name: "" }, property)}
            style={{ width: "100%" }}
          />
        </div>
      )}
      <AddressSection
        s={s}
        setS={setS}
        hasPropertyPhoto={hasPropertyPhoto}
        notify={notify}
        focus={mapFocus}
        top={
          <>
            <label style={labelStyle}>
              Adresi arayın
              <InfoTip text="Mahalle, sokak, site, apartman ya da yakındaki okul/cami adını yazıp öneriden seçin: boş olan il, ilçe, mahalle, sokak, site adı ve (varsa) bina no kendiliğinden dolar, harita oraya gider (binaysa iğne de konur). Dolu alanlara dokunulmaz." />
            </label>
            <PlaceSearch
              bias={isValidLocation(s.location) ? s.location : mapFocus}
              district={s.district}
              city={s.city}
              onPick={pickPlace}
            />
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
              <LocationFields
                value={s}
                onChange={(patch) => setS((p) => ({ ...p, ...patch }))}
                suggestions={regionPrices.map((r) => ({
                  name: r.neighborhood,
                  city: r.city,
                  district: r.district,
                  tag: "bölge fiyatı var",
                }))}
                labelStyle={labelStyle}
                fieldStyle={{ flex: "1 1 110px" }}
              />
            </div>
          </>
        }
      />
      <div style={box}>
        <SectionHead
          num={2}
          icon={isLandType(s.propertyType) ? "ti-map-2" : "ti-building"}
          title={isLandType(s.propertyType) ? "Arsa" : "Daire"}
        />
        <SubjectForm
          s={s}
          setS={setS}
          regionPrices={regionPrices}
          missing={missingKeys}
          hideLocation
        />
        <div
          style={{
            marginTop: 10,
            paddingTop: 8,
            borderTop: "0.5px solid var(--border)",
            fontSize: 12.5,
          }}
        >
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <b>
              <i
                className={`ti ${checks.missing.length ? "ti-target" : "ti-circle-check"}`}
                aria-hidden="true"
                style={{
                  color: checks.missing.length ? "var(--text-warning)" : "var(--text-success)",
                }}
              />{" "}
              Tahmin isabeti: {checks.filled}/{checks.total} bilgi girildi
            </b>
            {checks.missing.length > 0 && (
              <span style={{ color: "var(--text-muted)" }}>
                eksikler fiyata etkisine göre sıralı
                {checks.extraSpread > 0 &&
                  ` · bu yüzden aralık %${String(Math.round(checks.extraSpread * 1000) / 10).replace(".", ",")} genişletildi`}
              </span>
            )}
            {subjectDirty && (
              <button
                type="button"
                style={{ fontSize: 12, marginLeft: "auto" }}
                disabled={savingSubject}
                onClick={async () => {
                  setSavingSubject(true);
                  const ok = await onSaveSubject(subjectPatch(s));
                  setSavingSubject(false);
                  if (ok) setBaseline(s);
                }}
              >
                <i className="ti ti-device-floppy" aria-hidden="true" />{" "}
                {savingSubject ? "Kaydediliyor…" : "Bu bilgileri portföye kaydet"}
              </button>
            )}
          </div>
          {checks.missing.length > 0 && (
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 6 }}>
              {checks.missing
                .slice()
                .sort((a, b) => (b.impact || 0) - (a.impact || 0))
                .map((m) => (
                  <span
                    key={m.key}
                    style={{
                      fontSize: 11.5,
                      padding: "2px 8px",
                      borderRadius: 10,
                      background: "var(--bg-warning)",
                      color: "var(--text-warning)",
                    }}
                  >
                    {m.label}
                    {m.impact ? ` ±%${m.impact}` : ""}
                    {m.note ? ` - ${m.note}` : ""}
                  </span>
                ))}
            </div>
          )}
          <Notices items={checks.warnings} />
        </div>
      </div>

      {clipOffer && (
        <div
          style={{
            ...box,
            background: "var(--bg-accent, var(--surface-1))",
            borderLeft: "3px solid var(--fill-accent)",
            display: "flex",
            gap: 8,
            alignItems: "center",
            flexWrap: "wrap",
            fontSize: 13,
          }}
        >
          <span style={{ flex: "1 1 260px" }}>
            <i className="ti ti-clipboard-text" aria-hidden="true" /> Panoda Sahibinden araması var:{" "}
            <b>{clipOffer.neighborhood || "mahalle okunamadı"}</b> · {clipOffer.band} ·{" "}
            {clipOffer.count} ilan ({clipOffer.fresh} yeni)
          </span>
          <button
            type="button"
            style={{ background: "var(--fill-accent)", color: "var(--on-accent)", border: "none" }}
            onClick={() => {
              setPasteOpen(true);
              setPasteIncoming({ text: clipOffer.raw, auto: true, nonce: Date.now() });
              dismissClip();
            }}
          >
            Ekle
          </button>
          <button type="button" onClick={dismissClip}>
            Yoksay
          </button>
        </div>
      )}

      <div style={box}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
          <SectionHead num={3} icon="ti-chart-dots-3" title="Bölge fiyatı" />
          <button type="button" style={{ fontSize: 12 }} onClick={() => setPasteOpen((v) => !v)}>
            <i className="ti ti-clipboard-text" aria-hidden="true" />{" "}
            {saleRegion ? "Güncelle / sayfa ekle" : "İlan sonuçlarını yapıştır"}
          </button>
        </div>
        {saleRegion ? (
          <div style={{ fontSize: 12.5, marginTop: 6, color: "var(--text-secondary)" }}>
            {saleRegion.aliasFrom && (
              <div style={{ marginBottom: 4 }}>
                <i className="ti ti-link" aria-hidden="true" /> {saleRegion.aliasFrom} (tapudaki ad)
                ilanlarda <b>{saleRegion.neighborhood}</b> olarak geçiyor - o bölgenin fiyatı
                kullanılıyor.{" "}
                {onSaveAliases && (
                  <button type="button" style={{ fontSize: 11.5 }} onClick={() => linkAlias(null)}>
                    Bağlantıyı kaldır
                  </button>
                )}
              </div>
            )}
            <div className="val-region-title">
              <i className="ti ti-map-pin" aria-hidden="true" />
              <b>{saleRegion.neighborhood}</b>
              <span>{saleRegion.propertyType}</span>
              <span>{fmtDate(saleRegion.asOf)} verisi</span>
            </div>
            <div className="val-stats">
              <div className="val-stat is-main">
                <span>Ortanca ilan fiyatı</span>
                <b>{fmtUnit(saleRegion.medianM2)}</b>
                {result.index?.factor && result.index.factor !== 1 && (
                  <small>
                    TCMB endeksiyle bugün {fmtUnit(saleRegion.medianM2 * result.index.factor)}
                  </small>
                )}
              </div>
              <div className="val-stat">
                <span>İlan</span>
                <b>{saleRegion.source === "elle" ? "Elle" : saleRegion.listingCount}</b>
                {saleRegion.source === "elle" && <small>elle girildi</small>}
              </div>
              {saleAgeStats.typicalAge != null && (
                <div className="val-stat">
                  <span>Tipik bina yaşı</span>
                  <b>{saleAgeStats.typicalAge}</b>
                  <small>{saleAgeStats.agedCount} ilanın yaşından</small>
                </div>
              )}
              {saleAgeStats.ageSlope != null && (
                <div className="val-stat">
                  <span>Yaş etkisi</span>
                  <b>%{String(saleAgeStats.ageSlope).replace(".", ",")}</b>
                  <small>yılda, bölge verisinden</small>
                </div>
              )}
            </div>
            {(stale || rentStale) && (
              <div
                style={{
                  margin: "8px 0 0",
                  padding: "8px 10px",
                  borderRadius: 6,
                  background:
                    Math.max(age, rentAge) > REGION_OLD_DAYS
                      ? "var(--bg-danger)"
                      : "var(--bg-warning)",
                  color: "var(--text-primary)",
                  display: "flex",
                  gap: 8,
                  alignItems: "center",
                  flexWrap: "wrap",
                }}
              >
                <span style={{ flex: "1 1 240px" }}>
                  {stale && `Satılık bölge fiyatı ${age} gün önce alındı. `}
                  {rentStale && `Kiralık bölge fiyatı ${rentAge} gün önce alındı. `}
                  TCMB endeksi yaklaşık 2 ay geriden gelir ve il ortalamasıdır - güncel tahmin için
                  Sahibinden'deki aynı aramayı yeniden yapıştırın. Güncellenene kadar PDF rapor
                  kapalı.
                </span>
                {!pasteOpen && (
                  <button type="button" style={{ fontSize: 12 }} onClick={askUpdate}>
                    <i className="ti ti-refresh" aria-hidden="true" /> Bölgeyi güncelle
                  </button>
                )}
              </div>
            )}
            {saleRegion.marketMoves && saleRegion.marketMoves.comparedWith > 0 && (
              <div className="val-block">
                <div className="val-subhead">
                  <i className="ti ti-activity" aria-hidden="true" /> Piyasa hareketi ·{" "}
                  {fmtDate(saleRegion.marketMoves.date)} güncellemesi
                </div>
                <div className="val-chips">
                  <span className="val-chip is-accent">
                    <i className="ti ti-plus" aria-hidden="true" />
                    {saleRegion.marketMoves.newCount} yeni ilan
                  </span>
                  {saleRegion.marketMoves.dropCount ? (
                    <span className="val-chip is-warning">
                      <i className="ti ti-trending-down" aria-hidden="true" />
                      {saleRegion.marketMoves.dropCount} ilan fiyat düşürdü (ort. %
                      {String(saleRegion.marketMoves.dropAvgPct).replace(".", ",")})
                    </span>
                  ) : (
                    <span className="val-chip">
                      <i className="ti ti-minus" aria-hidden="true" />
                      Fiyat düşüren yok
                    </span>
                  )}
                  {saleRegion.marketMoves.removedCount != null && (
                    <span className="val-chip">
                      <i className="ti ti-circle-x" aria-hidden="true" />
                      {saleRegion.marketMoves.removedCount} ilan yayından kalktı
                    </span>
                  )}
                  {saleRegion.marketMoves.medianDaysOnMarket != null && (
                    <span className="val-chip">
                      <i className="ti ti-clock" aria-hidden="true" />
                      Ortalama {saleRegion.marketMoves.medianDaysOnMarket} gündür yayında
                    </span>
                  )}
                </div>
              </div>
            )}
            {saleRegion.source !== "elle" && !isLandType(s.propertyType) && (
              <div className="val-block">
                <div className="val-subhead">
                  <i className="ti ti-chart-bar" aria-hidden="true" /> Bina yaşı dağılımı ·{" "}
                  {coverage.agedCount}/{coverage.total} ilanın yaşı biliniyor
                </div>
                {coverage.agedCount > 0 && (
                  <div className="val-hist">
                    {(() => {
                      const max = Math.max(1, ...coverage.groups.map((g) => g.count));
                      return coverage.groups.map((g) => {
                        const isSubject = g.label === coverage.subjectGroup;
                        return (
                          <div
                            key={g.label}
                            className={`val-hist-col${isSubject ? " is-subject" : ""}${g.count ? "" : " is-empty"}`}
                            title={`${g.label} yaş: ${g.count} ilan`}
                          >
                            <span className="val-hist-n">{g.count}</span>
                            <span className="val-hist-bar">
                              <span style={{ height: `${(g.count / max) * 100}%` }} />
                            </span>
                            <span className="val-hist-label">{g.label}</span>
                          </div>
                        );
                      });
                    })()}
                  </div>
                )}
                {s.buildingAge !== "" && s.buildingAge != null && (
                  <NeededBands
                    region={saleRegion}
                    subjectAge={s.buildingAge}
                    onSaveRegion={onSaveRegion}
                  />
                )}
                {coverage.agedCount === 0 && !coverage.subjectGroup && (
                  <div style={{ marginTop: 4, color: "var(--text-muted)" }}>
                    İlanların yaşı bilinmiyor. Bina Yaşı filtresiyle yapıştırırsanız yaş etkisi bu
                    mahallenin kendi ilanlarından hesaplanır.
                  </div>
                )}
              </div>
            )}
            {saleRegion.listingCount > 0 && saleRegion.listingCount < 8 && (
              <p style={{ color: "var(--text-warning)", margin: "4px 0 0" }}>
                Az ilan ({saleRegion.listingCount}) - aralık geniş tutuldu. Arama sonucunun diğer
                sayfalarını da ekleyin.
              </p>
            )}
          </div>
        ) : (
          <>
            <p style={{ fontSize: 12.5, color: "var(--text-muted)", margin: "6px 0 0" }}>
              {s.neighborhood ? `${s.neighborhood} için` : "Bu mahalle için"} kayıtlı bölge fiyatı
              yok. Sahibinden'de mahalleyi ve emlak tipini seçip arama sonuç sayfasını yapıştırın -
              bir kez eklenen bölge sonraki bütün dairelerde kullanılır.
            </p>
            {s.neighborhood && onSaveAliases && aliasCandidates.length > 0 && (
              <div
                style={{
                  marginTop: 8,
                  padding: "8px 10px",
                  borderRadius: 6,
                  background: "var(--surface-1)",
                  border: "0.5px solid var(--border)",
                  fontSize: 12.5,
                }}
              >
                <div style={{ marginBottom: 6 }}>
                  <b>{s.neighborhood} ilanlarda başka adla mı geçiyor?</b> Tapudaki mahalle adı ile
                  Sahibinden'de kullanılan ad farklı olabilir (ör. tapuda Şemikler, ilanlarda
                  Atakent). Bağlarsanız o bölgenin fiyatı kullanılır ve ekipçe hatırlanır.
                </div>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  <select
                    value={aliasTarget}
                    onChange={(e) => setAliasTarget(e.target.value)}
                    style={{ flex: "1 1 180px" }}
                  >
                    <option value="">Kayıtlı bölge seçin</option>
                    {aliasCandidates.map((n) => (
                      <option key={n} value={n}>
                        {n}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    style={{ fontSize: 12.5 }}
                    disabled={!aliasTarget}
                    onClick={() => {
                      linkAlias(aliasTarget);
                      setAliasTarget("");
                    }}
                  >
                    <i className="ti ti-link" aria-hidden="true" /> {s.neighborhood} →{" "}
                    {aliasTarget || "..."} bağla
                  </button>
                </div>
              </div>
            )}
          </>
        )}
        {(pasteOpen || !saleRegion) && (
          <RegionPaste
            regionPrices={regionPrices}
            subject={s}
            clipboardInput={pasteIncoming}
            aliasTo={aliasFor(aliases, s)?.to}
            onSaveRegion={onSaveRegion}
            notify={notify}
            onParsedLocation={(r) => {
              setPasteOpen(false);
              if (!s.neighborhood)
                setS((p) => ({
                  ...p,
                  city: p.city || r.city,
                  district: p.district || r.district,
                  neighborhood: r.neighborhood,
                }));
            }}
          />
        )}
        {s.neighborhood && (
          <div className="val-foot">
            <i className="ti ti-receipt" aria-hidden="true" />{" "}
            {closed.count > 0 ? (
              <>
                Ofisinizin {s.neighborhood} gerçekleşen satışları: <b>{closed.count} işlem</b>,
                ortanca {fmtUnit(closed.medianUnitToday)} (kapanış ayından bugüne TCMB ile)
                {!result.error && (
                  <>
                    {" · "}bu tahmin {fmtUnit(result.unit)} (
                    {result.unit >= closed.medianUnitToday ? "+" : ""}
                    {Math.round((result.unit / closed.medianUnitToday - 1) * 100)}%)
                  </>
                )}
                <InfoTip
                  text={`Portföyde "Satıldı" işaretli ve gerçekleşen fiyatı girilmiş, son 2 yıldaki ${s.neighborhood} ${s.propertyType || "Daire"} kayıtları. İlan fiyatı değil gerçek bedel olduğu için tahmini bunlarla karşılaştırın; fark büyükse düzeltme oranlarını veya pazarlık payını gözden geçirin.`}
                />
              </>
            ) : (
              <span style={{ color: "var(--text-muted)" }}>
                Bu mahallede gerçekleşen satış kaydınız yok. Portföy "Satıldı" olunca gerçekleşen
                fiyatı girin - burada tahminle karşılaştırılır.
              </span>
            )}
          </div>
        )}
        {!useSnapshot && officeDiscount.percent != null && (
          <div
            style={{
              fontSize: 12.5,
              marginTop: 6,
              display: "flex",
              gap: 8,
              alignItems: "center",
              flexWrap: "wrap",
            }}
          >
            <span style={{ flex: "1 1 240px" }}>
              <i className="ti ti-receipt" aria-hidden="true" /> Ofisinizin gerçek pazarlık payı{" "}
              <b>%{officeDiscount.percent}</b> ({officeDiscount.closedCount} gerçekleşen satış
              {officeDiscount.offerCount
                ? `, ${officeDiscount.offerCount} kabul edilen teklif`
                : ""}
              ){" "}
              {autoDiscount
                ? `hesapta kullanılıyor${discountDiffers ? ` (ayardaki varsayım %${factors.askingDiscountPercent})` : ""}.`
                : `- hesapta ayardaki %${factors.askingDiscountPercent} kullanılıyor.`}
            </span>
            {discountDiffers && (
              <button
                type="button"
                style={{ fontSize: 12 }}
                onClick={() => setDiscountFromSetting((v) => !v)}
              >
                {autoDiscount
                  ? `Ayardaki %${factors.askingDiscountPercent}'i kullan`
                  : `Ofisin %${officeDiscount.percent}'ini kullan`}
              </button>
            )}
          </div>
        )}
        {!useSnapshot && officeDiscount.percent == null && officeDiscount.count > 0 && (
          <p style={{ fontSize: 11.5, color: "var(--text-muted)", margin: "6px 0 0" }}>
            <i className="ti ti-receipt" aria-hidden="true" /> Ofisinizin {officeDiscount.count}{" "}
            gerçek işlemi var - 3 olunca pazarlık payı varsayım yerine sizin gerçek verinizden
            hesaplanır.
          </p>
        )}
        {clearing?.enough && (
          <p style={{ fontSize: 12, color: "var(--text-secondary)", margin: "6px 0 0" }}>
            <i className="ti ti-scale" aria-hidden="true" /> Satılabilir fiyat sinyali:{" "}
            {[
              clearing.cutCount &&
                `${clearing.cutCount} ilan fiyat kırdı (ortanca %${String(Math.round(clearing.cutMedianPct * 10) / 10).replace(".", ",")})`,
              clearing.removedVsActivePct != null &&
                `yayından kalkan ${clearing.removedCount} ilan aktiflerden %${String(Math.abs(Math.round(clearing.removedVsActivePct * 10) / 10)).replace(".", ",")} ${clearing.removedVsActivePct < 0 ? "ucuzdu" : "pahalıydı"}`,
            ]
              .filter(Boolean)
              .join(" · ")}
            . Pazarlık payını (%{calcFactors.askingDiscountPercent}) bununla karşılaştırın.
          </p>
        )}
        {!rentRegion && saleRegion && (
          <p style={{ fontSize: 11.5, color: "var(--text-muted)", margin: "6px 0 0" }}>
            Kira tahmini ve geri dönüş süresi için aynı mahallenin kiralık arama sonucunu da
            yapıştırabilirsiniz.
          </p>
        )}
      </div>

      {result.error ? (
        <p style={{ fontSize: 13, color: "var(--text-warning)" }}>{result.error}</p>
      ) : (
        <div className="val-result" style={{ ...box, borderWidth: 1 }}>
          <SectionHead num={4} icon="ti-report-money" title="Sonuç" />
          {!live && valuation && (useSnapshot || liveDiffers) && (
            <div
              style={{
                fontSize: 12.5,
                marginBottom: 8,
                padding: "8px 10px",
                borderRadius: 6,
                background: "var(--surface-1)",
                border: "0.5px solid var(--border)",
                display: "flex",
                gap: 8,
                alignItems: "center",
                flexWrap: "wrap",
              }}
            >
              <span style={{ flex: "1 1 280px" }}>
                <i className="ti ti-lock" aria-hidden="true" />{" "}
                {useSnapshot ? (
                  <>
                    Bu analiz {fmtDate(frozen.asOf)} tarihli bölge verileriyle sabit - raporun
                    değeri sonradan eklenen ilanlarla değişmez.
                  </>
                ) : (
                  <>Kayıtlı değer {formatTL(valuation.result?.mid)}.</>
                )}
                {liveDiffers && (
                  <>
                    {" "}
                    Güncel bölge verileriyle değer <b>{formatTL(liveResult.value.mid)}</b> (
                    {liveResult.value.mid > shownMid ? "+" : ""}
                    {(((liveResult.value.mid - shownMid) / shownMid) * 100)
                      .toFixed(1)
                      .replace(".", ",")}
                    %).
                  </>
                )}
              </span>
              {liveDiffers && (
                <button
                  type="button"
                  style={{ fontSize: 12 }}
                  onClick={() => {
                    setLive(true);
                    setRefreshRequested(true);
                  }}
                >
                  Güncel verilerle güncelle
                </button>
              )}
            </div>
          )}
          {reportBlock ? (
            <div
              style={{
                fontSize: 12.5,
                marginBottom: 8,
                padding: "8px 10px",
                borderRadius: 6,
                background: "var(--bg-warning)",
                borderLeft: "3px solid var(--text-warning)",
                display: "flex",
                gap: 8,
                alignItems: "center",
                flexWrap: "wrap",
              }}
            >
              <span style={{ flex: "1 1 260px" }}>
                <b>Ön tahmin - rapor için yetersiz.</b> {reportBlock}
              </span>
              {ageBasis?.subjectAge != null && !pasteOpen && (
                <button type="button" style={{ fontSize: 12 }} onClick={() => setPasteOpen(true)}>
                  Yapıştır
                </button>
              )}
            </div>
          ) : (
            ageBasis?.enough &&
            (ageBasis.nearest ? (
              <CompsPanel
                ageBasis={ageBasis}
                excludeIds={excludeIds}
                onToggle={(id) =>
                  setExcludeIds((prev) =>
                    prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
                  )
                }
                onResetExcluded={() => setExcludeIds([])}
                fullListings={saleRegion?.listings || []}
              />
            ) : (
              <p style={{ fontSize: 12, color: "var(--text-success)", margin: "0 0 8px" }}>
                <i className="ti ti-circle-check" aria-hidden="true" /> Baz fiyat dairenin yaşına
                {ageBasis.sizeMatched
                  ? ` ve büyüklüğüne (${ageBasis.sizeRange[0]}-${ageBasis.sizeRange[1]} m²) yakın ${ageBasis.basisCount}`
                  : ` yakın ${ageBasis.nearCount}`}{" "}
                emsal ilandan ({ageBasis.bands.join(", ")}) hesaplandı.
                {!ageBasis.sizeMatched && ageBasis.subjectAge != null && (
                  <span style={{ color: "var(--text-warning)" }}>
                    {" "}
                    Benzer büyüklükte yeterli emsal yok - küçük ve büyük daireler birlikte
                    kullanıldı, büyüklük farkı düzeltmeyle kapatıldı.
                  </span>
                )}
                {ageBasis.nearCount < RECOMMENDED_NEAR_AGE_LISTINGS && (
                  <span style={{ color: "var(--text-warning)" }}>
                    {" "}
                    {RECOMMENDED_NEAR_AGE_LISTINGS} ve üzeri emsal daha doğru sonuç verir - emsal
                    arttıkça tahmin iyileşir.
                  </span>
                )}
              </p>
            ))
          )}
          <ValueBand value={result.value} unit={result.unit} />
          {result.uncertainty && <UncertaintyNote u={result.uncertainty} />}
          {result.rent && (
            <p style={{ fontSize: 12.5, margin: "8px 0 0" }}>
              Tahmini aylık kira (boş teslimde piyasa kirası):{" "}
              <b>{formatTL(result.rent.monthly)}</b>
              {result.rent.paybackYears &&
                ` · geri dönüş süresi ~${result.rent.paybackYears.toFixed(1).replace(".", ",")} yıl`}
              {result.rent.multiplierMonths &&
                ` · mahallenin kira çarpanı ${Math.round(result.rent.multiplierMonths)} ay`}
            </p>
          )}
          {result.rent?.incomeValue && (
            <div className="val-formula" style={{ marginTop: 6 }}>
              <span>
                Mevcut kira <b>{formatTL(result.rent.currentRent)}</b>
              </span>
              <i className="ti ti-x" aria-hidden="true" />
              <span>{Math.round(result.rent.multiplierMonths)} ay (mahalle çarpanı)</span>
              <i className="ti ti-equal" aria-hidden="true" />
              <span className="is-result">
                <b>{formatTL(result.rent.incomeValue)}</b>
              </span>
              <small>
                Gelir yaklaşımı: kiracıyla satılırsa yatırımcının mevcut kiraya göre ödeyeceği fiyat
                - piyasa değerinin{" "}
                {Math.abs(Math.round((result.rent.incomeValue / result.value.mid - 1) * 100))}%{" "}
                {result.rent.incomeValue < result.value.mid ? "altında" : "üstünde"}.
                {result.rent.currentRent < result.rent.monthly * 0.85 &&
                  " Mevcut kira piyasa kirasının belirgin altında - tahliye taahhüdü yoksa alıcı bu rakama yakın teklif verebilir."}
              </small>
            </div>
          )}
          {!result.rent && s.details.usage === "Kiracılı" && Number(s.details.current_rent) > 0 && (
            <p style={{ fontSize: 11.5, color: "var(--text-muted)", margin: "6px 0 0" }}>
              Mevcut kirayla yatırımcı değeri için mahallenin kiralık arama sonucunu da yapıştırın
              (kira çarpanı oradan hesaplanır).
            </p>
          )}
          <div className="val-formula">
            <span>
              Bölge ortanca ilan <b>{fmtUnit(result.askingUnit)}</b>
            </span>
            <i className="ti ti-minus" aria-hidden="true" />
            <span>
              pazarlık payı <b>%{result.factors.askingDiscountPercent}</b>
            </span>
            <i className="ti ti-equal" aria-hidden="true" />
            <span className="is-result">
              <b>{fmtUnit(result.saleUnit)}</b>
            </span>
            {result.grossEstimated && <small>brüt m² girilmediği için netin 1,2 katı alındı</small>}
          </div>
          <div className="val-subhead">Dairenin özelliklerine göre düzeltmeler</div>
          {result.adjustments.length > 0 ? (
            <AdjustmentBars adjustments={result.adjustments} totalPercent={result.totalPercent} />
          ) : (
            <p style={{ fontSize: 12, color: "var(--text-muted)", margin: 0 }}>
              Daire bölgedeki tipik daireyle aynı kabul edildi - özellik girdikçe düzeltmeler burada
              görünür.
            </p>
          )}
          {result.closedBlend && (
            <div className="val-formula" style={{ marginTop: 10 }}>
              <span>
                İlanlardan <b>{fmtUnit(result.closedBlend.listingUnit)}</b>
              </span>
              <i className="ti ti-arrows-join" aria-hidden="true" />
              <span>
                {result.closedBlend.count} gerçekleşen satış{" "}
                <b>{fmtUnit(result.closedBlend.unit)}</b> (ağırlık %
                {Math.round(result.closedBlend.weight * 100)})
              </span>
              <i className="ti ti-equal" aria-hidden="true" />
              <span className="is-result">
                <b>{fmtUnit(result.unit)}</b>
              </span>
              <small>
                Ofisinizin bu mahallede benzer büyüklükte son 2 yıldaki satışları (bugüne TCMB ile
                taşınmış). İşlem sayısı arttıkça ağırlığı artar, en fazla %
                {Math.round(CLOSED_BLEND_MAX * 100)}.
              </small>
            </div>
          )}
          <div style={{ display: "flex", gap: 6, marginTop: 10, flexWrap: "wrap" }}>
            <button
              type="button"
              style={{ fontSize: 12.5 }}
              disabled={!!reportBlock}
              title={
                reportBlock ||
                (stale || rentStale
                  ? `Bölge verisi ${REGION_STALE_DAYS} günden eski - önce güncelleyin`
                  : "")
              }
              onClick={() => (stale || rentStale ? setStaleReportPrompt(true) : runReport())}
            >
              <i
                className={`ti ${stale || rentStale ? "ti-lock" : "ti-file-type-pdf"}`}
                aria-hidden="true"
              />{" "}
              PDF rapor
            </button>
            {onSaveValuation && (
              <button
                type="button"
                style={{ fontSize: 12.5 }}
                disabled={savingValuation || (!unsavedAnalysis && valuationStatus !== "taslak")}
                onClick={() => saveValuation()}
              >
                <i className="ti ti-device-floppy" aria-hidden="true" />{" "}
                {savingValuation
                  ? "Kaydediliyor…"
                  : valuationStatus === "taslak"
                    ? "Taslaktan çıkar, kaydet"
                    : unsavedAnalysis
                      ? valuationId
                        ? "Değişiklikleri kaydet"
                        : "Analizi kaydet"
                      : "Kaydedildi"}
              </button>
            )}
            {valuationId && (
              <span style={{ fontSize: 11.5, color: "var(--text-muted)", alignSelf: "center" }}>
                {valuationStatus === "taslak" ? "Taslak" : "Kayıtlı analiz"}
                {unsavedAnalysis
                  ? " · değişiklikler birkaç saniye içinde kaydedilecek"
                  : autoSavedAt
                    ? ` · son kayıt ${autoSavedAt.toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" })}`
                    : " · güncel"}
              </span>
            )}
            <span style={{ fontSize: 11.5, color: "var(--text-muted)", alignSelf: "center" }}>
              Açılan pencerede hedef olarak "PDF olarak kaydet"i seçin.
            </span>
            {/* Portföy fiyatının anlamı işlem türüne göre değişir (kiralıkta aylık
                kira) - satış değerini kira alanına yazmasın. */}
            {onApplyPrice && property?.transactionType === "satilik" && (
              <button
                type="button"
                style={{ fontSize: 12.5 }}
                onClick={() => onApplyPrice(result.value.mid)}
              >
                Piyasa değerini portföy fiyatı yap
              </button>
            )}
            {onApplyPrice && property?.transactionType === "kiralik" && result.rent && (
              <button
                type="button"
                style={{ fontSize: 12.5 }}
                onClick={() => onApplyPrice(result.rent.monthly)}
              >
                Tahmini kirayı portföy fiyatı yap
              </button>
            )}
          </div>
        </div>
      )}

      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 8 }}>
        <button type="button" style={{ fontSize: 12 }} onClick={() => setShowFactors((v) => !v)}>
          <i className="ti ti-adjustments" aria-hidden="true" /> Düzeltme oranları
        </button>
        <button type="button" style={{ fontSize: 12 }} onClick={() => setShowRegions((v) => !v)}>
          <i className="ti ti-map-pin" aria-hidden="true" /> Kayıtlı bölgeler ({regionPrices.length}
          )
        </button>
        {detailed && (
          <button type="button" style={{ fontSize: 12 }} onClick={() => setShowDetailed((v) => !v)}>
            <i className="ti ti-list-details" aria-hidden="true" /> Detaylı inceleme (emsal)
          </button>
        )}
      </div>

      {showFactors && (
        <div style={box}>
          <p style={{ fontSize: 12, color: "var(--text-muted)", margin: "0 0 8px" }}>
            Yüzde olarak, bölgedeki tipik daireye göre. Sektörde yaygın kabul gören başlangıç
            değerleri - bölgenizi tanıyorsanız değiştirin, ofisinizin bütün hesaplarında kullanılır.
          </p>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fill, minmax(170px, 1fr))",
              gap: 8,
            }}
          >
            {Object.keys(AVM_FACTOR_DEFAULTS).map((k) => (
              <div key={k}>
                <label style={labelStyle}>{AVM_FACTOR_LABELS[k]}</label>
                <input
                  type="number"
                  step="0.5"
                  value={factors[k]}
                  onChange={(e) =>
                    setFactors((f) => ({
                      ...f,
                      [k]: e.target.value === "" ? "" : Number(e.target.value),
                    }))
                  }
                  onBlur={() => onSaveFactors(factors)}
                  style={{ width: "100%" }}
                />
              </div>
            ))}
          </div>
          <button
            type="button"
            style={{ fontSize: 12, marginTop: 8 }}
            onClick={() => {
              setFactors({ ...AVM_FACTOR_DEFAULTS });
              onSaveFactors({});
            }}
          >
            Varsayılanlara dön
          </button>
        </div>
      )}

      {showRegions && (
        <div style={box}>
          {regionPrices.length === 0 ? (
            <p style={{ fontSize: 12.5, color: "var(--text-muted)", margin: 0 }}>
              Henüz bölge yok.
            </p>
          ) : (
            regionPrices
              .slice()
              .sort((a, b) => a.neighborhood.localeCompare(b.neighborhood, "tr"))
              .map((r) => (
                <div
                  key={r.id}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    gap: 8,
                    fontSize: 12.5,
                    padding: "4px 0",
                    borderBottom: "0.5px solid var(--border)",
                  }}
                >
                  <span>
                    <b>{r.neighborhood}</b>
                    {r.district ? `, ${r.district}` : ""} ·{" "}
                    {r.transactionType === "kiralik" ? "Kiralık" : "Satılık"} {r.propertyType} ·{" "}
                    {fmtUnit(r.medianM2)} ·{" "}
                    {r.source === "elle" ? "elle" : `${r.listingCount} ilan`} · {fmtDate(r.asOf)}{" "}
                    <RegionAgeTag days={regionAgeDays(r)} />
                  </span>
                  <span style={{ display: "flex", gap: 4, flexShrink: 0 }}>
                    <button
                      type="button"
                      style={{ fontSize: 12 }}
                      onClick={() => {
                        setS((p) => ({
                          ...p,
                          city: r.city || "",
                          district: r.district || "",
                          neighborhood: r.neighborhood,
                          propertyType: r.propertyType || p.propertyType,
                        }));
                        setShowRegions(false);
                        setPasteOpen(true);
                      }}
                    >
                      Güncelle
                    </button>
                    <button
                      type="button"
                      style={{ fontSize: 12, color: "var(--text-danger)" }}
                      onClick={() => setConfirmDelete(r)}
                    >
                      Sil
                    </button>
                  </span>
                </div>
              ))
          )}
        </div>
      )}

      {showDetailed && detailed}

      {staleReportPrompt && (
        <Modal title="Bölge fiyatı eski" onClose={() => setStaleReportPrompt(false)}>
          {/* Kullanıcı kararı (1 Ara): eski veriyle müşteriye rapor ÇIKMAZ - uyarı
              yetmiyordu, "yine de" ile yanlış olma ihtimali yüksek rapor veriliyordu. */}
          <p
            style={{ fontSize: 14, color: "var(--text-secondary)", lineHeight: 1.5, marginTop: 0 }}
          >
            Bu analizdeki bölge fiyatı {Math.max(stale ? age : 0, rentStale ? rentAge : 0)} gün önce
            alınmış ilanlara dayanıyor. {REGION_STALE_DAYS} günden eski veriyle mal sahibine rapor
            verilmez - fiyatlar bu sürede değişmiş olabilir.{" "}
            {freshLiveAvailable
              ? "Mahallenin güncel verisi var: analizi güncel verilerle güncelleyip raporu alın."
              : "Sahibinden'deki aynı aramayı yeniden yapıştırın (1-2 dakika), sonra raporu alın."}
          </p>
          <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", flexWrap: "wrap" }}>
            <button type="button" onClick={() => setStaleReportPrompt(false)}>
              Kapat
            </button>
            <button
              type="button"
              onClick={
                freshLiveAvailable
                  ? () => {
                      setStaleReportPrompt(false);
                      setLive(true);
                      setRefreshRequested(true);
                    }
                  : askUpdate
              }
              style={{
                background: "var(--fill-accent)",
                color: "var(--on-accent)",
                border: "none",
              }}
            >
              {freshLiveAvailable ? "Güncel verilerle güncelle" : "Bölgeyi güncelle"}
            </button>
          </div>
        </Modal>
      )}
      {confirmDelete && (
        <ConfirmDialog
          title="Bölge fiyatı silinsin mi?"
          message={`${confirmDelete.neighborhood} (${confirmDelete.transactionType === "kiralik" ? "kiralık" : "satılık"} ${confirmDelete.propertyType}) bölge fiyatı silinir. İlan sonuçlarını yeniden yapıştırarak tekrar ekleyebilirsiniz.`}
          confirmLabel="Sil"
          onConfirm={() => {
            onDeleteRegion(confirmDelete.id);
            setConfirmDelete(null);
          }}
          onClose={() => setConfirmDelete(null)}
        />
      )}
    </div>
  );
}

// Emlakta ayrı sekme: portföydeki bir daireyi ya da portföye girmemiş bir
// daireyi (mal sahibiyle ilk görüşme) fiyatlamak için tek yer. Kayıtlı
// analizler kişiye özeldir (sadece yapan danışman görür).
const SELECTION_KEY = "binerly.valuation.selection";

function readSelection() {
  try {
    const raw = sessionStorage.getItem(SELECTION_KEY);
    if (raw) return JSON.parse(raw);
    // eski sürümden kalan seçim
    const old = sessionStorage.getItem("binerly.valuation.selected");
    return old ? { kind: "property", id: old } : { kind: "new" };
  } catch {
    return { kind: "new" };
  }
}

export function MarketAnalysisTab({
  properties,
  valuations = [],
  valuationsLoaded = true,
  agentFor,
  getPhotoUrlFor,
  hasPhotoFor,
  onApplyPriceFor,
  onSaveSubjectFor,
  onSaveValuation,
  onDeleteValuation,
  onCreatePropertyFrom,
  seed = null,
  onSeedConsumed,
  ...rest
}) {
  const [selection, setSelectionState] = useState(readSelection);
  // Bileşeni yeniden kurmak sadece kullanıcı başka bir analiz seçince - kayıt
  // sonrası seçimin "kayıtlı analiz"e dönmesi açık formu sıfırlamasın.
  const [instance, setInstance] = useState(0);
  const [confirmDeleteV, setConfirmDeleteV] = useState(null);
  // Kayıtlı analizler ayrı sekmede: liste uzadıkça analiz ekranını aşağı itiyordu.
  const [subTab, setSubTab] = useState("analiz");
  const [listQuery, setListQuery] = useState("");
  const persistSelection = (sel) => {
    setSelectionState(sel);
    try {
      sessionStorage.setItem(SELECTION_KEY, JSON.stringify(sel));
    } catch {
      // sadece kolaylık
    }
  };
  const choose = (sel) => {
    persistSelection(sel);
    setInstance((n) => n + 1);
    setSubTab("analiz");
  };
  // FSBO Takip'ten "Piyasa analizi": ilanın bilgileriyle yeni analiz. Seçimle
  // birlikte saklanır - yoksa sekmeye dönüşte başlangıç değişir ve taslak
  // (baseline uyuşmadığı için) atılırdı.
  useEffect(() => {
    if (!seed) return;
    discardFormDraft("valuation:free");
    choose({ kind: "new", seed: seed.subject });
    onSeedConsumed?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seed?.nonce]);
  const valuation =
    selection.kind === "valuation" ? valuations.find((v) => v.id === selection.id) || null : null;
  const lq = listQuery.trim().toLocaleLowerCase("tr");
  const sortedValuations = [...valuations].sort(
    (a, b) => new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0),
  );
  const filteredValuations = !lq
    ? sortedValuations
    : sortedValuations.filter((v) => {
        const sub = v.subject || {};
        const a = sub.address || {};
        return [v.title, sub.name, sub.neighborhood, sub.district, sub.city, a.street, a.siteName]
          .filter(Boolean)
          .some((x) => String(x).toLocaleLowerCase("tr").includes(lq));
      });
  const propertyId =
    selection.kind === "property" ? selection.id : valuation ? valuation.propertyId : null;
  const property = properties.find((p) => p.id === propertyId) || null;
  const candidates = properties
    .filter((p) => ["satilik", "kiralik"].includes(p.transactionType))
    .sort((a, b) => (a.title || "").localeCompare(b.title || "", "tr"));
  const missingValuation = selection.kind === "valuation" && !valuation && valuationsLoaded;
  const waitingValuation = selection.kind === "valuation" && !valuation && !valuationsLoaded;

  return (
    <div>
      <h2 style={{ fontSize: 20, margin: "0 0 4px" }}>Piyasa Analizi</h2>
      <p style={{ fontSize: 13, color: "var(--text-muted)", margin: "0 0 12px" }}>
        Bölge fiyatı ve dairenin özelliklerinden hızlı satış, piyasa değeri ve üst fiyatı
        hesaplayın; mal sahibine PDF rapor verin.
      </p>

      <div
        style={{
          display: "flex",
          gap: 6,
          marginBottom: 12,
          flexWrap: "wrap",
          alignItems: "center",
        }}
      >
        {[
          ["analiz", "Analiz", "ti-chart-histogram"],
          ["liste", `Kayıtlı analizler (${valuations.length})`, "ti-list"],
        ].map(([id, label, icon]) => (
          <button
            key={id}
            type="button"
            onClick={() => setSubTab(id)}
            style={
              subTab === id
                ? { background: "var(--fill-accent)", color: "var(--on-accent)", border: "none" }
                : undefined
            }
          >
            <i className={`ti ${icon}`} aria-hidden="true" /> {label}
          </button>
        ))}
        <button
          type="button"
          style={{ marginLeft: "auto" }}
          onClick={() => {
            // Kaydedilmemiş yarım taslak sekme değişiminde korunur, ama "Yeni
            // analiz"e basan boş form ister - yoksa öncekinin bilgileriyle açılıyordu.
            discardFormDraft("valuation:free");
            choose({ kind: "new" });
          }}
        >
          + Yeni analiz
        </button>
      </div>

      {subTab === "liste" && (
        <div style={box}>
          <p style={{ fontSize: 12.5, color: "var(--text-muted)", margin: "0 0 8px" }}>
            Analizler sadece size görünür. Paylaşmak için PDF'i indirip gönderin.
          </p>
          {valuations.length === 0 ? (
            <p style={{ fontSize: 12.5, color: "var(--text-muted)", margin: 0 }}>
              Henüz kayıtlı analiz yok. "Analiz" sekmesinde analizi yapıp "Analizi kaydet"e basın -
              PDF aldığınız analizler de kendiliğinden kaydedilir.
            </p>
          ) : (
            <>
              <input
                value={listQuery}
                onChange={(e) => setListQuery(e.target.value)}
                placeholder="Analizlerde ara: ad, sokak, mahalle, site"
                style={{ width: "100%", marginBottom: 8 }}
              />
              {filteredValuations.length === 0 && (
                <p style={{ fontSize: 12.5, color: "var(--text-muted)", margin: 0 }}>
                  Aramaya uyan analiz yok.
                </p>
              )}
              {filteredValuations.map((v) => {
                const active = selection.kind === "valuation" && selection.id === v.id;
                const linked = v.propertyId && properties.find((p) => p.id === v.propertyId);
                return (
                  <div
                    key={v.id}
                    style={{
                      display: "flex",
                      gap: 8,
                      alignItems: "center",
                      flexWrap: "wrap",
                      fontSize: 12.5,
                      padding: "6px 8px",
                      borderRadius: 6,
                      background: active ? "var(--bg-accent, var(--surface-1))" : undefined,
                      borderBottom: "0.5px solid var(--border)",
                    }}
                  >
                    <span style={{ flex: "1 1 260px" }}>
                      <b>{v.title || "Adsız analiz"}</b>
                      {v.status === "taslak" && (
                        <span
                          style={{
                            marginLeft: 6,
                            fontSize: 11,
                            padding: "1px 6px",
                            borderRadius: 4,
                            background: "var(--bg-warning)",
                            color: "var(--text-warning)",
                          }}
                        >
                          Taslak
                        </span>
                      )}
                      <span style={{ color: "var(--text-muted)" }}>
                        {" "}
                        · {fmtDate(v.updatedAt)}
                        {v.result?.mid ? ` · piyasa değeri ${formatTL(v.result.mid)}` : ""}
                        {linked ? ` · portföy: ${linked.title}` : ""}
                      </span>
                    </span>
                    <button
                      type="button"
                      style={{ fontSize: 12 }}
                      onClick={() =>
                        active ? setSubTab("analiz") : choose({ kind: "valuation", id: v.id })
                      }
                    >
                      {active ? "Açık - analize dön" : "Aç / düzenle"}
                    </button>
                    {!v.propertyId && onCreatePropertyFrom && (
                      <button
                        type="button"
                        style={{ fontSize: 12 }}
                        onClick={() => onCreatePropertyFrom(v)}
                      >
                        Portföye ekle
                      </button>
                    )}
                    <button
                      type="button"
                      style={{ fontSize: 12, color: "var(--text-danger)" }}
                      onClick={() => setConfirmDeleteV(v)}
                    >
                      Sil
                    </button>
                  </div>
                );
              })}
            </>
          )}
        </div>
      )}

      {subTab === "analiz" && (
        <>
          {selection.kind !== "valuation" && (
            <div style={{ marginBottom: 12, maxWidth: 420 }}>
              <label style={labelStyle}>Hangi daire?</label>
              <select
                value={selection.kind === "property" ? selection.id : ""}
                onChange={(e) =>
                  choose(
                    e.target.value ? { kind: "property", id: e.target.value } : { kind: "new" },
                  )
                }
                style={{ width: "100%" }}
              >
                <option value="">Portföyde olmayan bir daire (boş form)</option>
                {candidates.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                    {p.neighborhood ? ` - ${p.neighborhood}` : ""}
                  </option>
                ))}
              </select>
            </div>
          )}
          {valuation && (
            <p style={{ fontSize: 13, margin: "0 0 10px" }}>
              <i className="ti ti-file-analytics" aria-hidden="true" /> Kayıtlı analiz:{" "}
              <b>{valuation.title}</b> ({fmtDate(valuation.createdAt)})
            </p>
          )}

          {waitingValuation ? (
            <p style={{ fontSize: 13, color: "var(--text-muted)" }}>Analiz yükleniyor…</p>
          ) : missingValuation ? (
            <p style={{ fontSize: 13, color: "var(--text-muted)" }}>
              Bu analiz bulunamadı (silinmiş olabilir).{" "}
              <button type="button" onClick={() => choose({ kind: "new" })}>
                Yeni analiz
              </button>
            </p>
          ) : (
            <AutoValuation
              key={instance}
              property={property}
              properties={properties}
              valuation={valuation}
              agent={agentFor(property)}
              getPhotoUrl={property ? () => getPhotoUrlFor(property) : null}
              hasPropertyPhoto={property ? hasPhotoFor?.(property) : false}
              onApplyPrice={property ? (price) => onApplyPriceFor(property, price) : null}
              onSaveSubject={
                property && onSaveSubjectFor ? (patch) => onSaveSubjectFor(property, patch) : null
              }
              onSaveValuation={onSaveValuation}
              onValuationSaved={(saved) => persistSelection({ kind: "valuation", id: saved.id })}
              seedSubject={selection.kind === "new" ? selection.seed || null : null}
              {...rest}
            />
          )}
        </>
      )}
      {confirmDeleteV && (
        <ConfirmDialog
          title="Analiz silinsin mi?"
          message={`"${confirmDeleteV.title}" kalıcı olarak silinir. Daha önce indirdiğiniz PDF'ler etkilenmez.`}
          onConfirm={async () => {
            const v = confirmDeleteV;
            setConfirmDeleteV(null);
            const ok = await onDeleteValuation(v.id);
            if (ok && selection.kind === "valuation" && selection.id === v.id)
              choose({ kind: "new" });
          }}
          onClose={() => setConfirmDeleteV(null)}
        />
      )}
    </div>
  );
}
