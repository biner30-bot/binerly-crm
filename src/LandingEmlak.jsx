// Landing'de emlak bölümü. Örnek kart sadece görsel - içindeki rakamlar
// gerçek bir ilana ait değil, "Örnek" etiketiyle gösterilir.
const ROSE = "var(--emlak-accent)";

const FEATURES = [
  {
    icon: "ti-chart-dots-3",
    title: "Piyasa analizi ve mal sahibi raporu",
    desc: "Sahibinden'deki ilanları yapıştırın; dairenin yaşına yakın emsallerden hızlı satış, piyasa değeri ve üst fiyat aralığı çıkar. Mal sahibine markalı PDF rapor verin.",
  },
  {
    icon: "ti-phone-call",
    title: "Bugün aranacaklar",
    desc: "Sabah Pano'da kimi neden arayacağınız hazır: iletilecek teklif, haftalık raporu gelen mal sahibi, uzun süredir sessiz alıcı.",
  },
  {
    icon: "ti-file-dollar",
    title: "Teklif arşivi",
    desc: "Telefonla gelen teklif, karşı teklif ve anlaşılan fiyat portföyün altında sırayla durur. Tutarları sadece siz ve ofisiniz görür.",
  },
  {
    icon: "ti-key",
    title: "Gösterim kaydı",
    desc: "Hangi alıcı hangi evi ne zaman gezdi, ne dedi. Gösterim belgesini müşteriye linkle onaylatın.",
  },
  {
    icon: "ti-users-group",
    title: "Alıcı talebi eşleşmesi",
    desc: "Alıcının bütçesi, bölgesi ve olmazsa olmazları kayıtlı; yeni portföy girince uyan alıcılar çıkar, WhatsApp'tan tek tıkla gönderin.",
  },
  {
    icon: "ti-building-store",
    title: "Vitrin ve müşteri portalı",
    desc: "Portföyleriniz kendi vitrin sayfanızda. Alıcı portalda kendisine uygun evleri, mal sahibi kendi mülkünün durumunu görür.",
  },
];

const TAGS = [
  "Sahibinden'den yapıştır",
  "Yetki süresi hatırlatma",
  "Ofis içi portföy paylaşımı",
  "Satış masrafı ve vergi hesabı",
  "Bilgi Bankası rehberleri",
];

function SampleCard() {
  const tiles = [
    ["Hızlı satış", "4,15 mn"],
    ["Piyasa değeri", "4,40 mn"],
    ["Üst fiyat", "4,70 mn"],
  ];
  const calls = [
    ["ti-file-dollar", "Mal sahibi", "Yeni teklifi iletin"],
    ["ti-report", "Mal sahibi", "Haftalık raporu gönderin"],
    ["ti-user-search", "Alıcı", "14 gündür aranmadı"],
  ];
  return (
    <div className="landing-emlak-card" aria-hidden="true">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <span style={{ fontSize: 12, fontWeight: 700, color: "var(--text-secondary)" }}>
          <i className="ti ti-chart-dots-3" style={{ color: ROSE }} /> Piyasa değeri raporu
        </span>
        <span className="landing-emlak-sample">Örnek</span>
      </div>
      <div
        style={{
          fontSize: 13.5,
          fontWeight: 700,
          color: "var(--text-primary)",
          margin: "8px 0 12px",
        }}
      >
        3+1 · 125 m² · 8 yaşında
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8 }}>
        {tiles.map(([label, v], i) => (
          <div key={label} className={`landing-emlak-tile${i === 1 ? " is-mid" : ""}`}>
            <div style={{ fontSize: 10.5, fontWeight: 600, opacity: 0.8 }}>{label}</div>
            <div style={{ fontSize: 16, fontWeight: 800, marginTop: 2 }}>{v}</div>
          </div>
        ))}
      </div>
      <div className="landing-emlak-range">
        <span style={{ left: "52%" }} />
      </div>
      <div style={{ fontSize: 11.5, color: "var(--text-success)", fontWeight: 600 }}>
        <i className="ti ti-circle-check" /> Yaşa yakın 18 emsal ilandan hesaplandı
      </div>

      <div style={{ borderTop: "1px dashed var(--border)", margin: "14px 0 10px" }} />
      <div
        style={{ fontSize: 12, fontWeight: 700, color: "var(--text-secondary)", marginBottom: 8 }}
      >
        <i className="ti ti-phone" style={{ color: ROSE }} /> Bugün aranacaklar
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        {calls.map(([icon, who, why]) => (
          <div key={why} className="landing-emlak-call">
            <i className={`ti ${icon}`} style={{ color: ROSE, fontSize: 15 }} />
            <span style={{ fontWeight: 700 }}>{who}</span>
            <span style={{ color: "var(--text-secondary)" }}>{why}</span>
            <span className="landing-emlak-callbtn">Ara</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function LandingEmlak({ Reveal, onRegister }) {
  return (
    <div id="emlak" className="landing-emlak" style={{ scrollMarginTop: 64 }}>
      <div style={{ maxWidth: 1100, margin: "0 auto", padding: "4rem 2rem" }}>
        <Reveal className="landing-emlak-grid">
          <div>
            <span className="landing-emlak-eyebrow">
              <i className="ti ti-home" /> Emlak danışmanları için
            </span>
            <h2
              style={{
                fontSize: "clamp(1.6rem, 3vw, 2.1rem)",
                fontWeight: 800,
                color: "var(--text-primary)",
                margin: "14px 0 12px",
                lineHeight: 1.25,
              }}
            >
              Portföy, alıcı ve mal sahibi
              <br />
              <span style={{ color: ROSE }}>tek ekranda, telefon elinizdeyken</span>
            </h2>
            <p
              style={{
                fontSize: 15.5,
                color: "var(--text-secondary)",
                lineHeight: 1.75,
                margin: "0 0 1.5rem",
                maxWidth: 520,
              }}
            >
              Form doldurmakla vakit kaybetmeyin: ilanı yapıştırın, aramayı kaydedin, raporu
              WhatsApp'tan gönderin. Binerly emlakta sahada çalışan danışmanın hızına göre kuruldu.
            </p>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: "1.75rem" }}>
              {TAGS.map((t) => (
                <span key={t} className="landing-emlak-tag">
                  {t}
                </span>
              ))}
            </div>
            <button type="button" onClick={onRegister} className="landing-emlak-cta">
              Emlak hesabı açın, ücretsiz <i className="ti ti-arrow-right" />
            </button>
          </div>
          <SampleCard />
        </Reveal>

        <Reveal className="landing-emlak-features">
          {FEATURES.map((f, i) => (
            <div key={f.title} className="landing-emlak-feature">
              <div className="landing-emlak-num">{String(i + 1).padStart(2, "0")}</div>
              <i
                className={`ti ${f.icon}`}
                style={{ fontSize: 22, color: ROSE }}
                aria-hidden="true"
              />
              <h3
                style={{
                  fontSize: 15,
                  fontWeight: 700,
                  color: "var(--text-primary)",
                  margin: "10px 0 6px",
                }}
              >
                {f.title}
              </h3>
              <p
                style={{
                  fontSize: 13.5,
                  color: "var(--text-secondary)",
                  margin: 0,
                  lineHeight: 1.65,
                }}
              >
                {f.desc}
              </p>
            </div>
          ))}
        </Reveal>
      </div>
    </div>
  );
}
