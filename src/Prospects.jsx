import React, { useMemo, useState } from "react";
import { ConfirmDialog, InfoTip, WhatsAppIcon, formatTL, toWhatsAppNumber } from "./shared";
import { officeNameWithoutAgent } from "./realEstate";
import {
  AGE_BANDS,
  REGION_STALE_DAYS,
  estimateValue,
  findRegion,
  istanbulToday,
  parseSearchPages,
  regionAgeDays,
} from "./priceEstimate";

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

// --- FSBO takibi ---------------------------------------------------------
// Sahibinden satan ev sahibi genelde ilk aramada "hayır" der; yetki çoğunlukla
// birkaç temas sonra gelir. Bu yüzden her temasın sonucu kaydedilir ve sonraki
// temas günü sonuca göre önerilir - danışman kimi ne zaman arayacağını
// hatırlamak zorunda kalmaz.

export const CONTACT_KINDS = [
  { id: "arama", label: "Arama", icon: "ti-phone" },
  { id: "whatsapp", label: "WhatsApp", icon: "ti-brand-whatsapp" },
  { id: "yuz_yuze", label: "Yüz yüze", icon: "ti-users" },
];

// status: temastan sonra adayın en az hangi aşamada olacağı (geri düşürmez).
// Kullanıcı kararı (7 Ara): "istemiyor" kapanış değil - nedeni sorulur, aralık
// açılarak tekrar aranır, bağ kurulur; hakaret yoksa 4-5 retten sonra bırakılır.
export const CONTACT_OUTCOMES = [
  { id: "ulasilamadi", label: "Açmadı / ulaşılamadı", days: 2, status: "arandi" },
  { id: "mesaj", label: "Mesaj gönderildi", days: 3, status: "arandi" },
  { id: "randevu", label: "Randevu verdi - evi göreceğim", days: 2, status: "gorusuldu" },
  { id: "dusunecek", label: "Konuştuk, düşünecek", days: 7, status: "gorusuldu" },
  { id: "istemiyor", label: "İstemiyor", days: 10, status: "gorusuldu" },
  { id: "hakaret", label: "Hakaret etti / aranmasın", days: null, status: "istemiyor" },
  { id: "yetki", label: "Yetki alındı", days: null, status: "yetki_alindi" },
  // Eski kayıtlar için (artık seçilmez): ikisi de bir ret sayılır.
  { id: "kendisi", label: "Şimdilik kendisi satacak", legacy: true },
  { id: "komisyon", label: "Komisyon itirazı", legacy: true },
];
const REFUSAL_IDS = ["istemiyor", "kendisi", "komisyon"];
export const REFUSAL_REASONS = [
  "Kendisi satacak",
  "Komisyon vermek istemiyor",
  "Tanıdık emlakçısı var",
  "Acelesi yok",
  "Emlakçılarla kötü deneyim",
  "Fiyatı yüksek tutmak istiyor",
  "Söylemedi",
];
// Her retten sonra aralık açılır - darlamadan.
const REFUSAL_GAPS = [10, 14, 21, 30];
export const MAX_REFUSALS = 5;
const STAGE_ORDER = ["yeni", "aranacak", "arandi", "gorusuldu"];
const NEXT_CHOICES = [
  { days: 1, label: "Yarın" },
  { days: 2, label: "2 gün" },
  { days: 3, label: "3 gün" },
  { days: 7, label: "1 hafta" },
  { days: 10, label: "10 gün" },
  { days: 14, label: "2 hafta" },
  { days: 21, label: "3 hafta" },
  { days: 30, label: "1 ay" },
];

export function refusalCount(p) {
  return (p.contacts || []).filter((c) => REFUSAL_IDS.includes(c.outcome)).length;
}
export function refusalGap(n) {
  return REFUSAL_GAPS[Math.min(n, REFUSAL_GAPS.length) - 1];
}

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

// nextDays: gün sayısı; 0 = takip yok; -1 = bırak (istemiyor olarak kapat).
export function applyContact(
  p,
  { kind, outcome, note, nextDays, reason, topic },
  today = todayIso(),
) {
  const o = CONTACT_OUTCOMES.find((x) => x.id === outcome);
  const contacts = [
    ...(p.contacts || []),
    {
      at: new Date().toISOString(),
      kind,
      outcome,
      ...(note ? { note } : {}),
      ...(reason ? { reason } : {}),
      ...(topic ? { topic } : {}),
    },
  ];
  let status = p.status;
  if (
    o?.status &&
    (CLOSED.includes(o.status) || STAGE_ORDER.indexOf(o.status) > STAGE_ORDER.indexOf(p.status))
  )
    status = o.status;
  if (outcome === "istemiyor" && (nextDays === -1 || refusalCount(p) + 1 >= MAX_REFUSALS))
    status = "istemiyor";
  const closed = CLOSED.includes(status);
  return {
    contacts,
    status,
    nextContact: closed || !(nextDays > 0) ? null : addDaysIso(today, nextDays),
  };
}

function lastContact(p) {
  const c = p.contacts || [];
  return c.length ? c[c.length - 1] : null;
}
function unansweredStreak(p) {
  let n = 0;
  for (const c of [...(p.contacts || [])].reverse()) {
    if (c.outcome !== "ulasilamadi") break;
    n += 1;
  }
  return n;
}
// Son temastan sonra fiyat düşürdüyse sahibin motivasyonu artmıştır.
function droppedSinceLastContact(p) {
  const last = lastContact(p);
  if (!last) return false;
  const lastDay = last.at.slice(0, 10);
  const hist = p.priceHistory || [];
  const before = [...hist].reverse().find((h) => h.date <= lastDay);
  return hist.some((h) => h.date > lastDay && before && h.price < before.price);
}

export function nextStepFor(p) {
  if (p.status === "yetki_alindi")
    return p.propertyId
      ? null
      : {
          title: "Portföye ekleyin",
          text: "Yetki alındı - portföy kartını açın, ilan bilgileri hazır gelir.",
        };
  if (CLOSED.includes(p.status)) return null;
  const { days, drop } = p.insight || {};
  const last = lastContact(p);
  const topic = last?.topic ? `Önce sorun: "${last.topic}". ` : "";
  if (droppedSinceLastContact(p))
    return {
      title: "Bugün arayın - fiyat düştü",
      text: `${topic}Son görüşmenizden sonra fiyatını düşürdü; satma isteği artmış olabilir. Evi görmek için randevu isteyin.`,
      urgent: true,
    };
  if (!last) {
    const hook =
      drop > 0.005
        ? 'Fiyatını düşürmüş - "evi görüp bölgedeki benzerleriyle karşılaştıralım" diyerek randevu isteyin.'
        : days >= 60
          ? `${days} gündür yayında - "Bu sürede gezmeye gelen oldu mu?" diye sorun.`
          : "Yeni ilan - sahibi henüz kendi başına denemek isteyebilir, baskı yapmayın.";
    return {
      title: "İlk temas - amaç randevu",
      text: `Kendinizi tanıtın, soru sorun ve evi görmek için randevu isteyin. Fiyat sorulursa evi görmeden fiyat verilmez. ${hook} Açmazsa WhatsApp'tan tanıtım mesajı bırakın.`,
    };
  }
  const streak = unansweredStreak(p);
  if (streak >= 3)
    return {
      title: `${streak} kez ulaşılamadı`,
      text: "İki hafta ara verin, o sırada ilanı yapıştırmayla takip edin. Fiyat düşerse ya da ilan kalkarsa yeniden deneyin.",
    };
  if (REFUSAL_IDS.includes(last.outcome)) {
    const n = refusalCount(p);
    const reason = last.reason && last.reason !== "Söylemedi" ? last.reason : null;
    return {
      title: `${n}. ret sonrası - bağ kurun`,
      text: `${topic || "Önce hal hatır sorun, ev konusuna hemen girmeyin. "}Sohbet ısındıktan sonra evle ilgili süreci sorun: kaç kişi aradı, gezen oldu mu, pazarlık nasıl gidiyor? ${reason ? `Geçen sefer nedeni: "${reason}".` : "Geçen sefer nedenini söylemedi - nazikçe öğrenmeye çalışın."} Israr etmeyin, amaç evi görmek için randevu.${n >= MAX_REFUSALS - 1 ? ` Bir ret daha gelirse bırakın (${MAX_REFUSALS}. ret).` : ""}`,
    };
  }
  switch (last.outcome) {
    case "ulasilamadi":
      return {
        title: "Tekrar deneyin",
        text: `${topic}Farklı bir saatte arayın (akşam 18-20 arası genelde daha iyi). İkinci kez de açmazsa kısa bir WhatsApp mesajı bırakın.`,
      };
    case "mesaj":
      return {
        title: "Mesajın arkasından",
        text: `${topic}Okundu mu bakın; 2-3 gün içinde cevap yoksa bir kez arayın. Mesajı tekrar atmayın.`,
      };
    case "dusunecek":
      return {
        title: "Randevuya dönün",
        text: `${topic}Hal hatır sorduktan sonra tekrar randevu isteyin: "15 dakika uğrayıp evi göreyim, sonra siz karar verin."`,
      };
    case "randevu":
      return {
        title: "Evi görmeye hazırlanın",
        text: `${topic}Evi gezerken not alın ve fotoğraf çekin; tapu, aidat, iskân gibi bilgileri sorun. Fiyatı evi gördükten sonra Piyasa Analizi ile hazırlayıp konuşun. Yetki sözleşmesini yanınıza alın.`,
      };
    default:
      return topic ? { title: "Bağ kurun", text: `${topic}Sonra evle ilgili sürece geçin.` } : null;
  }
}

const FIRST_CALL_STEPS = [
  "Kendinizi ve bölgenizi tanıtın, ilanı nerede gördüğünüzü söyleyin.",
  "Soru sorun: kaç gündür yayında, kaç kişi aradı, gezmeye gelen oldu mu?",
  "Planını öğrenin: ne zamana kadar satmak istiyor, sonrasında ne yapacak?",
  'Amaç randevu: "Evinizi görmeden size sağlıklı bir şey söyleyemem, uygun olduğunuz bir gün 15 dakika uğrayabilir miyim?"',
  "Fiyat sorulursa evi görmeden fiyat vermeyin - evi gördükten sonra bölgedeki benzerleriyle birlikte konuşun.",
  "İstemezse nedenini nazikçe sorun. Sohbette kişisel bir konu açılırsa (düğün, taşınma, tatil) not alın, sonraki aramada önce onu sorun.",
];
const FOLLOWUP_RULES = [
  "Ret bir kapanış değil: her retten sonra aralığı açarak tekrar arayın (10 gün, 2 hafta, 3 hafta, 1 ay).",
  "Her aramada önce hal hatır ve geçen sefer konuştuğunuz kişisel konu, sonra evle ilgili süreç: kaç kişi aradı, gezen oldu mu, pazarlık nasıl gidiyor?",
  `Darlamayın. ${MAX_REFUSALS - 1}-${MAX_REFUSALS} retten sonra bırakın; hakaret varsa hemen bırakın ve kaydettiğiniz isim/telefonu silin.`,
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

function listingSummary(p) {
  return [p.neighborhood, p.rooms, p.m2 && `${p.m2} m²`].filter(Boolean).join(" ") || p.title;
}

export function prospectMessages(p, { agentName, agentPhone, companyName }) {
  // Cinsiyet isimden tahmin edilmez - "Bey/Hanım" yerine tam ad.
  const hi = `Merhaba${p.ownerName ? ` ${p.ownerName.trim()}` : ""},`;
  const kira = p.transactionType === "kiralik";
  const sum = listingSummary(p);
  const sign = [
    [agentName, officeNameWithoutAgent(companyName, agentName)].filter(Boolean).join(" - "),
    agentPhone,
  ]
    .filter(Boolean)
    .join("\n");
  const end = sign ? `\n\n${sign}` : "";
  const { days, drop } = p.insight || {};
  const list = [
    {
      id: "ilk",
      label: "İlk tanışma",
      text: `${hi} Sahibinden'deki ${sum} ilanınızı gördüm. ${p.neighborhood || "Bu"} bölgesinde çalışan bir gayrimenkul danışmanıyım. ${kira ? "Kiralama" : "Satış"} sürecinizde yardımcı olabilmek için evinizi görmek isterim - uygun olduğunuz bir gün 15 dakikalığına uğrayabilir miyim?${end}`,
    },
    {
      id: "ulasilamadi",
      label: "Ulaşamadım",
      text: `${hi} ${sum} ilanınız için aramıştım, ulaşamadım. Müsait olduğunuz bir saati yazarsanız ben ararım.${end}`,
    },
  ];
  if (drop > 0.005)
    list.push({
      id: "fiyat",
      label: "Fiyat düştü",
      text: `${hi} ${sum} ilanınızda fiyatı güncellediğinizi gördüm. Evinizi bir görüp bölgedeki benzer ilanlarla birlikte değerlendirmek isterim - doğru konumlanan ev, art arda indirimden daha hızlı sonuç verir. Uygun olduğunuz bir gün uğrayabilir miyim?${end}`,
    });
  if (days >= 45)
    list.push({
      id: "uzun",
      label: "Uzun süredir yayında",
      text: `${hi} ${sum} ilanınız ${days} gündür yayında. Bu sürede ev sahiplerinin en sık yaşadığı sorunlar ilgisiz aramalar, pazarlıkta zorlanma ve ilanın listede alta düşmesi oluyor. Evinizi görüp size nasıl bir ${kira ? "kiralama" : "satış"} planı yapabileceğimi anlatmak isterim, 15 dakikanızı alır.${end}`,
    });
  list.push({
    id: "rapor",
    label: "Piyasa raporu (evi gördükten sonra)",
    hint: "Raporu Piyasa Analizi'nden PDF alıp mesaja ekleyin.",
    text: `${hi} evinizi gördükten sonra konuştuğumuz gibi ${sum} için hazırladığım piyasa değeri raporunu gönderiyorum. Bölgedeki benzer ilanlar ve fiyat aralığı raporda. Sorularınız için buradayım.${end}`,
  });
  return list;
}

export function ProspectsTab({
  prospects,
  regionPrices,
  marketIndex,
  companySettings,
  agent,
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
    if (!looksLikeSearch(raw)) {
      notify("Sahibinden arama sonuç sayfası okunamadı - sayfada Ctrl+A, Ctrl+C yapın.");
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
        Evini Sahibinden'de aracısız satan/kiralayanlar. Her temasın sonucunu kaydedin, sonraki
        arama günü kendiliğinden gelir. Liste sadece size görünür.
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
          <InfoTip text="Sahibinden'de mahallenizi seçip 'Kimden: Sahibinden' filtresiyle arayın (filtresiz sayfa da olur - emlak ofisi ilanları ayıklanır), liste görünümünde Ctrl+A, Ctrl+C yapın. Aynı aramayı birkaç günde bir tekrar yapıştırın: fiyatı düşenler ve yayından kalkanlar kendiliğinden işaretlenir." />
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
            ? "Henüz ilan yok. Yukarıdan Sahibinden arama sayfasını ekleyin."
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
            agent={agent}
            companyName={companySettings?.companyName}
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
          message={`"${confirmDel.title}" listeden kalıcı olarak silinir (temas geçmişi ve iletişim bilgisi dahil). Aynı ilanı tekrar yapıştırırsanız yeni aday olarak gelir.`}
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
      <p style={{ fontWeight: 600, margin: "10px 0 6px" }}>Takip kuralları</p>
      <ul style={{ margin: 0, paddingLeft: 20, lineHeight: 1.6 }}>
        {FOLLOWUP_RULES.map((s) => (
          <li key={s}>{s}</li>
        ))}
      </ul>
    </div>
  );
}

const toneStyle = {
  warning: { background: "var(--bg-warning)", color: "var(--text-warning)" },
  accent: { background: "var(--bg-accent, var(--surface-1))", color: "var(--text-accent)" },
  danger: { background: "var(--bg-danger, var(--bg-warning))", color: "var(--text-danger)" },
  muted: { background: "var(--surface-1)", color: "var(--text-muted)" },
};

function ProspectRow({
  p,
  today,
  agent,
  companyName,
  onUpdate,
  onCreateProperty,
  onAnalyze,
  notify,
  onDelete,
}) {
  const [note, setNote] = useState(p.note || "");
  const [ownerName, setOwnerName] = useState(p.ownerName || "");
  const [ownerPhone, setOwnerPhone] = useState(p.ownerPhone || "");
  const [panel, setPanel] = useState(null);
  const { days, drop, firstPrice, market } = p.insight;
  const status = PROSPECT_STATUSES.find((s) => s.id === p.status) || PROSPECT_STATUSES[0];
  const lastSeenDays = daysBetween(p.lastSeen);
  const contacts = p.contacts || [];
  const last = contacts[contacts.length - 1];
  const step = nextStepFor(p);
  const tel = (p.ownerPhone || "").replace(/[^\d+]/g, "");
  const tags = [];
  if (p.due === "gecikti")
    tags.push({ text: `Takip gecikti (${fmtDay(p.nextContact)})`, tone: "danger" });
  else if (p.due === "bugun") tags.push({ text: "Bugün aranacak", tone: "warning" });
  else if (p.nextContact && !CLOSED.includes(p.status))
    tags.push({ text: `Sonraki temas ${fmtDay(p.nextContact)}`, tone: "muted" });
  if (days != null && days >= 60) tags.push({ text: `${days} gündür yayında`, tone: "warning" });
  else if (days != null) tags.push({ text: `${days} gündür yayında`, tone: "muted" });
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
  if (lastSeenDays != null && lastSeenDays > 14 && !CLOSED.includes(p.status))
    tags.push({ text: `${lastSeenDays} gündür yapıştırılmadı`, tone: "muted" });
  const refusals = refusalCount(p);
  if (refusals > 0 && !CLOSED.includes(p.status))
    tags.push({
      text: `${refusals}/${MAX_REFUSALS} ret`,
      tone: refusals >= MAX_REFUSALS - 1 ? "warning" : "muted",
    });

  const saveContact = async (entry) => {
    const patch = applyContact(p, entry, today);
    const ok = await onUpdate(p.id, patch);
    if (ok === false) return false;
    notify(
      patch.nextContact
        ? `Kaydedildi - sonraki temas ${fmtDay(patch.nextContact)}.`
        : patch.status === "istemiyor" && (p.ownerName || p.ownerPhone)
          ? 'Kaydedildi, aday kapandı. Kayıtlı isim/telefonu "Ayrıntı"dan silmeyi unutmayın.'
          : "Kaydedildi.",
      "success",
    );
    setPanel(null);
    return true;
  };

  const sendMessage = async (m) => {
    const num = toWhatsAppNumber(p.ownerPhone);
    window.open(
      `https://wa.me/${num || ""}?text=${encodeURIComponent(m.text)}`,
      "_blank",
      "noopener,noreferrer",
    );
    // Danışman ayrıca kaydet'e basmasın: gönderim temas sayılır. Daha yakın
    // bir takip günü zaten varsa ileri atılmaz.
    const patch = applyContact(
      p,
      { kind: "whatsapp", outcome: "mesaj", note: m.label, nextDays: 3 },
      today,
    );
    if (p.nextContact && p.nextContact > today && p.nextContact < patch.nextContact)
      patch.nextContact = p.nextContact;
    await onUpdate(p.id, patch);
  };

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
          {p.ownerName && (
            <span style={{ display: "block", fontSize: 12.5, color: "var(--text-secondary)" }}>
              <i className="ti ti-user" aria-hidden="true" /> {p.ownerName}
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

      {step && (
        <div
          style={{
            fontSize: 12.5,
            padding: "6px 10px",
            borderRadius: 6,
            borderLeft: `3px solid ${step.urgent ? "var(--text-danger)" : "var(--fill-accent)"}`,
            background: "var(--surface-1)",
            margin: "0 0 8px",
          }}
        >
          <b>Sıradaki adım: {step.title}.</b> {step.text}
        </div>
      )}
      {last && (
        <p style={{ fontSize: 12, color: "var(--text-muted)", margin: "0 0 8px" }}>
          {contacts.length}. temas · son: {fmtDay(last.at.slice(0, 10))}{" "}
          {CONTACT_KINDS.find((k) => k.id === last.kind)?.label.toLocaleLowerCase("tr")} -{" "}
          {CONTACT_OUTCOMES.find((o) => o.id === last.outcome)?.label || last.outcome}
          {last.reason ? `: ${last.reason}` : ""}
          {last.note ? ` (${last.note})` : ""}
        </p>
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
          onClick={() => setPanel(panel === "contact" ? null : "contact")}
        >
          <i className="ti ti-checklist" aria-hidden="true" /> Temas kaydet
        </button>
        <button
          type="button"
          style={iconBtn}
          onClick={() => setPanel(panel === "message" ? null : "message")}
        >
          <WhatsAppIcon size={14} /> Mesaj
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

      {panel === "contact" && (
        <ContactForm p={p} onSave={saveContact} onCancel={() => setPanel(null)} />
      )}

      {panel === "message" && (
        <div style={{ marginTop: 8, display: "flex", flexDirection: "column", gap: 6 }}>
          {!tel && (
            <p style={{ fontSize: 12, color: "var(--text-muted)", margin: 0 }}>
              Telefon kayıtlı değil - WhatsApp kişi seçerek açılır. "Ayrıntı"dan telefonu ekleyin.
            </p>
          )}
          {prospectMessages(p, {
            agentName: agent?.name,
            agentPhone: agent?.phone,
            companyName,
          }).map((m) => (
            <div
              key={m.id}
              style={{ border: "0.5px solid var(--border)", borderRadius: 6, padding: 8 }}
            >
              <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                <b style={{ fontSize: 12.5, flex: 1 }}>{m.label}</b>
                <button
                  type="button"
                  style={{ fontSize: 12 }}
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(m.text);
                      notify("Mesaj kopyalandı.", "success");
                    } catch {
                      notify("Kopyalanamadı - metni elle seçin.");
                    }
                  }}
                >
                  Kopyala
                </button>
                <button type="button" style={{ fontSize: 12 }} onClick={() => sendMessage(m)}>
                  <WhatsAppIcon size={13} /> Gönder
                </button>
              </div>
              <p
                style={{
                  fontSize: 12,
                  whiteSpace: "pre-wrap",
                  margin: "6px 0 0",
                  color: "var(--text-secondary)",
                }}
              >
                {m.text}
              </p>
              {m.hint && (
                <p style={{ fontSize: 11.5, color: "var(--text-muted)", margin: "4px 0 0" }}>
                  {m.hint}
                </p>
              )}
            </div>
          ))}
          <p style={{ fontSize: 11.5, color: "var(--text-muted)", margin: 0 }}>
            "Gönder"e basınca temas olarak kaydedilir, 3 gün sonra takip önerilir.
          </p>
        </div>
      )}

      {panel === "more" && (
        <div style={{ marginTop: 8, display: "flex", flexDirection: "column", gap: 8 }}>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
            <input
              value={ownerName}
              onChange={(e) => setOwnerName(e.target.value)}
              onBlur={() =>
                ownerName !== (p.ownerName || "") && onUpdate(p.id, { ownerName: ownerName.trim() })
              }
              placeholder="İlan sahibinin adı"
              style={{ flex: "1 1 160px", fontSize: 12.5 }}
            />
            <input
              type="tel"
              value={ownerPhone}
              onChange={(e) => setOwnerPhone(e.target.value)}
              onBlur={() =>
                ownerPhone !== (p.ownerPhone || "") &&
                onUpdate(p.id, { ownerPhone: ownerPhone.trim() })
              }
              placeholder="Telefon"
              style={{ flex: "1 1 140px", fontSize: 12.5 }}
            />
            <InfoTip text="Sadece size görünür. Ev sahibi istemediğini söylerse ya da ilan kalkarsa bu bilgileri silin - KVKK gereği amaç bitince saklanmamalı." />
          </div>
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            onBlur={() => note !== (p.note || "") && onUpdate(p.id, { note })}
            placeholder="Not (ör. 'Cumartesi ara, eşi karar veriyor')"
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
            <span style={{ color: "var(--text-muted)" }}>Sonraki temas:</span>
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
          {contacts.length > 0 && (
            <div>
              <p style={{ fontSize: 12.5, fontWeight: 600, margin: "0 0 4px" }}>Temas geçmişi</p>
              {[...contacts].reverse().map((c) => (
                <div
                  key={c.at}
                  style={{ fontSize: 12, color: "var(--text-secondary)", padding: "2px 0" }}
                >
                  {new Date(c.at).toLocaleDateString("tr-TR", { day: "numeric", month: "short" })} ·{" "}
                  {CONTACT_KINDS.find((k) => k.id === c.kind)?.label} ·{" "}
                  {CONTACT_OUTCOMES.find((o) => o.id === c.outcome)?.label || c.outcome}
                  {c.reason ? `: ${c.reason}` : ""}
                  {c.topic ? ` · sorulacak: ${c.topic}` : ""}
                  {c.note ? ` - ${c.note}` : ""}
                </div>
              ))}
            </div>
          )}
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

function ContactForm({ p, onSave, onCancel }) {
  const [kind, setKind] = useState("arama");
  const [outcome, setOutcome] = useState(null);
  const [nextDays, setNextDays] = useState(null);
  const [customDays, setCustomDays] = useState("");
  const [reason, setReason] = useState("");
  const [topic, setTopic] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const o = CONTACT_OUTCOMES.find((x) => x.id === outcome);
  const refusalNo = refusalCount(p) + 1;
  const lastRefusal = outcome === "istemiyor" && refusalNo >= MAX_REFUSALS;
  const closing = !o || o.days == null || lastRefusal || nextDays === -1;
  const pick = (active) => ({
    fontSize: 12,
    padding: "4px 10px",
    borderRadius: 14,
    ...(active
      ? { background: "var(--fill-accent)", color: "var(--on-accent)", border: "none" }
      : {}),
  });
  const label = { fontSize: 12.5, fontWeight: 600, margin: "0 0 6px" };
  const row = { display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 8 };
  return (
    <div style={{ marginTop: 8, padding: 10, borderRadius: 6, background: "var(--surface-1)" }}>
      <div style={row}>
        {CONTACT_KINDS.map((k) => (
          <button
            key={k.id}
            type="button"
            style={pick(kind === k.id)}
            onClick={() => setKind(k.id)}
          >
            <i className={`ti ${k.icon}`} aria-hidden="true" /> {k.label}
          </button>
        ))}
      </div>
      <p style={label}>Sonuç</p>
      <div style={row}>
        {CONTACT_OUTCOMES.filter((x) => !x.legacy).map((x) => (
          <button
            key={x.id}
            type="button"
            style={pick(outcome === x.id)}
            onClick={() => {
              setOutcome(x.id);
              setCustomDays("");
              setNextDays(x.id === "istemiyor" ? refusalGap(refusalNo) : x.days);
            }}
          >
            {x.label}
          </button>
        ))}
      </div>
      {outcome === "istemiyor" && (
        <>
          <p style={label}>
            Neden istemiyor? <span style={{ fontWeight: 400 }}>({refusalNo}. ret)</span>
          </p>
          <div style={row}>
            {REFUSAL_REASONS.map((r) => (
              <button key={r} type="button" style={pick(reason === r)} onClick={() => setReason(r)}>
                {r}
              </button>
            ))}
          </div>
          {lastRefusal ? (
            <p style={{ fontSize: 12, color: "var(--text-warning)", margin: "0 0 8px" }}>
              Bu {MAX_REFUSALS}. ret - aday "İstemiyor" olarak kapanır. Darlamadan bırakıyoruz.
            </p>
          ) : (
            <p style={{ fontSize: 12, color: "var(--text-muted)", margin: "0 0 8px" }}>
              Ret kapanış değil: aralığı açarak tekrar aranır, {MAX_REFUSALS}. retten sonra
              bırakılır.
            </p>
          )}
        </>
      )}
      {!closing || (outcome === "istemiyor" && nextDays === -1) ? (
        <>
          <p style={label}>{outcome === "randevu" ? "Randevu ne zaman?" : "Tekrar ne zaman?"}</p>
          <div style={{ ...row, alignItems: "center" }}>
            {NEXT_CHOICES.map((c) => (
              <button
                key={c.days}
                type="button"
                style={pick(nextDays === c.days && !customDays)}
                onClick={() => {
                  setCustomDays("");
                  setNextDays(c.days);
                }}
              >
                {c.label}
              </button>
            ))}
            <input
              type="number"
              min="1"
              max="365"
              value={customDays}
              onChange={(e) => {
                setCustomDays(e.target.value);
                const n = Math.round(Number(e.target.value));
                if (n > 0) setNextDays(n);
              }}
              placeholder="gün"
              aria-label="Kaç gün sonra"
              style={{ width: 64, fontSize: 12 }}
            />
            {outcome === "istemiyor" ? (
              refusalNo >= MAX_REFUSALS - 1 && (
                <button type="button" style={pick(nextDays === -1)} onClick={() => setNextDays(-1)}>
                  Bırak
                </button>
              )
            ) : (
              <button type="button" style={pick(nextDays === 0)} onClick={() => setNextDays(0)}>
                Takip yok
              </button>
            )}
          </div>
          {nextDays !== -1 && (
            <input
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="Sonraki aramada sor (ör. oğlunun düğünü nasıl geçti)"
              style={{ width: "100%", fontSize: 12.5, marginBottom: 8 }}
            />
          )}
        </>
      ) : null}
      <input
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder="Kısa not (isteğe bağlı)"
        style={{ width: "100%", fontSize: 12.5, marginBottom: 8 }}
      />
      <div style={{ display: "flex", gap: 6 }}>
        <button
          type="button"
          disabled={!outcome || busy}
          style={{
            background: "var(--fill-accent)",
            color: "var(--on-accent)",
            border: "none",
            fontSize: 12.5,
          }}
          onClick={async () => {
            setBusy(true);
            const ok = await onSave({
              kind,
              outcome,
              note: note.trim(),
              nextDays,
              reason: outcome === "istemiyor" ? reason : "",
              topic: closing ? "" : topic.trim(),
            });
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
