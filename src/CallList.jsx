import React, { useState } from "react";
import { Badge, InfoTip, formatTL } from "./shared";
import { SEEKING_ROLE_IDS, customerRoles, customerSeekingSummary } from "./realEstate";
import { QuickCallModal } from "./Customers";

// Danışmanın günü telefonla geçiyor; kimi araması gerektiğini kafasında
// tutmasın diye mevcut verilerden (teklif, görev, son temas) tek liste.
// Danışman ek bir şey girmez: listeden kaydedilen arama son temas tarihini
// günceller, kişi listeden düşer.
const OWNER_DAYS = 7;
const BUYER_DAYS = 14;
const URGENT_BUYER_DAYS = 7;
const OWNER_ANSWER_DAYS = 2;
const OPEN_PROPERTY = ["aktif", "opsiyonlu"];

function daysSince(iso, now) {
  if (!iso) return null;
  return Math.floor((now - new Date(iso).getTime()) / 86400000);
}

export function computeCallList({
  customers,
  properties,
  offers = [],
  tasks = [],
  currentUserId,
  today,
  now = Date.now(),
}) {
  const byId = new Map(customers.map((c) => [c.id, c]));
  const propertyById = new Map(properties.map((p) => [p.id, p]));
  const rows = new Map();
  const add = (customer, reason, priority, extra = {}) => {
    if (!customer) return;
    const row = rows.get(customer.id) || {
      customer,
      reasons: [],
      priority,
      taskIds: [],
      forwardOfferIds: [],
      reportProperties: [],
    };
    row.reasons.push(reason);
    row.priority = Math.min(row.priority, priority);
    if (extra.taskId) row.taskIds.push(extra.taskId);
    if (extra.forwardOfferId) row.forwardOfferIds.push(extra.forwardOfferId);
    if (extra.reportProperties) row.reportProperties.push(...extra.reportProperties);
    rows.set(customer.id, row);
  };
  const myOpenCallTasks = tasks.filter(
    (t) =>
      !t.completedAt &&
      !t.deletedAt &&
      t.type === "arama" &&
      t.customerId &&
      (!t.assignedTo || t.assignedTo === currentUserId),
  );

  for (const t of myOpenCallTasks) {
    if (t.dueDate && t.dueDate <= today) {
      add(
        byId.get(t.customerId),
        t.dueDate < today ? "Tekrar arama günü geçti" : "Bugün tekrar ara",
        0,
        {
          taskId: t.id,
        },
      );
    }
  }

  for (const o of offers) {
    const p = propertyById.get(o.propertyId);
    if (!p) continue;
    if (o.status === "bekliyor")
      add(
        byId.get(p.ownerCustomerId),
        `Mal sahibine teklifi iletin: ${formatTL(o.amount)} - ${p.title}`,
        0,
        { forwardOfferId: o.id },
      );
    if (o.status === "iletildi") {
      const waited = daysSince(o.updatedAt, now);
      if (waited != null && waited >= OWNER_ANSWER_DAYS)
        add(
          byId.get(p.ownerCustomerId),
          `Teklife cevap bekleniyor: ${formatTL(o.amount)} - ${waited} gündür (${p.title})`,
          0,
        );
    }
    // Alıcıya söylense de cevap gelene kadar listede kalır - cevap portföyden işaretlenir.
    if (o.status === "karsi" && o.customerId && o.counterAmount)
      add(
        byId.get(o.customerId),
        `Mal sahibinin karşı teklifi ${formatTL(o.counterAmount)} - alıcının cevabını alın (${p.title})`,
        0,
      );
  }

  // İleri tarihe arama planlanmışsa "uzun süredir aranmadı" diye tekrar önerilmez.
  const plannedLater = new Set(
    myOpenCallTasks.filter((t) => t.dueDate && t.dueDate > today).map((t) => t.customerId),
  );
  const silentFor = (c) => daysSince(c.lastContact || c.createdAt, now);

  const ownedOpen = new Map();
  for (const p of properties) {
    if (!OPEN_PROPERTY.includes(p.status) || !p.ownerCustomerId) continue;
    (
      ownedOpen.get(p.ownerCustomerId) ||
      ownedOpen.set(p.ownerCustomerId, []).get(p.ownerCustomerId)
    ).push(p);
  }
  for (const [ownerId, props] of ownedOpen) {
    const c = byId.get(ownerId);
    if (!c || plannedLater.has(c.id)) continue;
    const d = silentFor(c);
    if (d != null && d >= OWNER_DAYS)
      add(
        c,
        `Mal sahibi: ${d} gündür bilgi verilmedi, haftalık raporu gönderin - ${props.map((p) => p.title).join(", ")}`,
        1,
        { reportProperties: props.map((p) => ({ id: p.id, title: p.title })) },
      );
  }

  for (const c of customers) {
    if (plannedLater.has(c.id) || ownedOpen.has(c.id)) continue;
    const cf = c.customFields || {};
    if (cf.talep_aciliyet === "Sadece bakıyor") continue;
    // Talebi olan rolsüz müşteri de alıcıdır (Pano "uyan portföy yok" ile aynı);
    // sadece mal sahibi etiketi taşıyıp arayış rolü olmayan atlanır.
    const roles = customerRoles(c);
    if (roles.length > 0 && !roles.some((r) => SEEKING_ROLE_IDS.includes(r.id))) continue;
    const summary = customerSeekingSummary(c);
    if (!summary) continue;
    const limit = cf.talep_aciliyet === "Hemen" ? URGENT_BUYER_DAYS : BUYER_DAYS;
    const d = silentFor(c);
    if (d != null && d >= limit) add(c, `Alıcı: ${d} gündür aranmadı - ${summary}`, 2);
  }

  return [...rows.values()].sort(
    (a, b) =>
      a.priority - b.priority || (silentFor(b.customer) ?? 0) - (silentFor(a.customer) ?? 0),
  );
}

const PRIORITY_TONE = ["danger", "warning", "accent"];
const PRIORITY_LABEL = ["Öncelikli", "Mal sahibi", "Alıcı"];
const VISIBLE = 6;

export function TodayCalls({ list, onLogCall, onForwardOffers, onOwnerReport, onOpenCustomer }) {
  const [expanded, setExpanded] = useState(false);
  const [callFor, setCallFor] = useState(null);
  const shown = expanded ? list : list.slice(0, VISIBLE);
  return (
    <div
      style={{
        background: "var(--surface-1)",
        borderRadius: "var(--radius-lg)",
        boxShadow: "var(--shadow-sm)",
        padding: "1rem",
        marginBottom: "1.5rem",
      }}
    >
      <p
        style={{
          fontSize: 14,
          fontWeight: 500,
          margin: "0 0 10px",
          display: "flex",
          alignItems: "center",
          gap: 6,
        }}
      >
        Bugün aranacaklar ({list.length})
        <InfoTip
          text={`Teklif iletilecekler, cevabı beklenen karşı teklifler ve günü gelen "tekrar ara" görevleri önde; sonra ${OWNER_DAYS} gündür bilgi verilmeyen mal sahipleri ve ${BUYER_DAYS} gündür aranmayan alıcılar ("Hemen" diyenlerde ${URGENT_BUYER_DAYS} gün). Aradıktan sonra "Kaydet"e basın - kişi listeden düşer. Teklif satırları teklif sonuçlanınca düşer.`}
        />
      </p>
      {list.length === 0 ? (
        <p style={{ fontSize: 13, color: "var(--text-muted)", margin: 0 }}>
          Bugün aranması gereken kimse yok.
        </p>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {shown.map((row) => {
            const c = row.customer;
            const tel = (c.phone || "").replace(/[^\d+]/g, "");
            return (
              <div
                key={c.id}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  flexWrap: "wrap",
                  fontSize: 13,
                  padding: "8px 10px",
                  border: "0.5px solid var(--border)",
                  borderRadius: "var(--radius)",
                }}
              >
                <div style={{ flex: "1 1 200px", minWidth: 0 }}>
                  <button
                    type="button"
                    onClick={() => onOpenCustomer(c)}
                    style={{
                      background: "none",
                      border: "none",
                      padding: 0,
                      fontWeight: 600,
                      fontSize: 13.5,
                      color: "var(--text-primary)",
                      cursor: "pointer",
                    }}
                  >
                    {c.name}
                  </button>{" "}
                  <Badge tone={PRIORITY_TONE[row.priority]}>{PRIORITY_LABEL[row.priority]}</Badge>
                  {row.reasons.map((r) => (
                    <div
                      key={r}
                      style={{ fontSize: 12.5, color: "var(--text-secondary)", marginTop: 2 }}
                    >
                      {r}
                    </div>
                  ))}
                </div>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  {tel ? (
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
                  ) : (
                    <span style={{ fontSize: 12, color: "var(--text-muted)" }}>Telefon yok</span>
                  )}
                  {onOwnerReport &&
                    row.reportProperties.map((p, i) => (
                      <button
                        key={p.id}
                        type="button"
                        style={{ fontSize: 12.5 }}
                        title={p.title}
                        onClick={() => onOwnerReport(p.id)}
                      >
                        Rapor gönder
                        {row.reportProperties.length > 1 ? ` (${i + 1})` : ""}
                      </button>
                    ))}
                  {row.forwardOfferIds.length > 0 && onForwardOffers && (
                    <button
                      type="button"
                      style={{ fontSize: 12.5 }}
                      onClick={() => onForwardOffers(row.forwardOfferIds)}
                    >
                      Teklifi ilettim
                    </button>
                  )}
                  <button type="button" style={{ fontSize: 12.5 }} onClick={() => setCallFor(row)}>
                    Kaydet
                  </button>
                </div>
              </div>
            );
          })}
          {list.length > VISIBLE && (
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              style={{ fontSize: 12.5, alignSelf: "flex-start" }}
            >
              {expanded ? "Daha az göster" : `+${list.length - VISIBLE} kişi daha`}
            </button>
          )}
        </div>
      )}
      {callFor && (
        <QuickCallModal
          customer={callFor.customer}
          onClose={() => setCallFor(null)}
          onSave={async (entry) => {
            const ok = await onLogCall(callFor.customer, entry, callFor.taskIds);
            if (ok !== false) setCallFor(null);
          }}
        />
      )}
    </div>
  );
}
