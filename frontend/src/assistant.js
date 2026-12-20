// Catalogue et compréhension locale utilisés en démonstration. En mode
// connecté, backend/assistant.py est la source des actions autorisées.
import { LIGHT_ROOMS, getRoomLightState, isRoomLightActuator } from "./lighting.js";
export const ASSISTANT_COMMANDS = [
  { actuator: "led", value: "on", label: "Allumer la lumière du salon", example: "Allume la lumière", feature: null },
  { actuator: "led", value: "off", label: "Éteindre la lumière du salon", example: "Éteins la lumière", feature: null },
  { actuator: "fan", value: "on", label: "Activer la ventilation", example: "Active la ventilation", feature: null },
  { actuator: "fan", value: "off", label: "Arrêter la ventilation", example: "Arrête la ventilation", feature: null },
  { actuator: "buzzer", value: "on", label: "Activer l’alarme sonore", example: "Active l’alarme", feature: null },
  { actuator: "buzzer", value: "off", label: "Désactiver l’alarme sonore", example: "Désactive l’alarme", feature: null },
  { actuator: "door", value: "open", label: "Ouvrir la porte d’entrée", example: "Ouvre la porte", feature: null },
  { actuator: "door", value: "closed", label: "Fermer la porte d’entrée", example: "Ferme la porte", feature: null },
  { actuator: "mode", value: "auto", label: "Passer en mode automatique", example: "Mets la maison en mode automatique", feature: null },
  { actuator: "mode", value: "manual", label: "Passer en mode manuel", example: "Mets la maison en mode manuel", feature: null },
  { actuator: "pump", value: "on", label: "Lancer l’arrosage", example: "Lance l’arrosage", feature: "garden" },
  { actuator: "pump", value: "off", label: "Arrêter l’arrosage", example: "Arrête l’arrosage", feature: "garden" },
];

export const ROOM_ASSISTANT_COMMANDS = LIGHT_ROOMS.flatMap((room) => [
  { actuator: room.actuator, value: "on", label: `Allumer la lumière ${room.phrase}`, example: `Allume la lumière ${room.phrase}`, feature: null },
  { actuator: room.actuator, value: "off", label: `Éteindre la lumière ${room.phrase}`, example: `Éteins la lumière ${room.phrase}`, feature: null },
]);

export const ALL_ASSISTANT_COMMANDS = [...ASSISTANT_COMMANDS, ...ROOM_ASSISTANT_COMMANDS];

export const ASSISTANT_SCENARIOS = [
  { id: "confort", label: "Scénario Confort", example: "Active le scénario Confort", demo_only: false, commands: [
    { actuator: "mode", value: "manual" }, { actuator: "led", value: "on" }, { actuator: "fan", value: "off" },
  ] },
  { id: "ventilation", label: "Scénario Ventilation", example: "Active le scénario Ventilation", demo_only: false, commands: [
    { actuator: "mode", value: "manual" }, { actuator: "fan", value: "on" },
  ] },
  { id: "absence", label: "Scénario Absence", example: "Active le scénario Absence", demo_only: false, commands: [
    { actuator: "led", value: "off" }, { actuator: "fan", value: "off" }, { actuator: "mode", value: "auto" },
  ] },
  { id: "alerteAir", label: "Scénario Alerte air (démo)", example: "Active le scénario Alerte air", demo_only: true, commands: [
    { actuator: "fan", value: "on" }, { actuator: "buzzer", value: "on" },
  ] },
];

export function scenarioIsDemoOnly(scenario) {
  return scenario?.demo_only === true || scenario?.demoOnly === true;
}

export function findAssistantScenario(id, ...catalogs) {
  for (const catalog of catalogs) {
    const scenario = catalog?.find((item) => item.id === id);
    if (scenario) return scenario;
  }
  return null;
}

export const ASSISTANT_INFO_QUESTIONS = [
  "Quelle est la température actuelle ?",
  "La maison est-elle occupée ?",
  "La porte est-elle ouverte ?",
  "Quel est le taux d’humidité ?",
  "Quelle est la qualité de l’air ?",
  "Quelle est l’humidité du sol ?",
  "Quelles lumières sont allumées ?",
  "Quelles commandes sont disponibles ?",
];

export function normalizeAssistantText(text) {
  return String(text || "")
    .replace(/[’`]/g, "'")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function has(text, pattern) {
  return new RegExp(`\\b(?:${pattern})\\b`).test(text);
}

function action(actuator, value) {
  return { actuator, value };
}

function canonicalActuator(actuator) {
  return actuator === "led" ? "light_salon" : actuator;
}

const ORDER_VERBS = "ouvre|ouvrir|ouvrez|ferme|fermer|fermez|verrouille|verrouiller|verrouillez|deverrouille|deverrouiller|deverrouillez|allume|allumer|allumez|eteins|eteindre|eteignez|active|activer|activez|desactive|desactiver|desactivez|lance|lancer|lancez|demarre|demarrer|demarrez|arrete|arreter|arretez|stoppe|stopper|stoppez|mets|mettre|mettez|passe|passer|passez|ventile|ventiler|ventilez|arrose|arroser|arrosez";

function isCommandRequest(text) {
  const normalized = text.replace(/^(?:s il te plait|svp|please)\s+/, "");
  if (new RegExp(`^(?:${ORDER_VERBS})\\b`).test(normalized)) return true;

  // Les questions d'explication ne sont pas des ordres : après « Peux-tu »
  // ou « Je voudrais », le verbe d'action doit suivre directement le sujet.
  const politePrefix = "(?:(?:peux|pourrais)\\s+(?:tu\\s+)?|je\\s+(?:veux|voudrais)\\s+|tu\\s+(?:peux|pourrais)\\s+)";
  if (new RegExp(`^${politePrefix}(?:s il te plait\\s+)?(?:${ORDER_VERBS})\\b`).test(normalized)) return true;
  return new RegExp(`^dis moi(?:\\s+(?:d|de))?\\s+(?:${ORDER_VERBS})\\b`).test(normalized);
}

function splitCommandClauses(text) {
  return text
    .split(new RegExp(`\\s+(?:et|puis|ensuite)\\s+(?=(?:${ORDER_VERBS})\\b)`, "g"))
    .map((part) => part.trim())
    .filter(Boolean);
}

function validateCommandConnectors(text) {
  if (/\s+(?:puis|ensuite)\s+/.test(text)) {
    throw new Error("La formulation contient un connecteur non reconnu.");
  }
  const parts = text.split(/\s+et\s+/);
  if (parts.length === 1) return;
  const roomNames = new Set(LIGHT_ROOMS.flatMap((room) => room.aliases.map(normalizeAssistantText)));
  for (const part of parts.slice(1)) {
    // Après normalisation, « de l'entrée » devient « de l entree ».
    const name = part.replace(/^(?:(?:de|du|des|la|le|les|l)\s+)+/, "").trim();
    if (!roomNames.has(name)) {
      throw new Error("La formulation contient une commande ou une pièce non reconnue.");
    }
  }
}

function parseRoomLightCommands(text, add) {
  if (has(text, "sauf|excepte|exception")) {
    throw new Error("Les exceptions de pièces ne sont pas prises en charge ; précisez chaque pièce.");
  }
  const mentioned = LIGHT_ROOMS.filter((room) => room.aliases.some((alias) => has(text, normalizeAssistantText(alias))));
  const allHouse = has(text, "toute la maison|toutes les pieces|toutes les lumieres|tous les lumieres|la maison");
  if (!mentioned.length && !allHouse) return false;
  if (allHouse && mentioned.length) {
    throw new Error("Précisez soit toutes les pièces, soit les pièces explicitement nommées.");
  }
  const lightContext = has(text, "lumieres?|eclairage|lampe|led");
  const directRoomOrder = mentioned.some((room) => room.aliases.some((alias) => {
    const name = normalizeAssistantText(alias);
    return new RegExp(`\\b(?:${ORDER_VERBS})\\s+(?:la\\s+|le\\s+|les\\s+)?${name}\\b`).test(text);
  }));
  if (!lightContext && !directRoomOrder && !allHouse) return false;
  const off = has(text, "eteins|eteindre|eteignez|desactive|desactiver|desactivez|arrete|arreter|arretez|off");
  const on = has(text, "allume|allumer|allumez|active|activer|activez|marche|on");
  if (!off && !on) return false;
  const rooms = allHouse ? LIGHT_ROOMS : mentioned;
  rooms.forEach((room) => {
    if (off) add(room.actuator, "off");
    if (on) add(room.actuator, "on");
  });
  return true;
}

function validateActionCompatibility(actions) {
  const seen = new Map();
  for (const item of actions) {
    const scenario = item.type === "scenario"
      ? ASSISTANT_SCENARIOS.find((candidate) => candidate.id === item.id)
      : null;
    const commands = item.type === "scenario" ? scenario?.commands || [] : [item];
    for (const command of commands) {
      if (!command.actuator) continue;
      // `led` et `light_salon` désignent la même zone physique.
      const actuator = canonicalActuator(command.actuator);
      if (seen.has(actuator) && seen.get(actuator) !== command.value) {
        throw new Error("La demande contient des commandes contradictoires.");
      }
      seen.set(actuator, command.value);
    }
  }
}

export function parseAssistantCommands(text, demo = true) {
  const normalized = normalizeAssistantText(text);
  if (!isCommandRequest(normalized)) return [];

  const clauses = splitCommandClauses(normalized);
  if (clauses.length > 1) {
    const actions = [];
    for (const clause of clauses) {
      validateCommandConnectors(clause);
      const clauseActions = parseAssistantCommands(clause, demo);
      if (!clauseActions.length) {
        throw new Error("Une des commandes composées n’a pas été reconnue.");
      }
      for (const item of clauseActions) {
        if (item.type === "scenario") {
          if (!actions.some((existing) => existing.id === item.id)) actions.push(item);
          continue;
        }
        const previous = actions.find((existing) => canonicalActuator(existing.actuator) === canonicalActuator(item.actuator));
        if (previous && previous.value !== item.value) {
          throw new Error("La demande contient des commandes contradictoires.");
        }
        if (!previous) actions.push(item);
      }
    }
    validateActionCompatibility(actions);
    return actions;
  }

  validateCommandConnectors(normalized);
  const commandVerbs = normalized.match(new RegExp(`\\b(?:${ORDER_VERBS})\\b`, "g")) || [];
  if (commandVerbs.length > 1) {
    throw new Error("Plusieurs verbes d’action sans connecteur valide ; utilisez « et », « puis » ou « ensuite ».");
  }
  if (has(normalized, "scenario|scenarios")) {
    const scenarios = ASSISTANT_SCENARIOS.filter((item) => {
      const name = item.id === "alerteAir" ? "alerte air" : normalizeAssistantText(item.id);
      return has(normalized, name);
    });
    if (scenarios.length > 1) throw new Error("Précisez un seul scénario par clause.");
    if (scenarios.length && !(scenarios[0].demo_only && !demo)) {
      return [{ type: "scenario", id: scenarios[0].id }];
    }
    throw new Error("Ce scénario est inconnu ou non disponible en mode connecté.");
  }

  const actions = [];
  const add = (actuator, value) => {
    if (!value) return;
    const key = canonicalActuator(actuator);
    const previous = actions.find((item) => canonicalActuator(item.actuator) === key);
    if (previous && previous.value !== value) throw new Error("La demande contient des commandes contradictoires.");
    if (!previous) actions.push(action(actuator, value));
  };
  const roomLightHandled = parseRoomLightCommands(normalized, add);
  const otherEquipment = [
    "ventilation|ventilateur|air|air conditionne|clim|ventile",
    "arrosage|pompe|irrigation|arrose|arroser|arrosez",
    "alarme|buzzer|sonore",
    "mode|automatisation",
    "porte",
  ].some((pattern) => has(normalized, pattern));
  if (roomLightHandled && otherEquipment) {
    throw new Error("Une clause ne doit contenir qu’un équipement ; utilisez « et », « puis » ou « ensuite ».");
  }

  const lightContext = has(normalized, "lumieres?|eclairage|lampe|led");
  const doorContext = has(normalized, "porte") || !lightContext;
  if (has(normalized, "porte|entree") && doorContext) {
    if (has(normalized, "ferme|fermer|fermez|verrouille|verrouiller|verrouillez|close")) add("door", "closed");
    if (has(normalized, "ouvre|ouvrir|ouvrez|deverrouille|deverrouiller|deverrouillez|open")) add("door", "open");
  }
  if (!roomLightHandled && has(normalized, "lumieres?|eclairage|lampe|led")) {
    if (has(normalized, "eteins|eteindre|eteignez|desactive|desactiver|desactivez|arrete|arreter|arretez|off")) add("led", "off");
    if (has(normalized, "allume|allumer|allumez|active|activer|activez|marche|on")) add("led", "on");
  }
  if (has(normalized, "ventilation|ventilateur|air|air conditionne|clim|ventile")) {
    if (has(normalized, "eteins|eteindre|desactive|desactiver|arrete|arreter|arretez|stoppe|stopper|stoppez|off")) add("fan", "off");
    if (has(normalized, "allume|allumer|active|activer|activez|ventile|ventiler|ventilez|demarre|demarrer|demarrez|marche|on")) add("fan", "on");
  }
  const pumpContext = has(normalized, "arrosage|pompe|irrigation|arrose|arroser|arrosez");
  if (pumpContext) {
    if (has(normalized, "arrete|arreter|arretez|stoppe|stopper|stoppez|desactive|desactiver|desactivez|eteins|off")) add("pump", "off");
    if (has(normalized, "lance|lancer|lancez|demarre|demarrer|demarrez|active|activer|activez|arrose|arroser|arrosez|on")) add("pump", "on");
  }
  if (has(normalized, "alarme|buzzer|sonore")) {
    if (has(normalized, "desactive|desactiver|desactivez|eteins|arrete|arreter|arretez|off")) add("buzzer", "off");
    if (has(normalized, "active|activer|activez|allume|allumer|demarre|demarrer|demarrez|on")) add("buzzer", "on");
  }
  if (has(normalized, "mode|automatisation")) {
    if (has(normalized, "automatique|auto")) add("mode", "auto");
    if (has(normalized, "manuel|manuelle")) add("mode", "manual");
  }
  return actions;
}

function reading(measurements, name, unit = "") {
  const item = measurements?.[name];
  if (!item || item.value === null || item.value === undefined || item.value === "") return "indisponible";
  if (item.unit === "bool" || name === "presence" || name === "door_open") {
    if (typeof item.value === "string" && ["true", "yes", "oui", "open", "opened"].includes(item.value.toLowerCase())) return "oui";
    if (typeof item.value === "string" && ["false", "no", "non", "closed", "close"].includes(item.value.toLowerCase())) return "non";
    const numeric = Number(item.value);
    if (!Number.isFinite(numeric)) return "indisponible";
    return numeric !== 0 ? "oui" : "non";
  }
  const value = Number(item.value);
  if (!Number.isFinite(value)) return String(item.value);
  const formatted = Number.isInteger(value) ? String(value) : value.toFixed(1);
  return `${formatted} ${item.unit || unit}`.trim();
}

function stateOf(house) {
  const device = house?.device || {};
  const state = device.state || {};
  return {
    device,
    state,
    actuators: house?.actuators || state.actuators || {},
    measurements: house?.measurements || {},
  };
}

function roomLightAnswer(actuators, selectedRoom = null) {
  const hasState = actuators?.led !== undefined || LIGHT_ROOMS.some((room) => isRoomLightActuator(room.actuator) && actuators?.[room.actuator] !== undefined);
  if (!hasState) return "état des lumières indisponible";
  const rooms = selectedRoom ? [selectedRoom] : LIGHT_ROOMS;
  const legacyOn = actuators?.led === true || actuators?.led === "on";
  return rooms.map((room) => `${room.label} : ${getRoomLightState(actuators, room.id, legacyOn) ? "allumée" : "éteinte"}`).join(" · ");
}

export function localHouseSummary(house) {
  const { device, state, actuators, measurements } = stateOf(house);
  const parts = [`ESP32 ${device.online ? "en ligne" : "hors ligne"}`, `mode ${state.mode || "indisponible"}`];
  [
    ["temperature", "température", "°C"], ["humidity", "humidité", "%"],
    ["light", "luminosité", "lux"], ["presence", "présence", ""],
    ["gas", "indice de gaz", "/100"], ["distance", "distance", "cm"],
    ["door_open", "porte", ""], ["soil_moisture", "humidité du sol", "%"], ["pm25", "PM2.5", "µg/m³"],
  ].forEach(([name, label, unit]) => {
    const value = reading(measurements, name, unit);
    if (value !== "indisponible") parts.push(`${label} : ${value}`);
  });
  parts.push(`porte commandée : ${actuators.door || "indisponible"}`, `arrosage : ${actuators.pump || "indisponible"}`);
  if (actuators?.led !== undefined || LIGHT_ROOMS.some((room) => actuators?.[room.actuator] !== undefined)) {
    parts.push(`lumières : ${roomLightAnswer(actuators)}`);
  }
  return `${parts.join(" ; ")}.`;
}

export function localHouseAnswer(message, house) {
  const text = normalizeAssistantText(message);
  const { state, actuators, measurements } = stateOf(house);
  const answer = (name, label, unit = "") => {
    const value = reading(measurements, name, unit);
    return value === "indisponible" ? `${label} : mesure indisponible ou non autorisée.` : `${label} actuelle : ${value}.`;
  };
  if (has(text, "temperature|temp") && !has(text, "humidite")) return answer("temperature", "Température");
  if (has(text, "humidite") && has(text, "sol|jardin")) return answer("soil_moisture", "Humidité du sol", "%");
  if (has(text, "humidite")) return answer("humidity", "Humidité");
  const selectedLightRoom = LIGHT_ROOMS.find((room) => room.aliases.some((alias) => has(text, normalizeAssistantText(alias))));
  if (has(text, "lumiere|lumieres|eclairage|eclairee|eclaire|allumee|allumees|eteinte|eteintes") && (selectedLightRoom || has(text, "pieces|maison|etat|lumieres|eclairee|allumee"))) {
    return `Éclairage : ${roomLightAnswer(actuators, selectedLightRoom)}.`;
  }
  if (has(text, "luminosite|lumiere|lux")) return answer("light", "Luminosité", "lux");
  if (has(text, "presence|occupee|occupe|occupation")) {
    const value = reading(measurements, "presence");
    return value === "indisponible" ? "Présence : mesure indisponible." : `Présence détectée : ${value}.`;
  }
  if (has(text, "porte|entree")) return `Contact de la porte : ${reading(measurements, "door_open")} ; commande actuelle : ${actuators.door || "indisponible"}.`;
  if (has(text, "pm2 5|pm25|particules|gaz|qualite de l air|air")) {
    if (has(text, "pm2 5|pm25|particules")) return answer("pm25", "Particules fines PM2.5", "µg/m³");
    return answer("gas", "Indice de gaz", "/100");
  }
  if (has(text, "distance")) return answer("distance", "Distance", "cm");
  if (has(text, "mode|automatique|manuel")) return `Mode de la maison : ${state.mode || "indisponible"}.`;
  if (has(text, "arrosage|pompe|jardin")) return `Arrosage : ${actuators.pump || "indisponible"}. ${localHouseSummary(house)}`;
  if (has(text, "energie|solaire|solar")) return "Aucune mesure de production solaire n’est fournie dans cet instantané ; je ne l’invente pas.";
  return localHouseSummary(house);
}

function commandReply(actions) {
  const labels = actions.map((item) => {
    if (item.type === "scenario") return ASSISTANT_SCENARIOS.find((scenario) => scenario.id === item.id)?.label || item.id;
    return ALL_ASSISTANT_COMMANDS.find((command) => command.actuator === item.actuator && command.value === item.value)?.label
      || `${item.actuator} ${item.value}`;
  });
  return `Commande reconnue : ${labels.join(", ")}. Je la transmets au circuit de la maison.`;
}

export function localAssistantResponse(message, house, { demo = true } = {}) {
  let actions;
  try {
    actions = parseAssistantCommands(message, demo);
  } catch (error) {
    return { reply: error.message, actions: [], provider: "local", error: true };
  }
  const base = { actions, action: actions[0] || null, gemini_configured: false };
  if (actions.length) return { ...base, reply: commandReply(actions), provider: "local", demo };
  const text = normalizeAssistantText(message);
  if (has(text, "commandes|liste|aide")) {
    return {
      ...base,
      reply: "Voici le catalogue complet des commandes et des questions d’état.",
      commands: { commands: ALL_ASSISTANT_COMMANDS, scenarios: ASSISTANT_SCENARIOS, info_questions: ASSISTANT_INFO_QUESTIONS, gemini_configured: false, model: "local" },
      provider: "local",
      demo,
    };
  }
  if (isCommandRequest(text)) {
    return {
      ...base,
      reply: "Je n’ai pas reconnu cette commande. Consultez le catalogue des formulations acceptées.",
      commands: { commands: ALL_ASSISTANT_COMMANDS, scenarios: ASSISTANT_SCENARIOS, info_questions: ASSISTANT_INFO_QUESTIONS, gemini_configured: false, model: "local" },
      provider: "local",
      demo,
    };
  }
  return { ...base, reply: `${demo ? "Simulation locale : " : ""}${localHouseAnswer(message, house)}`, provider: "local", fallback: true, demo };
}
