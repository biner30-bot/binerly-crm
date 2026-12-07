import React, { useMemo, useState } from "react";
import { ConfirmDialog, InfoTip, formatTL } from "./shared";
import {
  AGE_BANDS,
  REGION_STALE_DAYS,
  estimateValue,
  findRegion,
  istanbulToday,
  parseSearchPages,
  regionAgeDays,
} from "./priceEstimate";
import { parseListingText } from "./realEstate";

// Portföy adayları: Sahibinden'de SAHİBİNDEN (aracısız) satılan ilanlar.
// Danışman arama sayfasını kendisi yapıştırır; ofis adı olmayan ilanlar
// ayıklanır. Uzun süredir satılamayan, fiyatını düşüren ve piyasa değerinin
// üstünde fiyatlanmış ilanların sahibi bir danışmana en açık olanlardır.
// İlan sahibinin adı/telefonu sadece danışman elle girerse saklanır (kişiye
// özel tablo); liste sayfasında iletişim bilgisi yoktur.

export const PROSPECT_STATUSES = [
  { id: "yeni", label: "Yeni", tone: "#185fa5" },
  { id: "aranacak", label: "Aranacak", tone: "#b45309" },
  { id: "arandi", label: "Arandı", tone: "#6b7280" },
  { id: "gorusuldu", label: "Görüşüldü", tone: "#7c3aed" },
  { id: "yetki_alindi", label: "Yetki alındı", tone: "#15803d" },
  { id: "istemiyor", label: "İstemiyor", tone: "#9ca3af" },
  { id: "yayindan_kalkti", label: "Yayından kalktı", tone: "#9ca3af" },
];
const CLOSED = ["yetki_alindi", "istemiyor", "yayindan_kalkti"];

const box = {
  border: "0.5px solid var(--border)",
  borderRadius: 8,
  padding: 12,
  marginBottom: 12,
};
const todayIso = istanbulToday;
const daysBetween = (a, b = new Date()) =>
  a ? Math.floor((b - new Date(`${String(a).slice(0, 10)}T00:00:00`)) / 86400000) : null;
const shortTL = (n) =>
  n >= 1_000_000
    ? `${(n / 1_000_000).toLocaleString("tr-TR", { maximumFractionDigits: 2 })}M`
    : formatTL(n);

// Sahibinden'de ilan no ile arama (ilan sayfasının adresi başlıktan türetildiği
// için doğrudan kurulamıyor).
const listingSearchUrl = (no) =>
  `https://www.sahibinden.com/arama?query_text=${encodeURIComponent(no)}`;

function looksLikeSearch(raw) {
  const t = String(raw || "");
  return /aramanızda/.test(t) && /#\d{7,}/.test(t);
}

// Danışman çoğu zaman ilanı tek tek açıp arıyor - tek ilan sayfası da kabul edilir.
function looksLikeDetail(raw) {
  const t = String(raw || "");
  return /^İlan No\s*\d{7,}/m.test(t) && /^Kimden/m.test(t);
}

const TR_MONTHS = [
  "ocak",
  "şubat",
  "mart",
  "nisan",
  "mayıs",
  "haziran",
  "temmuz",
  "ağustos",
  "eylül",
  "ekim",
  "kasım",
  "aralık",
];
function trDateIso(s) {
  const m = String(s || "").match(/(\d{1,2})\s+(\S+)\s+(\d{4})/);
  if (!m) return null;
  const mi = TR_MONTHS.indexOf(m[2].toLocaleLowerCase("tr"));
  if (mi < 0) return null;
  return `${m[3]}-${String(mi + 1).padStart(2, "0")}-${m[1].padStart(2, "0")}`;
}

export function prospectFromDetail(raw) {
  const t = String(raw || "").replace(/\r/g, "");
  const line = (label) => (t.match(new RegExp(`^${label}(.*)$`, "m")) || [])[1]?.trim() || "";
  const d = parseListingText(t);
  const ageRaw = line("Bina Yaşı");
  const row = {
    listingNo: d.listingRefs.sahibinden || line("İlan No").replace(/\D/g, ""),
    title: d.title || "",
    city: d.city || "",
    district: d.district || "",
    neighborhood: d.neighborhood || "",
    propertyType: d.propertyType || "Daire",
    transactionType: d.transactionType === "kiralik" ? "kiralik" : "satilik",
    m2: d.grossM2 ?? d.netM2 ?? null,
    rooms: d.roomCount || "",
    ageBand: AGE_BANDS.find((b) => b.label === ageRaw)?.label || null,
    price: d.price ?? null,
    listingDate: trDateIso(line("İlan Tarihi")),
  };
  return {
    fromOffice: !/sahibinden/i.test(line("Kimden")),
    paste: {
      total: 1,
      complete: false,
      scope: {
        neighborhood: "",
        transactionType: row.transactionType,
        propertyType: row.propertyType,
      },
      rows: [row],
    },
  };
}

// Yapıştırılan sayfadan sahibinden ilanları - mevcut adaylarla birleştirmek için.
export function prospectsFromPaste(raw) {
  const parsed = parseSearchPages(raw);
  const pageBand = parsed.ageBand || null;
  const tx = parsed.transactionType === "kiralik" ? "kiralik" : "satilik";
  const all = parsed.listings;
  const fsbo = all.filter((l) => l.store === "");
  return {
    total: all.length,
    officeCount: all.filter((l) => l.store).length,
    // Yaş/oda/fiyat gibi ek filtreli aramada listede olmamak "kalktı" demek
    // değildir - eksiksizlik sadece filtresiz (adres + kimden) aramada aranır.
    complete:
      !pageBand &&
      !/(Bina Yaşı|Oda Sayısı|Fiyat|m² \(|Bulunduğu Kat|Kat Sayısı|Isıtma|Site İçerisinde)/.test(
        (String(raw).match(/Seçtiklerimi Gizle([\s\S]*?)Tümünü Temizle/) || [])[1] || "",
      ) &&
      !parsed.pages &&
      (!parsed.page || parsed.page.total === 1) &&
      parsed.totalCount != null &&
      parsed.totalCount <= all.length,
    scope: {
      neighborhood: parsed.neighborhood || "",
      transactionType: tx,
      propertyType: parsed.propertyType || "Daire",
    },
    rows: fsbo.map((l) => ({
      listingNo: l.id,
      title: l.title,
      city: parsed.city || "",
      district: parsed.district || "",
      neighborhood: l.neighborhood || parsed.neighborhood || "",
      propertyType: parsed.propertyType || "Daire",
      transactionType: tx,
      m2: l.m2,
      rooms: l.rooms || "",
      ageBand: l.ageBand || pageBand,
      price: l.price ?? null,
      listingDate: l.date || null,
    })),
  };
}

function prospectInsight(p, regionPrices, marketIndex, companySettings) {
  const days = daysBetween(p.listingDate);
  const hist = p.priceHistory || [];
  const firstPrice = p.firstPrice || hist[0]?.price || p.price;
  const drop = firstPrice && p.price && p.price < firstPrice ? 1 - p.price / firstPrice : 0;
  let market = null;
  if (p.transactionType === "satilik" && p.m2 && p.price) {
    const band = AGE_BANDS.find((b) => b.label === p.ageBand);
    const subject = {
      city: p.city,
      district: p.district,
      neighborhood: p.neighborhood,
      propertyType: p.propertyType,
      grossM2: p.m2,
      roomCount: p.rooms,
      buildingAge: band ? band.age : "",
      details: {},
    };
    const aliases = companySettings?.realEstateSettings?.neighborhoodAliases || [];
    const region = findRegion(regionPrices, subject, "satilik", aliases);
    if (region && regionAgeDays(region) <= REGION_STALE_DAYS) {
      const r = estimateValue({
        subject,
        saleRegion: region,
        marketIndex,
        factors: companySettings?.realEstateSettings?.avmFactors || {},
      });
      // İlan fiyatı, tahmini ilan seviyesiyle (piyasa değeri + pazarlık payı)
      // karşılaştırılır - yoksa her ilan "yüksek" görünür.
      if (!r.error) {
        const askingLevel = r.value.mid / (1 - Number(r.factors.askingDiscountPercent || 0) / 100);
        market = { diff: p.price / askingLevel - 1, mid: r.value.mid };
      }
    }
  }
  // Öncelik: uzun süredir yayında + fiyat düşürmüş + piyasanın üstünde.
  const score =
    Math.min(days ?? 0, 180) / 30 + drop * 30 + (market && market.diff > 0 ? market.diff * 20 : 0);
  return { days, drop, firstPrice, market, score };
}

// --- Arama defteri -------------------------------------------------------
// Kullanıcı kararı (7 Ara): FSBO = ilan sahiplerini aramak ve ne konuşulduğunu
// tarihiyle not etmek; sonraki arama varsayılan 1 hafta sonra. Sonuç/ret
// sınıflandırması ve yönlendirme bilinçli olarak yok.

export const DEFAULT_CALL_GAP = 7;
const NEXT_CHOICES = [
  { days: 1, label: "Yarın" },
  { days: 3, label: "3 gün" },
  { days: 7, label: "1 hafta" },
  { days: 14, label: "2 hafta" },
  { days: 30, label: "1 ay" },
];
// Önceki sürümün sonuç kayıtları - eski notlar okunabilsin diye.
const LEGACY_OUTCOMES = {
  ulasilamadi: "Açmadı",
  mesaj: "Mesaj gönderildi",
  randevu: "Randevu verdi",
  dusunecek: "Düşünecek",
  istemiyor: "İstemiyor",
  hakaret: "Aranmasın",
  yetki: "Yetki alındı",
  kendisi: "Kendisi satacak",
  komisyon: "Komisyon itirazı",
};
const contactText = (c) =>
  [LEGACY_OUTCOMES[c.outcome], c.reason, c.note].filter(Boolean).join(" - ");

export function addDaysIso(iso, n) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
const fmtDay = (iso) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("tr-TR", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
const fmtAt = (at) =>
  new Date(at).toLocaleString("tr-TR", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

// Takip günü gelmiş açık adaylar. "Aranacak" işaretli ama günü olmayan eski
// kayıtlar da bugün sayılır (önceki sürümde arama görevi açılınca bu duruma
// geçiyordu).
export function prospectDue(p, today = todayIso()) {
  if (CLOSED.includes(p.status)) return null;
  if (p.nextContact) {
    if (p.nextContact < today) return "gecikti";
    if (p.nextContact === today) return "bugun";
    return null;
  }
  return p.status === "aranacak" ? "bugun" : null;
}

// nextContact: tarih ya da null (takip yok).
export function addCallNote(p, { note, nextContact }) {
  return {
    contacts: [...(p.contacts || []), { at: new Date().toISOString(), kind: "arama", note }],
    status: ["yeni", "aranacak"].includes(p.status) ? "arandi" : p.status,
    nextContact: nextContact || null,
  };
}

const FIRST_CALL_STEPS = [
  "Kendinizi ve bölgenizi tanıtın, ilanı nerede gördüğünüzü söyleyin.",
  "Soru sorun: kaç gündür yayında, kaç kişi aradı, gezmeye gelen oldu mu?",
  "Planını öğrenin: ne zamana kadar satmak istiyor, sonrasında ne yapacak?",
  'Amaç randevu: "Evinizi görmeden size sağlıklı bir şey söyleyemem, uygun olduğunuz bir gün 15 dakika uğrayabilir miyim?"',
  "Fiyat sorulursa evi görmeden fiyat vermeyin - evi gördükten sonra bölgedeki benzerleriyle birlikte konuşun.",
  "İstemezse nedenini nazikçe sorun. Sohbette kişisel bir konu açılırsa (düğün, taşınma, tatil) not alın, sonraki aramada önce onu sorun.",
];
const OBJECTIONS = [
  [
    "Emlakçıyla çalışmak istemiyorum.",
    "Anlıyorum, çoğu ev sahibi önce kendisi denemek ister. Nedenini sorabilir miyim, daha önce kötü bir deneyiminiz mi oldu? (Cevabı not alın, ısrar etmeyin.)",
  ],
  [
    "Komisyon vermek istemiyorum.",
    "Anlıyorum. Evi bir göreyim, neler yapabileceğimi anlatayım; karar yine sizin. 15 dakikanızı almam yeterli.",
  ],
  [
    "Zaten çok arayan var.",
    "Güzel. Peki gezmeye gelenlerden ciddi alıcı çıktı mı? Ben evi önce görüp sadece kredisi veya nakdi hazır alıcıları getiriyorum.",
  ],
  [
    "Acelem yok.",
    "O zaman acele etmeden planlayalım. Evi bir göreyim, ne zaman isterseniz o zaman konuşuruz.",
  ],
  [
    "Önce fiyat söyleyin / ne eder?",
    "Evi görmeden fiyat söylemek size haksızlık olur. Uğrayıp göreyim, bölgedeki benzerleriyle birlikte net bir değer konuşalım.",
  ],
  [
    "Tanıdık bir emlakçı var.",
    "Anlıyorum. Yine de ara ara sizi arayıp süreç nasıl gidiyor diye sorabilir miyim?",
  ],
];

// Piyasa Analizi'ni ilanın bilinen bilgileriyle açmak için.
export function prospectSubject(p) {
  const band = AGE_BANDS.find((b) => b.label === p.ageBand);
  return {
    city: p.city || "",
    district: p.district || "",
    neighborhood: p.neighborhood || "",
    propertyType: p.propertyType || "Daire",
    grossM2: p.m2 ?? "",
    roomCount: p.rooms || "",
    buildingAge: band ? band.age : "",
  };
}

export function ProspectsTab({
  prospects,
  regionPrices,
  marketIndex,
  companySettings,
  onMerge,
  onUpdate,
  onDelete,
  onCreateProperty,
  onAnalyze,
  notify,
}) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [statusFilter, setStatusFilter] = useState(() =>
    prospects.some((p) => prospectDue(p)) ? "takip" : "acik",
  );
  const [query, setQuery] = useState("");
  const [confirmDel, setConfirmDel] = useState(null);
  const [showGuide, setShowGuide] = useState(false);
  const today = todayIso();

  const run = async (raw) => {
    if (!looksLikeSearch(raw) && looksLikeDetail(raw)) {
      const { fromOffice, paste } = prospectFromDetail(raw);
      if (fromOffice) {
        notify("Bu ilan bir emlak ofisine ait - FSBO listesine sadece sahibinden ilanlar eklenir.");
        return;
      }
      const exists = prospects.some((p) => p.listingNo === paste.rows[0].listingNo);
      setBusy(true);
      const summary = await onMerge(paste);
      setBusy(false);
      if (summary) {
        setText("");
        setStatusFilter("acik");
        setQuery("");
        notify(
          exists
            ? `İlan zaten listede${summary.priceChanged ? " - fiyatı değişmiş, güncellendi" : ", güncellendi"}.`
            : "İlan eklendi.",
          "success",
        );
      }
      return;
    }
    if (!looksLikeSearch(raw)) {
      notify(
        "Sayfa okunamadı - Sahibinden'de ilan sayfasında ya da arama sonuçlarında Ctrl+A, Ctrl+C yapın.",
      );
      return;
    }
    const res = prospectsFromPaste(raw);
    if (!res.rows.length) {
      notify(
        res.total
          ? `Bu sayfadaki ${res.total} ilanın hepsi emlak ofislerinden - Sahibinden'de "Kimden: Sahibinden" seçip arayın.`
          : "İlan bulunamadı - liste görünümünde Ctrl+A, Ctrl+C yapın.",
      );
      return;
    }
    setBusy(true);
    const summary = await onMerge(res);
    setBusy(false);
    if (summary) {
      setText("");
      notify(
        `${summary.added} yeni ilan, ${summary.updated} güncellendi${summary.priceChanged ? `, ${summary.priceChanged} ilanın fiyatı değişti` : ""}${summary.gone ? `, ${summary.gone} ilan yayından kalkmış` : ""}.`,
        "success",
      );
    }
  };

  const enriched = useMemo(
    () =>
      prospects.map((p) => ({
        ...p,
        insight: prospectInsight(p, regionPrices, marketIndex, companySettings),
        due: prospectDue(p, today),
      })),
    [prospects, regionPrices, marketIndex, companySettings, today],
  );
  const counts = {
    gecikti: enriched.filter((p) => p.due === "gecikti").length,
    bugun: enriched.filter((p) => p.due === "bugun").length,
    hafta: enriched.filter(
      (p) =>
        !p.due &&
        !CLOSED.includes(p.status) &&
        p.nextContact &&
        p.nextContact <= addDaysIso(today, 7),
    ).length,
    yeni: enriched.filter((p) => p.status === "yeni" && !(p.contacts || []).length).length,
  };
  const q = query.trim().toLocaleLowerCase("tr");
  const dueRank = (p) => (p.due === "gecikti" ? 0 : p.due === "bugun" ? 1 : 2);
  const list = enriched
    .filter((p) =>
      statusFilter === "takip"
        ? !!p.due
        : statusFilter === "acik"
          ? !CLOSED.includes(p.status)
          : statusFilter === "all"
            ? true
            : p.status === statusFilter,
    )
    .filter(
      (p) =>
        !q ||
        [p.title, p.neighborhood, p.district, p.listingNo, p.note, p.ownerName, p.ownerPhone]
          .filter(Boolean)
          .some((x) => String(x).toLocaleLowerCase("tr").includes(q)),
    )
    .sort(
      (a, b) =>
        dueRank(a) - dueRank(b) ||
        (a.due && b.due ? (a.nextContact || "").localeCompare(b.nextContact || "") : 0) ||
        b.insight.score - a.insight.score,
    );

  const chip = (active) => ({
    fontSize: 12.5,
    padding: "4px 10px",
    borderRadius: 14,
    ...(active
      ? { background: "var(--fill-accent)", color: "var(--on-accent)", border: "none" }
      : {}),
  });

  return (
    <div>
      <h2 style={{ fontSize: 20, margin: "0 0 4px" }}>FSBO Takip</h2>
      <p style={{ fontSize: 13, color: "var(--text-muted)", margin: "0 0 12px" }}>
        Evini Sahibinden'de aracısız satan/kiralayanlar. Arayın, ne konuştuğunuzu not edin; sonraki
        arama 1 hafta sonrasına düşer. Liste sadece size görünür.
      </p>

      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 12 }}>
        <button
          type="button"
          style={chip(statusFilter === "takip")}
          onClick={() => setStatusFilter("takip")}
        >
          <i className="ti ti-phone-call" aria-hidden="true" /> Bugün aranacak (
          {counts.gecikti + counts.bugun}){counts.gecikti > 0 && ` - ${counts.gecikti} gecikmiş`}
        </button>
        <button
          type="button"
          style={chip(statusFilter === "yeni")}
          onClick={() => setStatusFilter("yeni")}
        >
          Hiç aranmamış ({counts.yeni})
        </button>
        <button
          type="button"
          style={chip(statusFilter === "acik")}
          onClick={() => setStatusFilter("acik")}
        >
          Tüm açık adaylar
        </button>
        {counts.hafta > 0 && (
          <span style={{ fontSize: 12, color: "var(--text-muted)", alignSelf: "center" }}>
            Bu hafta {counts.hafta} takip daha var
          </span>
        )}
        <button
          type="button"
          style={{ ...chip(showGuide), marginLeft: "auto" }}
          onClick={() => setShowGuide((v) => !v)}
        >
          <i className="ti ti-message-question" aria-hidden="true" /> Konuşma rehberi
        </button>
      </div>

      {showGuide && <CallGuide />}

      <div style={box}>
        <p style={{ fontSize: 13, fontWeight: 600, margin: "0 0 6px" }}>
          Sahibinden ilanlarını ekle
          <InfoTip text="Tek ilan: Sahibinden'de ilan sayfasını açın, Ctrl+A, Ctrl+C yapıp buraya ekleyin. Toplu: mahallenizi 'Kimden: Sahibinden' filtresiyle arayın, liste görünümünde Ctrl+A, Ctrl+C yapın - aynı aramayı birkaç günde bir tekrar yapıştırırsanız fiyatı düşenler ve yayından kalkanlar kendiliğinden işaretlenir." />
        </p>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 6 }}>
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              try {
                await run(await navigator.clipboard.readText());
              } catch {
                notify("Panoya erişilemedi - kutuya Ctrl+V ile yapıştırın.");
              }
            }}
            style={{ background: "var(--fill-accent)", color: "var(--on-accent)", border: "none" }}
          >
            <i className="ti ti-clipboard-check" aria-hidden="true" /> Panodan ekle
          </button>
          <button type="button" disabled={busy || !text.trim()} onClick={() => run(text)}>
            {busy ? "Okunuyor…" : "İlanları oku"}
          </button>
        </div>
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={2}
          placeholder="ya da sayfayı buraya yapıştırın"
          style={{ width: "100%", resize: "vertical" }}
        />
      </div>

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Başlık, mahalle, ilan no, isim veya not ara"
          style={{ flex: "1 1 220px" }}
        />
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
          <option value="takip">Bugün aranacak</option>
          <option value="acik">Açık adaylar</option>
          <option value="all">Tümü</option>
          {PROSPECT_STATUSES.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label}
            </option>
          ))}
        </select>
      </div>

      {list.length === 0 ? (
        <p style={{ fontSize: 13, color: "var(--text-muted)" }}>
          {prospects.length === 0
            ? "Henüz ilan yok. Yukarıdan Sahibinden ilan sayfasını ya da arama sonuçlarını ekleyin."
            : statusFilter === "takip"
              ? "Bugün aranacak kimse yok. Hiç aranmamış ilanlara göz atabilirsiniz."
              : "Bu filtreye uyan aday yok."}
        </p>
      ) : (
        list.map((p) => (
          <ProspectRow
            key={p.id}
            p={p}
            today={today}
            onUpdate={onUpdate}
            onCreateProperty={onCreateProperty}
            onAnalyze={onAnalyze}
            notify={notify}
            onDelete={() => setConfirmDel(p)}
          />
        ))
      )}

      {confirmDel && (
        <ConfirmDialog
          title="Aday silinsin mi?"
          message={`"${confirmDel.title}" listeden kalıcı olarak silinir (arama notları ve iletişim bilgisi dahil). Aynı ilanı tekrar yapıştırırsanız yeni aday olarak gelir.`}
          onConfirm={async () => {
            const p = confirmDel;
            setConfirmDel(null);
            await onDelete(p.id);
          }}
          onClose={() => setConfirmDel(null)}
        />
      )}
    </div>
  );
}

function CallGuide() {
  return (
    <div style={{ ...box, fontSize: 13 }}>
      <p style={{ fontWeight: 600, margin: "0 0 6px" }}>İlk arama akışı</p>
      <ol style={{ margin: "0 0 10px", paddingLeft: 20, lineHeight: 1.6 }}>
        {FIRST_CALL_STEPS.map((s) => (
          <li key={s}>{s}</li>
        ))}
      </ol>
      <p style={{ fontWeight: 600, margin: "0 0 6px" }}>Sık itirazlar</p>
      {OBJECTIONS.map(([q, a]) => (
        <details key={q} style={{ marginBottom: 4 }}>
          <summary style={{ cursor: "pointer" }}>"{q}"</summary>
          <p style={{ margin: "4px 0 6px 16px", color: "var(--text-secondary)" }}>{a}</p>
        </details>
      ))}
    </div>
  );
}

const toneStyle = {
  warning: { background: "var(--bg-warning)", color: "var(--text-warning)" },
  accent: { background: "var(--bg-accent, var(--surface-1))", color: "var(--text-accent)" },
  danger: { background: "var(--bg-danger, var(--bg-warning))", color: "var(--text-danger)" },
  muted: { background: "var(--surface-1)", color: "var(--text-muted)" },
};

function ProspectRow({ p, today, onUpdate, onCreateProperty, onAnalyze, notify, onDelete }) {
  const [note, setNote] = useState(p.note || "");
  const [ownerName, setOwnerName] = useState(p.ownerName || "");
  const [ownerPhone, setOwnerPhone] = useState(p.ownerPhone || "");
  const [panel, setPanel] = useState(null);
  const [showAll, setShowAll] = useState(false);
  const { days, drop, firstPrice, market } = p.insight;
  const status = PROSPECT_STATUSES.find((s) => s.id === p.status) || PROSPECT_STATUSES[0];
  const lastSeenDays = daysBetween(p.lastSeen);
  const notes = [...(p.contacts || [])].reverse();
  const shown = showAll ? notes : notes.slice(0, 3);
  const tel = (p.ownerPhone || "").replace(/[^\d+]/g, "");
  const tags = [];
  if (p.due === "gecikti")
    tags.push({ text: `Arama gecikti (${fmtDay(p.nextContact)})`, tone: "danger" });
  else if (p.due === "bugun") tags.push({ text: "Bugün aranacak", tone: "warning" });
  else if (p.nextContact && !CLOSED.includes(p.status))
    tags.push({ text: `Sonraki arama ${fmtDay(p.nextContact)}`, tone: "muted" });
  if (days != null)
    tags.push({ text: `${days} gündür yayında`, tone: days >= 60 ? "warning" : "muted" });
  if (drop > 0.005)
    tags.push({
      text: `Fiyat düştü ${shortTL(firstPrice)} → ${shortTL(p.price)} (%${Math.round(drop * 100)})`,
      tone: "accent",
    });
  if (market) {
    const pct = Math.round(market.diff * 100);
    if (pct >= 5) tags.push({ text: `Piyasanın %${pct} üstünde`, tone: "warning" });
    else if (pct <= -5) tags.push({ text: `Piyasanın %${-pct} altında`, tone: "muted" });
    else tags.push({ text: "Piyasa fiyatında", tone: "muted" });
  }

  const saveNote = async (entry) => {
    const patch = addCallNote(p, entry);
    const ok = await onUpdate(p.id, patch);
    if (ok === false) return false;
    notify(
      patch.nextContact
        ? `Not kaydedildi - sonraki arama ${fmtDay(patch.nextContact)}.`
        : "Not kaydedildi.",
      "success",
    );
    setPanel(null);
    return true;
  };
  const saveOwner = () => {
    const patch = {};
    if (ownerName.trim() !== (p.ownerName || "")) patch.ownerName = ownerName.trim();
    if (ownerPhone.trim() !== (p.ownerPhone || "")) patch.ownerPhone = ownerPhone.trim();
    if (Object.keys(patch).length) onUpdate(p.id, patch);
  };
  const ownerInputs = (
    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
      <input
        value={ownerName}
        onChange={(e) => setOwnerName(e.target.value)}
        onBlur={saveOwner}
        placeholder="İlan sahibinin adı"
        style={{ flex: "1 1 160px", fontSize: 12.5 }}
      />
      <input
        type="tel"
        value={ownerPhone}
        onChange={(e) => setOwnerPhone(e.target.value)}
        onBlur={saveOwner}
        placeholder="Telefon"
        style={{ flex: "1 1 140px", fontSize: 12.5 }}
      />
      <InfoTip text="Sadece size görünür. Ev sahibi istemediğini söylerse ya da ilan kalkarsa bu bilgileri silin - KVKK gereği amaç bitince saklanmamalı." />
    </div>
  );

  const iconBtn = { fontSize: 12.5 };
  return (
    <div style={{ ...box, opacity: CLOSED.includes(p.status) ? 0.7 : 1 }}>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "baseline" }}>
        <span style={{ flex: "1 1 260px", fontSize: 13.5 }}>
          <b>{p.title}</b>
          <span style={{ color: "var(--text-muted)" }}>
            {" "}
            · {[p.neighborhood, p.district].filter(Boolean).join(", ")} ·{" "}
            {[p.rooms, p.m2 && `${p.m2} m²`, p.ageBand && `${p.ageBand} yaş`]
              .filter(Boolean)
              .join(" · ")}
            {p.transactionType === "kiralik" && " · kiralık"}
          </span>
          <span style={{ display: "block", fontSize: 12, color: "var(--text-muted)" }}>
            İlan no{" "}
            <a href={listingSearchUrl(p.listingNo)} target="_blank" rel="noopener noreferrer">
              {p.listingNo}
            </a>
          </span>
          {(p.ownerName || p.ownerPhone) && (
            <span style={{ display: "block", fontSize: 12.5, color: "var(--text-secondary)" }}>
              <i className="ti ti-user" aria-hidden="true" />{" "}
              {[p.ownerName, p.ownerPhone].filter(Boolean).join(" · ")}
            </span>
          )}
        </span>
        <span style={{ fontWeight: 700, fontSize: 14 }}>
          {p.price ? formatTL(p.price) : "-"}
          {p.transactionType === "kiralik" && " / ay"}
        </span>
      </div>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", margin: "6px 0" }}>
        {tags.map((t) => (
          <span
            key={t.text}
            style={{ fontSize: 11.5, padding: "2px 8px", borderRadius: 10, ...toneStyle[t.tone] }}
          >
            {t.text}
          </span>
        ))}
      </div>

      {/* Sahibinden'e sunucudan bağlanmak kullanım şartlarına aykırı - aktiflik
          danışmanın ilanı açıp bakmasıyla (ya da sayfayı yeniden yapıştırmasıyla) işaretlenir. */}
      {!CLOSED.includes(p.status) && (
        <div
          style={{
            display: "flex",
            gap: 6,
            flexWrap: "wrap",
            alignItems: "center",
            fontSize: 12,
            margin: "0 0 8px",
            color: lastSeenDays != null && lastSeenDays >= 7 ? "#b45309" : "var(--text-muted)",
          }}
        >
          <i className="ti ti-world-check" aria-hidden="true" />
          <span>
            {lastSeenDays == null
              ? "Yayında olduğu kontrol edilmedi"
              : lastSeenDays === 0
                ? "Bugün yayındaydı"
                : `Son kontrol ${fmtDay(p.lastSeen)} (${lastSeenDays} gün önce)`}
          </span>
          {lastSeenDays !== 0 && (
            <>
              <a href={listingSearchUrl(p.listingNo)} target="_blank" rel="noopener noreferrer">
                İlana bak
              </a>
              <button
                type="button"
                style={{ fontSize: 12, padding: "2px 8px" }}
                onClick={() => onUpdate(p.id, { lastSeen: today })}
              >
                Hâlâ yayında
              </button>
              <button
                type="button"
                style={{ fontSize: 12, padding: "2px 8px" }}
                onClick={() => onUpdate(p.id, { status: "yayindan_kalkti" })}
              >
                Kalkmış
              </button>
            </>
          )}
        </div>
      )}

      {notes.length > 0 && (
        <div style={{ margin: "0 0 8px", borderLeft: "3px solid var(--border)", paddingLeft: 8 }}>
          {shown.map((c) => (
            <div key={c.at} style={{ fontSize: 12.5, padding: "2px 0" }}>
              <span style={{ color: "var(--text-muted)" }}>{fmtAt(c.at)}:</span>{" "}
              {contactText(c) || <i style={{ color: "var(--text-muted)" }}>not yok</i>}
            </div>
          ))}
          {notes.length > 3 && (
            <button
              type="button"

              style={{
                fontSize: 12,
                padding: 0,
                border: "none",
                background: "none",
                color: "var(--text-accent)",
              }}
              onClick={() => setShowAll((v) => !v)}
            >
              {showAll ? "Daha az göster" : `Tüm notlar (${notes.length})`}
            </button>
          )}
        </div>
      )}

      {!p.ownerPhone && !CLOSED.includes(p.status) && (
        <div style={{ margin: "0 0 8px" }}>{ownerInputs}</div>
      )}

      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
        {tel && (
          <a
            href={`tel:${tel}`}
            style={{
              fontSize: 12.5,
              padding: "5px 12px",
              borderRadius: 6,
              background: "var(--fill-accent)",
              color: "var(--on-accent)",
              textDecoration: "none",
            }}
          >
            <i className="ti ti-phone" aria-hidden="true" /> Ara
          </a>
        )}
        <button
          type="button"
          style={{
            ...iconBtn,
            ...(tel
              ? {}
              : { background: "var(--fill-accent)", color: "var(--on-accent)", border: "none" }),
          }}
          onClick={() => setPanel(panel === "note" ? null : "note")}
        >
          <i className="ti ti-notes" aria-hidden="true" /> Not ekle
        </button>
        {p.transactionType === "satilik" && onAnalyze && (
          <button type="button" style={iconBtn} onClick={() => onAnalyze(p)}>
            <i className="ti ti-chart-histogram" aria-hidden="true" /> Piyasa analizi
          </button>
        )}
        <button
          type="button"
          style={iconBtn}
          onClick={() => setPanel(panel === "more" ? null : "more")}
        >
          {panel === "more" ? "Kapat" : "Ayrıntı"}
        </button>
        <select
          value={p.status}
          onChange={(e) => onUpdate(p.id, { status: e.target.value })}
          style={{ fontSize: 12.5, color: status.tone, fontWeight: 600, marginLeft: "auto" }}
        >
          {PROSPECT_STATUSES.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label}
            </option>
          ))}
        </select>
      </div>

      {panel === "note" && (
        <NoteForm today={today} onSave={saveNote} onCancel={() => setPanel(null)} />
      )}

      {panel === "more" && (
        <div style={{ marginTop: 8, display: "flex", flexDirection: "column", gap: 8 }}>
          {ownerInputs}
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            onBlur={() => note !== (p.note || "") && onUpdate(p.id, { note })}
            placeholder="Kalıcı not (ör. 'Eşi karar veriyor, akşam arayın')"
            style={{ fontSize: 12.5 }}
          />
          <div
            style={{
              display: "flex",
              gap: 6,
              flexWrap: "wrap",
              alignItems: "center",
              fontSize: 12.5,
            }}
          >
            <span style={{ color: "var(--text-muted)" }}>Sonraki arama:</span>
            <input
              type="date"
              value={p.nextContact || ""}
              onChange={(e) => onUpdate(p.id, { nextContact: e.target.value || null })}
              style={{ fontSize: 12.5 }}
            />
            {p.nextContact && (
              <button
                type="button"
                style={{ fontSize: 12 }}
                onClick={() => onUpdate(p.id, { nextContact: null })}
              >
                Takibi kaldır
              </button>
            )}
          </div>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
            <a
              href={listingSearchUrl(p.listingNo)}
              target="_blank"
              rel="noopener noreferrer"
              style={{ fontSize: 12.5 }}
            >
              İlanı aç ({p.listingNo})
            </a>
            {p.propertyId ? (
              <span style={{ fontSize: 12, color: "var(--text-success, #15803d)" }}>
                <i className="ti ti-check" aria-hidden="true" /> Portföyde
              </span>
            ) : (
              <button type="button" style={{ fontSize: 12 }} onClick={() => onCreateProperty(p)}>
                Portföye ekle
              </button>
            )}
            {(p.ownerName || p.ownerPhone) && (
              <button
                type="button"
                style={{ fontSize: 12 }}
                onClick={async () => {
                  if (await onUpdate(p.id, { ownerName: "", ownerPhone: "" })) {
                    setOwnerName("");
                    setOwnerPhone("");
                  }
                }}
              >
                İletişim bilgisini sil
              </button>
            )}
            <button
              type="button"
              style={{ fontSize: 12, color: "var(--text-danger)", marginLeft: "auto" }}
              onClick={onDelete}
            >
              Sil
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function NoteForm({ today, onSave, onCancel }) {
  const [note, setNote] = useState("");
  const [next, setNext] = useState(() => addDaysIso(today, DEFAULT_CALL_GAP));
  const [busy, setBusy] = useState(false);
  const pick = (active) => ({
    fontSize: 12,
    padding: "4px 10px",
    borderRadius: 14,
    ...(active
      ? { background: "var(--fill-accent)", color: "var(--on-accent)", border: "none" }
      : {}),
  });
  return (
    <div style={{ marginTop: 8, padding: 10, borderRadius: 6, background: "var(--surface-1)" }}>
      <textarea
        autoFocus
        value={note}
        onChange={(e) => setNote(e.target.value)}
        rows={3}
        placeholder="Ne konuşuldu? (ör. Açmadı / Oğlunun düğünü var, 10 gün sonra ara / Evi görmeye cumartesi gidiyorum)"
        style={{ width: "100%", fontSize: 12.5, resize: "vertical", marginBottom: 8 }}
      />
      <p style={{ fontSize: 12.5, fontWeight: 600, margin: "0 0 6px" }}>Sonraki arama</p>
      <div
        style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center", marginBottom: 8 }}
      >
        {NEXT_CHOICES.map((c) => {
          const d = addDaysIso(today, c.days);
          return (
            <button key={c.days} type="button" style={pick(next === d)} onClick={() => setNext(d)}>
              {c.label}
            </button>
          );
        })}
        <input
          type="date"
          value={next || ""}
          min={today}
          onChange={(e) => setNext(e.target.value || null)}
          aria-label="Sonraki arama tarihi"
          style={{ fontSize: 12 }}
        />
        <button type="button" style={pick(!next)} onClick={() => setNext(null)}>
          Takip yok
        </button>
      </div>
      <div style={{ display: "flex", gap: 6 }}>
        <button
          type="button"
          disabled={!note.trim() || busy}
          style={{
            background: "var(--fill-accent)",
            color: "var(--on-accent)",
            border: "none",
            fontSize: 12.5,
          }}
          onClick={async () => {
            setBusy(true);
            const ok = await onSave({ note: note.trim(), nextContact: next });
            if (ok === false) setBusy(false);
          }}
        >
          Kaydet
        </button>
        <button type="button" style={{ fontSize: 12.5 }} onClick={onCancel}>
          Vazgeç
        </button>
      </div>
    </div>
  );
}

// Yapıştırmayı mevcut adaylarla birleştirir: yeni ilanlar eklenir, fiyatı
// değişenin geçmişi tutulur; arama eksiksizse (tek sayfa, toplam = okunan)
// aynı mahallede listede olmayan açık adaylar "yayından kalktı" olur.
export function mergeProspects(existing, paste) {
  const today = todayIso();
  const byNo = new Map(existing.map((p) => [p.listingNo, p]));
  const inserts = [];
  const updates = [];
  let priceChanged = 0;
  const handled = new Set();
  for (const r of paste.rows) {
    // Aynı ilan bir yapıştırmada iki kez gelirse (vitrin + liste) unique
    // kısıtı tüm eklemeyi reddederdi.
    if (handled.has(r.listingNo)) continue;
    handled.add(r.listingNo);
    const old = byNo.get(r.listingNo);
    if (!old) {
      inserts.push({
        ...r,
        firstPrice: r.price,
        priceHistory: r.price ? [{ date: today, price: r.price }] : [],
        firstSeen: today,
        lastSeen: today,
        status: "yeni",
      });
      continue;
    }
    const patch = { lastSeen: today };
    if (r.price && old.price && r.price !== old.price) {
      priceChanged += 1;
      patch.price = r.price;
      patch.priceHistory = [...(old.priceHistory || []), { date: today, price: r.price }];
    }
    if (r.ageBand && !old.ageBand) patch.ageBand = r.ageBand;
    if (old.status === "yayindan_kalkti") patch.status = "yeni";
    updates.push({ id: old.id, patch });
  }
  let gone = 0;
  if (paste.complete && paste.scope.neighborhood) {
    const seen = new Set(paste.rows.map((r) => r.listingNo));
    const n = paste.scope.neighborhood.toLocaleLowerCase("tr");
    for (const p of existing) {
      if (
        !seen.has(p.listingNo) &&
        !CLOSED.includes(p.status) &&
        p.transactionType === paste.scope.transactionType &&
        (p.neighborhood || "").toLocaleLowerCase("tr") === n
      ) {
        gone += 1;
        updates.push({ id: p.id, patch: { status: "yayindan_kalkti" } });
      }
    }
  }
  return { inserts, updates, priceChanged, gone };
}
