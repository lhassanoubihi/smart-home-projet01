import { DISTRIBUTED_SENSORS, sensorWorldPosition } from "./villaLayout.js";

// Un module physique peut mesurer plusieurs grandeurs (le DHT22, par exemple).
// Les positions, broches et trajets restent ceux du plan d implantation partagé.
const DEFINITIONS = {
  dht: {
    label: "Température & humidité",
    measurementKeys: ["temperature", "humidity"],
    meaning: "Mesure la température et l’humidité de la chambre avec le DHT22.",
    tone: "amber",
  },
  ldr: {
    label: "Luminosité",
    measurementKeys: ["light"],
    meaning: "Mesure la lumière ambiante du salon en lux avec le capteur LDR.",
    tone: "gold",
  },
  pir: {
    label: "Présence",
    measurementKeys: ["presence"],
    meaning: "Détecte un mouvement à l’entrée avec le capteur PIR.",
    tone: "green",
  },
  sr04: {
    label: "Distance",
    measurementKeys: ["distance"],
    meaning: "Mesure la distance devant le bureau en centimètres avec l’ultrason HC-SR04.",
    tone: "violet",
  },
  mq2: {
    label: "Gaz · MQ-2",
    measurementKeys: ["gas"],
    meaning: "Détecte les gaz combustibles dans la cuisine et alimente l’alerte air de la maison.",
    tone: "mint",
  },
  soil: {
    label: "Humidité du sol",
    measurementKeys: ["soil_moisture"],
    meaning: "Mesure l’humidité du massif du jardin pour piloter l’arrosage.",
    tone: "blue",
  },
  pm25: {
    label: "Particules PM2.5",
    measurementKeys: ["pm25"],
    meaning: "Estime les particules fines dans la salle de bain ; vérifier la calibration du module.",
    tone: "slate",
  },
  contact: {
    label: "Contact de porte",
    measurementKeys: ["door_open"],
    meaning: "Indique si la porte d’entrée est ouverte ou fermée grâce au contact magnétique.",
    tone: "slate",
  },
};

export const ESP32_SENSORS = DISTRIBUTED_SENSORS.map((module) => ({
  ...module,
  ...DEFINITIONS[module.id],
  // `label` reste le nom matériel utilisé sur le plan et dans la scène.
  // La description lisible est séparée pour ne pas casser les identifiants
  // partagés avec le firmware et les tests de câblage.
  label: module.label,
  hardware: module.label,
  moduleLabel: module.label,
  measurementLabel: DEFINITIONS[module.id].label,
}));

export const ESP32_SENSOR_BY_ID = Object.fromEntries(
  ESP32_SENSORS.map((sensor) => [sensor.id, sensor]),
);

const BOOLEAN_LABELS = {
  presence: { true: "Détectée", false: "Aucune présence" },
  door_open: { true: "Ouverte", false: "Fermée" },
};

function hasValue(reading) {
  if (!reading || reading.value === null || reading.value === undefined) return false;
  if (typeof reading.value === "string" && !reading.value.trim()) return false;
  if (typeof reading.value === "number" && !Number.isFinite(reading.value)) return false;
  return true;
}

function booleanValue(value) {
  if (value === true || value === 1 || value === "1") return true;
  if (value === false || value === 0 || value === "0") return false;
  if (typeof value === "string") {
    if (["true", "yes", "oui", "open", "opened"].includes(value.toLowerCase())) return true;
    if (["false", "no", "non", "closed", "close"].includes(value.toLowerCase())) return false;
  }
  return null;
}

export function formatEsp32Measurement(key, reading) {
  if (!hasValue(reading)) return "—";
  const value = reading.value;
  if (key in BOOLEAN_LABELS) {
    const boolean = booleanValue(value);
    return boolean === null ? String(value) : BOOLEAN_LABELS[key][String(boolean)];
  }
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return String(value);
  const rounded = Number.isInteger(numeric) ? String(numeric) : numeric.toFixed(1);
  const unit = key === "gas"
    ? "/100"
    : reading.unit || {
      temperature: "°C",
      humidity: "%",
      light: "lux",
      distance: "cm",
      soil_moisture: "%",
      pm25: "µg/m³",
    }[key] || "";
  return `${rounded}${unit ? ` ${unit}` : ""}`.trim();
}

export function getEsp32SensorState(sensor, measurements = {}, { online = true } = {}) {
  const readings = sensor.measurementKeys.map((key) => ({
    key,
    reading: measurements?.[key],
    available: hasValue(measurements?.[key]),
  }));
  const available = readings.some((item) => item.available);
  const isOnline = online !== false;
  const active = isOnline && available;
  const value = available
    ? readings.map((item) => formatEsp32Measurement(item.key, item.reading)).join(" · ")
    : "—";
  return {
    active,
    available,
    online: isOnline,
    value,
    // Un état booléen à zéro est une mesure valide, pas un capteur inactif.
    // « Inactif » signifie ici qu'aucune mesure exploitable n'est reçue ou que
    // le contrôleur est hors ligne ; il ne préjuge pas du diagnostic matériel.
    status: active ? "Actif" : "Inactif",
    reason: !isOnline ? "Contrôleur hors ligne" : available ? "Mesure reçue" : "Aucune mesure reçue",
    readings,
  };
}

export function getEsp32SensorMarkerPosition(sensor, lift = 0.34) {
  const position = sensorWorldPosition(sensor);
  return { ...position, y: position.y + lift };
}
