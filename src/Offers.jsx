import React, { useState } from "react";
import { Badge, ConfirmDialog, InfoTip, formatTL } from "./shared";

// Teklifler telefonla gelir; danışman mal sahibini arayıp iletir, buraya arşiv
// için not eder. Tutarlar SADECE danışmana görünür - mal sahibi raporuna ve
// portala girmez (kullanıcı kararı 30 Kas).
export const OFFER_STATUS = {
  bekliyor: { label: "Mal sahibine iletilecek", tone: "warning" },
  iletildi: { label: "İletildi, cevap bekleniyor", tone: "accent" },
  karsi: { label: "Karşı teklif", tone: "accent" },
  kabul: { label: "Kabul edildi", tone: "success" },
  ret: { label: "Reddedildi", tone: "danger" },
  vazgecti: { label: "Alıcı vazgeçti", tone: "default" },
  yenilendi: { label: "Yeni teklifle güncellendi", tone: "default" },
};

function counterText(o) {
  if (!o.counterAmount) return "";
  if (o.status === "karsi") return `Mal sahibi: ${formatTL(o.counterAmount)}`;
  if (o.status === "kabul") return `Anlaşılan: ${formatTL(o.counterAmount)}`;
  return `Mal sahibi istedi: ${formatTL(o.counterAmount)}`;
}

const OPEN_STATUSES = ["bekliyor", "iletildi", "karsi"];

const labelStyle = {
  fontSize: 12,
  color: "var(--text-secondary)",
  display: "block",
  marginBottom: 4,
};
const smallBtn = { fontSize: 12, padding: "4px 10px" };

function digitsOnly(s) {
  return String(s || "").replace(/\D/g, "");
}

function formatTyping(s) {
  const d = digitsOnly(s);
  return d ? new Intl.NumberFormat("tr-TR").format(Number(d)) : "";
}

function MoneyInput({ value, onChange, placeholder, autoFocus, style }) {
  return (
    <input
      inputMode="numeric"
      value={formatTyping(value)}
      onChange={(e) => onChange(digitsOnly(e.target.value))}
      placeholder={placeholder}
      autoFocus={autoFocus}
      style={style}
    />
  );
}

function diffFromPrice(amount, price) {
  if (!price || !amount) return "";
  const pct = Math.round(((amount - price) / price) * 100);
  if (pct === 0) return "ilan fiyatında";
  return pct < 0 ? `ilan fiyatının %${-pct} altında` : `ilan fiyatının %${pct} üstünde`;
}

function telHref(phone) {
  const d = digitsOnly(phone);
  return d ? `tel:${d.startsWith("90") ? "+" + d : d}` : null;
}

export function offerBuyerName(o, customerById) {
  if (o.customerId) return customerById.get(o.customerId)?.name || "Silinmiş müşteri";
  return o.buyerLabel || "Alıcı belirtilmedi";
}

// Portföy kartında tek satır özet: açık tekliflerin en yükseği.
export function offerSummary(offers, propertyId) {
  const list = offers.filter((o) => o.propertyId === propertyId);
  if (list.length === 0) return null;
  const open = list.filter((o) => OPEN_STATUSES.includes(o.status));
  const accepted = list.find((o) => o.status === "kabul");
  return {
    count: list.length,
    openCount: open.length,
    highest: open.length ? Math.max(...open.map((o) => o.amount)) : null,
    accepted: accepted ? accepted.counterAmount || accepted.amount : null,
    waiting: list.filter((o) => o.status === "bekliyor").length,
  };
}

function OfferForm({
  property,
  customers,
  showings,
  initialBuyer,
  onQuickAddCustomer,
  onSave,
  onCancel,
}) {
  const shownIds = new Set(
    showings.filter((s) => s.propertyId === property.id).map((s) => s.customerId),
  );
  const buyers = customers
    .filter((c) => c.id !== property.ownerCustomerId)
    .sort(
      (a, b) =>
        (shownIds.has(b.id) ? 1 : 0) - (shownIds.has(a.id) ? 1 : 0) ||
        a.name.localeCompare(b.name, "tr"),
    );
  const [customerId, setCustomerId] = useState(initialBuyer?.customerId || "");
  const [mode, setMode] = useState(initialBuyer?.buyerLabel ? "other" : "customer");
  const [buyerLabel, setBuyerLabel] = useState(initialBuyer?.buyerLabel || "");
  const [newCustomer, setNewCustomer] = useState({ name: "", phone: "" });
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);

  const canSave = Number(amount) > 0 && !saving && (mode !== "new" || newCustomer.name.trim());

  const save = async () => {
    setSaving(true);
    let cid = mode === "customer" ? customerId || null : null;
    if (mode === "new") {
      const c = await onQuickAddCustomer(newCustomer);
      if (!c) {
        setSaving(false);
        return;
      }
      cid = c.id;
    }
    const ok = await onSave({
      propertyId: property.id,
      customerId: cid,
      buyerLabel: mode === "other" ? buyerLabel : "",
      amount: Number(amount),
      note,
      status: "bekliyor",
    });
    setSaving(false);
    if (ok) onCancel();
  };

  return (
    <div
      style={{
        border: "0.5px solid var(--border)",
        borderRadius: 8,
        padding: 12,
        marginBottom: 8,
        background: "var(--surface-1)",
      }}
    >
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 8 }}>
        <div style={{ flex: "1 1 150px" }}>
          <label style={labelStyle}>Teklif (TL)</label>
          <MoneyInput
            value={amount}
            onChange={setAmount}
            placeholder={property.price ? formatTyping(property.price) : "Tutar"}
            autoFocus
            style={{ width: "100%" }}
          />
          {Number(amount) > 0 && property.price ? (
            <span style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
              {diffFromPrice(Number(amount), property.price)}
            </span>
          ) : null}
        </div>
        <div style={{ flex: "2 1 220px" }}>
          <label style={labelStyle}>Kimden</label>
          {mode === "new" ? (
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              <input
                value={newCustomer.name}
                onChange={(e) => setNewCustomer((p) => ({ ...p, name: e.target.value }))}
                placeholder="Ad soyad"
                style={{ flex: "1 1 120px" }}
              />
              <input
                type="tel"
                value={newCustomer.phone}
                onChange={(e) => setNewCustomer((p) => ({ ...p, phone: e.target.value }))}
                placeholder="Telefon"
                style={{ flex: "1 1 110px" }}
              />
              <button type="button" style={smallBtn} onClick={() => setMode("customer")}>
                Listeden seç
              </button>
            </div>
          ) : mode === "other" ? (
            <div style={{ display: "flex", gap: 6 }}>
              <input
                value={buyerLabel}
                onChange={(e) => setBuyerLabel(e.target.value)}
                placeholder="Örn. Akın Emlak - Mehmet Bey'in alıcısı"
                style={{ flex: 1 }}
              />
              <button type="button" style={smallBtn} onClick={() => setMode("customer")}>
                Listeden seç
              </button>
            </div>
          ) : (
            <select
              value={customerId}
              onChange={(e) => {
                const v = e.target.value;
                if (v === "__new__") setMode("new");
                else if (v === "__other__") setMode("other");
                else setCustomerId(v);
              }}
              style={{ width: "100%" }}
            >
              <option value="">Seçin (isteğe bağlı)</option>
              {onQuickAddCustomer && <option value="__new__">+ Yeni müşteri</option>}
              <option value="__other__">Başka emlakçının alıcısı</option>
              {buyers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                  {shownIds.has(c.id) ? " (gezdi)" : ""}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>
      <input
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder="Not (isteğe bağlı) - örn. peşin, krediyle, 1 ay içinde tapu"
        style={{ width: "100%", marginBottom: 8 }}
      />
      <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
        <button type="button" onClick={onCancel}>
          Vazgeç
        </button>
        <button
          type="button"
          disabled={!canSave}
          onClick={save}
          style={{ background: "var(--fill-accent)", color: "var(--on-accent)", border: "none" }}
        >
          {saving ? "Kaydediliyor…" : "Kaydet"}
        </button>
      </div>
    </div>
  );
}

function OfferRow({ offer: o, property, owner, buyer, buyerName, onSave, onDelete, onNewOffer }) {
  const [counter, setCounter] = useState(null);
  const meta = OFFER_STATUS[o.status] || OFFER_STATUS.bekliyor;
  const setStatus = (status, extra = {}) => onSave({ ...o, ...extra, status, respondedAt: null });
  const ownerTel = telHref(owner?.phone);
  const buyerTel = telHref(buyer?.phone);
  const callLink = (href, label) =>
    href ? (
      <a
        href={href}
        className="btn-link"
        style={{
          ...smallBtn,
          border: "0.5px solid var(--border)",
          borderRadius: 6,
          textDecoration: "none",
          color: "var(--text-primary)",
        }}
      >
        <i className="ti ti-phone" aria-hidden="true" /> {label}
      </a>
    ) : null;

  return (
    <div
      style={{
        border: "0.5px solid var(--border)",
        borderRadius: 8,
        padding: "10px 12px",
        marginBottom: 6,
      }}
    >
      <div style={{ display: "flex", gap: 8, alignItems: "baseline", flexWrap: "wrap" }}>
        <strong style={{ fontSize: 15 }}>{formatTL(o.amount)}</strong>
        <span style={{ fontSize: 12, color: "var(--text-muted)" }}>
          {diffFromPrice(o.amount, property.price)}
        </span>
        <span style={{ marginLeft: "auto" }}>
          <Badge tone={meta.tone}>{meta.label}</Badge>
        </span>
      </div>
      <div style={{ fontSize: 12.5, color: "var(--text-secondary)", marginTop: 2 }}>
        {buyerName} ·{" "}
        {new Date(o.offeredAt).toLocaleDateString("tr-TR", {
          day: "numeric",
          month: "short",
          year: "numeric",
        })}
        {o.counterAmount ? ` · ${counterText(o)}` : ""}
      </div>
      {o.note && <div style={{ fontSize: 12.5, marginTop: 2 }}>{o.note}</div>}

      {counter !== null ? (
        <div style={{ display: "flex", gap: 6, marginTop: 8, flexWrap: "wrap" }}>
          <MoneyInput
            value={counter}
            onChange={setCounter}
            placeholder="Mal sahibinin istediği"
            autoFocus
            style={{ flex: "1 1 140px" }}
          />
          <button
            type="button"
            style={smallBtn}
            disabled={!(Number(counter) > 0)}
            onClick={async () => {
              if (await setStatus("karsi", { counterAmount: Number(counter) })) setCounter(null);
            }}
          >
            Kaydet
          </button>
          <button type="button" style={smallBtn} onClick={() => setCounter(null)}>
            Vazgeç
          </button>
        </div>
      ) : (
        <div
          style={{ display: "flex", gap: 6, marginTop: 8, flexWrap: "wrap", alignItems: "center" }}
        >
          {o.status === "bekliyor" && (
            <>
              {callLink(ownerTel, "Mal sahibini ara")}
              <button type="button" style={smallBtn} onClick={() => setStatus("iletildi")}>
                İlettim
              </button>
            </>
          )}
          {o.status === "iletildi" && (
            <>
              <button type="button" style={smallBtn} onClick={() => setStatus("kabul")}>
                Kabul etti
              </button>
              <button
                type="button"
                style={smallBtn}
                onClick={() => setCounter(o.counterAmount ? String(o.counterAmount) : "")}
              >
                Karşı teklif verdi
              </button>
              <button type="button" style={smallBtn} onClick={() => setStatus("ret")}>
                Reddetti
              </button>
            </>
          )}
          {o.status === "karsi" && (
            <>
              {callLink(buyerTel, "Alıcıyı ara")}
              <button type="button" style={smallBtn} onClick={() => setStatus("kabul")}>
                Alıcı kabul etti
              </button>
              <button type="button" style={smallBtn} onClick={onNewOffer}>
                Alıcı yeni teklif verdi
              </button>
              <button type="button" style={smallBtn} onClick={() => setStatus("vazgecti")}>
                Alıcı vazgeçti
              </button>
            </>
          )}
          {["kabul", "ret"].includes(o.status) && callLink(buyerTel, "Alıcıyı ara")}
          <button
            type="button"
            style={{
              ...smallBtn,
              marginLeft: "auto",
              color: "var(--text-muted)",
              border: "none",
              background: "none",
            }}
            onClick={onDelete}
            aria-label="Teklifi sil"
          >
            <i className="ti ti-trash" aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}

export function PropertyOffers({
  property,
  offers = [],
  customers,
  showings = [],
  onSave,
  onDelete,
  onQuickAddCustomer,
  notify,
}) {
  const [adding, setAdding] = useState(false);
  // "Alıcı yeni teklif verdi": aynı alıcıyla yeni kayıt açılır, eski kayıt
  // ancak yeni kayıt kaydedilince "yenilendi" olur (vazgeçilirse eski açık kalır).
  const [renewFrom, setRenewFrom] = useState(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const customerById = new Map(customers.map((c) => [c.id, c]));
  const owner = customerById.get(property.ownerCustomerId);
  const list = offers.filter((o) => o.propertyId === property.id);

  const save = async (o) => {
    const saved = await onSave(o);
    if (saved) {
      const msg = {
        bekliyor: 'Teklif kaydedildi. Mal sahibini arayıp iletince "İlettim"e basın.',
        kabul: "Teklif kabul edildi olarak işaretlendi.",
      }[saved.status];
      if (msg && saved.status !== o.prevStatus) notify?.(msg, "success");
    }
    return saved;
  };

  return (
    <div style={{ marginBottom: 12 }}>
      <p
        style={{
          fontSize: 13,
          fontWeight: 600,
          margin: "16px 0 8px",
          paddingTop: 12,
          borderTop: "0.5px solid var(--border)",
          display: "flex",
          alignItems: "center",
          gap: 6,
        }}
      >
        Teklifler ({list.length})
        <InfoTip text="Alıcının telefonda verdiği teklifi not edin; mal sahibine iletince ve cevap gelince tek dokunuşla işaretleyin. Reddedilenler de arşivde kalır. Tutarlar sadece size ve ofis ekibinize görünür - mal sahibi raporuna ve müşteri portalına girmez." />
      </p>
      {list.map((o) => (
        <OfferRow
          key={o.id}
          offer={o}
          property={property}
          owner={owner}
          buyer={o.customerId ? customerById.get(o.customerId) : null}
          buyerName={offerBuyerName(o, customerById)}
          onSave={(v) => save({ ...v, prevStatus: o.status })}
          onDelete={() => setConfirmDeleteId(o.id)}
          onNewOffer={() => {
            setRenewFrom(o);
            setAdding(true);
          }}
        />
      ))}
      {adding ? (
        <OfferForm
          key={renewFrom?.id || "new"}
          property={property}
          customers={customers}
          showings={showings}
          initialBuyer={renewFrom}
          onQuickAddCustomer={onQuickAddCustomer}
          onSave={async (v) => {
            const saved = await save({ ...v, prevStatus: null });
            if (saved && renewFrom) await onSave({ ...renewFrom, status: "yenilendi" });
            return saved;
          }}
          onCancel={() => {
            setAdding(false);
            setRenewFrom(null);
          }}
        />
      ) : (
        <button
          type="button"
          onClick={() => {
            setRenewFrom(null);
            setAdding(true);
          }}
          style={{ fontSize: 12.5 }}
        >
          + Teklif ekle
        </button>
      )}
      {confirmDeleteId && (
        <ConfirmDialog
          title="Teklif silinsin mi?"
          message="Reddedilen ya da vazgeçilen teklifler de arşiv için saklanabilir. Sadece yanlış girilen bir kaydı silin."
          onConfirm={() => {
            onDelete(confirmDeleteId);
            setConfirmDeleteId(null);
          }}
          onClose={() => setConfirmDeleteId(null)}
        />
      )}
    </div>
  );
}

// Müşteri kartında: bu alıcının verdiği teklifler (salt okur, portföy adıyla).
export function CustomerOffers({ customerId, offers = [], properties = [] }) {
  const list = offers.filter((o) => o.customerId === customerId);
  if (list.length === 0) return null;
  const propertyById = new Map(properties.map((p) => [p.id, p]));
  return (
    <div style={{ marginBottom: 12 }}>
      <p style={{ fontSize: 13, fontWeight: 600, margin: "0 0 6px" }}>
        Verdiği teklifler ({list.length})
      </p>
      {list.map((o) => {
        const meta = OFFER_STATUS[o.status] || OFFER_STATUS.bekliyor;
        return (
          <div
            key={o.id}
            style={{
              display: "flex",
              gap: 8,
              alignItems: "center",
              flexWrap: "wrap",
              fontSize: 12.5,
              padding: "6px 0",
              borderBottom: "0.5px solid var(--border)",
            }}
          >
            <strong>{formatTL(o.amount)}</strong>
            <span style={{ color: "var(--text-secondary)" }}>
              {propertyById.get(o.propertyId)?.title || "Silinmiş portföy"}
            </span>
            <span style={{ color: "var(--text-muted)" }}>
              {new Date(o.offeredAt).toLocaleDateString("tr-TR")}
            </span>
            {o.counterAmount ? <span>{counterText(o)}</span> : null}
            <span style={{ marginLeft: "auto" }}>
              <Badge tone={meta.tone}>{meta.label}</Badge>
            </span>
          </div>
        );
      })}
    </div>
  );
}
