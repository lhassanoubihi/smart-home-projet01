// Zones d’éclairage partagées par le tableau de bord, l’assistant et la villa 3D.
// `led` reste l’identifiant historique du salon pour les anciens appareils.
export const LIGHT_ROOMS = [
  { id: "salon", label: "Salon", actuator: "light_salon", phrase: "du salon", aliases: ["salon"] },
  { id: "cuisine", label: "Cuisine", actuator: "light_cuisine", phrase: "de la cuisine", aliases: ["cuisine"] },
  { id: "salleDeBain", label: "Salle de bain", actuator: "light_salle_de_bain", phrase: "de la salle de bain", aliases: ["salle de bain", "salle de bains"] },
  { id: "entree", label: "Entrée", actuator: "light_entree", phrase: "de l’entrée", aliases: ["entree", "entrée"] },
  { id: "chambre", label: "Chambre", actuator: "light_chambre", phrase: "de la chambre", aliases: ["chambre", "chambres"] },
  { id: "bureau", label: "Bureau", actuator: "light_bureau", phrase: "du bureau", aliases: ["bureau"] },
  { id: "gite", label: "Gîte", actuator: "light_gite", phrase: "du gîte", aliases: ["gite", "gîte"] },
  { id: "garage", label: "Garage", actuator: "light_garage", phrase: "du garage", aliases: ["garage"] },
  { id: "jardin", label: "Jardin", actuator: "light_jardin", phrase: "du jardin", aliases: ["jardin"] },
  { id: "piscine", label: "Piscine", actuator: "light_piscine", phrase: "de la piscine", aliases: ["piscine"] },
];

// Le catalogue MQTT conserve la zone historique de la piscine pour les
// anciennes commandes. La maquette Haven sans piscine n'affiche que les
// neuf autres zones, sans supprimer la compatibilite API/MQTT.
export const VISIBLE_LIGHT_ROOMS = LIGHT_ROOMS.filter((room) => room.id !== "piscine");

export const LIGHT_ROOM_BY_ID = Object.fromEntries(LIGHT_ROOMS.map((room) => [room.id, room]));
export const LIGHT_ROOM_ACTUATORS = LIGHT_ROOMS.map((room) => room.actuator);
export const LIGHT_ACTUATOR_SET = new Set(LIGHT_ROOM_ACTUATORS);

export function isRoomLightActuator(actuator) {
  return LIGHT_ACTUATOR_SET.has(actuator);
}

export function isLightOn(value) {
  return value === true || value === "on" || value === 1 || value === "1";
}

export function getRoomLightState(actuators = {}, roomId, legacyOn = false) {
  const room = LIGHT_ROOM_BY_ID[roomId];
  if (!room) return false;
  const value = actuators?.[room.actuator];
  if (value !== undefined && value !== null && value !== "") return isLightOn(value);
  // Les anciens ESP32 ne publient que `led` : il pilote le salon. Une zone
  // absente n'est jamais inventée à partir de cet état global.
  const legacyValue = actuators?.led;
  if (room.id === "salon" && legacyValue !== undefined && legacyValue !== null && legacyValue !== "") {
    return isLightOn(legacyValue);
  }
  return room.id === "salon" && Boolean(legacyOn);
}

export function mergeLightActuators(actual = {}, optimistic = {}) {
  const merged = { ...actual };
  Object.entries(optimistic).forEach(([actuator, value]) => {
    if (actuator === "led" || isRoomLightActuator(actuator)) {
      merged[actuator] = isLightOn(value) ? "on" : "off";
    }
  });
  // Une commande historique `led` et sa variante `light_salon` désignent la
  // même zone. Les neuf autres identifiants restent totalement indépendants.
  if (optimistic.led !== undefined) merged.light_salon = merged.led;
  if (optimistic.light_salon !== undefined) merged.led = merged.light_salon;
  return merged;
}

export function getRoomLightStates(actuators = {}, legacyOn = false) {
  return Object.fromEntries(
    LIGHT_ROOMS.map((room) => [room.id, getRoomLightState(actuators, room.id, legacyOn)]),
  );
}

export function roomLightLabel(actuator) {
  const room = LIGHT_ROOMS.find((candidate) => candidate.actuator === actuator);
  return room ? `lumière · ${room.label}` : actuator;
}
