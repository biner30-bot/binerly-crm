// Arsa / tarla piyasa analizi yardımcıları. Daireden farkı: fiyatı bina yaşı ve
// kat değil, imar durumu, imar planındaki yeri, büyüklük ve tapu (hisse)
// belirler. Sahibinden liste sayfası bunları sütun olarak vermediği için ilan
// başlığından ve seçili "İmar Durumu" filtresinden okunur; okunamayan ilan
// "bilinmiyor" sayılır, uydurulmaz. api/ bu dosyayı Node'da da yüklediği için
// içe aktarım yok.

export const isLandType = (t) => /^(arsa|tarla)$/i.test(String(t || "").trim());

export const ZONING_OPTIONS = [
  "Konut imarlı",
  "Ticari imarlı",
  "Konut + ticari imarlı",
  "Villa imarlı",
  "Sanayi imarlı",
  "Turizm imarlı",
  "Tarla",
  "Bağ / bahçe",
  "Zeytinlik",
];

export const zoningClass = (z) => (!z ? null : /imarlı$/.test(z) ? "imarli" : "tarim");

// İmar planı ölçeği: payda küçüldükçe plan inşaata yaklaşır. 1/1000 uygulama
// planına girmiş arsa imarlıdır; bu yüzden tarım arazisinde seçenek olarak yok
// (imar durumu "imarlı" seçilir ve imarlı emsallerle karşılaştırılır).
export const PLAN_OPTIONS = [
  { value: "nazim", label: "1/5000 nazım imar planında", rank: 2 },
  { value: "cevre", label: "1/25.000 - 1/100.000 çevre düzeni planında", rank: 1 },
  { value: "yok", label: "Plan dışı (tarım alanı)", rank: 0 },
];
const PLAN_RANK = { uygulama: 3, nazim: 2, cevre: 1, yok: 0 };

export const LAND_PLAN_SHORT = {
  uygulama: "1/1000",
  nazim: "1/5000",
  cevre: "Çevre düzeni",
  yok: "Plan dışı",
};

export const LAND_FACTOR_DEFAULTS = {
  // Arsada ilan ile satış arasındaki pazarlık daireden geniş.
  landAskingDiscountPercent: 12,
  landAreaElasticity: 0.2,
  landPlanCevre: 15,
  landPlanNazim: 40,
  landPlanUygulama: 80,
  landShared: -15,
  landNoRoad: -15,
  landNoUtilities: -5,
  landSteep: -10,
};
export const LAND_FACTOR_LABELS = {
  landAskingDiscountPercent: "Arsa: ilan pazarlık payı (%)",
  landAreaElasticity: "Arsa: büyüklük etkisi (0-0,5)",
  landPlanCevre: "Tarla: çevre düzeni planında yerleşim alanı",
  landPlanNazim: "Tarla: 1/5000 nazım plan içinde",
  landPlanUygulama: "Tarla: 1/1000 uygulama planına girmiş emsal",
  landShared: "Arsa: hisseli tapu",
  landNoRoad: "Arsa: yola cephesi yok",
  landNoUtilities: "Arsa: elektrik/su yok",
  landSteep: "Arsa: dik eğimli",
};

export const LAND_DETAIL_OPTIONS = {
  land_share: ["Müstakil tapu", "Hisseli"],
  land_road: ["Var", "Yok"],
  land_utilities: ["Var", "Yok"],
  land_slope: ["Düz", "Hafif eğimli", "Dik eğimli"],
};

// Sahibinden "İmar Durumu" seçenek adları -> bizim imar durumumuz.
const SAHIBINDEN_ZONING = [
  [/^(ticari\s*\+\s*konut|konut\s*\+\s*ticari)$/i, "Konut + ticari imarlı"],
  [/^konut$/i, "Konut imarlı"],
  [/^ticari$/i, "Ticari imarlı"],
  [/^villa$/i, "Villa imarlı"],
  [/^sanayi$/i, "Sanayi imarlı"],
  [/^turizm$/i, "Turizm imarlı"],
  [/^tarla$/i, "Tarla"],
  [/^zeytinlik$/i, "Zeytinlik"],
  [/^bağ\s*(&|ve|-|\/)?\s*bahçe$/i, "Bağ / bahçe"],
];
export const zoningFromLabel = (s) =>
  SAHIBINDEN_ZONING.find(([re]) => re.test(String(s || "").trim()))?.[1] || null;

// Seçili filtrelerde tek bir İmar Durumu varsa sayfadaki bütün ilanlar o türdür.
export function zoningFromFilter(filterText) {
  const seg = String(filterText || "").split("İmar Durumu")[1];
  if (!seg) return null;
  const head = seg.split(
    /Adres|Fiyat|m²|Tapu Durumu|Kimden|Krediye|Takas|Ada No|Parsel|Kaks|Gabari/,
  )[0];
  const found = [
    ...new Set(
      head
        .split(/,|\n/)
        .map((p) => zoningFromLabel(p))
        .filter(Boolean),
    ),
  ];
  return found.length === 1 ? found[0] : null;
}

const ZONING_TITLE = [
  [/konut\s*[+-]\s*ticari|ticari\s*[+-]\s*konut/, "Konut + ticari imarlı"],
  [/ticari\s*(imar|alan)/, "Ticari imarlı"],
  [/villa\s*imar/, "Villa imarlı"],
  [/sanayi\s*(imar|alan)/, "Sanayi imarlı"],
  [/turizm\s*imar/, "Turizm imarlı"],
  [/konut\s*imar|imarl[ıi]|imar\s*parsel|ifrazl[ıi]/, "Konut imarlı"],
  [/zeytinlik|zeytin\s*bahçe/, "Zeytinlik"],
  [
    /(^|\s)bağ(\s|$)|bağ\s*[-/]?\s*bahçe|bahçe\s*vas[ıi]fl|meyve\s*bahçe|fındıkl[ıi]k|narenciye/,
    "Bağ / bahçe",
  ],
  [/tarla|imars[ıi]z|tar[ıi]m\s*arazi|arazi/, "Tarla"],
];

// "1/5000", "5000/1", "1/5.000", "5000'lik plan" - "1000'lik arsa" büyüklük
// demek olduğu için ölçek ancak kesirle ya da "plan" kelimesiyle okunur.
const scale = (n) =>
  new RegExp(
    `1\\s*/\\s*${n}(?![.,]?\\d)|(?<![\\d.,])${n}\\s*/\\s*1(?!\\d)|(?<![\\d.,])${n}\\s*['’]?\\s*l[iı]k\\s*(imar\\s*)?plan|(?<![\\d.,])${n}\\s*ölçek`,
  );
const PLAN_TITLE = [
  ["uygulama", scale("1\\.?000"), /uygulama\s*imar/],
  ["nazim", scale("5\\.?000"), /nazım\s*(imar\s*)?plan/],
  ["cevre", scale("(25|50|100)\\.?000"), /çevre\s*düzeni/],
];

export function classifyLandTitle(title, pageZoning = null, columnText = null) {
  const t = String(title || "").toLocaleLowerCase("tr");
  const zoning =
    zoningFromLabel(columnText) ||
    pageZoning ||
    ZONING_TITLE.find(([re]) => re.test(t))?.[1] ||
    null;
  const plan = PLAN_TITLE.find(([, a, b]) => a.test(t) || b.test(t))?.[0] || null;
  const shared =
    /hisseli|hisse\s|payl[ıi]\s/.test(`${t} `) && !/müstakil\s*tapu|tek\s*tapu/.test(t);
  const e = t.match(/(?:emsal|kaks)\s*[:=]?\s*%?\s*(\d+(?:[.,]\d+)?)/);
  let emsal = e ? Number(e[1].replace(",", ".")) : null;
  if (emsal != null && emsal > 4) emsal = emsal / 100;
  if (emsal != null && !(emsal > 0 && emsal <= 4)) emsal = null;
  return {
    zoning,
    plan,
    ...(shared ? { shared: true } : {}),
    ...(emsal ? { emsal } : {}),
  };
}

// İlanın plan sırası. Tarım ilanında plan yazmıyorsa plan dışı sayılır: satıcı
// planda olduğunu bilse başlığa yazar (en değerli bilgi). İmarlı ilan 1/1000'dir.
export function listingPlanRank(l) {
  if (l.plan) return PLAN_RANK[l.plan];
  const c = zoningClass(l.zoning);
  return c === "imarli" ? 3 : c === "tarim" ? 0 : null;
}
export function subjectPlanRank(subject) {
  const d = subject.details || {};
  const c = zoningClass(d.land_zoning);
  if (c === "imarli") return 3;
  // Portföy formu seçeneğin metnini saklar.
  if (c === "tarim")
    return PLAN_OPTIONS.find((o) => o.label === d.land_plan || o.value === d.land_plan)?.rank ?? 0;
  return null;
}

// Emsal mesafesi: imar türü farkı en ağır (tarla imarlı arsaya emsal olamaz),
// sonra plan sırası, büyüklük ve hisse. Büyüklükte 1 birim ≈ %65 fark - arsa
// büyüklükleri daireden çok daha geniş bir aralıkta.
export function landDistance(l, s) {
  let d = Math.abs(Math.log(l.m2 / s.m2)) / 0.5;
  const lc = zoningClass(l.zoning);
  const sc = zoningClass(s.zoning);
  d += !sc || !lc ? 1 : lc !== sc ? 4 : l.zoning === s.zoning ? 0 : 0.7;
  const lr = listingPlanRank(l);
  if (s.planRank != null) d += lr == null ? 0.5 : Math.abs(lr - s.planRank);
  if (s.shared != null) d += !!l.shared === !!s.shared ? 0 : 1;
  return d;
}

const median = (arr) => {
  const a = [...arr].sort((x, y) => x - y);
  if (!a.length) return null;
  const m = (a.length - 1) / 2;
  return (a[Math.floor(m)] + a[Math.ceil(m)]) / 2;
};

// Plan dışı tarlaya göre fiyat primi (%). Tarım arazisinde her emsal arsanın
// plan durumuna çevrilir; yoksa 1/5000 plandaki tarla emsalleri hem öne alınıp
// hem de üstüne prim eklenince fark iki kez sayılıyordu.
export const planPremium = (rank, f) =>
  ({ 3: f.landPlanUygulama, 2: f.landPlanNazim, 1: f.landPlanCevre })[rank] != null
    ? Number({ 3: f.landPlanUygulama, 2: f.landPlanNazim, 1: f.landPlanCevre }[rank]) || 0
    : 0;

export const planLabel = (rank) =>
  rank === 3
    ? "1/1000 uygulama imar planında"
    : PLAN_OPTIONS.find((o) => o.rank === rank)?.label || "";

// Arsanın emsallerden farkları. comps: { listing, weight } (landDistance ile seçilmiş).
export function landAdjustments(subject, comps, f) {
  const d = subject.details || {};
  const adj = [];
  const area = Number(subject.grossM2) || null;
  const list = comps.map((c) => c.listing);
  const compArea = median(list.map((l) => l.m2));
  if (area && compArea && f.landAreaElasticity) {
    const p = (Math.pow(area / compArea, -Number(f.landAreaElasticity)) - 1) * 100;
    const v = Math.max(-20, Math.min(20, p));
    if (Math.abs(v) >= 0.5)
      adj.push({
        label: `Büyüklük (${Math.round(area)} m², emsallerde tipik ${Math.round(compArea)} m²)`,
        percent: Math.round(v * 10) / 10,
      });
  }
  const se = Number(String(d.land_emsal || "").replace(",", "."));
  const withEmsal = list.filter((l) => l.emsal);
  if (zoningClass(d.land_zoning) === "imarli" && se > 0 && withEmsal.length >= 3) {
    const ce = median(withEmsal.map((l) => l.emsal));
    const p = Math.max(-35, Math.min(35, (Math.pow(se / ce, 0.7) - 1) * 100));
    if (Math.abs(p) >= 0.5)
      adj.push({
        label: `Emsal ${String(se).replace(".", ",")} (başlığında emsal yazan ${withEmsal.length} emsalde tipik ${String(Math.round(ce * 100) / 100).replace(".", ",")})`,
        percent: Math.round(p * 10) / 10,
      });
  }
  const sharedShare = list.filter((l) => l.shared).length / (list.length || 1);
  if (d.land_share === "Hisseli" && sharedShare < 0.5)
    adj.push({ label: "Hisseli tapu", percent: Number(f.landShared) });
  else if (d.land_share === "Müstakil tapu" && sharedShare > 0.5)
    adj.push({ label: "Müstakil tapu (emsallerin çoğu hisseli)", percent: -Number(f.landShared) });
  if (d.land_road === "Yok") adj.push({ label: "Yola cephesi yok", percent: Number(f.landNoRoad) });
  if (d.land_utilities === "Yok")
    adj.push({ label: "Elektrik/su yok", percent: Number(f.landNoUtilities) });
  if (d.land_slope === "Dik eğimli")
    adj.push({ label: "Dik eğimli arazi", percent: Number(f.landSteep) });
  if (d.corner === "Evet") adj.push({ label: "Köşe parsel", percent: Number(f.cornerPlot) || 0 });
  const view = Array.isArray(d.view) ? d.view : d.view ? String(d.view).split(/,\s*/) : [];
  if (view.includes("Deniz"))
    adj.push({ label: "Deniz manzarası", percent: Number(f.viewSea) || 0 });
  else if (view.includes("Doğa / Park"))
    adj.push({ label: "Doğa manzarası", percent: Number(f.viewNature) || 0 });
  return adj.filter((a) => Number(a.percent));
}

export const landSubjectKey = (subject) => ({
  m2: Number(subject.grossM2),
  zoning: subject.details?.land_zoning || null,
  planRank: subjectPlanRank(subject),
  shared: subject.details?.land_share ? subject.details.land_share === "Hisseli" : null,
});
