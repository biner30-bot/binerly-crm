import React, { useEffect, useMemo, useState } from "react";
import { PropertyShowings } from "./Showings";
import { PropertyOffers, offerSummary } from "./Offers";
import { CostCalculator } from "./CostCalculator";
import { Valuation } from "./Valuation";
import { AutoValuation } from "./AutoValuation";
import { ListingPackage } from "./ListingPackage";
import { BrokerPanel } from "./BrokerPanel";
import { Badge, Modal, ConfirmDialog, InfoTip, AttachmentList, formatTL, uid } from "./shared";
import { LocationFields } from "./LocationFields";
import { OwnerReport } from "./OwnerReport";
import { subjectChecks } from "./valuationChecks";
import { istanbulToday } from "./priceEstimate";
import {
  TRANSACTION_TYPES,
  PROPERTY_STATUSES,
  PROPERTY_TYPE_OPTIONS,
  ROOM_COUNT_OPTIONS,
  PRICE_LABELS,
  FLOOR_SUGGESTIONS,
  PROPERTY_DETAIL_FIELDS,
  DETAIL_GROUP_LABELS,
  AUTHORIZATION_NOTICE_DAYS,
  authorizationStatus,
  transactionLabel,
  propertyStatusMeta,
  checklistFor,
  checklistProgress,
  isChecklistItemDone,
  parseListingText,
  closingStepsFor,
  CLOSING_STATUSES,
  CLOSED_STATUSES,
  RENT_REVIEW_LEAD_DAYS,
  propertyShowcaseUrl,
} from "./realEstate";

const IMPORT_FIELD_LABELS = [
  ["title", "Başlık"],
  ["transactionType", "İşlem türü", (v) => transactionLabel(v)],
  ["propertyType", "Mülk tipi"],
  ["price", "Fiyat", (v) => formatTL(v)],
  ["city", "İl"],
  ["district", "İlçe"],
  ["neighborhood", "Mahalle"],
  ["grossM2", "Brüt m²"],
  ["netM2", "Net m²"],
  ["roomCount", "Oda sayısı"],
  ["buildingAge", "Bina yaşı"],
  ["floor", "Bulunduğu kat"],
  ["totalFloors", "Kat sayısı"],
  ["eidsStatus", "EİDS", () => "Onaylı"],
];

function ListingImport({ onUse, onCancel }) {
  const [text, setText] = useState("");
  const parsed = useMemo(() => (text.trim() ? parseListingText(text) : null), [text]);
  const rows = parsed
    ? IMPORT_FIELD_LABELS.filter(([k]) => parsed[k] != null && parsed[k] !== "").map(
        ([k, label, fmt]) => [label, fmt ? fmt(parsed[k]) : String(parsed[k])],
      )
    : [];
  const detailCount = parsed ? Object.keys(parsed.details).length : 0;
  const usable = parsed && (parsed.title || rows.length >= 3);
  return (
    <div>
      <ol
        style={{
          fontSize: 13,
          color: "var(--text-secondary)",
          margin: "0 0 12px",
          paddingLeft: 18,
        }}
      >
        <li>İlanınızı tarayıcıda açın (Sahibinden ilan detay sayfası).</li>
        <li>Sayfada boş bir yere tıklayıp Ctrl+A, ardından Ctrl+C yapın.</li>
        <li>Aşağıdaki kutuya yapıştırın - alanlar otomatik ayıklanır.</li>
      </ol>
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={6}
        placeholder="İlan sayfasının metnini buraya yapıştırın"
        style={{ width: "100%", resize: "vertical", marginBottom: 12 }}
        autoFocus
      />
      {parsed && (
        <div
          style={{
            border: "0.5px solid var(--border)",
            borderRadius: 8,
            padding: 12,
            marginBottom: 12,
            fontSize: 13,
          }}
        >
          {usable ? (
            <>
              <p style={{ fontWeight: 600, margin: "0 0 8px" }}>
                Bulunan bilgiler ({rows.length + detailCount} alan)
              </p>
              <div style={{ display: "grid", gridTemplateColumns: "auto 1fr", gap: "4px 12px" }}>
                {rows.map(([label, value]) => (
                  <React.Fragment key={label}>
                    <span style={{ color: "var(--text-muted)" }}>{label}</span>
                    <span>{value}</span>
                  </React.Fragment>
                ))}
              </div>
              {(detailCount > 0 || parsed.description) && (
                <p style={{ color: "var(--text-muted)", margin: "8px 0 0" }}>
                  {detailCount > 0 && `+ ${detailCount} detay alanı (ısıtma, tapu durumu vb.)`}
                  {detailCount > 0 && parsed.description && ", "}
                  {parsed.description && "açıklama metni"}
                </p>
              )}
              <p style={{ color: "var(--text-muted)", margin: "8px 0 0" }}>
                Cephe ve iç/dış özellikler kopyalanan metinde ayırt edilemediği için aktarılmaz,
                formda işaretleyebilirsiniz. Fotoğrafları formdan ekleyin.
              </p>
            </>
          ) : (
            <p style={{ margin: 0, color: "var(--text-warning)" }}>
              Bu metinde ilan bilgisi bulunamadı. İlan detay sayfasının tamamını kopyaladığınızdan
              emin olun.
            </p>
          )}
        </div>
      )}
      <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
        <button type="button" onClick={onCancel}>
          Vazgeç
        </button>
        <button
          type="button"
          disabled={!usable}
          onClick={() => onUse(parsed)}
          style={{ background: "var(--fill-accent)", color: "var(--on-accent)", border: "none" }}
        >
          Bu bilgilerle portföy oluştur
        </button>
      </div>
    </div>
  );
}

function ChecklistBar({ progress }) {
  const pct = progress.total ? Math.round((progress.done / progress.total) * 100) : 0;
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
      <div
        style={{
          flex: 1,
          height: 6,
          borderRadius: 3,
          background: "var(--surface-1)",
          overflow: "hidden",
        }}
      >
        <div
          style={{
            width: `${pct}%`,
            height: "100%",
            background: pct === 100 ? "var(--text-success)" : "var(--fill-accent)",
          }}
        />
      </div>
      <span style={{ fontSize: 11, color: "var(--text-muted)", whiteSpace: "nowrap" }}>
        Kontrol listesi {progress.done}/{progress.total}
      </span>
    </div>
  );
}

const labelStyle = {
  fontSize: 13,
  color: "var(--text-secondary)",
  display: "flex",
  alignItems: "center",
  gap: 4,
  marginBottom: 4,
};

const sectionTitleStyle = {
  fontSize: 13,
  fontWeight: 600,
  margin: "16px 0 8px",
  paddingTop: 12,
  borderTop: "0.5px solid var(--border)",
};

function formatPropertyPrice(p) {
  if (!p.price) return "Fiyat girilmedi";
  return p.transactionType === "kiralik" ? `${formatTL(p.price)} / ay` : formatTL(p.price);
}

// Kartta gösterilecek uyarılar - yetki bitişi ve aktif ilanda eksik EİDS.
// Kapanmış portföyde tek uyarı eksik gerçekleşen fiyattır (Piyasa Analizi verisi).
export function propertyWarnings(p) {
  if (CLOSED_STATUSES.includes(p.status)) {
    return Number(p.details?.closed_price) > 0
      ? []
      : [{ tone: "warning", label: "Gerçekleşen fiyat girilmedi" }];
  }
  if (!["taslak", "aktif", "opsiyonlu"].includes(p.status)) return [];
  const warnings = [];
  const auth = authorizationStatus(p);
  if (!auth) {
    warnings.push({ tone: "warning", label: "Yetki sözleşmesi girilmedi" });
  } else if (auth.expired) {
    warnings.push({ tone: "danger", label: "Yetki süresi doldu" });
  } else if (!auth.autoRenew && auth.daysLeft <= 30) {
    warnings.push({ tone: "danger", label: `Yetki ${auth.daysLeft} gün içinde bitiyor` });
  } else if (auth.autoRenew && auth.daysLeft <= AUTHORIZATION_NOTICE_DAYS + 7) {
    warnings.push({
      tone: "accent",
      label: `Yetki ${auth.end.toLocaleDateString("tr-TR")} tarihinde uzuyor`,
    });
  }
  if (p.status === "aktif" && p.eidsStatus !== "onaylandi") {
    warnings.push({ tone: "warning", label: "EİDS yetkisi yok" });
  }
  return warnings;
}

export function Portfolio({
  properties,
  propertyPrivate,
  customers,
  onQuickAddCustomer,
  teamMembers,
  currentUserId,
  currentUserEmail,
  isOwner,
  onSave,
  onDelete,
  attachments,
  onUploadPhotos,
  onReorderPhotos,
  onUploadDoc,
  onDownloadAttachment,
  onDeleteAttachment,
  getSignedUrls,
  notify,
  onFindMatches,
  onShowListingText,
  showings = [],
  companySettings,
  onSaveShowing,
  onDeleteShowing,
  offers = [],
  onSaveOffer,
  onDeleteOffer,
  onCreateConsentLink,
  onUploadWetSigned,
  onDeleteWetSigned,
  currentUserName,
  currentAgent = null,
  agentCards = {},
  comparables = [],
  onSaveComparable,
  onDeleteComparable,
  deals = [],
  regionPrices = [],
  marketIndex = [],
  onSaveRegionPrice,
  onDeleteRegionPrice,
  onSaveAvmFactors,
  onSaveNeighborhoodAliases,
  onSaveValuation,
  prefillRequest,
  onPrefillConsumed,
  ownerReportRequest = null,
  onOwnerReportRequestConsumed,
  onOwnerReportSent,
  office = null,
  officeProperties = [],
  officePhotos = [],
  officeDocs = [],
  onUploadOfficeDoc,
  onDownloadOfficeDoc,
}) {
  const [view, setView] = useState("list");
  const [editing, setEditing] = useState(null);
  // Piyasa Analizi'ndeki "Portföye ekle" - yeni portföy formu analizden dolu açılır.
  useEffect(() => {
    if (!prefillRequest) return;
    setEditing({ prefill: prefillRequest });
    onPrefillConsumed?.();
  }, [prefillRequest, onPrefillConsumed]);
  const [importing, setImporting] = useState(false);
  const [costsFor, setCostsFor] = useState(null);
  const [valuationFor, setValuationFor] = useState(null);
  const [freeValuation, setFreeValuation] = useState(false);
  const [packageFor, setPackageFor] = useState(null);
  const [ownerReportFor, setOwnerReportFor] = useState(null);
  const [ownerReportPeriod, setOwnerReportPeriod] = useState("30");
  // Pano arama listesindeki "Rapor gönder": haftalık bilgilendirme, son 7 gün.
  useEffect(() => {
    if (!ownerReportRequest) return;
    setOwnerReportPeriod("7");
    setOwnerReportFor(ownerReportRequest);
    onOwnerReportRequestConsumed?.();
  }, [ownerReportRequest, onOwnerReportRequestConsumed]);
  const ownerReportProperty = ownerReportFor
    ? properties.find((p) => p.id === ownerReportFor)
    : null;
  const packageProperty = packageFor ? properties.find((p) => p.id === packageFor) : null;
  const valuationProperty = valuationFor ? properties.find((p) => p.id === valuationFor) : null;
  // editing açılış anındaki kopya; eşleştirme/ilan metni kaydedilmiş son hali kullanmalı
  const latestEditing = editing?.id ? properties.find((p) => p.id === editing.id) || editing : null;
  const [coverUrls, setCoverUrls] = useState({});

  const photosByProperty = useMemo(() => {
    const map = {};
    for (const a of attachments) {
      if (a.entityType !== "property_photos") continue;
      (map[a.entityId] ||= []).push(a);
    }
    for (const list of Object.values(map)) list.sort(comparePhotos);
    return map;
  }, [attachments]);

  const coverPaths = Object.values(photosByProperty)
    .map((list) => list[0]?.storagePath)
    .filter(Boolean);
  const coverKey = coverPaths.join("|");
  useEffect(() => {
    let cancelled = false;
    getSignedUrls(coverPaths).then((urls) => {
      if (!cancelled) setCoverUrls(urls);
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [coverKey]);
  const [query, setQuery] = useState("");
  const [txFilter, setTxFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("open");
  const [districtFilter, setDistrictFilter] = useState("all");

  const districts = useMemo(
    () =>
      [...new Set(properties.map((p) => p.district).filter(Boolean))].sort((a, b) =>
        a.localeCompare(b, "tr"),
      ),
    [properties],
  );

  const customerById = useMemo(() => new Map(customers.map((c) => [c.id, c])), [customers]);

  const filtered = properties
    .filter((p) => txFilter === "all" || p.transactionType === txFilter)
    .filter((p) => {
      if (statusFilter === "all") return true;
      if (statusFilter === "open") return ["taslak", "aktif", "opsiyonlu"].includes(p.status);
      return p.status === statusFilter;
    })
    .filter((p) => districtFilter === "all" || p.district === districtFilter)
    .filter((p) => {
      const q = query.trim().toLocaleLowerCase("tr");
      if (!q) return true;
      const owner = customerById.get(p.ownerCustomerId);
      return [p.title, p.neighborhood, p.district, p.city, p.listingRefs?.sahibinden, owner?.name]
        .filter(Boolean)
        .some((v) => String(v).toLocaleLowerCase("tr").includes(q));
    })
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

  const canSeePrivate = (p) => isOwner || !p || p.assignedTo === currentUserId;

  // Rapordaki "hazırlayan": portföyün sorumlu danışmanı, yoksa raporu açan kişi.
  const agentFor = (p) => {
    const self = currentAgent || { name: currentUserName, email: currentUserEmail };
    if (!p?.assignedTo || p.assignedTo === currentUserId) return self;
    const card = agentCards[p.assignedTo];
    const m = teamMembers.find((t) => t.id === p.assignedTo);
    // Sahibe atanmış portföy teamMembers'ta yok; eskiden raporu açan kişi yazılıyordu.
    if (card) return { ...card, name: card.name || m?.name || card.email };
    return m ? { name: m.name || m.email, email: m.email } : self;
  };
  const coverPhotoUrl = async (p) => {
    const path = photosByProperty[p.id]?.[0]?.storagePath;
    if (!path) return null;
    const urls = await getSignedUrls([path]);
    return urls[path] || null;
  };

  return (
    <div>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 12,
          flexWrap: "wrap",
          marginBottom: 16,
        }}
      >
        <div>
          <h2 style={{ fontSize: 20, margin: 0 }}>Portföy</h2>
          <p style={{ fontSize: 13, color: "var(--text-muted)", margin: "4px 0 0" }}>
            Satılık, kiralık ve devren kiralık mülkleriniz, mal sahipleri ve yetki durumlarıyla.
          </p>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button onClick={() => setFreeValuation(true)}>
            <i className="ti ti-calculator" aria-hidden="true" /> Fiyat hesapla
          </button>
          <button onClick={() => setImporting(true)}>
            <i className="ti ti-clipboard-text" aria-hidden="true" /> İlandan aktar
          </button>
          <button
            onClick={() => setEditing({})}
            style={{ background: "var(--fill-accent)", color: "var(--on-accent)", border: "none" }}
          >
            <i className="ti ti-plus" aria-hidden="true" /> Yeni portföy
          </button>
        </div>
      </div>

      {(isOwner || office) && (
        <div style={{ display: "flex", gap: 6, marginBottom: 16, flexWrap: "wrap" }}>
          {[
            ["list", office ? "Portföylerim" : "Portföyler", "ti-building-estate"],
            ...(office
              ? [
                  [
                    "office",
                    `Ofis portföyleri (${officeProperties.length})`,
                    "ti-building-community",
                  ],
                ]
              : []),
            ...(isOwner ? [["report", "Raporum", "ti-chart-bar"]] : []),
          ].map(([id, label, icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => setView(id)}
              style={
                view === id
                  ? { background: "var(--fill-accent)", color: "var(--on-accent)", border: "none" }
                  : undefined
              }
            >
              <i className={`ti ${icon}`} aria-hidden="true" /> {label}
            </button>
          ))}
        </div>
      )}

      {office && view === "office" ? (
        <OfficePortfolios
          office={office}
          properties={officeProperties}
          photos={officePhotos}
          getSignedUrls={getSignedUrls}
        />
      ) : isOwner && view === "report" ? (
        <BrokerPanel
          properties={properties}
          showings={showings}
          deals={deals}
          teamMembers={teamMembers}
          currentUserId={currentUserId}
          currentUserName={currentUserName}
          onOpenProperty={(p) => setEditing(p)}
        />
      ) : (
        <>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 16 }}>
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Başlık, bölge, mal sahibi veya ilan no ara"
              style={{ flex: "1 1 220px" }}
            />
            <select value={txFilter} onChange={(e) => setTxFilter(e.target.value)}>
              <option value="all">Tüm işlem türleri</option>
              {TRANSACTION_TYPES.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </select>
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              <option value="open">Açık portföyler</option>
              <option value="all">Tüm durumlar</option>
              {PROPERTY_STATUSES.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
            {districts.length > 1 && (
              <select value={districtFilter} onChange={(e) => setDistrictFilter(e.target.value)}>
                <option value="all">Tüm ilçeler</option>
                {districts.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            )}
          </div>

          {properties.length === 0 ? (
            <div
              style={{
                textAlign: "center",
                padding: "48px 16px",
                border: "0.5px dashed var(--border)",
                borderRadius: "var(--radius-lg)",
              }}
            >
              <i
                className="ti ti-building-estate"
                style={{ fontSize: 32, color: "var(--text-muted)" }}
                aria-hidden="true"
              />
              <p style={{ fontSize: 15, fontWeight: 600, margin: "8px 0 4px" }}>
                Henüz portföy yok
              </p>
              <p style={{ fontSize: 13, color: "var(--text-muted)", margin: "0 0 16px" }}>
                İlk mülkünüzü ekleyin - mal sahibi, yetki sözleşmesi ve ilan bilgileri tek kartta
                durur.
              </p>
              <button
                onClick={() => setEditing({})}
                style={{
                  background: "var(--fill-accent)",
                  color: "var(--on-accent)",
                  border: "none",
                }}
              >
                Yeni portföy
              </button>
            </div>
          ) : filtered.length === 0 ? (
            <p style={{ fontSize: 14, color: "var(--text-muted)" }}>
              Bu filtrelere uyan portföy yok.
            </p>
          ) : (
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))",
                gap: 12,
              }}
            >
              {filtered.map((p) => (
                <PropertyCard
                  key={p.id}
                  property={p}
                  owner={customerById.get(p.ownerCustomerId)}
                  coverUrl={coverUrls[photosByProperty[p.id]?.[0]?.storagePath]}
                  photoCount={photosByProperty[p.id]?.length || 0}
                  offers={offerSummary(offers, p.id)}
                  onClick={() => setEditing(p)}
                />
              ))}
            </div>
          )}
        </>
      )}

      {importing && (
        <Modal title="İlandan aktar" onClose={() => setImporting(false)} wide>
          <ListingImport
            onCancel={() => setImporting(false)}
            onUse={(parsed) => {
              setImporting(false);
              setEditing({ prefill: { ...parsed, status: "aktif" } });
            }}
          />
        </Modal>
      )}

      {editing && (
        <Modal
          title={editing.id ? "Portföyü düzenle" : "Yeni portföy"}
          onClose={() => setEditing(null)}
          wide
        >
          <PropertyForm
            key={editing.id || "new"}
            acceptedOfferAmount={editing.id ? offerSummary(offers, editing.id)?.accepted : null}
            photoCount={photosByProperty[editing.id]?.length || 0}
            initial={editing.id ? editing : editing.prefill || null}
            initialPrivate={editing.id ? propertyPrivate[editing.id] : null}
            canSeePrivate={canSeePrivate(editing.id ? editing : null)}
            customers={customers}
            onQuickAddCustomer={onQuickAddCustomer}
            teamMembers={teamMembers}
            currentUserId={currentUserId}
            currentUserEmail={currentUserEmail}
            inOffice={!!office}
            showcaseLink={editing.id ? propertyShowcaseUrl(editing, companySettings) : ""}
            notify={notify}
            officeDocs={officeDocs.filter(
              (d) => d.propertyId && d.propertyId === editing.id && d.uploadedBy === currentUserId,
            )}
            onUploadOfficeDoc={onUploadOfficeDoc}
            onDownloadOfficeDoc={onDownloadOfficeDoc}
            locationSuggestions={[
              ...(regionPrices || []).map((r) => ({
                name: r.neighborhood,
                city: r.city,
                district: r.district,
                tag: "bölge fiyatı var",
              })),
              ...properties.map((p) => ({
                name: p.neighborhood,
                city: p.city,
                district: p.district,
                tag: "portföyde var",
              })),
            ]}
            onSave={async (p, priv) => {
              const saved = await onSave(p, priv);
              if (!saved) return;
              // Yeni portföyde fotoğraf/belge yüklemek için kaydın var olması
              // gerekiyor - kapatmak yerine düzenleme moduna geçilir.
              if (editing.id) {
                setEditing(null);
              } else {
                // "Kaydedildi" mesajı App'te görev mesajıyla birlikte verilir.
                setEditing(saved);
              }
            }}
            media={
              editing.id ? (
                <>
                  <PropertyMedia
                    propertyId={editing.id}
                    photos={photosByProperty[editing.id] || []}
                    attachments={attachments}
                    onUploadPhotos={onUploadPhotos}
                    onReorderPhotos={onReorderPhotos}
                    onUploadDoc={onUploadDoc}
                    onDownloadAttachment={onDownloadAttachment}
                    onDeleteAttachment={onDeleteAttachment}
                    getSignedUrls={getSignedUrls}
                    notify={notify}
                  />
                  <PropertyShowings
                    property={latestEditing}
                    showings={showings}
                    customers={customers}
                    teamMembers={teamMembers}
                    currentUserId={currentUserId}
                    companySettings={companySettings}
                    onSave={onSaveShowing}
                    onDelete={onDeleteShowing}
                    onCreateConsentLink={onCreateConsentLink}
                    currentUserName={currentUserName}
                    attachments={attachments}
                    onUploadWetSigned={onUploadWetSigned}
                    onDeleteWetSigned={onDeleteWetSigned}
                    onDownloadAttachment={onDownloadAttachment}
                    onQuickAddCustomer={onQuickAddCustomer}
                    notify={notify}
                  />
                  <PropertyOffers
                    property={latestEditing}
                    offers={offers}
                    customers={customers}
                    showings={showings}
                    onSave={onSaveOffer}
                    onDelete={onDeleteOffer}
                    onQuickAddCustomer={onQuickAddCustomer}
                    notify={notify}
                  />
                </>
              ) : (
                <p style={{ fontSize: 12, color: "var(--text-muted)", margin: "0 0 12px" }}>
                  Fotoğraf, belge ve gösterimleri ilk kayıttan sonra ekleyebilirsiniz.
                </p>
              )
            }
            onDelete={
              editing.id
                ? async () => {
                    await onDelete(editing.id);
                    setEditing(null);
                  }
                : null
            }
            onCancel={() => setEditing(null)}
            onFindMatches={editing.id ? () => onFindMatches(latestEditing) : null}
            onShowListingText={editing.id ? () => onShowListingText(latestEditing) : null}
            onShowCosts={editing.id ? () => setCostsFor(latestEditing) : null}
            onShowValuation={editing.id ? () => setValuationFor(editing.id) : null}
            onShowPackage={editing.id ? () => setPackageFor(editing.id) : null}
            onShowOwnerReport={
              editing.id
                ? () => {
                    setOwnerReportPeriod("30");
                    setOwnerReportFor(editing.id);
                  }
                : null
            }
          />
        </Modal>
      )}

      {costsFor && (
        <Modal title="Masraf hesabı" onClose={() => setCostsFor(null)} wide>
          <CostCalculator
            property={costsFor}
            companySettings={companySettings}
            agent={agentFor(costsFor)}
            notify={notify}
          />
        </Modal>
      )}

      {packageProperty && (
        <Modal
          title={`İlan paketi - ${packageProperty.title}`}
          onClose={() => setPackageFor(null)}
          wide
        >
          <ListingPackage
            property={packageProperty}
            photos={photosByProperty[packageProperty.id] || []}
            getSignedUrls={getSignedUrls}
            notify={notify}
          />
        </Modal>
      )}

      {freeValuation && (
        <Modal title="Fiyat hesapla" onClose={() => setFreeValuation(false)} wide>
          <AutoValuation
            offers={offers}
            property={null}
            properties={properties}
            regionPrices={regionPrices}
            marketIndex={marketIndex}
            companySettings={companySettings}
            agent={agentFor(null)}
            onSaveRegion={onSaveRegionPrice}
            onDeleteRegion={onDeleteRegionPrice}
            onSaveFactors={onSaveAvmFactors}
            onSaveAliases={onSaveNeighborhoodAliases}
            onSaveValuation={onSaveValuation}
            notify={notify}
          />
        </Modal>
      )}

      {ownerReportProperty && (
        <Modal
          title={`Mal sahibi raporu - ${ownerReportProperty.title}`}
          onClose={() => setOwnerReportFor(null)}
          wide
        >
          <OwnerReport
            property={ownerReportProperty}
            showings={showings}
            owner={customerById.get(ownerReportProperty.ownerCustomerId)}
            regionPrices={regionPrices}
            aliases={companySettings?.realEstateSettings?.neighborhoodAliases || []}
            agentName={agentFor(ownerReportProperty).name}
            agentPhone={agentFor(ownerReportProperty).phone || companySettings?.phone || ""}
            companyName={companySettings?.companyName || ""}
            notify={notify}
            initialPeriod={ownerReportPeriod}
            onSent={() => onOwnerReportSent?.(ownerReportProperty)}
          />
        </Modal>
      )}

      {valuationProperty && (
        <Modal
          title={`Piyasa analizi - ${valuationProperty.title}`}
          onClose={() => setValuationFor(null)}
          wide
        >
          <AutoValuation
            offers={offers}
            property={valuationProperty}
            properties={properties}
            regionPrices={regionPrices}
            marketIndex={marketIndex}
            companySettings={companySettings}
            agent={agentFor(valuationProperty)}
            getPhotoUrl={() => coverPhotoUrl(valuationProperty)}
            onSaveRegion={onSaveRegionPrice}
            onDeleteRegion={onDeleteRegionPrice}
            onSaveFactors={onSaveAvmFactors}
            onSaveAliases={onSaveNeighborhoodAliases}
            onSaveValuation={onSaveValuation}
            onApplyPrice={async (price) => {
              // Modal açıkken daire bilgileri portföye kaydedilmiş olabilir - eski
              // nesneyle yazıp onları ezmeyelim.
              const fresh =
                properties.find((x) => x.id === valuationProperty.id) || valuationProperty;
              const saved = await onSave({ ...fresh, price }, null);
              if (saved) notify(`Portföy fiyatı ${formatTL(price)} olarak güncellendi.`, "success");
            }}
            onSaveSubject={async (patch) => {
              const fresh =
                properties.find((x) => x.id === valuationProperty.id) || valuationProperty;
              const saved = await onSave(
                { ...fresh, ...patch, details: { ...fresh.details, ...patch.details } },
                null,
              );
              if (saved) notify("Daire bilgileri portföye kaydedildi.", "success");
              return !!saved;
            }}
            notify={notify}
            detailed={
              <Valuation
                property={valuationProperty}
                comparables={comparables}
                properties={properties}
                companySettings={companySettings}
                agentName={
                  (valuationProperty.assignedTo === currentUserId && currentUserName) ||
                  teamMembers.find((m) => m.id === valuationProperty.assignedTo)?.name ||
                  ""
                }
                onSaveComparable={onSaveComparable}
                onDeleteComparable={onDeleteComparable}
                onSaveOptions={(valuation) =>
                  onSave(
                    { ...valuationProperty, details: { ...valuationProperty.details, valuation } },
                    null,
                  )
                }
                onApplyPrice={async (price) => {
                  const saved = await onSave({ ...valuationProperty, price }, null);
                  if (saved)
                    notify(`Portföy fiyatı ${formatTL(price)} olarak güncellendi.`, "success");
                }}
                notify={notify}
              />
            }
          />
        </Modal>
      )}
    </div>
  );
}

function PropertyCard({
  property: p,
  owner,
  agent,
  readOnly,
  coverUrl,
  photoCount,
  offers,
  onClick,
}) {
  const status = propertyStatusMeta(p.status);
  const warnings = readOnly ? [] : propertyWarnings(p);
  const location = [p.neighborhood, p.district, p.city].filter(Boolean).join(", ");
  const specs = [
    p.roomCount,
    p.netM2 || p.grossM2 ? `${p.netM2 || p.grossM2} m²` : null,
    p.propertyType,
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        textAlign: "left",
        display: "flex",
        flexDirection: "column",
        gap: 6,
        padding: 14,
        background: "var(--surface-2)",
        border: "0.5px solid var(--border)",
        borderRadius: "var(--radius-lg)",
        cursor: "pointer",
        width: "100%",
      }}
    >
      <div
        style={{
          position: "relative",
          margin: "-14px -14px 4px",
          aspectRatio: "4 / 3",
          background: "var(--surface-1)",
          borderRadius: "var(--radius-lg) var(--radius-lg) 0 0",
          overflow: "hidden",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {coverUrl ? (
          <img
            src={coverUrl}
            alt=""
            loading="lazy"
            style={{ width: "100%", height: "100%", objectFit: "cover" }}
          />
        ) : (
          <i
            className="ti ti-photo"
            style={{ fontSize: 28, color: "var(--text-muted)" }}
            aria-hidden="true"
          />
        )}
        {photoCount > 0 && (
          <span
            style={{
              position: "absolute",
              right: 8,
              bottom: 8,
              background: "rgba(0,0,0,0.6)",
              color: "#fff",
              fontSize: 11,
              padding: "2px 6px",
              borderRadius: 6,
            }}
          >
            <i className="ti ti-photo" aria-hidden="true" /> {photoCount}
          </span>
        )}
      </div>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        <Badge tone="accent">{transactionLabel(p.transactionType)}</Badge>
        <Badge tone={status.tone}>{status.label}</Badge>
      </div>
      <span style={{ fontSize: 15, fontWeight: 600, color: "var(--text-primary)" }}>{p.title}</span>
      <span style={{ fontSize: 15, fontWeight: 600, color: "var(--text-accent)" }}>
        {formatPropertyPrice(p)}
      </span>
      {location && (
        <span style={{ fontSize: 13, color: "var(--text-secondary)" }}>
          <i className="ti ti-map-pin" aria-hidden="true" /> {location}
        </span>
      )}
      {specs && <span style={{ fontSize: 13, color: "var(--text-secondary)" }}>{specs}</span>}
      {owner && (
        <span style={{ fontSize: 12, color: "var(--text-muted)" }}>
          <i className="ti ti-user" aria-hidden="true" /> Mal sahibi: {owner.name}
        </span>
      )}
      {agent && (
        <span style={{ fontSize: 12, color: "var(--text-muted)" }}>
          <i className="ti ti-user" aria-hidden="true" /> Sorumlu:{" "}
          {agent.displayName || agent.email}
          {agent.phone ? ` · ${agent.phone}` : ""}
        </span>
      )}
      {offers && (offers.accepted || offers.highest) && (
        <span style={{ fontSize: 12.5, color: "var(--text-secondary)" }}>
          <i className="ti ti-cash" aria-hidden="true" />{" "}
          {offers.accepted
            ? `Anlaşıldı: ${formatTL(offers.accepted)}`
            : `${offers.openCount} açık teklif · en yüksek ${formatTL(offers.highest)}`}
          {offers.waiting > 0 && (
            <span style={{ color: "var(--text-warning)" }}> · {offers.waiting} iletilecek</span>
          )}
        </span>
      )}
      {!readOnly && ["taslak", "aktif", "opsiyonlu"].includes(p.status) && (
        <ChecklistBar progress={checklistProgress(p, photoCount)} />
      )}
      {warnings.length > 0 && (
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 2 }}>
          {warnings.map((w) => (
            <Badge key={w.label} tone={w.tone}>
              {w.label}
            </Badge>
          ))}
        </div>
      )}
    </button>
  );
}

export const OFFICE_DOC_TYPES = [
  { id: "yetki_sozlesmesi", label: "Yetki sözleşmesi" },
  { id: "aracilik_sozlesmesi", label: "Aracılık sözleşmesi" },
  { id: "yer_gosterme", label: "Yer gösterme belgesi" },
];

// İmzalı sözleşme ofis arşivine yüklenir (danışman ayrılsa da ofiste kalır).
function OfficeDocUploader({ property, docs, onUpload, onDownload }) {
  const [docType, setDocType] = useState("yetki_sozlesmesi");
  const [busy, setBusy] = useState(false);
  return (
    <div
      style={{
        marginBottom: 12,
        padding: "10px 12px",
        border: "0.5px solid var(--border)",
        borderRadius: 8,
        fontSize: 13,
      }}
    >
      <p style={{ margin: "0 0 6px", fontWeight: 600 }}>
        Ofis sözleşme arşivi
        <InfoTip text="İmzalı yetki/aracılık sözleşmesi ve yer gösterme belgesinin taraması ofis arşivine gider (broker görür) ve kendi portföy belgelerinize de eklenir. Ofisten ayrılsanız da arşivdeki kopya ofiste kalır." />
      </p>
      {docs.length > 0 && (
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 6 }}>
          {docs.map((d) => (
            <button key={d.id} type="button" style={{ fontSize: 12 }} onClick={() => onDownload(d)}>
              <i className="ti ti-file-check" aria-hidden="true" />{" "}
              {OFFICE_DOC_TYPES.find((t) => t.id === d.docType)?.label}: {d.fileName}
            </button>
          ))}
        </div>
      )}
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
        <select value={docType} onChange={(e) => setDocType(e.target.value)}>
          {OFFICE_DOC_TYPES.map((t) => (
            <option key={t.id} value={t.id}>
              {t.label}
            </option>
          ))}
        </select>
        <label
          style={{
            fontSize: 12.5,
            padding: "4px 10px",
            border: "0.5px solid var(--border)",
            borderRadius: "var(--radius)",
            cursor: busy ? "default" : "pointer",
          }}
        >
          <i className="ti ti-upload" aria-hidden="true" />{" "}
          {busy ? "Yükleniyor…" : "İmzalı belgeyi arşive yükle"}
          <input
            type="file"
            accept="image/*,application/pdf"
            disabled={busy}
            style={{ display: "none" }}
            onChange={async (e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (!file) return;
              setBusy(true);
              await onUpload({ file, docType, property });
              setBusy(false);
            }}
          />
        </label>
      </div>
    </div>
  );
}

// Ofisteki diğer danışmanların paylaştığı portföyler: salt okunur. Mal sahibi,
// en düşük fiyat, gizli not ve belgeler veritabanı kurallarıyla zaten gelmez.
function OfficePortfolios({ office, properties, photos, getSignedUrls }) {
  const [query, setQuery] = useState("");
  const [txFilter, setTxFilter] = useState("all");
  const [open, setOpen] = useState(null);
  const [coverUrls, setCoverUrls] = useState({});
  const memberById = new Map(office.members.map((m) => [m.userId, m]));
  const photosByProperty = useMemo(() => {
    const map = {};
    for (const a of photos) (map[a.entityId] ||= []).push(a);
    for (const list of Object.values(map)) list.sort(comparePhotos);
    return map;
  }, [photos]);
  const coverKey = Object.values(photosByProperty)
    .map((l) => l[0]?.storagePath)
    .filter(Boolean)
    .join("|");
  useEffect(() => {
    if (!coverKey) return undefined;
    let alive = true;
    getSignedUrls(coverKey.split("|")).then((u) => alive && setCoverUrls(u));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [coverKey]);
  const q = query.trim().toLocaleLowerCase("tr");
  const list = properties
    .filter((p) => txFilter === "all" || p.transactionType === txFilter)
    .filter(
      (p) =>
        !q ||
        [p.title, p.neighborhood, p.district, memberById.get(p.userId)?.displayName]
          .filter(Boolean)
          .some((x) => x.toLocaleLowerCase("tr").includes(q)),
    )
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  return (
    <>
      <p style={{ fontSize: 13, color: "var(--text-muted)", margin: "0 0 12px" }}>
        {office.office.name} ofisindeki diğer danışmanların paylaştığı aktif portföyler. Alıcınıza
        uyan bir portföy için sorumlu danışmanla iletişime geçin.
      </p>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 16 }}>
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Başlık, bölge veya danışman ara"
          style={{ flex: "1 1 220px" }}
        />
        <select value={txFilter} onChange={(e) => setTxFilter(e.target.value)}>
          <option value="all">Tüm işlem türleri</option>
          {TRANSACTION_TYPES.map((t) => (
            <option key={t.id} value={t.id}>
              {t.label}
            </option>
          ))}
        </select>
      </div>
      {list.length === 0 ? (
        <p style={{ fontSize: 13, color: "var(--text-muted)" }}>
          {properties.length === 0
            ? "Ofiste henüz paylaşılan portföy yok."
            : "Aramaya uyan portföy yok."}
        </p>
      ) : (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))",
            gap: 12,
          }}
        >
          {list.map((p) => (
            <PropertyCard
              key={p.id}
              property={p}
              agent={memberById.get(p.userId)}
              readOnly
              coverUrl={coverUrls[photosByProperty[p.id]?.[0]?.storagePath]}
              photoCount={photosByProperty[p.id]?.length || 0}
              onClick={() => setOpen(p)}
            />
          ))}
        </div>
      )}
      {open && (
        <OfficePropertyModal
          property={open}
          agent={memberById.get(open.userId)}
          photos={photosByProperty[open.id] || []}
          getSignedUrls={getSignedUrls}
          onClose={() => setOpen(null)}
        />
      )}
    </>
  );
}

function OfficePropertyModal({ property: p, agent, photos, getSignedUrls, onClose }) {
  const [urls, setUrls] = useState({});
  const pathKey = photos.map((a) => a.storagePath).join("|");
  useEffect(() => {
    if (!pathKey) return undefined;
    let alive = true;
    getSignedUrls(pathKey.split("|")).then((u) => alive && setUrls(u));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathKey]);
  const d = p.details || {};
  const rows = [
    ["İşlem", transactionLabel(p.transactionType)],
    ["Fiyat", formatPropertyPrice(p)],
    ["Konum", [p.neighborhood, p.district, p.city].filter(Boolean).join(", ")],
    ["Adres", p.address],
    ["Tip", p.propertyType],
    ["Oda", p.roomCount],
    ["Brüt / net m²", [p.grossM2, p.netM2].filter(Boolean).join(" / ")],
    ["Bina yaşı", p.buildingAge],
    ["Kat", [p.floor, p.totalFloors && `${p.totalFloors} katlı`].filter(Boolean).join(" / ")],
    ...PROPERTY_DETAIL_FIELDS.filter((f) => d[f.key] != null && d[f.key] !== "").map((f) => [
      f.label,
      Array.isArray(d[f.key]) ? d[f.key].join(", ") : String(d[f.key]),
    ]),
  ].filter(([, v]) => v !== "" && v != null);
  const phone = (agent?.phone || "").replace(/\D/g, "");
  return (
    <Modal title={p.title} onClose={onClose} wide>
      {photos.length > 0 && (
        <div style={{ display: "flex", gap: 8, overflowX: "auto", marginBottom: 12 }}>
          {photos.map((a) =>
            urls[a.storagePath] ? (
              <img
                key={a.id}
                src={urls[a.storagePath]}
                alt=""
                style={{ height: 160, borderRadius: 8, flex: "0 0 auto" }}
              />
            ) : null,
          )}
        </div>
      )}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))",
          gap: "4px 16px",
          fontSize: 13,
          marginBottom: 12,
        }}
      >
        {rows.map(([k, v]) => (
          <div key={k}>
            <span style={{ color: "var(--text-muted)" }}>{k}: </span>
            {v}
          </div>
        ))}
      </div>
      {p.description && (
        <p style={{ fontSize: 13, whiteSpace: "pre-wrap", margin: "0 0 12px" }}>{p.description}</p>
      )}
      <div
        style={{
          padding: "10px 12px",
          borderRadius: 8,
          background: "var(--surface-1)",
          border: "0.5px solid var(--border)",
          fontSize: 13,
          display: "flex",
          gap: 10,
          alignItems: "center",
          flexWrap: "wrap",
        }}
      >
        <span style={{ flex: "1 1 200px" }}>
          <b>Sorumlu danışman:</b> {agent?.displayName || agent?.email || "-"}
        </span>
        {phone && (
          <>
            <a href={`tel:${phone}`}>
              <i className="ti ti-phone" aria-hidden="true" /> {agent.phone}
            </a>
            <a
              href={`https://wa.me/${phone.startsWith("0") ? `9${phone}` : phone}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              <i className="ti ti-brand-whatsapp" aria-hidden="true" /> WhatsApp
            </a>
          </>
        )}
        {agent?.email && <a href={`mailto:${agent.email}`}>{agent.email}</a>}
      </div>
    </Modal>
  );
}

function DetailInput({ field, value, onChange }) {
  if (field.type === "select") {
    return (
      <select
        value={value ?? ""}
        onChange={(e) => onChange(e.target.value)}
        style={{ width: "100%" }}
      >
        <option value="">-</option>
        {(value && !field.options.includes(value) ? [value, ...field.options] : field.options).map(
          (o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ),
        )}
      </select>
    );
  }
  if (field.type === "multi") {
    const selected = Array.isArray(value) ? value : [];
    return (
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", paddingTop: 4 }}>
        {field.options.map((o) => (
          <label key={o} style={{ fontSize: 13, display: "flex", alignItems: "center", gap: 4 }}>
            <input
              type="checkbox"
              checked={selected.includes(o)}
              onChange={(e) =>
                onChange(e.target.checked ? [...selected, o] : selected.filter((x) => x !== o))
              }
            />
            {o}
          </label>
        ))}
      </div>
    );
  }
  if (field.type === "textarea") {
    return (
      <textarea
        value={value ?? ""}
        onChange={(e) => onChange(e.target.value)}
        rows={3}
        style={{ width: "100%", resize: "vertical" }}
      />
    );
  }
  return (
    <input
      type={field.type === "number" ? "number" : field.type === "date" ? "date" : "text"}
      min={field.type === "number" ? "0" : undefined}
      value={value ?? ""}
      onChange={(e) => onChange(e.target.value)}
      style={{ width: "100%" }}
    />
  );
}

const toNumberOrNull = (v) => (v === "" || v == null || Number.isNaN(Number(v)) ? null : Number(v));

export function PropertyForm({
  initial,
  initialPrivate,
  canSeePrivate,
  customers,
  onQuickAddCustomer,
  teamMembers,
  currentUserId,
  currentUserEmail,
  onSave,
  onDelete,
  onCancel,
  media,
  photoCount = 0,
  onFindMatches,
  onShowListingText,
  onShowCosts,
  onShowValuation,
  onShowPackage,
  onShowOwnerReport,
  locationSuggestions = [],
  inOffice = false,
  showcaseLink = "",
  notify,
  officeDocs = [],
  onUploadOfficeDoc,
  onDownloadOfficeDoc,
  acceptedOfferAmount = null,
}) {
  const [addingOwner, setAddingOwner] = useState(false);
  const [newOwner, setNewOwner] = useState({ name: "", phone: "" });
  const [savingOwner, setSavingOwner] = useState(false);
  const [f, setF] = useState(() => ({
    transactionType: initial?.transactionType || "satilik",
    status: initial?.status || "taslak",
    title: initial?.title || "",
    propertyType: initial?.propertyType || "",
    price: initial?.price ?? "",
    ownerCustomerId: initial?.ownerCustomerId || "",
    assignedTo: initial?.assignedTo || currentUserId || "",
    city: initial?.city || "",
    district: initial?.district || "",
    neighborhood: initial?.neighborhood || "",
    address: initial?.address || "",
    parcelBlock: initial?.parcelBlock || "",
    parcelNo: initial?.parcelNo || "",
    unitNo: initial?.unitNo || "",
    grossM2: initial?.grossM2 ?? "",
    netM2: initial?.netM2 ?? "",
    roomCount: initial?.roomCount || "",
    buildingAge: initial?.buildingAge ?? "",
    floor: initial?.floor || "",
    totalFloors: initial?.totalFloors ?? "",
    description: initial?.description || "",
    authorizationStart: initial?.authorizationStart || "",
    authorizationMonths: initial?.authorizationMonths ?? "",
    authorizationAutoRenew: initial?.authorizationAutoRenew ?? true,
    authorizationExclusive: initial?.authorizationExclusive ?? true,
    eidsStatus: initial?.eidsStatus || "yok",
    eidsDate: initial?.eidsDate || "",
    sahibindenNo: initial?.listingRefs?.sahibinden || "",
    showcaseVisible: initial?.showcaseVisible === true,
    officeShared: initial?.officeShared !== false,
    details: initial?.details || {},
    checklist: initial?.checklist || {},
  }));
  // Formun içinden "İlandan aktar": yapıştırılan ilan sayfası sadece BOŞ
  // alanları doldurur (danışmanın yazdığı ezilmez); işlem türü ilandan gelir.
  // Ayrı "İlandan aktar" düğmesi formu baştan açtığı için sonradan yapıştırınca
  // seçilen mal sahibi vb. kayboluyordu.
  const [listingPasted, setListingPasted] = useState(null);
  const [showChecklist, setShowChecklist] = useState(false);
  const applyListingPaste = (text) => {
    const p = parseListingText(text);
    if (!p.title && !p.listingRefs?.sahibinden) {
      setListingPasted({ ok: false });
      return;
    }
    setF((prev) => {
      const empty = (v) => v === "" || v == null;
      const pick = (k, v) => (empty(prev[k]) && !empty(v) ? v : prev[k]);
      const keptDetails = Object.fromEntries(
        Object.entries(prev.details).filter(([, v]) => !empty(v)),
      );
      return {
        ...prev,
        transactionType: p.transactionType || prev.transactionType,
        title: pick("title", p.title),
        propertyType: pick("propertyType", p.propertyType),
        price: pick("price", p.price),
        city: pick("city", p.city),
        district: pick("district", p.district),
        neighborhood: pick("neighborhood", p.neighborhood),
        grossM2: pick("grossM2", p.grossM2),
        netM2: pick("netM2", p.netM2),
        roomCount: pick("roomCount", p.roomCount),
        buildingAge: pick("buildingAge", p.buildingAge),
        floor: pick("floor", p.floor),
        totalFloors: pick("totalFloors", p.totalFloors),
        description: pick("description", p.description),
        sahibindenNo: pick("sahibindenNo", p.listingRefs?.sahibinden),
        eidsStatus: prev.eidsStatus === "yok" && p.eidsStatus ? p.eidsStatus : prev.eidsStatus,
        details: { ...(p.details || {}), ...keptDetails },
      };
    });
    setListingPasted({ ok: true });
  };
  const [minPrice, setMinPrice] = useState(initialPrivate?.minPrice ?? "");
  const [privateNote, setPrivateNote] = useState(initialPrivate?.privateNote || "");
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const set = (key) => (e) => setF((prev) => ({ ...prev, [key]: e.target.value }));
  const setDetail = (key, value) =>
    setF((prev) => ({ ...prev, details: { ...prev.details, [key]: value } }));

  const visibleDetailFields = PROPERTY_DETAIL_FIELDS.filter(
    (d) =>
      (!d.only || d.only.includes(f.transactionType)) &&
      (!d.types || d.types.includes(f.propertyType)),
  );
  const auth = authorizationStatus({
    authorizationStart: f.authorizationStart,
    authorizationMonths: Number(f.authorizationMonths) || null,
    authorizationAutoRenew: f.authorizationAutoRenew,
  });
  const checklistItems = checklistFor(f.transactionType);
  const checklistSubject = {
    authorizationStart: f.authorizationStart,
    authorizationMonths: Number(f.authorizationMonths) || null,
    eidsStatus: f.eidsStatus,
    checklist: f.checklist,
  };
  const checklistDone = checklistItems.filter((i) =>
    isChecklistItemDone(i, checklistSubject, photoCount),
  ).length;
  const closingSteps = closingStepsFor(f.transactionType);
  const closingDone = closingSteps.filter((i) => f.checklist[i.key]).length;

  const renderDetailGroup = (group) => {
    const fields = visibleDetailFields.filter((d) => d.group === group);
    if (fields.length === 0) return null;
    return (
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fill, minmax(180px, 1fr))",
          gap: 12,
        }}
      >
        {fields.map((d) => (
          <div
            key={d.key}
            style={
              d.type === "textarea" || d.type === "multi" ? { gridColumn: "1 / -1" } : undefined
            }
          >
            <label style={labelStyle}>{d.label}</label>
            <DetailInput field={d} value={f.details[d.key]} onChange={(v) => setDetail(d.key, v)} />
          </div>
        ))}
      </div>
    );
  };

  const field = (key, label, props = {}) => (
    <div style={{ flex: props.flex || "1 1 160px" }}>
      <label style={labelStyle}>{label}</label>
      <input value={f[key]} onChange={set(key)} style={{ width: "100%" }} {...props.input} />
    </div>
  );

  // Seçenek listesinde olmayan eski/elle girilmiş bir değer select'te
  // kaybolmasın diye listeye eklenir.
  const withCurrent = (options, current) =>
    current && !options.includes(current) ? [current, ...options] : options;

  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        if (!f.title.trim() || saving) return;
        setSaving(true);
        const cleanDetails = Object.fromEntries(
          Object.entries(f.details).filter(
            ([, v]) => v !== "" && v != null && !(Array.isArray(v) && v.length === 0),
          ),
        );
        await onSave(
          {
            id: initial?.id || uid(),
            transactionType: f.transactionType,
            status: f.status,
            title: f.title.trim(),
            propertyType: f.propertyType || null,
            price: toNumberOrNull(f.price),
            ownerCustomerId: f.ownerCustomerId || null,
            assignedTo: f.assignedTo || null,
            city: f.city.trim() || null,
            district: f.district.trim() || null,
            neighborhood: f.neighborhood.trim() || null,
            address: f.address.trim() || null,
            parcelBlock: f.parcelBlock.trim() || null,
            parcelNo: f.parcelNo.trim() || null,
            unitNo: f.unitNo.trim() || null,
            grossM2: toNumberOrNull(f.grossM2),
            netM2: toNumberOrNull(f.netM2),
            roomCount: f.roomCount || null,
            buildingAge: toNumberOrNull(f.buildingAge),
            floor: f.floor.trim() || null,
            totalFloors: toNumberOrNull(f.totalFloors),
            description: f.description.trim() || null,
            authorizationStart: f.authorizationStart || null,
            authorizationMonths: toNumberOrNull(f.authorizationMonths),
            authorizationAutoRenew: f.authorizationAutoRenew,
            authorizationExclusive: f.authorizationExclusive,
            eidsStatus: f.eidsStatus,
            eidsDate: f.eidsStatus === "onaylandi" ? f.eidsDate || null : null,
            listingRefs: {
              ...(initial?.listingRefs || {}),
              sahibinden: f.sahibindenNo.trim() || undefined,
            },
            details: cleanDetails,
            checklist: f.checklist,
            showcaseVisible: f.showcaseVisible,
            officeShared: f.officeShared,
          },
          canSeePrivate
            ? { minPrice: toNumberOrNull(minPrice), privateNote: privateNote.trim() || null }
            : null,
        );
        setSaving(false);
      }}
    >
      {!initial?.id && (
        <div style={{ marginBottom: 12 }}>
          <textarea
            onPaste={(e) => {
              e.preventDefault();
              applyListingPaste(e.clipboardData.getData("text"));
            }}
            onChange={(e) => e.target.value.length > 200 && applyListingPaste(e.target.value)}
            placeholder="En hızlısı: Sahibinden'deki ilanınızı açın, Ctrl+A, Ctrl+C yapıp buraya yapıştırın - başlık, fiyat, konum, m², oda, bina bilgileri ve açıklama dolar."
            style={{
              width: "100%",
              minHeight: 48,
              fontSize: 12.5,
              border: "1px dashed var(--fill-accent)",
            }}
          />
          {listingPasted && (
            <p
              style={{
                margin: "3px 0 0",
                fontSize: 12,
                color: listingPasted.ok ? "var(--text-success)" : "var(--text-warning)",
              }}
            >
              {listingPasted.ok
                ? "İlan okundu, boş alanlar dolduruldu. Mal sahibini seçip kaydedin - gerisini sonra tamamlayabilirsiniz."
                : "İlan okunamadı - ilan SAYFASINI (detay) yapıştırdığınızdan emin olun."}
            </p>
          )}
        </div>
      )}
      <div style={{ marginBottom: 12 }}>
        <label style={labelStyle}>İşlem türü</label>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {TRANSACTION_TYPES.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setF((prev) => ({ ...prev, transactionType: t.id }))}
              style={
                f.transactionType === t.id
                  ? { background: "var(--fill-accent)", color: "var(--on-accent)", border: "none" }
                  : undefined
              }
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>
      <div style={{ marginBottom: 12 }}>
        <label style={labelStyle}>Başlık</label>
        <input
          value={f.title}
          onChange={set("title")}
          placeholder="Örn. Merkezde 2+1 site içi daire"
          style={{ width: "100%" }}
          autoFocus
        />
      </div>
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 12 }}>
        <div style={{ flex: "1 1 160px" }}>
          <label style={labelStyle}>Mülk tipi</label>
          <select value={f.propertyType} onChange={set("propertyType")} style={{ width: "100%" }}>
            <option value="">-</option>
            {withCurrent(PROPERTY_TYPE_OPTIONS, f.propertyType).map((o) => (
              <option key={o} value={o}>
                {o}
              </option>
            ))}
          </select>
        </div>
        {field("price", PRICE_LABELS[f.transactionType], { input: { type: "number", min: "0" } })}
        <div style={{ flex: "1 1 140px" }}>
          <label style={labelStyle}>Durum</label>
          <select
            value={f.status}
            onChange={(e) => {
              const status = e.target.value;
              // Gerçekleşen fiyat Piyasa Analizi'nin tek gerçek işlem verisi -
              // danışman boş bırakmasın diye kabul edilen teklif tutarı önerilir.
              const closing = CLOSED_STATUSES.includes(status);
              setF((prev) => ({
                ...prev,
                status,
                details: closing
                  ? {
                      ...prev.details,
                      closed_on: prev.details.closed_on || istanbulToday(),
                      ...(acceptedOfferAmount && !Number(prev.details.closed_price)
                        ? { closed_price: String(acceptedOfferAmount) }
                        : {}),
                    }
                  : prev.details,
              }));
            }}
            style={{ width: "100%" }}
          >
            {PROPERTY_STATUSES.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 12 }}>
        <div style={{ flex: "1 1 200px" }}>
          <label style={labelStyle}>
            Mal sahibi
            <InfoTip text="Mülkün sahibi (veya devren kiralıkta devreden). Kayıtlı değilse listeden '+ Yeni mal sahibi'ni seçip adını ve telefonunu yazın - müşterilere eklenir, kartında mülkleri listelenir." />
          </label>
          {addingOwner ? (
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              <input
                value={newOwner.name}
                onChange={(e) => setNewOwner((p) => ({ ...p, name: e.target.value }))}
                placeholder="Ad soyad"
                autoFocus
                style={{ flex: "1 1 140px" }}
              />
              <input
                type="tel"
                value={newOwner.phone}
                onChange={(e) => setNewOwner((p) => ({ ...p, phone: e.target.value }))}
                placeholder="Telefon"
                style={{ flex: "1 1 120px" }}
              />
              <button
                type="button"
                disabled={!newOwner.name.trim() || savingOwner}
                onClick={async () => {
                  setSavingOwner(true);
                  const c = await onQuickAddCustomer(newOwner);
                  setSavingOwner(false);
                  if (!c) return;
                  setF((p) => ({ ...p, ownerCustomerId: c.id }));
                  setAddingOwner(false);
                  setNewOwner({ name: "", phone: "" });
                }}
                style={{
                  background: "var(--fill-accent)",
                  color: "var(--on-accent)",
                  border: "none",
                }}
              >
                {savingOwner ? "Ekleniyor…" : "Ekle"}
              </button>
              <button type="button" onClick={() => setAddingOwner(false)}>
                Vazgeç
              </button>
            </div>
          ) : (
            <select
              value={f.ownerCustomerId}
              onChange={(e) => {
                if (e.target.value === "__new__") setAddingOwner(true);
                else setF((p) => ({ ...p, ownerCustomerId: e.target.value }));
              }}
              style={{ width: "100%" }}
            >
              <option value="">Seçilmedi</option>
              {onQuickAddCustomer && <option value="__new__">+ Yeni mal sahibi</option>}
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          )}
        </div>
        {teamMembers.length > 0 && (
          <div style={{ flex: "1 1 200px" }}>
            <label style={labelStyle}>Sorumlu danışman</label>
            <select value={f.assignedTo} onChange={set("assignedTo")} style={{ width: "100%" }}>
              <option value="">Atanmamış</option>
              {currentUserId && <option value={currentUserId}>Ben ({currentUserEmail})</option>}
              {teamMembers
                .filter((m) => m.id !== currentUserId)
                .map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name || m.email}
                  </option>
                ))}
              {f.assignedTo &&
                f.assignedTo !== currentUserId &&
                !teamMembers.some((m) => m.id === f.assignedTo) && (
                  <option value={f.assignedTo}>Eski üye (takımdan çıkarılmış)</option>
                )}
            </select>
          </div>
        )}
      </div>

      <p style={sectionTitleStyle}>Konum</p>
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 12 }}>
        <LocationFields
          value={f}
          onChange={(patch) => setF((prev) => ({ ...prev, ...patch }))}
          suggestions={locationSuggestions}
          labelStyle={labelStyle}
        />
      </div>
      <div style={{ marginBottom: 12 }}>
        <label style={labelStyle}>Açık adres</label>
        <textarea
          value={f.address}
          onChange={set("address")}
          rows={2}
          style={{ width: "100%", resize: "vertical" }}
        />
      </div>

      <p style={sectionTitleStyle}>Ölçüler ve bina</p>
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 12 }}>
        {field("grossM2", "Brüt m²", { input: { type: "number", min: "0" } })}
        {field("netM2", "Net m²", { input: { type: "number", min: "0" } })}
        <div style={{ flex: "1 1 120px" }}>
          <label style={labelStyle}>Oda sayısı</label>
          <select value={f.roomCount} onChange={set("roomCount")} style={{ width: "100%" }}>
            <option value="">-</option>
            {withCurrent(ROOM_COUNT_OPTIONS, f.roomCount).map((o) => (
              <option key={o} value={o}>
                {o}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 12 }}>
        {field("buildingAge", "Bina yaşı", { input: { type: "number", min: "0" } })}
        {field("floor", "Bulunduğu kat", { input: { list: "property-floor-options" } })}
        {field("totalFloors", "Kat sayısı", { input: { type: "number", min: "0" } })}
        <datalist id="property-floor-options">
          {FLOOR_SUGGESTIONS.map((o) => (
            <option key={o} value={o} />
          ))}
        </datalist>
      </div>
      {renderDetailGroup("bina")}

      <p style={sectionTitleStyle}>{DETAIL_GROUP_LABELS.ic}</p>
      {renderDetailGroup("ic")}
      {["satilik", "kiralik"].includes(f.transactionType) &&
        (() => {
          const gaps = subjectChecks({
            subject: {
              grossM2: f.grossM2,
              netM2: f.netM2,
              roomCount: f.roomCount,
              buildingAge: f.buildingAge,
              floor: f.floor,
              totalFloors: f.totalFloors,
              details: f.details,
            },
          }).missing;
          return gaps.length ? (
            <p
              style={{
                fontSize: 12,
                margin: "0 0 12px",
                padding: "6px 10px",
                background: "var(--bg-warning)",
                borderRadius: 6,
              }}
            >
              <i className="ti ti-target" aria-hidden="true" /> Piyasa analizinin isabeti için
              eksik: {gaps.map((g) => g.label.toLocaleLowerCase("tr")).join(", ")}. Girilmeyen
              özellik bölgedeki tipik daire gibi kabul edilir.
            </p>
          ) : null;
        })()}

      <p style={sectionTitleStyle}>{DETAIL_GROUP_LABELS.tapu}</p>
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 12 }}>
        {field("parcelBlock", "Ada")}
        {field("parcelNo", "Parsel")}
        {field("unitNo", "Bağımsız bölüm no")}
      </div>
      {renderDetailGroup("tapu")}

      {f.transactionType !== "satilik" && (
        <>
          <p style={sectionTitleStyle}>{DETAIL_GROUP_LABELS.kira}</p>
          {renderDetailGroup("kira")}
        </>
      )}

      <p style={sectionTitleStyle}>Yetki sözleşmesi ve ilan</p>
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 8 }}>
        {field("authorizationStart", "Yetki başlangıcı", { input: { type: "date" } })}
        {field("authorizationMonths", "Süre (ay)", { input: { type: "number", min: "1" } })}
      </div>
      <div style={{ display: "flex", gap: 16, flexWrap: "wrap", marginBottom: 8 }}>
        <label style={{ fontSize: 13, display: "flex", alignItems: "center", gap: 6 }}>
          <input
            type="checkbox"
            checked={f.authorizationAutoRenew}
            onChange={(e) =>
              setF((prev) => ({ ...prev, authorizationAutoRenew: e.target.checked }))
            }
          />
          Fesih bildirilmezse kendiliğinden uzar
          <InfoTip
            text={`Yetki sözleşmelerinde yaygın kayıt: bitişten ${AUTHORIZATION_NOTICE_DAYS} gün önce yazılı fesih bildirimi yapılmazsa sözleşme aynı süreyle uzar.`}
          />
        </label>
        <label style={{ fontSize: 13, display: "flex", alignItems: "center", gap: 6 }}>
          <input
            type="checkbox"
            checked={f.authorizationExclusive}
            onChange={(e) =>
              setF((prev) => ({ ...prev, authorizationExclusive: e.target.checked }))
            }
          />
          Münhasır (tek yetkili)
        </label>
      </div>
      {auth && (
        <p
          style={{
            fontSize: 12,
            color: auth.expired ? "var(--text-danger)" : "var(--text-muted)",
            margin: "0 0 12px",
          }}
        >
          {auth.expired
            ? `Yetki süresi ${auth.end.toLocaleDateString("tr-TR")} tarihinde doldu.`
            : auth.autoRenew
              ? `Mevcut dönem ${auth.end.toLocaleDateString("tr-TR")} tarihinde bitiyor, fesih bildirilmezse kendiliğinden uzar.`
              : `Yetki ${auth.end.toLocaleDateString("tr-TR")} tarihinde bitiyor (${auth.daysLeft} gün kaldı).`}
        </p>
      )}
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 12 }}>
        <div style={{ flex: "1 1 160px" }}>
          <label style={labelStyle}>
            EİDS yetkisi
            <InfoTip text="İnternette emlak ilanı verebilmek için mal sahibinin e-Devlet üzerinden Elektronik İlan Doğrulama Sistemi (EİDS) ile yetki vermesi gerekir." />
          </label>
          <select value={f.eidsStatus} onChange={set("eidsStatus")} style={{ width: "100%" }}>
            <option value="yok">Alınmadı</option>
            <option value="bekliyor">Mal sahibinden bekleniyor</option>
            <option value="onaylandi">Onaylandı</option>
          </select>
        </div>
        {f.eidsStatus === "onaylandi" &&
          field("eidsDate", "EİDS onay tarihi", { input: { type: "date" } })}
        {field("sahibindenNo", "Sahibinden ilan no")}
      </div>
      {inOffice && initial?.id && onUploadOfficeDoc && (
        <OfficeDocUploader
          property={initial}
          docs={officeDocs}
          onUpload={onUploadOfficeDoc}
          onDownload={onDownloadOfficeDoc}
        />
      )}
      {inOffice && (
        <label
          style={{ fontSize: 13, display: "flex", alignItems: "center", gap: 6, marginBottom: 8 }}
        >
          <input
            type="checkbox"
            checked={f.officeShared}
            onChange={(e) => setF((prev) => ({ ...prev, officeShared: e.target.checked }))}
          />
          Ofisteki danışmanlarla paylaş
          <InfoTip text="Aktif veya opsiyonlu portföy, ofisinizdeki diğer danışmanların 'Ofis portföyleri' listesinde salt okunur görünür. Mal sahibi bilgisi, en düşük fiyat, gizli not ve belgeler görünmez; sizin adınız ve telefonunuz sorumlu danışman olarak yazar." />
        </label>
      )}
      <label
        style={{ fontSize: 13, display: "flex", alignItems: "center", gap: 6, marginBottom: 12 }}
      >
        <input
          type="checkbox"
          checked={f.showcaseVisible}
          onChange={(e) => setF((prev) => ({ ...prev, showcaseVisible: e.target.checked }))}
        />
        Vitrin sayfamda yayınla
        <InfoTip text="Durumu Aktif veya Opsiyonlu olan ilan, Vitrin sayfanızın 'Portföyümüz' bölümünde fotoğraflarıyla görünür. Açık adres, ada/parsel, mal sahibi ve gizli bilgiler hiçbir zaman yayınlanmaz - sadece mahalle/ilçe görünür. İnternette ilan için EİDS yetkisi gerekir." />
      </label>
      {showcaseLink && f.showcaseVisible && (
        <p style={{ fontSize: 12.5, margin: "-6px 0 12px" }}>
          <button
            type="button"
            style={{ fontSize: 12 }}
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(showcaseLink);
                notify?.("İlan bağlantısı kopyalandı - müşteriye gönderebilirsiniz.", "success");
              } catch {
                window.prompt("Bağlantıyı kopyalayın:", showcaseLink);
              }
            }}
          >
            <i className="ti ti-link" aria-hidden="true" /> Vitrindeki ilan bağlantısını kopyala
          </button>
        </p>
      )}
      {f.showcaseVisible && f.eidsStatus !== "onaylandi" && (
        <p
          style={{
            fontSize: 12,
            margin: "-6px 0 12px",
            padding: "6px 10px",
            background: "var(--bg-warning)",
            borderRadius: 6,
          }}
        >
          EİDS yetkisi onaylı görünmüyor. İnternette emlak ilanı yayınlamak için mal sahibinin EİDS
          yetkilendirmesi gerekir.
        </p>
      )}

      {/* 12+ onay kutusu formu uzatıyordu; ilerleme başlıkta görünür, liste katlı. */}
      <button
        type="button"
        onClick={() => setShowChecklist((v) => !v)}
        aria-expanded={showChecklist}
        style={{
          ...sectionTitleStyle,
          display: "flex",
          alignItems: "center",
          gap: 6,
          background: "none",
          border: "none",
          padding: 0,
          cursor: "pointer",
          textAlign: "left",
        }}
      >
        <i
          className={`ti ${showChecklist ? "ti-chevron-down" : "ti-chevron-right"}`}
          aria-hidden="true"
        />
        Portföy alım kontrol listesi ({checklistDone}/{checklistItems.length})
      </button>
      {showChecklist && (
        <div style={{ display: "flex", flexDirection: "column", gap: 6, marginBottom: 12 }}>
          {checklistItems.map((item) => {
            const done = isChecklistItemDone(item, checklistSubject, photoCount);
            const doneAt = !item.auto && f.checklist[item.key];
            return (
              <label
                key={item.key}
                style={{
                  fontSize: 13,
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  color: item.auto ? "var(--text-secondary)" : undefined,
                }}
              >
                <input
                  type="checkbox"
                  checked={done}
                  disabled={!!item.auto}
                  onChange={(e) =>
                    setF((prev) => {
                      const next = { ...prev.checklist };
                      if (e.target.checked) next[item.key] = istanbulToday();
                      else delete next[item.key];
                      return { ...prev, checklist: next };
                    })
                  }
                />
                <span style={{ flex: 1 }}>{item.label}</span>
                {item.auto ? (
                  <span style={{ fontSize: 11, color: "var(--text-muted)" }}>otomatik</span>
                ) : doneAt ? (
                  <span style={{ fontSize: 11, color: "var(--text-muted)" }}>
                    {new Date(`${doneAt}T00:00:00`).toLocaleDateString("tr-TR")}
                  </span>
                ) : null}
              </label>
            );
          })}
        </div>
      )}

      {CLOSING_STATUSES.includes(f.status) && (
        <>
          {CLOSED_STATUSES.includes(f.status) && (
            <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 10 }}>
              <div style={{ flex: "1 1 200px" }}>
                <label style={labelStyle}>
                  {f.transactionType === "satilik"
                    ? "Gerçekleşen satış fiyatı (TL)"
                    : f.transactionType === "kiralik"
                      ? "Gerçekleşen aylık kira (TL)"
                      : "Gerçekleşen devir bedeli (TL)"}
                  <InfoTip text="Tapuda/sözleşmede anlaşılan gerçek bedel. Ofis içinde kalır, vitrinde görünmez. Piyasa Analizi bu kayıtlardan mahallenin gerçekleşen m² fiyatını ve ofisinizin gerçek pazarlık payını hesaplar - ilan fiyatını (yukarıdaki fiyat) değiştirmeyin, fark ondan bulunur." />
                </label>
                <input
                  type="number"
                  min="0"
                  value={f.details.closed_price ?? ""}
                  onChange={(e) => setDetail("closed_price", e.target.value)}
                  style={{ width: "100%" }}
                />
                {acceptedOfferAmount &&
                  (Number(f.details.closed_price) === Number(acceptedOfferAmount) ? (
                    <span style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                      Kabul edilen tekliften dolduruldu - tapudaki bedel farklıysa düzeltin.
                    </span>
                  ) : !Number(f.details.closed_price) ? (
                    <button
                      type="button"
                      style={{ fontSize: 11.5, marginTop: 4 }}
                      onClick={() => setDetail("closed_price", String(acceptedOfferAmount))}
                    >
                      Kabul edilen teklifi yaz ({formatTL(acceptedOfferAmount)})
                    </button>
                  ) : null)}
                {!acceptedOfferAmount && !Number(f.details.closed_price) && (
                  <span style={{ fontSize: 11.5, color: "var(--text-warning)" }}>
                    Boş bırakmayın - mahallenizin gerçek satış fiyatı ve pazarlık payı bundan
                    öğrenilir.
                  </span>
                )}
              </div>
              <div style={{ flex: "1 1 160px" }}>
                <label style={labelStyle}>Kapanış tarihi</label>
                <input
                  type="date"
                  value={f.details.closed_on || ""}
                  onChange={(e) => setDetail("closed_on", e.target.value)}
                  style={{ width: "100%" }}
                />
              </div>
            </div>
          )}
          <p style={sectionTitleStyle}>
            Kapanış kontrol listesi ({closingDone}/{closingSteps.length})
          </p>
          {f.transactionType !== "satilik" && (
            <div style={{ marginBottom: 10, maxWidth: 260 }}>
              <label style={labelStyle}>
                Kira sözleşmesi başlangıcı
                <InfoTip
                  text={`Portföy "Kiralandı" olunca, her yıl dönümünden ${RENT_REVIEW_LEAD_DAYS} gün önce kira artışını (TÜFE) mal sahibi ve kiracıyla konuşmanız için görev oluşturulur.`}
                />
              </label>
              <input
                type="date"
                value={f.details.lease_start || ""}
                onChange={(e) => setDetail("lease_start", e.target.value)}
                style={{ width: "100%" }}
              />
            </div>
          )}
          <div style={{ display: "flex", flexDirection: "column", gap: 6, marginBottom: 12 }}>
            {closingSteps.map((item) => (
              <label
                key={item.key}
                style={{ fontSize: 13, display: "flex", alignItems: "center", gap: 8 }}
              >
                <input
                  type="checkbox"
                  checked={!!f.checklist[item.key]}
                  onChange={(e) =>
                    setF((prev) => {
                      const next = { ...prev.checklist };
                      if (e.target.checked) next[item.key] = istanbulToday();
                      else delete next[item.key];
                      return { ...prev, checklist: next };
                    })
                  }
                />
                <span style={{ flex: 1 }}>{item.label}</span>
                {f.checklist[item.key] && (
                  <span style={{ fontSize: 11, color: "var(--text-muted)" }}>
                    {new Date(`${f.checklist[item.key]}T00:00:00`).toLocaleDateString("tr-TR")}
                  </span>
                )}
              </label>
            ))}
          </div>
        </>
      )}

      <p style={sectionTitleStyle}>Açıklama</p>
      <textarea
        value={f.description}
        onChange={set("description")}
        rows={5}
        placeholder="İlan açıklaması, öne çıkan özellikler, konum avantajları..."
        style={{ width: "100%", resize: "vertical", marginBottom: 12 }}
      />

      {media}

      {canSeePrivate && (
        <div
          style={{
            border: "0.5px solid var(--border)",
            borderRadius: 8,
            padding: 12,
            marginBottom: 16,
            background: "var(--surface-1)",
          }}
        >
          <p
            style={{
              fontSize: 13,
              fontWeight: 600,
              margin: "0 0 4px",
              display: "flex",
              gap: 6,
              alignItems: "center",
            }}
          >
            <i className="ti ti-lock" aria-hidden="true" /> Gizli bilgiler
          </p>
          <p style={{ fontSize: 12, color: "var(--text-muted)", margin: "0 0 10px" }}>
            Sadece ofis sahibi ve bu portföyün sorumlu danışmanı görür. İlan metinlerine ve
            müşteriyle paylaşılan hiçbir belgeye eklenmez.
          </p>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 8 }}>
            <div style={{ flex: "1 1 180px" }}>
              <label style={labelStyle}>Mal sahibinin inebileceği son fiyat (TL)</label>
              <input
                type="number"
                min="0"
                value={minPrice}
                onChange={(e) => setMinPrice(e.target.value)}
                style={{ width: "100%" }}
              />
            </div>
          </div>
          <label style={labelStyle}>Gizli not</label>
          <textarea
            value={privateNote}
            onChange={(e) => setPrivateNote(e.target.value)}
            rows={3}
            placeholder="Mal sahibinin beklentileri, kiracı tercihleri, pazarlık notları..."
            style={{ width: "100%", resize: "vertical" }}
          />
        </div>
      )}

      <div
        style={{ display: "flex", gap: 8, justifyContent: "space-between", alignItems: "center" }}
      >
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {onDelete && (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              style={{ color: "var(--text-danger)" }}
            >
              Sil
            </button>
          )}
          {onFindMatches && (
            <button
              type="button"
              onClick={onFindMatches}
              title="Kayıtlı son hali, müşterilerin aranan bölge/bütçe/oda taleplerine göre taranır"
            >
              <i className="ti ti-users" aria-hidden="true" /> Uyan müşteriler
            </button>
          )}
          {onShowListingText && (
            <button type="button" onClick={onShowListingText}>
              <i className="ti ti-wand" aria-hidden="true" /> İlan metni
            </button>
          )}
          {onShowCosts && (
            <button type="button" onClick={onShowCosts}>
              <i className="ti ti-calculator" aria-hidden="true" /> Masraf hesabı
            </button>
          )}
          {onShowValuation && (
            <button type="button" onClick={onShowValuation}>
              <i className="ti ti-chart-histogram" aria-hidden="true" /> Piyasa analizi
            </button>
          )}
          {onShowPackage && (
            <button type="button" onClick={onShowPackage}>
              <i className="ti ti-package-export" aria-hidden="true" /> İlan paketi
            </button>
          )}
          {onShowOwnerReport && (
            <button type="button" onClick={onShowOwnerReport}>
              <i className="ti ti-report" aria-hidden="true" /> Mal sahibi raporu
            </button>
          )}
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <button type="button" onClick={onCancel}>
            Vazgeç
          </button>
          <button
            type="submit"
            disabled={!f.title.trim() || saving}
            style={{ background: "var(--fill-accent)", color: "var(--on-accent)", border: "none" }}
          >
            {saving ? "Kaydediliyor…" : "Kaydet"}
          </button>
        </div>
      </div>
      {confirmDelete && (
        <ConfirmDialog
          message={`"${initial?.title}" portföyü çöp kutusuna taşınsın mı? Fotoğrafları ve belgeleri de birlikte taşınır, Çöp Kutusu'ndan geri yükleyebilirsiniz.`}
          confirmLabel="Çöp kutusuna taşı"
          onConfirm={async () => {
            setConfirmDelete(false);
            await onDelete();
          }}
          onClose={() => setConfirmDelete(false)}
        />
      )}
    </form>
  );
}

function comparePhotos(a, b) {
  return (
    (a.sortOrder ?? 1e9) - (b.sortOrder ?? 1e9) || new Date(a.createdAt) - new Date(b.createdAt)
  );
}

const PHOTO_MAX_SIDE = 1920;

// İlan fotoğrafları yüklenmeden önce tarayıcıda küçültülür: telefon/fotoğraf
// makinesi çıktıları 5-15 MB, Supabase ücretsiz planda depolama 1 GB. Uzun
// kenar 1920 px + WebP ile fotoğraf başına ~200-300 KB'a iner - portallar da
// zaten bu boyutun üstünü küçültüyor. WebP kodlayamayan eski tarayıcılarda
// toBlob sessizce PNG döner (daha büyük), o durumda JPEG'e düşülür.
async function compressImage(file) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, PHOTO_MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close?.();
  const toBlob = (type, quality) => new Promise((resolve) => canvas.toBlob(resolve, type, quality));
  let blob = await toBlob("image/webp", 0.82);
  let ext = "webp";
  if (!blob || blob.type !== "image/webp") {
    blob = await toBlob("image/jpeg", 0.85);
    ext = "jpg";
  }
  const baseName = file.name.replace(/\.[^.]+$/, "");
  return new File([blob], `${baseName}.${ext}`, { type: blob.type });
}

function PropertyMedia({
  propertyId,
  photos,
  attachments,
  onUploadPhotos,
  onReorderPhotos,
  onUploadDoc,
  onDownloadAttachment,
  onDeleteAttachment,
  getSignedUrls,
  notify,
}) {
  const [urls, setUrls] = useState({});
  const [uploading, setUploading] = useState(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [dragId, setDragId] = useState(null);

  const pathKey = photos.map((p) => p.storagePath).join("|");
  useEffect(() => {
    let cancelled = false;
    getSignedUrls(photos.map((p) => p.storagePath)).then((u) => {
      if (!cancelled) setUrls(u);
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathKey]);

  const handleFiles = async (e) => {
    const files = [...(e.target.files || [])];
    e.target.value = "";
    if (files.length === 0) return;
    const images = files.filter((f) => f.type.startsWith("image/"));
    if (images.length < files.length)
      notify("Sadece fotoğraf dosyaları yüklenebilir, diğerleri atlandı.");
    const compressed = [];
    for (let i = 0; i < images.length; i++) {
      setUploading(`Hazırlanıyor ${i + 1}/${images.length}`);
      try {
        compressed.push(await compressImage(images[i]));
      } catch {
        notify(
          `"${images[i].name}" okunamadı (desteklenmeyen format olabilir, JPEG olarak deneyin).`,
        );
      }
    }
    setUploading(`Yükleniyor (${compressed.length} fotoğraf)`);
    await onUploadPhotos(propertyId, compressed);
    setUploading(null);
  };

  const ordered = photos.map((p) => p.id);
  const move = (id, toIndex) => {
    const rest = ordered.filter((x) => x !== id);
    rest.splice(Math.max(0, Math.min(toIndex, rest.length)), 0, id);
    onReorderPhotos(rest);
  };

  const smallButton = { fontSize: 11, padding: "2px 6px" };

  return (
    <div style={{ marginBottom: 12 }}>
      <p style={sectionTitleStyle}>İlan fotoğrafları</p>
      {photos.length > 0 && (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(120px, 1fr))",
            gap: 8,
            marginBottom: 8,
          }}
        >
          {photos.map((p, i) => (
            <div
              key={p.id}
              draggable
              onDragStart={() => setDragId(p.id)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                if (dragId && dragId !== p.id) move(dragId, ordered.indexOf(p.id));
                setDragId(null);
              }}
              style={{
                border: i === 0 ? "2px solid var(--fill-accent)" : "0.5px solid var(--border)",
                borderRadius: 8,
                overflow: "hidden",
                background: "var(--surface-1)",
                opacity: dragId === p.id ? 0.5 : 1,
                cursor: "grab",
              }}
            >
              <div style={{ aspectRatio: "4 / 3", position: "relative" }}>
                {urls[p.storagePath] ? (
                  <img
                    src={urls[p.storagePath]}
                    alt={p.fileName}
                    draggable={false}
                    style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
                  />
                ) : null}
                {i === 0 && (
                  <span
                    style={{
                      position: "absolute",
                      left: 4,
                      top: 4,
                      background: "var(--fill-accent)",
                      color: "var(--on-accent)",
                      fontSize: 10,
                      padding: "1px 5px",
                      borderRadius: 4,
                    }}
                  >
                    Kapak
                  </span>
                )}
              </div>
              <div style={{ display: "flex", gap: 4, padding: 4, justifyContent: "space-between" }}>
                <span style={{ display: "flex", gap: 2 }}>
                  <button
                    type="button"
                    style={smallButton}
                    disabled={i === 0}
                    onClick={() => move(p.id, i - 1)}
                    aria-label="Sola taşı"
                  >
                    <i className="ti ti-chevron-left" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    style={smallButton}
                    disabled={i === photos.length - 1}
                    onClick={() => move(p.id, i + 1)}
                    aria-label="Sağa taşı"
                  >
                    <i className="ti ti-chevron-right" aria-hidden="true" />
                  </button>
                </span>
                <span style={{ display: "flex", gap: 2 }}>
                  {i !== 0 && (
                    <button type="button" style={smallButton} onClick={() => move(p.id, 0)}>
                      Kapak yap
                    </button>
                  )}
                  <button
                    type="button"
                    style={{ ...smallButton, color: "var(--text-danger)" }}
                    onClick={() => setConfirmDeleteId(p.id)}
                    aria-label="Fotoğrafı sil"
                  >
                    <i className="ti ti-trash" aria-hidden="true" />
                  </button>
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
      <label
        style={{
          background: "var(--surface-1)",
          border: "0.5px solid var(--border)",
          borderRadius: "var(--radius)",
          padding: "6px 12px",
          fontSize: 12.5,
          cursor: uploading ? "default" : "pointer",
          display: "inline-block",
        }}
      >
        {uploading || "+ Fotoğraf ekle"}
        <input
          type="file"
          accept="image/*"
          multiple
          onChange={handleFiles}
          disabled={!!uploading}
          style={{ display: "none" }}
        />
      </label>
      <p style={{ fontSize: 11, color: "var(--text-muted)", margin: "4px 0 0" }}>
        Birden fazla seçebilirsiniz. Fotoğraflar yüklenmeden önce otomatik küçültülür (uzun kenar
        1920 px). Sırayı sürükleyerek veya oklarla değiştirin, ilk fotoğraf kapaktır.
      </p>

      <p style={sectionTitleStyle}>Mülk belgeleri</p>
      <p style={{ fontSize: 12, color: "var(--text-muted)", margin: "0 0 8px" }}>
        Tapu, takyidat, iskan, imzalı yetki sözleşmesi gibi belgeler. Orijinal kalitede saklanır,
        sadece ofis içinde görünür - kişisel veri içerdiği için hiçbir yerde yayınlanmaz.
      </p>
      <AttachmentList
        entityType="property_docs"
        entityId={propertyId}
        attachments={attachments}
        onUpload={onUploadDoc}
        onDownload={onDownloadAttachment}
        onDelete={onDeleteAttachment}
      />

      {confirmDeleteId && (
        <ConfirmDialog
          title="Fotoğraf silinsin mi?"
          message="Bu fotoğraf çöp kutusuna taşınır."
          onConfirm={() => {
            onDeleteAttachment(confirmDeleteId);
            setConfirmDeleteId(null);
          }}
          onClose={() => setConfirmDeleteId(null)}
        />
      )}
    </div>
  );
}
