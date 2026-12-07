// Müşteriye giden PDF raporların alt bandı: solda danışman, sağda Binerly.
// Kullanıcı kararı (7 Ara): her rapor mal sahibine giderken Binerly'nin de
// reklamı olsun. Danışman kartının bulunduğu sayfada sol taraf boş kalır
// (aynı bilgi iki kez yazılmasın).

const MARK = `<svg viewBox="7.5 1 85 85" width="20" height="20" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><path d="M18 50 L38 36 L54 41 L66 51" fill="none" stroke="#185FA5" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/><path d="M82 50 L62 36 L46 41 L34 51" fill="none" stroke="#378ADD" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/><circle cx="50" cy="43" r="10" fill="#0C447C"/></svg>`;

export const BRAND_FOOT_CSS = `
.bfoot{position:absolute;left:0;right:0;bottom:0;height:15mm;padding:0 15mm;display:flex;align-items:center;justify-content:space-between;gap:12px;background:linear-gradient(90deg,#0C447C,#185FA5);color:#fff;border-radius:5mm 5mm 0 0;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.bfoot .who{font-size:10px;line-height:1.35}
.bfoot .who b{font-size:11px}
.bfoot .pg{font-size:9.5px;opacity:.8}
.bfoot .brand{display:flex;align-items:center;gap:7px;text-align:right}
.bfoot .mk{width:26px;height:26px;border-radius:50%;background:#fff;display:flex;align-items:center;justify-content:center}
.bfoot .bn{font-size:15px;font-weight:700;letter-spacing:.2px;line-height:1}
.bfoot .bu{font-size:8.5px;opacity:.8;line-height:1.2}
`;

export function brandFooter({ name, lines = [], showAgent = true, page, total }) {
  const who = showAgent
    ? `<div class="who">${name ? `<b>${name}</b><br/>` : ""}${lines.filter(Boolean).join(" · ")}</div>`
    : "<div></div>";
  return `<div class="bfoot">${who}<span class="pg">Sayfa ${page}/${total}</span><div class="brand"><div><div class="bn">Binerly</div><div class="bu">binerly.com</div></div><span class="mk">${MARK}</span></div></div>`;
}
