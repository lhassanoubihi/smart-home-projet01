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
