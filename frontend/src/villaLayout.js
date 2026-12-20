// Coordonnées partagées par le plan SVG et la scène Three.js.
// Les nombres sont les coordonnées du dessin d'origine (pas les mètres).
export const PLAN_SCALE = 0.017;
export const PLAN_CENTER_X = 481.5;
export const PLAN_CENTER_Y = 278;
export const VILLA_LEFT_PLAN = -175;
export const VILLA_RIGHT_PLAN = 1138;
export const FLOOR_HEIGHT = 0.16;
export const WALL_HEIGHT = 2.65;

export const planX = (value) => (value - PLAN_CENTER_X) * PLAN_SCALE;
export const planZ = (value) => (value - PLAN_CENTER_Y) * PLAN_SCALE;
export const planToWorldX = (value) => value / PLAN_SCALE + PLAN_CENTER_X;
export const planToWorldZ = (value) => value / PLAN_SCALE + PLAN_CENTER_Y;

export const POOL_POSITION = { x: -3.7, z: 5.8, width: 4.4, depth: 1.8 };
export const POOL_PLAN_POSITION = {
  x: planToWorldX(POOL_POSITION.x) - (POOL_POSITION.width / PLAN_SCALE) / 2,
  y: planToWorldZ(POOL_POSITION.z) - (POOL_POSITION.depth / PLAN_SCALE) / 2,
  width: POOL_POSITION.width / PLAN_SCALE,
  height: POOL_POSITION.depth / PLAN_SCALE,
};

// These rectangles are the exact floor footprints used by createHouseScene.
// Keep the core rooms and the two furnished wings in one source of truth.
export const VILLA_PLAN_ROOMS = [
  { id: "chambre", label: "CHAMBRE", x: VILLA_LEFT_PLAN, y: 68, width: 300, height: 212, texture: "wood-floor" },
  { id: "bureau", label: "BUREAU", x: VILLA_LEFT_PLAN, y: 280, width: 300, height: 208, texture: "wood-floor" },
  { id: "salon", label: "SALON", x: 125, y: 68, width: 380, height: 420, texture: "wood-floor" },
  { id: "cuisine", label: "CUISINE", x: 513, y: 68, width: 325, height: 208, texture: "tile-floor" },
  { id: "gite", label: "GÎTE", x: 838, y: 68, width: 300, height: 212, texture: "tile-floor" },
  { id: "entree", label: "ENTRÉE", x: 513, y: 284, width: 145, height: 204, texture: "hall-floor" },
  { id: "salleDeBain", label: "SALLE DE BAIN", x: 666, y: 284, width: 172, height: 204, texture: "bath-floor" },
  { id: "garage", label: "GARAGE", x: 838, y: 280, width: 300, height: 208, texture: "garage-floor" },
];

export const FULL_VIEW = [-230, 30, 1420, 780];
export const ROOM_VIEWS = {
  overview: FULL_VIEW,
  chambre: [-195, 48, 340, 252],
  bureau: [-195, 260, 340, 248],
  salon: [105, 48, 424, 455],
  cuisine: [489, 48, 369, 250],
  gite: [818, 48, 340, 252],
  entree: [489, 260, 193, 248],
  salleDeBain: [642, 260, 216, 248],
  garage: [818, 260, 340, 248],
  piscine: [-40, 500, 650, 285],
  jardin: [-230, 500, 1420, 285],
};

export const VILLA_SCENES = [
  "chambre", "bureau", "salon", "cuisine", "gite", "entree", "salleDeBain", "garage", "piscine", "jardin",
];

// Le boîtier de commande reste unique, mais les modules de mesure sont
// déportés dans les pièces. Les coordonnées sont celles du plan SVG ; la
// conversion en mètres se fait dans hardwareScene.js.
export const SENSOR_CONTROLLER = {
  id: "esp32-controller",
  plan: { x: 300, y: 68 },
  rotation: 0,
  connectionHeight: 0.92,
  label: "ESP32 · CONTRÔLE",
};

const powerWires = (signal, supply = "3V3") => [
  { pin: supply, color: "red" },
  { pin: "GND", color: "black" },
  ...signal,
];

// Les huit modules ne sont plus empilés sur le panneau. Les fils reprennent
// exactement les broches de firmware/diagram.json ; les trajets passent dans
// des gaines au plafond ou le long des murs extérieurs.
export const DISTRIBUTED_SENSORS = [
  {
    id: "dht", type: "dht", roomId: "chambre", roomLabel: "Chambre",
    label: "DHT22", subtitle: "D4 · 3V3", mount: "Mur arrière · chambre",
    plan: { x: -120, y: 68 }, height: 1.45, mountOffset: 0.17, rotation: 0,
    wires: powerWires([{ pin: "D4", color: "green" }]),
    route: [
      { x: -120, y: 68, h: 1.45 }, { x: -120, y: 68, h: 2.48 },
      { x: 300, y: 68, h: 2.48 }, { x: 300, y: 68, h: 0.92 },
    ],
  },
  {
    id: "ldr", type: "ldr", roomId: "salon", roomLabel: "Salon",
    label: "LDR", subtitle: "D34 · 3V3", mount: "Mur arrière · salon",
    plan: { x: 460, y: 68 }, height: 1.65, mountOffset: 0.17, rotation: 0,
    wires: powerWires([{ pin: "D34", color: "green" }]),
    route: [
      { x: 460, y: 68, h: 1.65 }, { x: 460, y: 68, h: 2.48 },
      { x: 300, y: 68, h: 2.48 }, { x: 300, y: 68, h: 0.92 },
    ],
  },
  {
    id: "pir", type: "pir", roomId: "entree", roomLabel: "Entrée",
    label: "PIR", subtitle: "D27 · VIN", mount: "Cloison · entrée",
    plan: { x: 662, y: 390 }, height: 1.35, mountOffset: 0.17, rotation: -Math.PI / 2,
    wires: powerWires([{ pin: "D27", color: "green" }], "VIN"),
    route: [
      { x: 662, y: 390, h: 1.35 }, { x: 662, y: 390, h: 2.48 },
      { x: 662, y: 250, h: 2.48 }, { x: 300, y: 250, h: 2.48 },
      { x: 300, y: 68, h: 2.48 }, { x: 300, y: 68, h: 0.92 },
    ],
  },
  {
    id: "sr04", type: "sr04", roomId: "bureau", roomLabel: "Bureau",
    label: "HC-SR04", subtitle: "D26 / D33 · VIN", mount: "Mur latéral · bureau",
    plan: { x: -175, y: 385 }, height: 1.25, mountOffset: 0.17, rotation: Math.PI / 2,
    wires: powerWires([
      { pin: "D26", color: "green" }, { pin: "D33", color: "green" },
    ], "VIN"),
    route: [
      { x: -175, y: 385, h: 1.25 }, { x: -175, y: 385, h: 2.48 },
      { x: -175, y: 250, h: 2.48 }, { x: 300, y: 250, h: 2.48 },
      { x: 300, y: 68, h: 2.48 }, { x: 300, y: 68, h: 0.92 },
    ],
  },
  {
    id: "mq2", type: "mq2", roomId: "cuisine", roomLabel: "Cuisine",
    label: "MQ-2", subtitle: "D35 · VIN", mount: "Cloison · cuisine",
    plan: { x: 509, y: 210 }, height: 1.35, mountOffset: 0.17, rotation: Math.PI / 2,
    wires: powerWires([{ pin: "D35", color: "green" }], "VIN"),
    route: [
      { x: 509, y: 210, h: 1.35 }, { x: 509, y: 210, h: 2.48 },
      { x: 300, y: 210, h: 2.48 }, { x: 300, y: 68, h: 2.48 },
      { x: 300, y: 68, h: 0.92 },
    ],
  },
  {
    id: "soil", type: "soil", roomId: "jardin", roomLabel: "Jardin",
    label: "SOL", subtitle: "GPIO36/VP · 3V3", mount: "Massif · jardin",
    plan: { x: -120, y: 650 }, height: 0.32, rotation: 0,
    wires: powerWires([{ pin: "VP", color: "green" }]),
    route: [
      { x: -120, y: 650, h: 0.32 }, { x: -120, y: 510, h: 0.32 },
      { x: -120, y: 510, h: 2.48 }, { x: 300, y: 510, h: 2.48 },
      { x: 300, y: 68, h: 2.48 }, { x: 300, y: 68, h: 0.92 },
    ],
  },
  {
    id: "pm25", type: "pm25", roomId: "salleDeBain", roomLabel: "Salle de bain",
    label: "PM2.5", subtitle: "GPIO39/VN · VIN", mount: "Cloison · salle de bain",
    plan: { x: 838, y: 390 }, height: 1.75, mountOffset: 0.17, rotation: -Math.PI / 2,
    wires: powerWires([{ pin: "VN", color: "green" }], "VIN"),
    route: [
      { x: 838, y: 390, h: 1.75 }, { x: 838, y: 390, h: 2.48 },
      { x: 838, y: 250, h: 2.48 }, { x: 300, y: 250, h: 2.48 },
      { x: 300, y: 68, h: 2.48 }, { x: 300, y: 68, h: 0.92 },
    ],
  },
  {
    id: "contact", type: "contact", roomId: "entree", roomLabel: "Entrée",
    label: "PORTE", subtitle: "D32 · GND", mount: "Dormant · porte d’entrée",
    plan: { x: 575, y: 488 }, height: 1.35, mountOffset: 0.17, rotation: Math.PI,
    wires: [
      { pin: "D32", color: "green" }, { pin: "GND", color: "black" },
    ],
    route: [
      { x: 575, y: 488, h: 1.35 }, { x: 575, y: 450, h: 2.48 },
      { x: 300, y: 450, h: 2.48 }, { x: 300, y: 68, h: 2.48 },
      { x: 300, y: 68, h: 0.92 },
    ],
  },
];

export const SENSOR_CABLE_ROUTES = Object.fromEntries(
  DISTRIBUTED_SENSORS.map((sensor) => [sensor.id, sensor.route]),
);

export function sensorFrontVector(sensor) {
  return { x: Math.sin(sensor.rotation), z: Math.cos(sensor.rotation) };
}

export function sensorWorldPosition(sensor, frontOffset = sensor.mountOffset ?? 0.08) {
  const front = sensorFrontVector(sensor);
  return {
    x: planX(sensor.plan.x) + front.x * frontOffset,
    y: FLOOR_HEIGHT + sensor.height,
    z: planZ(sensor.plan.y) + front.z * frontOffset,
  };
}

// Les lampes du plan sont également rattachées à une zone, y compris les
// deux zones extérieures qui n'ont pas de rectangle dans VILLA_PLAN_ROOMS.
export const PLAN_LIGHT_FIXTURES = [
  { id: "salon-lampe", roomId: "salon", x: 448, y: 168 },
  { id: "cuisine-lampe", roomId: "cuisine", x: 781, y: 174 },
  { id: "entree-lampe", roomId: "entree", x: 625, y: 414 },
  { id: "salle-de-bain-lampe", roomId: "salleDeBain", x: 802, y: 397 },
  { id: "chambre-lampe", roomId: "chambre", x: -25, y: 125 },
  { id: "bureau-lampe", roomId: "bureau", x: -25, y: 330 },
  { id: "gite-lampe", roomId: "gite", x: 988, y: 125 },
  { id: "garage-lampe", roomId: "garage", x: 988, y: 330 },
  {
    id: "piscine-lampe", roomId: "piscine",
    x: POOL_PLAN_POSITION.x + POOL_PLAN_POSITION.width / 2,
    y: POOL_PLAN_POSITION.y + POOL_PLAN_POSITION.height / 2,
  },
  { id: "jardin-lampe", roomId: "jardin", x: 575, y: 650 },
];

// Les anciennes données de la piscine restent exportées pour les clients qui
// utilisent encore light_piscine, mais elle n'est pas dans la maquette Haven.
export const VISIBLE_PLAN_LIGHT_FIXTURES = PLAN_LIGHT_FIXTURES.filter(
  (fixture) => fixture.roomId !== "piscine",
);
