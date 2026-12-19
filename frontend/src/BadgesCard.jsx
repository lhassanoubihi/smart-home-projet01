import React, { useEffect, useState } from "react";
import { BadgeCheck, KeyRound, ShieldCheck } from "lucide-react";
import { apiRequest } from "./api";

const ROLE_LABELS = { admin: "Administrateur", resident: "Résident", invite: "Invité" };

export default function BadgesCard({ session, token, refreshKey }) {
  const [cards, setCards] = useState([]);
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState("");
  const enabled = session.role === "admin" && !session.demo && Boolean(token);

  useEffect(() => {
    if (!enabled) return undefined;
    let cancelled = false;
    apiRequest("/api/cards", token)
      .then((result) => { if (!cancelled) { setCards(result || []); setError(""); } })
      .catch((requestError) => { if (!cancelled) setError(requestError.message); });
    return () => { cancelled = true; };
  }, [enabled, token, refreshKey]);

  async function toggle(card) {
    setBusy(card.id);
    setError("");
    try {
      await apiRequest(`/api/cards/${card.id}`, token, {
        method: "PATCH",
        body: JSON.stringify({ active: !card.active }),
      });
      setCards((current) => current.map((item) => item.id === card.id ? { ...item, active: !card.active } : item));
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(null);
    }
  }

  if (!enabled) return null;
  return (
    <section className="badges-card glass-card" id="badges">
      <div className="widget-heading">
        <div><p className="eyebrow">SÉCURITÉ · RFID</p><h2>Badges fictifs</h2></div>
        <span className="device-count"><KeyRound size={14} /></span>
      </div>
      <p className="badges-intro">Rôles et révocation sont vérifiés côté serveur. Les UID sont des badges de démonstration.</p>
      {error && <p className="badges-error" role="alert">{error}</p>}
      <div className="badge-list">
        {cards.map((card) => (
          <div className="badge-row" key={card.id}>
            <span className={`badge-icon ${card.active ? "active" : ""}`}><BadgeCheck size={16} /></span>
            <div><strong>{ROLE_LABELS[card.role] || card.role}</strong><span>{card.uid}</span></div>
            <button
              type="button"
              className={card.active ? "badge-active" : "badge-revoked"}
              disabled={busy === card.id}
              onClick={() => toggle(card)}
              aria-label={`${card.active ? "Révoquer" : "Réactiver"} le badge ${card.uid}`}
            >
              {busy === card.id ? "…" : card.active ? "Actif" : "Révoqué"}
            </button>
          </div>
        ))}
        {!cards.length && !error && <p className="badges-empty">Chargement des badges…</p>}
      </div>
      <p className="device-note"><ShieldCheck size={13} /> Aucune donnée personnelle · journal des accès horodaté</p>
    </section>
  );
}
