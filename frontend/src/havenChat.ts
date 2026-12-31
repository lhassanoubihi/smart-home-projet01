import { getHavenDeviceLink } from "./havenNetwork";
import { DEVICES, deviceIsOn, useHome, type DeviceId, type HomeState } from "./store";
import { runHavenLocalCommand, type HavenChatCommand } from "./havenApi";

export interface LocalHavenReply {
  message: string;
  command: HavenChatCommand | null;
}

const normalize = (value: string) => value
  .toLocaleLowerCase("fr")
  .normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "")
  .replace(/\s+/g, " ")
  .trim();

const DEVICE_ALIASES: Record<string, string> = {
  piscine: "pool", pool: "pool", climatiseur: "climate", clim: "climate",
  ventilation: "ventilation", cuisine: "kitchen", enceinte: "speaker",
  "salle a manger": "dining", chambre: "bedroom", volets: "shades",
  jardin: "garden", irrigation: "irrigation", porte: "gate", camera: "camera",
  lumiere: "living", salon: "living", floor: "living", climate: "climate",
};

function currentValue(state: HomeState, id: DeviceId): string {
  if (id === "gate") return state.gate.locked ? "locked" : "unlocked";
  if (id === "shades") return state.shades.open > 0.5 ? "open" : "closed";
  return deviceIsOn(state, id) ? "on" : "off";
}

/** A deterministic local assistant keeps the demo useful without an API. */
export function answerLocalHaven(message: string, state: HomeState): LocalHavenReply {
  const text = normalize(message);
  if (!text) return { message: "Décrivez ce que vous souhaitez faire pour Haven.", command: null };
  if (/\b(bonjour|salut|hello|bonsoir)\b/.test(text)) {
    return { message: "Bonjour ! Je suis l’assistant Haven. Je peux consulter la maison ou exécuter une commande.", command: null };
  }
  if (text.includes("temperature")) {
    return { message: `La température intérieure Haven est de ${state.climate.indoor.toFixed(1)} °C.`, command: null };
  }
  if (text.includes("humidite")) {
    return { message: `L’humidité intérieure est de ${state.climate.humidity} %.`, command: null };
  }
  if (text.includes("qualite de l air") || text.includes("pm25") || text.includes("pm2.5") || text.includes("poussieres")) {
    const reading = state.hardware.snapshot.measurements.pm25;
    return { message: `Les particules fines PM2,5 sont à ${String(reading?.value ?? "—")} ${reading?.unit ?? "µg/m³"}.`, command: null };
  }

  const alias = Object.keys(DEVICE_ALIASES).find((candidate) => text.includes(candidate));
  const deviceId = alias ? DEVICE_ALIASES[alias] : null;
  const wantsOn = /\b(allume|allumer|marche|active|activez|ouvre|ouvres|on)\b/.test(text);
  const wantsOff = /\b(eteins|eteindre|off|desactive|ferme|fermer|verrouille)\b/.test(text);
  if (deviceId) {
    const link = getHavenDeviceLink(deviceId);
    if (!link) return { message: "Cet équipement Haven est introuvable.", command: null };
    const current = currentValue(state, deviceId as DeviceId);
    if (!wantsOn && !wantsOff) return { message: `${link.name} est actuellement en mode ${current}.`, command: null };
    let value = wantsOn ? link.values[0] : link.values[link.values.length - 1];
    if (deviceId === "gate") value = wantsOn ? "unlocked" : "locked";
    if (deviceId === "shades") value = wantsOn ? "open" : "closed";
    if (!link.values.includes(value)) value = current;
    return {
      message: `Je vais passer ${link.name} en mode « ${value} » (actuellement ${current}).`,
      command: { device_id: deviceId, value },
    };
  }

  if (/\b(appareils|devices|etat|status)\b/.test(text)) {
    const active = linkNames((id) => currentValue(state, id) === "on" || currentValue(state, id) === "open");
    return { message: `Haven compte 13 équipements. En marche ou ouverts : ${active.join(", ") || "aucun"}.`, command: null };
  }
  return {
    message: "Je peux consulter les capteurs, l’état des 13 équipements ou exécuter une commande Haven, par exemple « active la ventilation ».",
    command: null,
  };
}

function linkNames(predicate: (id: DeviceId) => boolean): string[] {
  return DEVICES.filter((device) => predicate(device.id)).map((device) => device.name);
}

/** Apply a chat command through the existing Haven store actions. */
export function applyHavenChatCommand(command: HavenChatCommand, syncApi = true): boolean {
  const link = getHavenDeviceLink(command.device_id);
  if (!link || !link.values.includes(command.value)) return false;
  const state = useHome.getState();
  const id = command.device_id as DeviceId;
  // Unlike the other binary devices, a partially open shade is not yet in the
  // requested endpoint state. Do not mistake its threshold for an exact value.
  const alreadyApplied = id === "shades"
    ? (command.value === "open" ? state.shades.open >= 1 : state.shades.open <= 0)
    : currentValue(state, id) === command.value;
  if (alreadyApplied) return true;
  const apply = () => {
    if (id === "shades") {
      // setShadesOpen also updates the Haven actuator through the store.
      state.setShadesOpen(command.value === "open" ? 1 : 0);
      return;
    }
    if (id === "gate") {
      // The gate has exactly two states; toggle only when they differ.
      const locked = command.value === "locked";
      if (state.gate.locked !== locked) state.toggleDevice(id);
      return;
    }
    state.toggleDevice(id);
  };
  if (syncApi) apply();
  else runHavenLocalCommand(apply);
  return true;
}
