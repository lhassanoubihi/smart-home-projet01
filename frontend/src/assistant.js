// Catalogue et compréhension locale utilisés en démonstration. En mode
// connecté, backend/assistant.py est la source des actions autorisées.
export const ASSISTANT_COMMANDS = [
  { actuator: "led", value: "on", label: "Allumer l’éclairage", example: "Allume la lumière", feature: null },
  { actuator: "led", value: "off", label: "Éteindre l’éclairage", example: "Éteins la lumière", feature: null },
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

export const ASSISTANT_INFO_QUESTIONS = [
  "Quelle est la température actuelle ?",
  "La maison est-elle occupée ?",
  "La porte est-elle ouverte ?",
  "Quel est le taux d’humidité ?",
  "Quelle est la qualité de l’air ?",
  "Quelle est l’humidité du sol ?",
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

export function parseAssistantCommands(text, demo = true) {
  const normalized = normalizeAssistantText(text);
  if (!isCommandRequest(normalized)) return [];

  if (has(normalized, "scenario|scenarios")) {
    const scenario = ASSISTANT_SCENARIOS.find((item) => {
      if (item.demo_only && !demo) return false;
      const name = item.id === "alerteAir" ? "alerte air" : normalizeAssistantText(item.id);
      return has(normalized, name);
    });
    if (scenario) return [{ type: "scenario", id: scenario.id }];
    return [];
  }

  const actions = [];
  const add = (actuator, value) => {
    if (!value) return;
    const previous = actions.find((item) => item.actuator === actuator);
    if (previous && previous.value !== value) throw new Error("La demande contient des commandes contradictoires.");
    if (!previous) actions.push(action(actuator, value));
  };

  if (has(normalized, "porte|entree")) {
    if (has(normalized, "ferme|fermer|fermez|verrouille|verrouiller|verrouillez|close")) add("door", "closed");
    if (has(normalized, "ouvre|ouvrir|ouvrez|deverrouille|deverrouiller|deverrouillez|open")) add("door", "open");
  }
  if (has(normalized, "lumiere|eclairage|lampe|led")) {
    if (has(normalized, "eteins|eteindre|eteignez|desactive|desactiver|desactivez|arrete|arreter|arretez|off")) add("led", "off");
    if (has(normalized, "allume|allumer|allumez|active|activer|activez|marche|on")) add("led", "on");
  }
  if (has(normalized, "ventilation|ventilateur|air|air conditionne|clim|ventile")) {
    if (has(normalized, "eteins|eteindre|desactive|desactiver|arrete|arreter|arretez|stoppe|stopper|stoppez|off")) add("fan", "off");
    if (has(normalized, "allume|allumer|active|activer|activez|ventile|ventiler|ventilez|demarre|demarrer|demarrez|marche|on")) add("fan", "on");
  }
  if (has(normalized, "arrosage|pompe|jardin|irrigation")) {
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
    return ASSISTANT_COMMANDS.find((command) => command.actuator === item.actuator && command.value === item.value)?.label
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
      commands: { commands: ASSISTANT_COMMANDS, scenarios: ASSISTANT_SCENARIOS, info_questions: ASSISTANT_INFO_QUESTIONS, gemini_configured: false, model: "local" },
      provider: "local",
      demo,
    };
  }
  if (isCommandRequest(text)) {
    return {
      ...base,
      reply: "Je n’ai pas reconnu cette commande. Consultez le catalogue des formulations acceptées.",
      commands: { commands: ASSISTANT_COMMANDS, scenarios: ASSISTANT_SCENARIOS, info_questions: ASSISTANT_INFO_QUESTIONS, gemini_configured: false, model: "local" },
      provider: "local",
      demo,
    };
  }
  return { ...base, reply: `${demo ? "Simulation locale : " : ""}${localHouseAnswer(message, house)}`, provider: "local", fallback: true, demo };
}
