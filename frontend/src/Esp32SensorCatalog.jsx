import { Eye, EyeOff, MapPin, Navigation, ShieldCheck } from "lucide-react";
import SensorIcon from "./SensorIcon";
import {
  ESP32_SENSORS,
  getEsp32SensorState,
} from "./esp32Sensors";

export default function Esp32SensorCatalog({
  measurements = {},
  connected = false,
  demo = false,
  selectedId = null,
  markersVisible = true,
  onToggleMarkers,
  onSelect,
}) {
  const sensors = ESP32_SENSORS.map((sensor) => ({
    sensor,
    state: getEsp32SensorState(sensor, measurements, { online: connected }),
  }));
  const activeCount = sensors.filter(({ state }) => state.active).length;
  const selected = sensors.find(({ sensor }) => sensor.id === selectedId)?.sensor || null;

  return (
    <section className="esp32-catalog glass-card" id="climate" aria-labelledby="esp32-catalog-title">
      <header className="esp32-catalog-header">
        <div>
          <p className="eyebrow">RÉSEAU ESP32 · 8 MODULES / 7 LIEUX</p>
          <h2 id="esp32-catalog-title">Capteurs de la maison</h2>
          <p>Chaque repère est rattaché à son emplacement réel dans la villa.</p>
        </div>
        <button
          type="button"
          className={`esp32-marker-toggle ${markersVisible ? "visible" : ""}`}
          aria-pressed={markersVisible}
          aria-label={markersVisible ? "Masquer les repères des capteurs" : "Afficher les repères des capteurs"}
          onClick={() => onToggleMarkers?.(!markersVisible)}
        >
          {markersVisible ? <Eye size={16} /> : <EyeOff size={16} />}
          <span>{markersVisible ? "Repères visibles" : "Repères masqués"}</span>
        </button>
      </header>

      <div className="esp32-catalog-summary">
        <span className={activeCount ? "has-active" : ""}>
          <i aria-hidden="true" />
          {activeCount} actif{activeCount === 1 ? "" : "s"} sur {sensors.length}
        </span>
        <span>{demo ? "Simulation locale" : connected ? "ESP32 connecté" : "ESP32 hors ligne"}</span>
      </div>

      <div className="esp32-sensor-list" data-sensor-count={sensors.length} data-wire-count={sensors.reduce((total, { sensor }) => total + sensor.wires.length, 0)}>
        {sensors.map(({ sensor, state }) => {
          const isSelected = sensor.id === selectedId;
          return (
            <article
              className={`esp32-sensor-card ${isSelected ? "selected" : ""} ${state.active ? "active" : "inactive"}`}
              data-esp32-sensor={sensor.id}
              data-sensor={sensor.id}
              data-room={sensor.roomId}
              data-state={state.active ? "active" : "inactive"}
              key={sensor.id}
            >
              <button
                type="button"
                className="esp32-sensor-select"
                aria-pressed={isSelected}
                aria-label={`${sensor.measurementLabel}, ${sensor.roomLabel}, ${state.status}`}
                onClick={() => onSelect?.(sensor)}
              >
                <span className={`esp32-sensor-icon ${sensor.tone}`}>
                  <SensorIcon sensor={sensor} size={19} />
                </span>
                <span className="esp32-sensor-copy">
                  <span className="esp32-sensor-location">{sensor.roomLabel}<span>·</span>{sensor.label}</span>
                  <strong>{sensor.measurementLabel}</strong>
                </span>
                <span className="esp32-sensor-value">
                  <strong>{state.value}</strong>
                  <small>{state.reason}</small>
                </span>
                <span className="esp32-sensor-status"><i aria-hidden="true" />{state.status}</span>
              </button>
              <p className="esp32-sensor-meaning">{sensor.meaning}</p>
              <div className="esp32-sensor-meta">
                <span><MapPin size={12} />{sensor.mount}</span>
                <span><span className="esp32-pin-dot" />{sensor.wires.map((wire) => wire.pin).join(" · ")}</span>
              </div>
              {isSelected && (
                <div className="esp32-sensor-detail">
                  <span><Navigation size={13} /> Repère sélectionné dans {sensor.roomLabel.toLocaleLowerCase("fr-FR")}</span>
                  <button type="button" onClick={() => onSelect?.(sensor)}>Voir dans la maison <span aria-hidden="true">→</span></button>
                </div>
              )}
            </article>
          );
        })}
      </div>

      <footer className="esp32-catalog-footer">
        <span><ShieldCheck size={13} /> Actif = contrôleur connecté et au moins une mesure reçue.</span>
        <span>{demo ? "Les valeurs de démonstration sont simulées." : "Les valeurs absentes ne sont pas inventées."}</span>
      </footer>
      {selected && <span className="sr-only" role="status">Capteur {selected.measurementLabel} sélectionné dans {selected.roomLabel}.</span>}
    </section>
  );
}
