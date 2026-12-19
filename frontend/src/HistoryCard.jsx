import React, { useEffect, useMemo, useState } from "react";
import { ChartNoAxesColumnIncreasing, ChevronDown, Clock3 } from "lucide-react";
import { apiRequest } from "./api";
import { Sparkline } from "./visuals";

const SENSOR_OPTIONS = [
  { id: "temperature", label: "Température", unit: "°C" },
  { id: "humidity", label: "Humidité", unit: "%" },
  { id: "light", label: "Luminosité", unit: "lux" },
  { id: "presence", label: "Présence", unit: "bool" },
  { id: "gas", label: "Indice de gaz", unit: "/100" },
  { id: "distance", label: "Distance", unit: "cm" },
  { id: "door_open", label: "Contact porte", unit: "bool" },
];

const RANGES = [
  { id: "1h", label: "1 heure", milliseconds: 60 * 60 * 1000 },
  { id: "6h", label: "6 heures", milliseconds: 6 * 60 * 60 * 1000 },
  { id: "24h", label: "24 heures", milliseconds: 24 * 60 * 60 * 1000 },
  { id: "7d", label: "7 jours", milliseconds: 7 * 24 * 60 * 60 * 1000 },
];

export default function HistoryCard({ session, snapshot, token, refreshKey }) {
  const [sensor, setSensor] = useState("temperature");
  const [range, setRange] = useState("1h");
  const [points, setPoints] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const demoSnapshot = session.demo ? snapshot : null;

  useEffect(() => {
    let cancelled = false;
    const selectedRange = RANGES.find((item) => item.id === range) || RANGES[0];
    if (session.demo) {
      const start = Date.now() - selectedRange.milliseconds;
      const available = demoSnapshot?.history?.[sensor] || [];
      setPoints(available.filter((point) => new Date(point.timestamp).getTime() >= start));
      setError("");
      setLoading(false);
      return () => { cancelled = true; };
    }
    if (!token) return undefined;
    setLoading(true);
    setError("");
    const end = new Date();
    const start = new Date(end.getTime() - selectedRange.milliseconds);
    const query = new URLSearchParams({
      sensor,
      start: start.toISOString(),
      end: end.toISOString(),
    });
    apiRequest(`/api/measurements/history?${query}`, token)
      .then((result) => {
        if (!cancelled) setPoints(result?.points || []);
      })
      .catch((requestError) => {
        if (!cancelled) {
          setPoints([]);
          setError(requestError.message);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
  }, [session.demo, demoSnapshot, token, sensor, range, refreshKey]);

  const selected = SENSOR_OPTIONS.find((item) => item.id === sensor) || SENSOR_OPTIONS[0];
  const values = useMemo(
    () => points.map((point) => Number(point?.value ?? point)).filter(Number.isFinite),
    [points],
  );
  const latest = values.at(-1);
  const minimum = values.length ? Math.min(...values) : null;
  const maximum = values.length ? Math.max(...values) : null;
  const format = (value) => {
    if (value == null) return "—";
    if (selected.id === "presence") return Number(value) ? "Détectée" : "Absente";
    if (selected.id === "door_open") return Number(value) ? "Ouverte" : "Fermée";
    if (selected.unit === "bool") return Number(value) ? "Détecté" : "Non détecté";
    const number = Number(value);
    return `${Number.isInteger(number) ? number : number.toFixed(1)}${selected.unit ? ` ${selected.unit}` : ""}`;
  };

  return (
    <section className="history-card glass-card" id="history">
      <div className="history-heading">
        <div className="history-title">
          <span className="history-icon"><ChartNoAxesColumnIncreasing size={17} /></span>
          <div><p className="eyebrow">HISTORIQUE HORODATÉ</p><h2>Évolution des mesures</h2></div>
        </div>
        <span className="history-source">{session.demo ? "SIMULÉ" : "API · PostgreSQL"}</span>
      </div>
      <div className="history-controls">
        <label>
          <span className="sr-only">Capteur</span>
          <select value={sensor} onChange={(event) => setSensor(event.target.value)} aria-label="Capteur de l’historique">
            {SENSOR_OPTIONS.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
          </select>
          <ChevronDown size={14} />
        </label>
        <label>
          <Clock3 size={14} />
          <span className="sr-only">Période</span>
          <select value={range} onChange={(event) => setRange(event.target.value)} aria-label="Période de l’historique">
            {RANGES.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
          </select>
          <ChevronDown size={14} />
        </label>
      </div>
      {loading ? <div className="history-loading" role="status">Lecture de l’historique…</div> : error ? (
        <div className="history-empty" role="status"><strong>Historique indisponible</strong><span>{error}</span></div>
      ) : values.length < 2 ? (
        <div className="history-empty"><strong>Données insuffisantes</strong><span>Aucune série suffisante pour ce capteur et cette période.</span></div>
      ) : (
        <>
          <Sparkline points={points} unit={selected.label} id={`history-${sensor}`} />
          <div className="history-stats">
            <span>Dernière <strong>{format(latest)}</strong></span>
            <span>Min. <strong>{format(minimum)}</strong></span>
            <span>Max. <strong>{format(maximum)}</strong></span>
          </div>
        </>
      )}
      <p className="history-footnote">{session.demo ? "Série locale de démonstration, pas une mesure réelle." : "Points agrégés par l’API, avec fuseau et période explicitement demandés."}</p>
    </section>
  );
}
