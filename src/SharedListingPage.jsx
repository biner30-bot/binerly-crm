import { useEffect, useRef, useState } from "react";

// Danışmanın WhatsApp'tan gönderdiği ev linki (/ev/<token>): giriş istemez.
// Sunucu (api/_shared-listing.js) sadece dar bir alan listesi döner - karşı
// ofis, ilan no, gerçek ilan başlığı bu sayfaya hiç gelmez. Bağımsız paket:
// shared.jsx'ten import edilmiyor (route bazlı kod bölme).

const TX_LABELS = { satilik: "Satılık", kiralik: "Kiralık", devren_kiralik: "Devren kiralık" };
const ink = "#0c2540";
const muted = "#5b7088";
const accent = "#185fa5";

const formatPrice = (n) => new Intl.NumberFormat("tr-TR").format(Math.round(n || 0)) + " TL";
const toWaNumber = (phone) => {
  const digits = (phone || "").replace(/\D/g, "").replace(/^0/, "");
  return digits.startsWith("90") ? digits : `90${digits}`;
};

function Photos({ photos, title }) {
  const [i, setI] = useState(0);
  const touchX = useRef(null);
  if (!photos.length) return null;
  const go = (d) => setI((x) => (x + d + photos.length) % photos.length);
  return (
    <div
      style={{ position: "relative", background: ink, touchAction: "pan-y" }}
      onTouchStart={(e) => (touchX.current = e.touches[0].clientX)}
      onTouchEnd={(e) => {
        if (touchX.current == null) return;
        const dx = e.changedTouches[0].clientX - touchX.current;
        if (Math.abs(dx) > 40) go(dx < 0 ? 1 : -1);
        touchX.current = null;
      }}
    >
      <img
        src={photos[i]}
        alt={title}
        style={{
          width: "100%",
          height: "min(62vw, 440px)",
          objectFit: "contain",
          display: "block",
        }}
      />
      {photos.length > 1 && (
        <>
          {[
            [-1, "‹", { left: 8 }],
            [1, "›", { right: 8 }],
          ].map(([d, ch, pos]) => (
            <button
              key={d}
              type="button"
              aria-label={d < 0 ? "Önceki fotoğraf" : "Sonraki fotoğraf"}
              onClick={() => go(d)}
              style={{
                position: "absolute",
                top: "50%",
                transform: "translateY(-50%)",
                ...pos,
                width: 40,
                height: 40,
                borderRadius: 20,
                border: "none",
                background: "rgba(255,255,255,0.85)",
                fontSize: 24,
                cursor: "pointer",
              }}
            >
              {ch}
            </button>
          ))}
          <span
            style={{
              position: "absolute",
              right: 10,
              bottom: 10,
              background: "rgba(0,0,0,0.6)",
              color: "#fff",
              fontSize: 12,
              borderRadius: 6,
              padding: "2px 8px",
            }}
          >
            {i + 1} / {photos.length}
          </span>
        </>
      )}
    </div>
  );
}

export default function SharedListingPage() {
  const token = window.location.pathname.split("/")[2] || "";
  const preview = new URLSearchParams(window.location.search).get("onizleme") === "1";
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [askReason, setAskReason] = useState(false);
  const [response, setResponse] = useState(null);
  const [sendError, setSendError] = useState("");

  useEffect(() => {
    fetch(
      `/api/lead-capture?view=ev&token=${encodeURIComponent(token)}${preview ? "&onizleme=1" : ""}`,
    )
      .then((res) => res.json().then((d) => ({ ok: res.ok, d })))
      .then(({ ok, d }) => {
        if (!ok) setError(d.error || "Bu ev artık paylaşımda değil.");
        else {
          setData(d);
          setResponse(d.response);
        }
      })
      .catch(() => setError("Sayfa yüklenemedi, lütfen tekrar deneyin."))
      .finally(() => setLoading(false));
  }, [token, preview]);

  useEffect(() => {
    if (data?.title)
      document.title = `${data.title}${data.companyName ? ` - ${data.companyName}` : ""}`;
  }, [data]);

  const respond = async (kind, reason = null) => {
    if (preview) {
      setSendError("Önizlemede cevap gönderilmez - müşteriniz bu düğmeleri görecek.");
      return;
    }
    setSending(true);
    setSendError("");
    try {
      const res = await fetch("/api/lead-capture", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "ev-response", token, response: kind, reason }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error || "Gönderilemedi.");
      setResponse({ kind, reason });
      setAskReason(false);
    } catch (e) {
      setSendError(e.message || "Gönderilemedi, lütfen tekrar deneyin.");
    } finally {
      setSending(false);
    }
  };

  const card = {
    background: "#fff",
    border: "1px solid #e1e8f0",
    borderRadius: 14,
    boxShadow: "0 8px 24px rgba(12,37,64,0.06)",
    overflow: "hidden",
  };
  const button = (primary) => ({
    flex: "1 1 180px",
    padding: "12px 16px",
    borderRadius: 10,
    fontSize: 15,
    fontWeight: 700,
    cursor: sending ? "default" : "pointer",
    border: primary ? "none" : "1px solid #d5dde6",
    background: primary ? accent : "#fff",
    color: primary ? "#fff" : ink,
  });
  const agentName = data?.agent?.name || "Danışmanınız";
  const agentPhone = data?.agent?.phone || "";
  const specs = data
    ? [
        ["İşlem", TX_LABELS[data.transactionType]],
        ["Tip", data.propertyType],
        ["Oda", data.roomCount],
        [data.propertyType === "Arsa" ? "Alan" : "Brüt", data.grossM2 ? `${data.grossM2} m²` : ""],
      ].filter(([, v]) => v)
    : [];

  return (
    <div
      style={{
        minHeight: "100vh",
        background:
          "radial-gradient(130% 520px at 50% -60px, rgba(79, 148, 217, 0.2), rgba(79, 148, 217, 0) 70%)",
        backgroundRepeat: "no-repeat",
        fontFamily: "system-ui, -apple-system, sans-serif",
        padding: "1rem",
        color: ink,
      }}
    >
      <div style={{ maxWidth: 720, margin: "0 auto" }}>
        {loading ? (
          <p style={{ textAlign: "center", color: muted, marginTop: "3rem" }}>Yükleniyor…</p>
        ) : error ? (
          <div style={{ ...card, padding: 24, marginTop: "3rem", textAlign: "center" }}>
            <p style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>{error}</p>
            <p style={{ margin: "6px 0 0", fontSize: 13.5, color: muted }}>
              Danışmanınızla görüşerek güncel durumu öğrenebilirsiniz.
            </p>
          </div>
        ) : (
          <>
            {preview && (
              <p
                style={{
                  background: "#fff7e6",
                  border: "1px solid #f3d19c",
                  borderRadius: 10,
                  padding: "8px 12px",
                  fontSize: 13,
                  margin: "0 0 12px",
                }}
              >
                Önizleme: müşteriniz bu sayfayı böyle görür. Önizleme açılma sayısına eklenmez.
              </p>
            )}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 12,
                justifyContent: "center",
                padding: "1rem 0 1.25rem",
              }}
            >
              {data.logoUrl && (
                <img
                  className="brand-logo"
                  src={data.logoUrl}
                  alt=""
                  style={{ maxHeight: 44, maxWidth: 160, objectFit: "contain", borderRadius: 6 }}
                />
              )}
              {data.companyName && (
                <span style={{ fontSize: 16, fontWeight: 800 }}>{data.companyName}</span>
              )}
            </div>

            <div style={card}>
              <Photos photos={data.photos || []} title={data.title} />
              <div style={{ padding: 18 }}>
                <h1 style={{ margin: 0, fontSize: 21, fontWeight: 800 }}>{data.title}</h1>
                {data.location && (
                  <p style={{ margin: "4px 0 0", fontSize: 14, color: muted }}>{data.location}</p>
                )}
                <p style={{ margin: "10px 0 0", fontSize: 22, fontWeight: 800, color: accent }}>
                  {data.price
                    ? `${formatPrice(data.price)}${data.transactionType === "kiralik" ? " / ay" : ""}`
                    : "Fiyat için danışmanınıza sorun"}
                </p>
                {specs.length > 0 && (
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(auto-fill, minmax(140px, 1fr))",
                      gap: "6px 16px",
                      marginTop: 14,
                      fontSize: 14,
                    }}
                  >
                    {specs.map(([label, v]) => (
                      <div key={label}>
                        <span style={{ color: muted }}>{label}: </span>
                        <b>{v}</b>
                      </div>
                    ))}
                  </div>
                )}

                <div style={{ marginTop: 20 }}>
                  {response?.kind === "gormek" ? (
                    <p
                      style={{
                        margin: 0,
                        background: "#e8f5ee",
                        border: "1px solid #b7e0c6",
                        borderRadius: 10,
                        padding: "12px 14px",
                        fontSize: 14.5,
                      }}
                    >
                      <b>İletildi.</b> {agentName} sizi arayıp gösterim için gün ayarlayacak.
                    </p>
                  ) : response?.kind === "uygun_degil" ? (
                    <p
                      style={{
                        margin: 0,
                        background: "#f3f5f8",
                        borderRadius: 10,
                        padding: "12px 14px",
                        fontSize: 14.5,
                      }}
                    >
                      Teşekkürler, {agentName} bunu dikkate alarak size yeni evler bulacak.{" "}
                      <button
                        type="button"
                        onClick={() => setResponse(null)}
                        style={{
                          border: "none",
                          background: "none",
                          color: accent,
                          padding: 0,
                          cursor: "pointer",
                          fontSize: 14,
                        }}
                      >
                        Fikrimi değiştirdim
                      </button>
                    </p>
                  ) : askReason ? (
                    <div>
                      <p style={{ margin: "0 0 8px", fontSize: 14.5, fontWeight: 600 }}>
                        Neden uymadı? (danışmanınız bir sonrakini buna göre seçsin)
                      </p>
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                        {(data.reasons || []).map((r) => (
                          <button
                            key={r}
                            type="button"
                            disabled={sending}
                            onClick={() => respond("uygun_degil", r)}
                            style={{ ...button(false), flex: "0 1 auto", fontWeight: 600 }}
                          >
                            {r}
                          </button>
                        ))}
                        <button
                          type="button"
                          onClick={() => setAskReason(false)}
                          style={{
                            border: "none",
                            background: "none",
                            color: muted,
                            cursor: "pointer",
                            fontSize: 14,
                          }}
                        >
                          Vazgeç
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                      <button
                        type="button"
                        disabled={sending}
                        onClick={() => respond("gormek")}
                        style={button(true)}
                      >
                        {sending ? "Gönderiliyor…" : "Görmek istiyorum"}
                      </button>
                      <button
                        type="button"
                        disabled={sending}
                        onClick={() => setAskReason(true)}
                        style={button(false)}
                      >
                        Bana uygun değil
                      </button>
                    </div>
                  )}
                  {sendError && (
                    <p style={{ margin: "8px 0 0", fontSize: 13, color: "#b91c1c" }}>{sendError}</p>
                  )}
                </div>
              </div>
            </div>

            {(data.agent?.name || agentPhone) && (
              <div
                style={{
                  ...card,
                  padding: 16,
                  marginTop: 14,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 12,
                  flexWrap: "wrap",
                }}
              >
                <div>
                  <p style={{ margin: 0, fontSize: 12, color: muted }}>Danışmanınız</p>
                  <p style={{ margin: "2px 0 0", fontSize: 16, fontWeight: 700 }}>{agentName}</p>
                  {data.companyName && (
                    <p style={{ margin: "2px 0 0", fontSize: 13, color: muted }}>
                      {data.companyName}
                    </p>
                  )}
                </div>
                {agentPhone && (
                  <div style={{ display: "flex", gap: 8 }}>
                    <a
                      href={`tel:${agentPhone.replace(/\s/g, "")}`}
                      style={{ ...button(false), flex: "0 0 auto", textDecoration: "none" }}
                    >
                      Ara
                    </a>
                    <a
                      href={`https://wa.me/${toWaNumber(agentPhone)}?text=${encodeURIComponent(`Merhaba, "${data.title}" evi hakkında yazıyorum.`)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{
                        ...button(false),
                        flex: "0 0 auto",
                        textDecoration: "none",
                        color: "#128c4a",
                      }}
                    >
                      WhatsApp
                    </a>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
