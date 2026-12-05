// Dışarıda bulunan evin giriş istemeyen paylaşım sayfası (/ev/<share_token>,
// src/SharedListingPage.jsx). api/lead-capture.js'e bağlı - Vercel Hobby'nin
// 12 fonksiyon sınırı dolu. Karşı taraf bilgisi (ofis, danışman, telefon, ilan
// no, bağlantı, not) ve gerçek ilan başlığı ASLA dışarı çıkmaz: sayfaya sadece
// buradaki dar alan listesi gider.
import { buyerListingPublicTitle, officeNameWithoutAgent } from "../src/realEstate.js";
import { istanbulToday } from "../src/priceEstimate.js";

const TOKEN_RE = /^[a-f0-9]{20}$/;
const MAX_PHOTOS = 15;
const RESPONSE_RATE_LIMIT_PER_HOUR = 8;
export const NOT_SUITABLE_REASONS = ["Fiyat yüksek", "Konum uymadı", "Büyüklük / oda uymadı", "Başka bir sebep"];

const LISTING_COLUMNS =
  "id, user_id, created_by, customer_id, status, share_status, deleted_at, transaction_type, property_type, price, city, district, neighborhood, room_count, gross_m2, office_property_id, link_open_count, link_first_opened_at, customer_response, customer_response_reason, customer_response_at";

const rowToPublic = (b) => ({
  transactionType: b.transaction_type || "satilik",
  propertyType: b.property_type || "",
  roomCount: b.room_count || "",
  neighborhood: b.neighborhood || "",
});

async function loadListing(supabaseAdmin, token) {
  if (!TOKEN_RE.test(token || "")) return null;
  const { data, error } = await supabaseAdmin
    .from("buyer_listings")
    .select(LISTING_COLUMNS)
    .eq("share_token", token)
    .maybeSingle();
  if (error) console.error("shared-listing query:", error.message);
  // Elenen, silinen ya da karşı tarafın paylaşıma açmadığı ev gösterilmez.
  if (!data || data.deleted_at || data.share_status !== "acik" || data.status === "elendi") return null;
  // delete_customer_cascade dış evleri de siliyor (5 Ara 2026'dan beri); bu
  // kontrol ondan önce silinmiş müşteriler ve RPC dışı silme için yedek.
  const { data: customer } = await supabaseAdmin
    .from("customers")
    .select("id")
    .eq("id", data.customer_id)
    .is("deleted_at", null)
    .maybeSingle();
  return customer ? data : null;
}

async function signedPhotos(supabaseAdmin, entityType, entityId) {
  const { data: rows } = await supabaseAdmin
    .from("attachments")
    .select("storage_path, sort_order, created_at")
    .eq("entity_type", entityType)
    .eq("entity_id", entityId)
    .is("deleted_at", null);
  const list = (rows || [])
    .sort((a, b) => (a.sort_order ?? 1e9) - (b.sort_order ?? 1e9) || new Date(a.created_at) - new Date(b.created_at))
    .slice(0, MAX_PHOTOS);
  if (!list.length) return [];
  const paths = list.map((r) => r.storage_path);
  const { data: signed } = await supabaseAdmin.storage.from("attachments").createSignedUrls(paths, 3600);
  return (signed || []).map((s) => s?.signedUrl).filter(Boolean);
}

async function buildPayload(supabaseAdmin, b) {
  const [{ data: settings }, agentRes] = await Promise.all([
    supabaseAdmin.from("company_settings").select("company_name, logo_url, phone, sector").eq("user_id", b.user_id).maybeSingle(),
    supabaseAdmin.auth.admin.getUserById(b.created_by || b.user_id).catch(() => ({ data: null })),
  ]);
  if (!settings || settings.sector !== "emlak") return null;
  const meta = agentRes?.data?.user?.user_metadata || {};
  const agentName = String(meta.full_name || "").trim();
  let photos = await signedPhotos(supabaseAdmin, "buyer_listing_photos", b.id);
  // Ofis arkadaşının portföyünden eklenen evde danışman fotoğraf yüklemediyse
  // portföyün kendi fotoğrafları kullanılır (aynı ofis, ilan zaten bizde).
  if (!photos.length && b.office_property_id) photos = await signedPhotos(supabaseAdmin, "property_photos", b.office_property_id);
  const pub = rowToPublic(b);
  return {
    title: buyerListingPublicTitle(pub),
    location: [b.neighborhood, b.district, b.city].filter(Boolean).join(", "),
    transactionType: pub.transactionType,
    propertyType: pub.propertyType,
    roomCount: pub.roomCount,
    grossM2: b.gross_m2 != null ? Number(b.gross_m2) : null,
    price: b.price != null ? Number(b.price) : null,
    photos,
    companyName: officeNameWithoutAgent(settings.company_name, agentName) || settings.company_name || "",
    logoUrl: settings.logo_url || null,
    agent: { name: agentName, phone: String(meta.contact_phone || "").trim() || settings.phone || "" },
    response: b.customer_response
      ? { kind: b.customer_response, reason: b.customer_response_reason || "", at: b.customer_response_at }
      : null,
    reasons: NOT_SUITABLE_REASONS,
  };
}

function renderHtml(baseHtml, payload, pageUrl, escapeHtml) {
  const title = escapeHtml(`${payload.title}${payload.location ? ` - ${payload.location}` : ""}`);
  const desc = escapeHtml(
    [
      payload.price ? `${payload.price.toLocaleString("tr-TR")} TL${payload.transactionType === "kiralik" ? " / ay" : ""}` : null,
      payload.grossM2 ? `${payload.grossM2} m²` : null,
      payload.companyName,
    ]
      .filter(Boolean)
      .join(" · "),
  );
  const image = escapeHtml(payload.photos[0] || payload.logoUrl || "https://binerly.com/og-image.png");
  const u = escapeHtml(pageUrl);
  return baseHtml
    .replace(/<title>.*?<\/title>/s, `<title>${title}</title><meta name="robots" content="noindex, nofollow" />`)
    .replace(/<meta name="description" content="[^"]*"\s*\/>/, `<meta name="description" content="${desc}" />`)
    .replace(/<link rel="canonical" href="[^"]*"\s*\/>/, `<link rel="canonical" href="${u}" />`)
    .replace(/<meta property="og:url" content="[^"]*"\s*\/>/, `<meta property="og:url" content="${u}" />`)
    .replace(/<meta property="og:title" content="[^"]*"\s*\/>/, `<meta property="og:title" content="${title}" />`)
    .replace(/<meta property="og:description" content="[^"]*"\s*\/>/, `<meta property="og:description" content="${desc}" />`)
    .replace(/<meta property="og:image" content="[^"]*"\s*\/>/, `<meta property="og:image" content="${image}" />`)
    .replace(/<meta name="twitter:title" content="[^"]*"\s*\/>/, `<meta name="twitter:title" content="${title}" />`)
    .replace(/<meta name="twitter:description" content="[^"]*"\s*\/>/, `<meta name="twitter:description" content="${desc}" />`)
    .replace(/<meta name="twitter:image" content="[^"]*"\s*\/>/, `<meta name="twitter:image" content="${image}" />`)
    .replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/, "");
}

export async function handleSharedListing(req, res, { supabaseAdmin, url, fetchIndexHtml, escapeHtml, getClientIp }) {
  if (req.method === "GET") {
    const token = url.searchParams.get("token") || "";
    const wantsHtml = url.searchParams.get("render") === "html";
    const b = await loadListing(supabaseAdmin, token);
    const payload = b ? await buildPayload(supabaseAdmin, b) : null;
    if (wantsHtml) {
      // Önizleme botu (WhatsApp) JS çalıştırmaz: açılma sayılmaz, sadece kart.
      const base = await fetchIndexHtml(req);
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      if (!payload) return res.status(404).send(base);
      return res.status(200).send(renderHtml(base, payload, `https://binerly.com/ev/${token}`, escapeHtml));
    }
    if (!payload) return res.status(404).json({ error: "Bu ev artık paylaşımda değil." });
    // Danışmanın kendi önizlemesi (?onizleme=1) müşterinin açtığı sayılmaz.
    if (url.searchParams.get("onizleme") !== "1") {
      const now = new Date().toISOString();
      const { error } = await supabaseAdmin
        .from("buyer_listings")
        .update({
          link_open_count: (b.link_open_count || 0) + 1,
          link_last_opened_at: now,
          ...(b.link_first_opened_at ? {} : { link_first_opened_at: now }),
        })
        .eq("id", b.id);
      if (error) console.error("shared-listing open count:", error.message);
    }
    return res.status(200).json(payload);
  }

  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });
  const body = req.body || {};
  if (String(body.website || "").trim()) return res.status(200).json({ ok: true });
  const ip = getClientIp(req);
  const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const { count } = await supabaseAdmin
    .from("lead_capture_rate_limit")
    .select("id", { count: "exact", head: true })
    .eq("ip", ip)
    .gte("created_at", since);
  if ((count || 0) >= RESPONSE_RATE_LIMIT_PER_HOUR) {
    return res.status(429).json({ error: "Çok fazla deneme yapıldı, lütfen bir süre sonra tekrar deneyin." });
  }
  await supabaseAdmin.from("lead_capture_rate_limit").insert({ ip });

  const kind = body.response;
  if (!["gormek", "uygun_degil"].includes(kind)) return res.status(400).json({ error: "Geçersiz cevap." });
  const reason = kind === "uygun_degil" && NOT_SUITABLE_REASONS.includes(body.reason) ? body.reason : null;
  const b = await loadListing(supabaseAdmin, body.token);
  if (!b) return res.status(404).json({ error: "Bu ev artık paylaşımda değil." });

  const now = new Date().toISOString();
  const { error } = await supabaseAdmin
    .from("buyer_listings")
    .update({
      customer_response: kind,
      customer_response_reason: reason,
      customer_response_at: now,
      // Müşteri görmek istediyse "Beğendi"ye geçer; gösterilmiş/işlemdeki ev geri gitmez.
      ...(kind === "gormek" && ["bulundu", "gonderildi"].includes(b.status) ? { status: "begendi" } : {}),
      updated_at: now,
    })
    .eq("id", b.id);
  if (error) return res.status(500).json({ error: "Kaydedilemedi, lütfen tekrar deneyin." });

  // Görevin push bildirimi tasks webhook'undan (api/send-push.js) gider. Aynı
  // cevap tekrar basılırsa ikinci görev açılmaz.
  if (kind === "gormek" && b.customer_response !== "gormek") {
    const { data: customer } = await supabaseAdmin.from("customers").select("name").eq("id", b.customer_id).maybeSingle();
    const who = String(customer?.name || "Müşteriniz").trim();
    const { error: taskError } = await supabaseAdmin.from("tasks").insert({
      user_id: b.user_id,
      assigned_to: b.created_by || b.user_id,
      customer_id: b.customer_id,
      title: `${who} evi görmek istiyor: ${buyerListingPublicTitle(rowToPublic(b), { withPlace: true })}`,
      type: "arama",
      description: "Paylaşım linkinden \"Görmek istiyorum\" dedi. Arayıp gösterim için gün ayarlayın.",
      due_date: istanbulToday(),
    });
    if (taskError) console.error("shared-listing task:", taskError.message);
  }
  return res.status(200).json({ ok: true });
}
