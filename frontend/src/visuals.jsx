import React, { useId } from "react";
import {
  Activity,
  BellRing,
  DoorOpen,
  House,
  Moon,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Wind,
  Wifi,
  X,
} from "lucide-react";

export function Sparkline({ points = [], unit = "", color = "#e7b86a", id = "spark" }) {
  const values = points
    .map((point) => Number(point.value ?? point))
    .filter((value) => Number.isFinite(value));
  if (values.length < 2) return <div className="sparkline-empty">Historique indisponible</div>;
  const width = 260;
  const height = 64;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;
  const coordinates = values.map((value, index) => ({
    x: (index / (values.length - 1)) * width,
    y: height - 7 - ((value - min) / range) * (height - 16),
  }));
  const line = coordinates.map((point, index) => `${index ? "L" : "M"}${point.x.toFixed(2)},${point.y.toFixed(2)}`).join(" ");
  const area = `${line} L${width},${height} L0,${height} Z`;
  const gradientId = `spark-gradient-${id}`;
  return (
    <svg className="sparkline" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`Évolution ${unit || "du capteur"}`}>
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={color} stopOpacity=".28" />
          <stop offset="1" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={area} fill={`url(#${gradientId})`} />
      <path d={line} fill="none" stroke={color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={coordinates.at(-1).x} cy={coordinates.at(-1).y} r="3.5" fill={color} />
    </svg>
  );
}

export function EnergyChart({
  energy,
  points,
  period = "week",
  currentIndex,
  kind = "solar",
  simulated = energy?.simulated,
  demo = false,
}) {
  const chartId = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const labels = ["lun", "mar", "mer", "jeu", "ven", "sam", "dim"];
  const values = (points !== undefined
    ? points
    : energy?.weekly?.length
      ? energy.weekly
      : (energy?.weeklyEnergyKwh || []).map((value, index) => ({ label: labels[index] || `${index + 1}`, energyKwh: value }))) || [];
  if (!values.length) return null;

  const isConsumption = kind === "consumption";
  const periodLabel = { day: "horaire", month: "quotidien", year: "mensuel", week: "hebdomadaire" }[period] || period;
  const sourceLabel = isConsumption
    ? simulated ? demo ? "Consommation électrique simulée" : "Estimation de consommation API" : "Consommation électrique API"
    : simulated ? "Estimation de production solaire simulée" : "Production solaire API";
  const chartValues = values.map((item) => {
    const value = Number(item?.energyKwh ?? item?.value ?? item);
    return Number.isFinite(value) && value >= 0 ? value : 0;
  });
  const width = 620;
  const height = 190;
  const baseline = 148;
  const max = Math.max(...chartValues) * 1.18 || 1;
  const slot = width / values.length;
  const barWidth = Math.max(4, Math.min(values.length > 20 ? 14 : values.length > 12 ? 18 : 48, slot * 0.58));
  const labelEvery = values.length > 20 ? 3 : values.length > 12 ? Math.ceil(values.length / 6) : 1;
  const activeIndex = currentIndex === undefined || currentIndex === null
    ? isConsumption ? -1 : values.length - 1
    : currentIndex;
  const digits = isConsumption ? 2 : 1;
  const gradientId = `energy-bar-${chartId}`;
  const mutedGradientId = `energy-bar-muted-${chartId}`;

  return (
    <div className={`energy-chart ${isConsumption ? "consumption-chart" : "solar-chart"}`} data-period={period} aria-label={`${sourceLabel} — profil ${periodLabel}`}>
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`${sourceLabel} — profil ${periodLabel}`}>
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#f2c477" />
            <stop offset="1" stopColor="#b78743" />
          </linearGradient>
          <linearGradient id={mutedGradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#75968a" stopOpacity=".72" />
            <stop offset="1" stopColor="#405e55" stopOpacity=".35" />
          </linearGradient>
        </defs>
        {[0, 1, 2, 3].map((line) => (
          <line key={line} x1="0" x2={width} y1={28 + line * 36} y2={28 + line * 36} className="energy-grid-line" />
        ))}
        {values.map((item, index) => {
          const value = chartValues[index];
          const barHeight = value > 0 ? Math.max(5, (value / max) * 112) : 0;
          const x = index * slot + (slot - barWidth) / 2;
          const y = baseline - barHeight;
          const current = index === activeIndex;
          const showLabel = index % labelEvery === 0 || current;
          return (
            <g key={`${item?.label || index}-${index}`}>
              <rect x={x} y={y} width={barWidth} height={barHeight} rx={Math.min(7, barWidth / 2)} fill={current ? `url(#${gradientId})` : `url(#${mutedGradientId})`}>
                <title>{`${item?.label || index + 1} · ${value.toFixed(digits)} kWh`}</title>
              </rect>
              {showLabel && <text x={x + barWidth / 2} y={baseline + 25} textAnchor="middle" className={current ? "energy-day current" : "energy-day"}>
                {item?.label || index + 1}
              </text>}
              {current && <text x={x + barWidth / 2} y={Math.max(14, y - 10)} textAnchor="middle" className="energy-value-label">{value.toFixed(digits)}</text>}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

const EVENT_META = {
  presence: { label: "Présence", Icon: Activity },
  door: { label: "Porte", Icon: DoorOpen },
  online: { label: "Connexion", Icon: Wifi },
  offline: { label: "Connexion", Icon: Wifi },
  commande: { label: "Commande", Icon: SlidersHorizontal },
  alerte: { label: "Alerte", Icon: BellRing },
};

function eventMeta(type = "") {
  if (type.startsWith("alerte")) return EVENT_META.alerte;
  if (type.startsWith("rfid")) return { label: "Accès RFID", Icon: DoorOpen };
  if (type.startsWith("commande")) return EVENT_META.commande;
  return EVENT_META[type] || { label: "Activité", Icon: House };
}

function eventTime(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const seconds = Math.max(0, (Date.now() - date.getTime()) / 1000);
  if (seconds < 60) return "à l’instant";
  if (seconds < 3600) return `il y a ${Math.floor(seconds / 60)} min`;
  return new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit" }).format(date);
}

export function ActivityFeed({ events = [] }) {
  return (
    <div className="activity-feed">
      {events.length ? events.slice(0, 5).map((event, index) => {
        const { label, Icon } = eventMeta(event.type);
        return (
          <div className="activity-item" key={event.id || `${event.timestamp}-${index}`}>
            <span className={`activity-icon ${event.type?.startsWith("alerte") ? "alert" : ""}`}><Icon size={16} /></span>
            <div>
              <span>{label}</span>
              <p>{event.detail || event.type}</p>
            </div>
            <time dateTime={event.timestamp}>{eventTime(event.timestamp)}</time>
          </div>
        );
      }) : (
        <div className="activity-empty"><Activity size={18} /><span>Aucune activité pour le moment.</span></div>
      )}
    </div>
  );
}

const SCENE_ICONS = { confort: Sun, ventilation: Wind, absence: Moon, alerteAir: Wind };

export function SceneBar({ scenarios, activeScene, onSelect, busy, disabled = false }) {
  return (
    <div className="scene-bar" aria-label="Scénarios de la maison">
      <div className="scene-bar-label"><Sparkles size={15} /><span>Scénarios</span></div>
      <div className="scene-bar-buttons">
        {scenarios.map((scenario) => {
          const Icon = SCENE_ICONS[scenario.id] || House;
          return (
            <button
              type="button"
              key={scenario.id}
              className={`${activeScene === scenario.id ? "active" : ""} ${scenario.demoOnly ? "demo-scenario" : ""}`}
              onClick={() => onSelect(scenario)}
              disabled={disabled || busy === `scene:${scenario.id}`}
              title={scenario.description}
              data-demo-only={scenario.demoOnly ? "true" : undefined}
            >
              <Icon size={15} />
              <span>{busy === `scene:${scenario.id}` ? "Activation…" : scenario.label}{scenario.demoOnly ? " · sim." : ""}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function HelpDialog({ onClose }) {
  const titleId = useId();
  return (
    <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="help-dialog" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <button className="modal-close" type="button" onClick={onClose} aria-label="Fermer l’aide"><X size={18} /></button>
        <span className="help-dialog-icon"><House size={22} /></span>
        <p className="eyebrow">GUIDE RAPIDE</p>
        <h2 id={titleId}>Votre maison, en un coup d’œil.</h2>
        <div className="help-steps">
          <div><span>01</span><p><strong>Explorez le jumeau 3D</strong>Glissez pour tourner, zoomez avec la molette ou entrez en visite immersive.</p></div>
          <div><span>02</span><p><strong>Contrôlez en direct</strong>Utilisez les commutateurs ou les commandes directement dans la scène 3D.</p></div>
          <div><span>03</span><p><strong>Créez vos scénarios</strong>Activez Confort, Ventilation ou Absence avec un seul geste.</p></div>
        </div>
        <p className="help-note">En démonstration, les mesures et les commandes sont simulées localement. En mode connecté, elles proviennent de votre installation.</p>
        <button type="button" className="primary-button help-close-button" onClick={onClose}>Compris <span>→</span></button>
      </section>
    </div>
  );
}
