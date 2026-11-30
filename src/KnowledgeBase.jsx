import React, { useState } from "react";
import { ConfirmDialog, IconButton, Modal, WhatsAppIcon } from "./shared";
import { KbArticleForm } from "./Support";
import { EMLAK_GUIDES, GUIDE_CATEGORIES, GUIDES_UPDATED } from "./emlakGuides";

// Emlakta Destek sekmesi (talep/SLA) gizli olduğu için Bilgi Bankası kendi
// sekmesinde: hazır rehberler (kodda) + ofisin kendi notları (kb_articles).
const NOTES = "notlar";
const norm = (s) => String(s || "").toLocaleLowerCase("tr");

const chip = (active) => ({
  fontSize: 12.5,
  padding: "5px 12px",
  borderRadius: 999,
  ...(active
    ? { background: "var(--fill-accent)", color: "var(--on-accent)", border: "none" }
    : { background: "var(--surface-1)", border: "0.5px solid var(--border)" }),
});

function GuideItem({ title, body, meta, open, onToggle, actions }) {
  return (
    <div
      style={{
        background: "var(--surface-1)",
        border: "0.5px solid var(--border)",
        borderRadius: "var(--radius)",
      }}
    >
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        style={{
          width: "100%",
          textAlign: "left",
          background: "none",
          border: "none",
          padding: "0.75rem 1rem",
          display: "flex",
          alignItems: "center",
          gap: 10,
          cursor: "pointer",
          color: "var(--text-primary)",
        }}
      >
        <span style={{ flex: 1 }}>
          <span style={{ display: "block", fontWeight: 500, fontSize: 14 }}>{title}</span>
          {meta && (
            <span style={{ display: "block", fontSize: 12, color: "var(--text-muted)" }}>
              {meta}
            </span>
          )}
        </span>
        <i className={`ti ti-chevron-${open ? "up" : "down"}`} aria-hidden="true" />
      </button>
      {open && (
        <div style={{ padding: "0 1rem 0.9rem" }}>
          <div style={{ fontSize: 13.5, lineHeight: 1.6, whiteSpace: "pre-line" }}>{body}</div>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 10 }}>{actions}</div>
        </div>
      )}
    </div>
  );
}

export function KnowledgeBase({ kbArticles = [], onSaveKbArticle, onDeleteKbArticle, notify }) {
  const [category, setCategory] = useState("all");
  const [query, setQuery] = useState("");
  const [openId, setOpenId] = useState(null);
  const [editing, setEditing] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(null);

  const q = norm(query.trim());
  const matches = (title, body) => !q || norm(title).includes(q) || norm(body).includes(q);
  const guides = EMLAK_GUIDES.filter(
    (g) => (category === "all" || category === g.category) && matches(g.title, g.body),
  );
  const notes = kbArticles
    .filter((a) => (category === "all" || category === NOTES) && matches(a.title, a.content))
    .sort((a, b) => a.title.localeCompare(b.title, "tr"));
  const catLabel = (id) => GUIDE_CATEGORIES.find((c) => c.id === id)?.label || "";
  const forCustomer = (id) => GUIDE_CATEGORIES.find((c) => c.id === id)?.audience === "musteri";

  const copy = async (text) => {
    try {
      await navigator.clipboard.writeText(text);
      notify?.("Kopyalandı.", "success");
    } catch {
      notify?.("Kopyalanamadı - metni seçip kopyalayın.");
    }
  };
  const shareText = (title, body) => `${title}\n\n${body}`;
  const actionBtn = { fontSize: 12.5 };

  const sendActions = (title, body) => (
    <>
      <button type="button" style={actionBtn} onClick={() => copy(shareText(title, body))}>
        <i className="ti ti-copy" aria-hidden="true" /> Kopyala
      </button>
      <a
        href={`https://wa.me/?text=${encodeURIComponent(shareText(title, body))}`}
        target="_blank"
        rel="noopener noreferrer"
        style={{
          ...actionBtn,
          display: "inline-flex",
          alignItems: "center",
          gap: 6,
          padding: "5px 12px",
          borderRadius: "var(--radius)",
          background: "#25d366",
          color: "#fff",
          textDecoration: "none",
        }}
      >
        <WhatsAppIcon /> WhatsApp'tan gönder
      </a>
    </>
  );

  return (
    <div>
      <p
        style={{ fontSize: 12.5, color: "var(--text-muted)", margin: "0 0 12px", lineHeight: 1.5 }}
      >
        Müşterinin sık sorduğu sorulara hazır cevaplar ve saha notları. Alıcı, satıcı ve kiralama
        rehberlerini kopyalayıp müşterinize gönderebilirsiniz. Mevzuat bilgileri genel
        bilgilendirmedir ({GUIDES_UPDATED} itibarıyla); tutar ve oranları işlem öncesi güncel
        mevzuattan kontrol edin.
      </p>

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Ara (ör. depozito, harç, kapora)..."
          style={{ flex: "1 1 220px" }}
        />
        <button
          type="button"
          onClick={() => setEditing({})}
          style={{ background: "var(--fill-accent)", color: "var(--on-accent)", border: "none" }}
        >
          + Not ekle
        </button>
      </div>

      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 14 }}>
        <button type="button" style={chip(category === "all")} onClick={() => setCategory("all")}>
          Tümü
        </button>
        {GUIDE_CATEGORIES.map((c) => (
          <button
            key={c.id}
            type="button"
            style={chip(category === c.id)}
            onClick={() => setCategory(c.id)}
          >
            {c.label}
          </button>
        ))}
        <button type="button" style={chip(category === NOTES)} onClick={() => setCategory(NOTES)}>
          Ofis notları ({kbArticles.length})
        </button>
      </div>

      {notes.length > 0 && (
        <div style={{ marginBottom: 16 }}>
          <p style={{ fontSize: 13, fontWeight: 600, margin: "0 0 6px" }}>Ofis notları</p>
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {notes.map((a) => (
              <GuideItem
                key={a.id}
                title={a.title}
                body={a.content}
                meta={a.category || "Ofis notu"}
                open={openId === a.id}
                onToggle={() => setOpenId(openId === a.id ? null : a.id)}
                actions={
                  <>
                    {sendActions(a.title, a.content)}
                    <IconButton
                      icon="ti-edit"
                      title="Düzenle"
                      size="sm"
                      onClick={() => setEditing(a)}
                    />
                    <IconButton
                      icon="ti-trash"
                      title="Sil"
                      size="sm"
                      onClick={() => setConfirmDelete(a)}
                    />
                  </>
                }
              />
            ))}
          </div>
        </div>
      )}

      {category !== NOTES && (
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {guides.map((g) => (
            <GuideItem
              key={g.id}
              title={g.title}
              body={g.body}
              meta={`${catLabel(g.category)}${forCustomer(g.category) ? " · müşteriye gönderilebilir" : ""}`}
              open={openId === g.id}
              onToggle={() => setOpenId(openId === g.id ? null : g.id)}
              actions={
                <>
                  {forCustomer(g.category) ? (
                    sendActions(g.title, g.body)
                  ) : (
                    <button
                      type="button"
                      style={actionBtn}
                      onClick={() => copy(shareText(g.title, g.body))}
                    >
                      <i className="ti ti-copy" aria-hidden="true" /> Kopyala
                    </button>
                  )}
                  <button
                    type="button"
                    style={actionBtn}
                    title="Ofisinize göre düzenlemek için (banka adı, süreler, kendi kurallarınız)"
                    onClick={() =>
                      setEditing({
                        title: g.title,
                        category: catLabel(g.category),
                        content: g.body,
                      })
                    }
                  >
                    <i className="ti ti-pencil-plus" aria-hidden="true" /> Notlarıma kopyala
                  </button>
                </>
              }
            />
          ))}
        </div>
      )}

      {guides.length === 0 && notes.length === 0 && (
        <p style={{ fontSize: 13.5, color: "var(--text-secondary)" }}>
          {category === NOTES && !q
            ? 'Henüz ofis notu yok. "+ Not ekle" ile ekleyin ya da bir rehberi "Notlarıma kopyala" ile kendinize göre düzenleyin.'
            : "Aramayla eşleşen rehber yok."}
        </p>
      )}

      {editing && (
        <Modal title={editing.id ? "Notu düzenle" : "Yeni not"} onClose={() => setEditing(null)}>
          <KbArticleForm
            initial={editing}
            sector="emlak"
            onCancel={() => setEditing(null)}
            onSave={async (a) => {
              const ok = await onSaveKbArticle(a);
              if (ok === false) return;
              setEditing(null);
              setCategory(NOTES);
              setOpenId(a.id);
              notify?.("Not kaydedildi.", "success");
            }}
          />
        </Modal>
      )}

      {confirmDelete && (
        <ConfirmDialog
          title="Not silinsin mi?"
          message={`"${confirmDelete.title}" çöp kutusuna taşınır, oradan geri yükleyebilirsiniz.`}
          confirmLabel="Çöp kutusuna taşı"
          onConfirm={() => {
            onDeleteKbArticle(confirmDelete.id);
            setConfirmDelete(null);
          }}
          onClose={() => setConfirmDelete(null)}
        />
      )}
    </div>
  );
}
