import React from "react";
import {
  Bath,
  Bed,
  Briefcase,
  Building2,
  Car,
  DoorOpen,
  Lightbulb,
  Sofa,
  Sprout,
  Utensils,
  Waves,
} from "lucide-react";
import { LIGHT_ROOMS, getRoomLightState, isLightOn } from "./lighting";
import "./room-lights.css";

const ROOM_ICONS = {
  salon: Sofa,
  cuisine: Utensils,
  salleDeBain: Bath,
  entree: DoorOpen,
  chambre: Bed,
  bureau: Briefcase,
  gite: Building2,
  garage: Car,
  jardin: Sprout,
  piscine: Waves,
};

export default function RoomLightsCard({
  actuators = {},
  allowedActuators,
  commandBusy = "",
  onCommand,
  demo = false,
}) {
  const legacyOn = isLightOn(actuators.led);
  const states = Object.fromEntries(
    LIGHT_ROOMS.map((room) => [room.id, getRoomLightState(actuators, room.id, legacyOn)]),
  );
  const onCount = Object.values(states).filter(Boolean).length;

  return (
    <section className="room-lights-card glass-card" aria-label="Éclairage par pièce">
      <div className="widget-heading">
        <div><p className="eyebrow">LUMIÈRES · 10 ZONES</p><h2>Éclairage par pièce</h2></div>
        <span className="room-lights-count">{onCount}<small>/10</small></span>
      </div>
      <div className="room-lights-grid">
        {LIGHT_ROOMS.map((room) => {
          const active = states[room.id];
          const allowed = allowedActuators ? allowedActuators.has(room.actuator) : true;
          const Icon = ROOM_ICONS[room.id] || Lightbulb;
          return (
            <button
              type="button"
              role="switch"
              aria-checked={active}
              aria-label={`${active ? "Éteindre" : "Allumer"} la lumière ${room.phrase}`}
              className={`room-light-toggle ${active ? "active" : ""}`}
              disabled={!allowed || Boolean(commandBusy)}
              key={room.actuator}
              onClick={() => void onCommand?.(room.actuator, active ? "off" : "on")}
            >
              <span className="room-light-icon"><Icon size={16} strokeWidth={1.7} /></span>
              <span className="room-light-name"><strong>{room.label}</strong><small>{active ? "Allumée" : "Éteinte"}</small></span>
              <span className="room-light-switch" aria-hidden="true"><i /></span>
            </button>
          );
        })}
      </div>
      <p className="room-lights-note">{demo ? "Simulation locale · chaque zone est indépendante." : "Commandes API · confirmation MQTT attendue."}</p>
    </section>
  );
}
