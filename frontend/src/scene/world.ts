import {
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  CurvePath,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  HemisphereLight,
  IcosahedronGeometry,
  LineCurve3,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  PointLight,
  Points,
  PointsMaterial,
  RepeatWrapping,
  Scene,
  ShadowMaterial,
  SRGBColorSpace,
  SphereGeometry,
  TorusGeometry,
  Texture,
  TubeGeometry,
  Vector3,
} from "three";
import type {
  Material,
  MeshStandardMaterialParameters,
  Object3D,
  Scene as ThreeScene,
} from "three";
import type { HomeState, LightZone } from "../store";
import { ESP32_SENSORS, getEsp32SensorState } from "../esp32Sensors.js";
import { HARDWARE_CONTROLLER, hardwareIsOn } from "../hardware";
import { HAVEN_DEVICE_LINK_COUNT, HAVEN_DEVICE_LINKS, HAVEN_SENSOR_WIRE_COUNT, HAVEN_TOTAL_WIRE_COUNT } from "../havenNetwork";
import { ESP32_CONTROLLER_ANCHOR, ESP32_CONTROLLER_HOTSPOT, HOTSPOTS, SENSOR_ANCHORS } from "./layout";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

const GROUND = 0.3;
const FLOOR = 0.65;

interface PracticalLightConfig {
  position: [number, number, number];
  color: string;
  intensity: number;
  distance: number;
}

const PRACTICAL_LIGHTS: Record<LightZone, PracticalLightConfig> = {
  living: { position: [-4.3, 2.2, 2.84], color: "#ffce9a", intensity: 4.4, distance: 6 },
  kitchen: { position: [-2.95, 2.26, -1.38], color: "#ffd0a0", intensity: 6.2, distance: 6.4 },
  dining: { position: [-0.45, 2.22, 1.72], color: "#ffd0a0", intensity: 4.8, distance: 5.6 },
  bedroom: { position: [2.84, 1.86, -2.45], color: "#ffc993", intensity: 3.8, distance: 5.4 },
  garden: { position: [-1.35, 1.2, 5.35], color: "#ffc285", intensity: 4.2, distance: 7.5 },
  pool: { position: [7.0, 0.78, 2.45], color: "#7fe4ee", intensity: 3.6, distance: 4.6 },
};

const SUN_COLORS = { day: new Color("#fff2dd"), dusk: new Color("#ffbd86"), night: new Color("#a4b6ff") };
const FILL_COLORS = { day: new Color("#dbe9ff"), dusk: new Color("#d8dcff"), night: new Color("#8aa0c8") };
const HEMISPHERE_SKY_COLORS = { day: new Color("#e9f0f4"), dusk: new Color("#ffe0c4"), night: new Color("#34425d") };
const HEMISPHERE_GROUND_COLORS = { day: new Color("#c0af99"), dusk: new Color("#92847c"), night: new Color("#232829") };

type Materials = Record<string, MeshStandardMaterial>;
export interface HavenWorld {
  scene: ThreeScene;
  plot: Group;
  materials: Materials;
  bulbs: Record<string, MeshStandardMaterial[]>;
  lights: Record<string, PointLight>;
  trees: Group[];
  sprinklers: Points[];
  water?: Mesh<PlaneGeometry, MeshStandardMaterial>;
  gateLeft?: Group;
  gateRight?: Group;
  shadePanel?: Mesh;
  cameraHead?: Group;
  cameraLed?: MeshBasicMaterial;
  speakerRing?: Mesh<TorusGeometry, MeshBasicMaterial>;
  irrigation?: Group;
  ventilationRotor?: Group;
  sensorModules: Group[];
  sensorLeds: Record<string, MeshBasicMaterial>;
  sensorCables: Mesh[];
  sensorWireCount: number;
  deviceCables: Mesh[];
  deviceWireCount: number;
  esp32Controller?: Group;
  controllerLed?: MeshBasicMaterial;
  thermostatScreen?: MeshStandardMaterial;
  hemisphere?: HemisphereLight;
  sun?: DirectionalLight;
  fill?: DirectionalLight;
}

export const HAVEN_HOTSPOTS = {
  ...HOTSPOTS,
  "esp32-controller": ESP32_CONTROLLER_HOTSPOT,
  ...Object.fromEntries(
    Object.entries(SENSOR_ANCHORS).map(([id, anchor]) => [id, anchor.position]),
  ),
};

function standard(color: string, options: MeshStandardMaterialParameters = {}): MeshStandardMaterial {
  return new MeshStandardMaterial({ color, roughness: 0.82, ...options });
}

function box(parent: Object3D, width: number, height: number, depth: number, x: number, y: number, z: number, material: Material, radius = 0): Mesh {
  const safeRadius = radius > 0 ? Math.min(radius, width / 3, height / 3, depth / 3) : 0;
  const geometry = safeRadius
    ? new RoundedBoxGeometry(width, height, depth, 3, safeRadius)
    : new BoxGeometry(width, height, depth);
  const mesh = new Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function cylinder(parent: Object3D, top: number, bottom: number, height: number, segments: number, x: number, y: number, z: number, material: Material): Mesh {
  const mesh = new Mesh(new CylinderGeometry(top, bottom, height, segments), material);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function sphere(parent: Object3D, radius: number, x: number, y: number, z: number, material: Material, detail = 16): Mesh {
  const mesh = new Mesh(new SphereGeometry(radius, detail, Math.max(8, detail / 2)), material);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  parent.add(mesh);
  return mesh;
}

function group(parent: Object3D, x = 0, y = 0, z = 0): Group {
  const result = new Group();
  result.position.set(x, y, z);
  parent.add(result);
  return result;
}

function mark<T extends Object3D>(object: T, key: string, value: unknown): T {
  object.userData[key] = value;
  return object;
}

function texture(kind: string): CanvasTexture | null {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const context = canvas.getContext("2d");
  if (!context) return null;
  if (kind === "grass") {
    context.fillStyle = "#a4b58c";
    context.fillRect(0, 0, 512, 512);
    let seed = 41;
    const random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    for (let index = 0; index < 2800; index += 1) {
      const x = random() * 512;
      const y = random() * 512;
      context.strokeStyle = ["#6f8a63", "#9caf92", "#7d966f", "#a9b99a"][index % 4];
      context.globalAlpha = 0.25 + random() * 0.35;
      context.beginPath();
      context.moveTo(x, y);
      context.quadraticCurveTo(x + 2, y - 5, x + (random() - 0.5) * 5, y - 9);
      context.stroke();
    }
    context.globalAlpha = 1;
  } else if (kind === "floor") {
    context.fillStyle = "#d4b18a";
    context.fillRect(0, 0, 512, 512);
    for (let row = 0; row < 8; row += 1) {
      context.fillStyle = ["#d4b18a", "#ceaa82", "#dbb992", "#c9a37c"][row % 4];
      context.fillRect(0, row * 64, 512, 62);
      context.strokeStyle = "rgba(83,57,38,.22)";
      context.beginPath();
      context.moveTo(0, row * 64 + 63);
      context.lineTo(512, row * 64 + 63);
      context.stroke();
      for (let line = 0; line < 4; line += 1) {
        context.strokeStyle = "rgba(111,75,46,.12)";
        context.beginPath();
        context.moveTo(0, row * 64 + 12 + line * 11);
        context.bezierCurveTo(150, row * 64 + 4 + line * 12, 340, row * 64 + 22 + line * 8, 512, row * 64 + 12 + line * 11);
        context.stroke();
      }
    }
  } else {
    context.fillStyle = "#d8c8b5";
    context.fillRect(0, 0, 512, 512);
    context.strokeStyle = "#bf7c5b";
    context.lineWidth = 12;
    context.strokeRect(18, 18, 476, 476);
    context.strokeStyle = "#89997f";
    context.lineWidth = 4;
    context.strokeRect(38, 38, 436, 436);
    for (let index = 0; index < 1800; index += 1) {
      context.fillStyle = index % 2 ? "rgba(255,255,255,.12)" : "rgba(70,55,40,.08)";
      context.fillRect((index * 47) % 512, (index * 83) % 512, 2, 2);
    }
  }
  const result = new CanvasTexture(canvas);
  result.colorSpace = SRGBColorSpace;
  result.wrapS = RepeatWrapping;
  result.wrapT = RepeatWrapping;
  result.repeat.set(kind === "grass" ? 7 : 3, kind === "grass" ? 5 : 2);
  result.anisotropy = 4;
  return result;
}

function artTexture(kind: string): CanvasTexture | null {
  const canvas = document.createElement("canvas");
  canvas.width = 360;
  canvas.height = 440;
  const context = canvas.getContext("2d");
  if (!context) return null;
  context.fillStyle = "#efe7da";
  context.fillRect(0, 0, 360, 440);
  context.fillStyle = "#e3d8c7";
  context.fillRect(0, 330, 360, 110);
  if (kind === "sun") {
    context.fillStyle = "#bf7c5b";
    context.beginPath(); context.arc(220, 145, 62, 0, Math.PI * 2); context.fill();
    context.fillStyle = "#3f644e";
    context.beginPath(); context.moveTo(0, 330); context.quadraticCurveTo(120, 190, 360, 315); context.lineTo(360, 440); context.lineTo(0, 440); context.fill();
    context.strokeStyle = "rgba(255,244,214,.7)"; context.lineWidth = 9;
    context.beginPath(); context.arc(220, 145, 88, 0, Math.PI * 2); context.stroke();
  } else if (kind === "line") {
    context.strokeStyle = "#3f644e"; context.lineWidth = 5;
    for (let index = 0; index < 5; index += 1) { context.beginPath(); context.moveTo(35, 90 + index * 48); context.bezierCurveTo(130, 20 + index * 55, 220, 180 + index * 20, 330, 75 + index * 52); context.stroke(); }
    context.fillStyle = "#d99a52"; context.beginPath(); context.arc(265, 105, 35, 0, Math.PI * 2); context.fill();
  } else if (kind === "arch") {
    context.fillStyle = "#9caf92"; context.beginPath(); context.moveTo(65, 360); context.lineTo(65, 180); context.arc(180, 180, 115, Math.PI, 0); context.lineTo(295, 360); context.fill();
    context.fillStyle = "#bf7c5b"; context.beginPath(); context.arc(180, 155, 48, 0, Math.PI * 2); context.fill();
    context.fillStyle = "#f7f1e7"; context.fillRect(135, 220, 90, 140);
  } else {
    context.fillStyle = "#89997f"; context.beginPath(); context.moveTo(125, 330); context.quadraticCurveTo(105, 220, 155, 195); context.lineTo(205, 195); context.quadraticCurveTo(255, 220, 235, 330); context.fill();
    context.fillStyle = "#f7f1e7"; context.fillRect(145, 180, 70, 35);
    context.fillStyle = "#d99a52"; context.beginPath(); context.arc(245, 315, 28, 0, Math.PI * 2); context.fill();
    context.strokeStyle = "#3f644e"; context.lineWidth = 5; context.beginPath(); context.moveTo(170, 190); context.quadraticCurveTo(120, 100, 75, 85); context.stroke();
  }
  const result = new CanvasTexture(canvas);
  result.colorSpace = SRGBColorSpace;
  result.anisotropy = 4;
  return result;
}

function artPanel(parent: Object3D, materials: Materials, kind: string, x: number, y: number, z: number, width: number, height: number, rotationY = 0): Group {
  const panel = group(parent, x, y, z);
  panel.rotation.y = rotationY;
  box(panel, width + 0.065, height + 0.065, 0.04, 0, 0, 0, materials.oak, 0.012);
  const material = standard("#ffffff", { map: artTexture(kind), roughness: 0.93 });
  const image = new Mesh(new PlaneGeometry(width, height), material);
  image.position.z = 0.023;
  panel.add(image);
  return panel;
}

function softShadowTexture(): CanvasTexture | null {
  const canvas = document.createElement("canvas");
  canvas.width = 256; canvas.height = 256;
  const context = canvas.getContext("2d");
  if (!context) return null;
  const gradient = context.createRadialGradient(128, 128, 8, 128, 128, 128);
  gradient.addColorStop(0, "rgba(34,28,20,.55)");
  gradient.addColorStop(0.45, "rgba(34,28,20,.22)");
  gradient.addColorStop(1, "rgba(34,28,20,0)");
  context.fillStyle = gradient; context.fillRect(0, 0, 256, 256);
  const result = new CanvasTexture(canvas);
  result.colorSpace = SRGBColorSpace;
  return result;
}

function createMaterials(): Materials {
  return {
    slab: standard("#c8b7a2", { roughness: 0.92 }),
    grass: standard("#ffffff", { map: texture("grass"), roughness: 0.98 }),
    floor: standard("#fff8ef", { map: texture("floor"), roughness: 0.65 }),
    wall: standard("#e9e2d6", { roughness: 0.9 }),
    cut: standard("#f1ece1", { roughness: 0.9 }),
    trim: standard("#ded5c6", { roughness: 0.8 }),
    oak: standard("#a97c55", { roughness: 0.62 }),
    paleOak: standard("#c8a47d", { roughness: 0.68 }),
    darkWood: standard("#8a6347", { roughness: 0.62 }),
    forest: standard("#40584a", { roughness: 0.72 }),
    moss: standard("#56704f", { roughness: 0.86 }),
    sage: standard("#bdc7b3", { roughness: 0.9 }),
    ivory: standard("#f7f1e7", { roughness: 0.76 }),
    fabric: standard("#e2d5c3", { roughness: 0.96 }),
    cushion: standard("#eee4d5", { roughness: 0.96 }),
    clay: standard("#bd7b59", { roughness: 0.88 }),
    rug: standard("#fffaf2", { map: texture("rug"), roughness: 1 }),
    metal: standard("#899492", { roughness: 0.3, metalness: 0.72 }),
    brass: standard("#c6a069", { roughness: 0.3, metalness: 0.75 }),
    black: standard("#26332f", { roughness: 0.42 }),
    glass: standard("#4f6a73", { roughness: 0.12, metalness: 0.35 }),
    stone: standard("#d7cfc2", { roughness: 0.9 }),
    water: standard("#79bab3", { roughness: 0.11, metalness: 0.2, transparent: true, opacity: 0.76, emissive: "#3fcaea", emissiveIntensity: 0.2, side: DoubleSide, depthWrite: false }),
  };
}

function registerBulb(world: HavenWorld, id: string, material: MeshStandardMaterial): void {
  if (!world.bulbs[id]) world.bulbs[id] = [];
  world.bulbs[id].push(material);
}

function bulbMaterial(color = "#ffe2a3"): MeshStandardMaterial {
  return standard(color, { emissive: "#ffc477", emissiveIntensity: 1.2, roughness: 0.4 });
}

function addFloorLamp(world: HavenWorld, parent: Object3D, x: number, z: number): void {
  const lamp = mark(group(parent, x, FLOOR, z), "device", "living");
  cylinder(lamp, 0.17, 0.17, 0.036, 20, 0, 0.018, 0, world.materials.black);
  cylinder(lamp, 0.025, 0.035, 1.64, 12, 0, 0.84, 0, world.materials.brass);
  const shadeMaterial = standard("#f4dfbe", { emissive: "#ffc477", emissiveIntensity: 0.7, roughness: 0.65, side: DoubleSide });
  registerBulb(world, "living", shadeMaterial);
  const shade = new Mesh(new ConeGeometry(0.25, 0.28, 20, 1, true), shadeMaterial);
  shade.position.set(0, 1.72, 0);
  shade.castShadow = true;
  lamp.add(shade);
  const bulb = bulbMaterial();
  registerBulb(world, "living", bulb);
  sphere(lamp, 0.06, 0, 1.62, 0, bulb, 12);
  const ring = new Mesh(new TorusGeometry(0.25, 0.012, 8, 24), world.materials.brass);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 1.58;
  lamp.add(ring);
}

function addPendant(world: HavenWorld, parent: Object3D, id: string, x: number, z: number, globe = false): void {
  const fixture = mark(group(parent, x, 0, z), "device", id);
  cylinder(fixture, 0.012, 0.012, 0.55, 8, 0, 2.55, 0, world.materials.black);
  cylinder(fixture, 0.09, 0.09, 0.025, 16, 0, 2.82, 0, world.materials.brass);
  const material = bulbMaterial(globe ? "#ffe0b2" : "#f4dfbe");
  registerBulb(world, id, material);
  if (globe) {
    sphere(fixture, 0.17, 0, 2.28, 0, material, 20);
  } else {
    const shade = new Mesh(new ConeGeometry(0.2, 0.22, 20, 1, true), world.materials.forest);
    shade.position.y = 2.28;
    shade.castShadow = true;
    fixture.add(shade);
    sphere(fixture, 0.055, 0, 2.18, 0, material, 12);
  }
}

function addBedsideLamp(world: HavenWorld, parent: Object3D, x: number, z: number): void {
  const lamp = mark(group(parent, x, 1.28, z), "device", "bedroom");
  cylinder(lamp, 0.05, 0.064, 0.17, 12, 0, 0.085, 0, world.materials.brass);
  const material = bulbMaterial("#f4dfbe");
  registerBulb(world, "bedroom", material);
  const shadeMaterial = standard("#f4dfbe", { emissive: "#ffc477", emissiveIntensity: 0.7, roughness: 0.65, side: DoubleSide });
  registerBulb(world, "bedroom", shadeMaterial);
  const shade = new Mesh(new ConeGeometry(0.135, 0.18, 16, 1, true), shadeMaterial);
  shade.position.y = 0.25;
  lamp.add(shade);
  sphere(lamp, 0.048, 0, 0.22, 0, material, 12);
}

function addChair(parent: Object3D, materials: Materials, x: number, z: number, rotation = 0): Group {
  const chair = group(parent, x, FLOOR, z);
  chair.rotation.y = rotation;
  box(chair, 0.43, 0.055, 0.42, 0, 0.43, 0, materials.darkWood, 0.025);
  box(chair, 0.4, 0.055, 0.39, 0, 0.485, 0, materials.cushion, 0.025);
  box(chair, 0.37, 0.32, 0.05, 0, 0.82, -0.2, materials.darkWood, 0.025);
  [-0.16, 0.16].forEach((xOffset) => [-0.15, 0.15].forEach((zOffset) => {
    cylinder(chair, 0.018, 0.022, 0.42, 8, xOffset, 0.21, zOffset, materials.darkWood);
  }));
  return chair;
}

function addSofa(parent: Object3D, materials: Materials): void {
  const sofa = group(parent, -4.38, FLOOR, 1.8);
  box(sofa, 0.82, 0.34, 1.95, 0, 0.17, 0, materials.fabric, 0.08);
  box(sofa, 0.2, 0.62, 1.95, -0.35, 0.59, 0, materials.fabric, 0.07);
  [-0.9, 0.9].forEach((z) => box(sofa, 0.86, 0.32, 0.17, 0, 0.39, z, materials.fabric, 0.06));
  [-0.41, 0.41].forEach((z) => {
    box(sofa, 0.66, 0.17, 0.82, 0.08, 0.44, z, materials.cushion, 0.06);
    const back = box(sofa, 0.27, 0.5, 0.8, -0.18, 0.7, z, materials.cushion, 0.06);
    back.rotation.z = -0.12;
  });
  const clay = box(sofa, 0.18, 0.36, 0.36, 0.18, 0.67, -0.8, materials.clay, 0.06);
  clay.rotation.z = -0.3;
  box(sofa, 0.18, 0.36, 0.36, 0.18, 0.67, 0.8, materials.sage, 0.06);
}

function addDiningSet(world: HavenWorld, parent: Object3D): void {
  const dining = mark(group(parent), "room", "dining");
  cylinder(dining, 0.3, 0.3, 0.044, 24, -0.45, FLOOR + 0.022, 1.72, world.materials.black);
  cylinder(dining, 0.115, 0.24, 0.62, 20, -0.45, FLOOR + 0.35, 1.72, world.materials.darkWood);
  cylinder(dining, 0.58, 0.58, 0.06, 32, -0.45, FLOOR + 0.71, 1.72, world.materials.oak);
  cylinder(dining, 0.07, 0.1, 0.22, 16, -0.45, FLOOR + 0.84, 1.72, world.materials.ivory);
  sphere(dining, 0.045, -0.45, FLOOR + 1.02, 1.72, world.materials.sage, 10);
  cylinder(dining, 0.035, 0.035, 0.2, 12, -0.2, FLOOR + 0.84, 1.72, world.materials.ivory);
  sphere(dining, 0.025, -0.2, FLOOR + 0.96, 1.72, bulbMaterial("#ffd18a"), 10);
  addChair(dining, world.materials, -1.28, 1.72, Math.PI / 2);
  addChair(dining, world.materials, 0.38, 1.72, -Math.PI / 2);
  addChair(dining, world.materials, -0.45, 0.88, 0);
  addChair(dining, world.materials, -0.45, 2.56, Math.PI);
  addPendant(world, dining, "dining", -0.45, 1.72, true);
}

function addKitchen(world: HavenWorld, parent: Object3D): void {
  const kitchen = mark(group(parent), "room", "kitchen");
  box(kitchen, 3.2, 0.88, 0.6, -3.25, FLOOR + 0.44, -2.8, world.materials.forest, 0.04);
  box(kitchen, 3.34, 0.06, 0.7, -3.25, FLOOR + 0.895, -2.77, world.materials.ivory, 0.025);
  [-4.44, -3.65, -2.86, -2.07].forEach((x, index) => {
    box(kitchen, 0.72, 0.74, 0.03, x, FLOOR + 0.44, -2.492, index % 2 ? world.materials.forest : world.materials.moss, 0.015);
    box(kitchen, 0.2, 0.017, 0.02, x, FLOOR + 0.62, -2.465, world.materials.brass, 0.005);
  });
  box(kitchen, 0.6, 0.016, 0.4, -3.72, FLOOR + 0.935, -2.77, world.materials.metal, 0.02);
  cylinder(kitchen, 0.025, 0.025, 0.46, 12, -3.72, FLOOR + 1.16, -3.02, world.materials.brass);
  box(kitchen, 0.26, 0.035, 0.035, -3.72, FLOOR + 1.385, -2.9, world.materials.brass, 0.01);
  box(kitchen, 0.48, 0.025, 0.3, -3.72, FLOOR + 0.95, -2.77, world.materials.glass, 0.025);
  cylinder(kitchen, 0.025, 0.025, 0.11, 10, -3.72, FLOOR + 1.33, -2.775, world.materials.brass);
  box(kitchen, 0.78, 0.02, 0.42, -2.15, FLOOR + 0.935, -2.77, world.materials.black, 0.015);
  [[-2.34, -2.86], [-1.96, -2.86], [-2.34, -2.68], [-1.96, -2.68]].forEach(([x, z]) => {
    const burner = new Mesh(new TorusGeometry(0.065, 0.008, 6, 18), world.materials.metal);
    burner.rotation.x = Math.PI / 2; burner.position.set(x, FLOOR + 0.95, z); kitchen.add(burner);
  });
  cylinder(kitchen, 0.13, 0.13, 0.12, 18, -2.34, FLOOR + 1.02, -2.86, world.materials.clay);
  box(kitchen, 3.2, 0.5, 0.03, -3.25, FLOOR + 1.2, -3.1, world.materials.paleOak, 0.01);
  for (let index = 0; index < 22; index += 1) box(kitchen, 0.055, 0.5, 0.035, -4.8 + index * 0.1475, FLOOR + 1.2, -3.075, world.materials.oak, 0.008);
  box(kitchen, 1.2, 0.05, 0.24, -4.02, 2.4, -2.985, world.materials.oak, 0.01);
  box(kitchen, 1.08, 0.05, 0.24, -2.55, 2.4, -2.985, world.materials.oak, 0.01);
  [-4.35, -4.02, -3.7, -2.8, -2.45].forEach((x, index) => cylinder(kitchen, 0.055, 0.065, 0.16 + (index % 2) * 0.08, 12, x, 2.51, -2.98, index % 2 ? world.materials.ivory : world.materials.clay));
  box(kitchen, 0.62, 2.15, 0.64, -1.28, FLOOR + 1.075, -2.8, world.materials.forest, 0.05);
  box(kitchen, 0.025, 1.85, 0.025, -1.28, FLOOR + 1.1, -2.465, world.materials.brass, 0.005);
  box(kitchen, 2.15, 0.86, 0.78, -2.95, FLOOR + 0.445, -1.38, world.materials.forest, 0.05);
  box(kitchen, 2.36, 0.075, 0.98, -2.95, FLOOR + 0.94, -1.38, world.materials.oak, 0.035);
  for (let index = 0; index < 13; index += 1) box(kitchen, 0.025, 0.72, 0.025, -3.98 + index * 0.172, FLOOR + 0.43, -0.976, world.materials.moss, 0.005);
  cylinder(kitchen, 0.16, 0.11, 0.09, 18, -3.55, FLOOR + 1.015, -1.38, world.materials.ivory);
  sphere(kitchen, 0.045, -3.62, FLOOR + 1.09, -1.38, world.materials.clay, 10);
  sphere(kitchen, 0.04, -3.5, FLOOR + 1.09, -1.34, world.materials.sage, 10);
  box(kitchen, 0.5, 0.025, 0.3, -2.94, FLOOR + 0.992, -1.33, world.materials.paleOak, 0.015);
  [-3.45, -2.55].forEach((x) => {
    cylinder(kitchen, 0.17, 0.17, 0.035, 16, x, FLOOR + 0.02, -0.64, world.materials.black);
    cylinder(kitchen, 0.034, 0.05, 0.57, 12, x, FLOOR + 0.3, -0.64, world.materials.metal);
    cylinder(kitchen, 0.18, 0.18, 0.055, 20, x, FLOOR + 0.61, -0.64, world.materials.oak);
  });
  addPendant(world, kitchen, "kitchen", -3.35, -1.38);
  addPendant(world, kitchen, "kitchen", -2.55, -1.38);
  const speaker = mark(group(kitchen, -2.08, 1.624, -1.38), "device", "speaker");
  cylinder(speaker, 0.088, 0.095, 0.155, 20, 0, 0, 0, world.materials.black);
  const speakerGlow = bulbMaterial("#d99a52");
  registerBulb(world, "speaker", speakerGlow);
  cylinder(speaker, 0.06, 0.06, 0.012, 16, 0, 0.084, 0, speakerGlow);
  const ring = new Mesh(new TorusGeometry(0.18, 0.012, 8, 28), new MeshBasicMaterial({ color: "#d99a52", transparent: true, opacity: 0.25 }));
  ring.rotation.x = Math.PI / 2;
  ring.position.y = -0.08;
  speaker.add(ring);
  world.speakerRing = ring;
}

function addBedroom(world: HavenWorld, parent: Object3D): void {
  const bedroom = mark(group(parent), "room", "bedroom");
  box(bedroom, 2.6, 0.028, 3.0, 2.82, FLOOR + 0.014, -1.45, world.materials.rug, 0.02);
  box(bedroom, 1.94, 1.3, 0.16, 2.85, FLOOR + 0.65, -3.06, world.materials.sage, 0.08);
  [2.36, 2.85, 3.34].forEach((x) => box(bedroom, 0.56, 0.86, 0.12, x, FLOOR + 0.7, -2.975, world.materials.sage, 0.07));
  box(bedroom, 1.74, 0.22, 2.05, 2.85, FLOOR + 0.11, -2.02, world.materials.oak, 0.05);
  box(bedroom, 1.68, 0.26, 2.0, 2.85, FLOOR + 0.35, -2.02, world.materials.ivory, 0.08);
  box(bedroom, 1.79, 0.2, 1.4, 2.85, FLOOR + 0.55, -1.72, world.materials.fabric, 0.07);
  box(bedroom, 1.8, 0.085, 0.34, 2.85, FLOOR + 0.63, -1.15, world.materials.clay, 0.035);
  [2.5, 3.2].forEach((x, index) => {
    const pillow = box(bedroom, 0.68, 0.17, 0.44, x, FLOOR + 0.625, -2.68, world.materials.ivory, 0.08);
    pillow.rotation.x = -0.2;
    const cushion = box(bedroom, 0.42, 0.42, 0.15, x, FLOOR + 0.78, -2.6, index ? world.materials.sage : world.materials.clay, 0.07);
    cushion.rotation.set(-0.36, 0, index ? 0.16 : -0.16);
  });
  [1.63, 4.04].forEach((x) => {
    box(bedroom, 0.46, 0.46, 0.46, x, FLOOR + 0.23, -2.86, world.materials.darkWood, 0.04);
    box(bedroom, 0.5, 0.035, 0.5, x, FLOOR + 0.48, -2.86, world.materials.oak, 0.015);
    addBedsideLamp(world, bedroom, x, -2.86);
  });
  box(bedroom, 1.74, 0.88, 0.06, 2.85, 2.4, -3.085, world.materials.forest, 0.025);
  box(bedroom, 1.5, 0.66, 0.025, 2.85, 2.4, -3.045, world.materials.glass, 0.01);
  box(bedroom, 0.035, 0.66, 0.035, 2.85, 2.4, -3.02, world.materials.forest, 0.005);
  box(bedroom, 1.86, 0.055, 0.2, 2.85, 1.94, -3.035, world.materials.cut, 0.015);
  const shade = box(bedroom, 1.5, 0.66, 0.02, 2.85, 2.4, -3.0, world.materials.fabric, 0.01);
  world.shadePanel = shade;
  mark(shade, "device", "shades");
  const roller = new Mesh(new TorusGeometry(0.055, 0.018, 8, 20), world.materials.brass);
  roller.rotation.y = Math.PI / 2; roller.position.set(2.85, 2.742, -3.006); bedroom.add(roller);
  artPanel(bedroom, world.materials, "arch", 1.226, 2.34, -2.2, 0.44, 0.58, Math.PI / 2);
  artPanel(bedroom, world.materials, "still", 1.226, 2.27, -1.6, 0.34, 0.46, Math.PI / 2);
  const chair = group(bedroom, 3.62, FLOOR, 2.2);
  chair.rotation.y = -2.02;
  box(chair, 0.62, 0.16, 0.62, 0, 0.45, 0, world.materials.ivory, 0.08);
  box(chair, 0.54, 0.11, 0.52, 0, 0.56, 0, world.materials.cushion, 0.06);
  box(chair, 0.54, 0.58, 0.12, 0, 0.86, -0.25, world.materials.ivory, 0.06);
  cylinder(bedroom, 0.2, 0.2, 0.045, 20, 2.95, FLOOR + 0.48, 2.48, world.materials.darkWood);
  cylinder(bedroom, 0.045, 0.07, 0.45, 12, 2.95, FLOOR + 0.23, 2.48, world.materials.black);
  cylinder(bedroom, 0.055, 0.045, 0.09, 12, 2.95, FLOOR + 0.55, 2.48, world.materials.ivory);
  box(bedroom, 0.22, 0.025, 0.16, 3.12, FLOOR + 0.52, 2.48, world.materials.sage, 0.008);
  const plant = group(bedroom, 4.03, FLOOR, 2.86);
  cylinder(plant, 0.19, 0.135, 0.32, 16, 0, 0.16, 0, world.materials.ivory);
  cylinder(plant, 0.018, 0.03, 0.68, 8, 0, 0.62, 0, world.materials.darkWood);
  for (let index = 0; index < 9; index += 1) {
    const leaf = sphere(plant, 0.12, Math.sin(index * 2.4) * 0.18, 0.65 + index * 0.045, Math.cos(index * 2.4) * 0.18, index % 2 ? world.materials.moss : world.materials.sage, 10);
    leaf.scale.set(1.5, 0.22, 0.65); leaf.rotation.z = index % 2 ? -0.36 : 0.24;
  }
}

function addLiving(world: HavenWorld, parent: Object3D): void {
  const living = mark(group(parent), "room", "living");
  box(living, 2.35, 0.028, 2.25, -3.55, FLOOR + 0.014, 1.85, world.materials.rug, 0.02);
  addSofa(living, world.materials);
  cylinder(living, 0.43, 0.43, 0.05, 28, -3.28, FLOOR + 0.455, 1.82, world.materials.darkWood);
  cylinder(living, 0.05, 0.08, 0.39, 16, -3.28, FLOOR + 0.235, 1.82, world.materials.metal);
  cylinder(living, 0.25, 0.25, 0.035, 20, -3.28, FLOOR + 0.02, 1.82, world.materials.black);
  box(living, 0.3, 0.035, 0.22, -3.28, FLOOR + 0.51, 1.82, world.materials.sage, 0.01);
  box(living, 0.25, 0.025, 0.18, -3.28, FLOOR + 0.54, 1.82, world.materials.ivory, 0.008);
  cylinder(living, 0.09, 0.065, 0.07, 16, -3.03, FLOOR + 0.51, 1.95, world.materials.ivory);
  sphere(living, 0.035, -3.06, FLOOR + 0.57, 1.93, world.materials.clay, 10);
  sphere(living, 0.03, -2.99, FLOOR + 0.56, 1.98, world.materials.sage, 10);
  artPanel(living, world.materials, "sun", -4.9, 2.34, 1.38, 0.5, 0.63, Math.PI / 2);
  artPanel(living, world.materials, "line", -4.9, 2.3, 2.02, 0.36, 0.46, Math.PI / 2);
  const chair = group(living, -2.62, FLOOR, 2.68);
  chair.rotation.y = -2.48;
  box(chair, 0.62, 0.16, 0.62, 0, 0.45, 0, world.materials.moss, 0.08);
  box(chair, 0.54, 0.11, 0.52, 0, 0.56, 0, world.materials.cushion, 0.06);
  box(chair, 0.54, 0.58, 0.12, 0, 0.86, -0.25, world.materials.moss, 0.06);
  addFloorLamp(world, living, -4.55, 2.97);
  const plant = group(living, -4.55, FLOOR, 0.42);
  cylinder(plant, 0.19, 0.135, 0.32, 16, 0, 0.16, 0, world.materials.clay);
  cylinder(plant, 0.018, 0.03, 0.68, 8, 0, 0.62, 0, world.materials.darkWood);
  for (let index = 0; index < 7; index += 1) {
    const leaf = sphere(plant, 0.12, Math.sin(index * 2.4) * 0.18, 0.72 + index * 0.055, Math.cos(index * 2.4) * 0.18, index % 2 ? world.materials.moss : world.materials.sage, 10);
    leaf.scale.set(1.4, 0.25, 0.65);
  }
}

function addVentilation(world: HavenWorld, parent: Object3D): void {
  const fan = mark(group(parent, -3.3, 2.75, 1.8), "device", "ventilation");
  cylinder(fan, 0.025, 0.025, 0.42, 12, 0, 0.21, 0, world.materials.metal);
  cylinder(fan, 0.15, 0.15, 0.12, 20, 0, 0, 0, world.materials.forest);
  cylinder(fan, 0.09, 0.09, 0.035, 16, 0, -0.075, 0, world.materials.brass);
  const rotor = group(fan, 0, -0.12, 0);
  for (let index = 0; index < 3; index += 1) {
    const blade = group(rotor);
    blade.rotation.y = (index / 3) * Math.PI * 2;
    const mesh = box(blade, 0.62, 0.025, 0.15, 0.34, 0, 0, world.materials.oak, 0.025);
    mesh.rotation.z = -0.08;
  }
  sphere(rotor, 0.075, 0, -0.025, 0, world.materials.brass, 16);
  world.ventilationRotor = rotor;
}

function addEsp32Sensors(world: HavenWorld, parent: Object3D): void {
  ESP32_SENSORS.forEach((sensor) => {
    const anchor = SENSOR_ANCHORS[sensor.id];
    if (!anchor) return;
    const module = mark(group(parent, ...anchor.position), "sensor", sensor.id);
    module.rotation.y = anchor.rotation;
    module.userData.roomId = sensor.roomId;
    const baseMaterial = sensor.type === "mq2" || sensor.type === "pm25" || sensor.type === "contact"
      ? world.materials.black
      : sensor.type === "ldr" || sensor.type === "sr04" || sensor.type === "soil"
        ? world.materials.glass
        : world.materials.ivory;
    box(module, 0.3, 0.19, 0.09, 0, 0, 0, baseMaterial, 0.025);
    if (sensor.type === "pir") {
      const dome = sphere(module, 0.105, 0, 0, 0.07, world.materials.ivory, 16);
      dome.scale.z = 0.48;
    } else if (sensor.type === "sr04") {
      [-0.075, 0.075].forEach((x) => {
        const lens = cylinder(module, 0.055, 0.055, 0.035, 16, x, 0, 0.065, world.materials.metal);
        lens.rotation.x = Math.PI / 2;
      });
    } else if (sensor.type === "mq2" || sensor.type === "dht") {
      const cap = cylinder(module, 0.075, 0.075, 0.08, 16, 0, 0, 0.07, world.materials.metal);
      cap.rotation.x = Math.PI / 2;
    } else if (sensor.type === "contact") {
      box(module, 0.12, 0.15, 0.055, -0.08, 0, 0.065, world.materials.ivory, 0.012);
      box(module, 0.12, 0.15, 0.055, 0.08, 0, 0.065, world.materials.ivory, 0.012);
    } else {
      const cap = cylinder(module, 0.055, 0.055, 0.025, 16, 0, 0, 0.065, world.materials.metal);
      cap.rotation.x = Math.PI / 2;
    }
    const led = new MeshBasicMaterial({ color: "#a4aaa5" });
    sphere(module, 0.022, 0.105, 0.06, 0.065, led, 8);
    world.sensorLeds[sensor.id] = led;
    world.sensorModules.push(module);
  });
}

const ESP_PIN_INDEXES: Record<string, number> = {
  "3V3": 0, VIN: 1, GND: 2, D4: 3, D34: 4, D35: 5,
  D27: 6, D26: 7, D33: 8, D32: 9, VP: 10, VN: 11,
};

const CABLE_CEILING_Y = 2.92;
const CABLE_BACK_Z = -2.82;

function controllerLabelTexture(): CanvasTexture | null {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 256;
  const context = canvas.getContext("2d");
  if (!context) return null;
  context.fillStyle = "#f7f1e7";
  context.fillRect(0, 0, 512, 256);
  context.fillStyle = "#3f644e";
  context.fillRect(0, 0, 14, 256);
  context.fillStyle = "#24402f";
  context.font = "700 42px sans-serif";
  context.fillText(HARDWARE_CONTROLLER.name, 34, 82, 450);
  context.fillStyle = "#66736c";
  context.font = "500 25px sans-serif";
  context.fillText(`${ESP32_SENSORS.length} capteurs · ${HAVEN_DEVICE_LINK_COUNT} équipements`, 34, 145, 450);
  context.fillText(`${HAVEN_TOTAL_WIRE_COUNT} connexions ESP32 · MQTT Haven`, 34, 180, 450);
  context.fillStyle = "#d99a52";
  context.fillRect(34, 215, 110, 8);
  const result = new CanvasTexture(canvas);
  result.colorSpace = SRGBColorSpace;
  return result;
}

function controllerPinPosition(pin: string): Vector3 {
  const index = ESP_PIN_INDEXES[pin] ?? 0;
  const [x, y, z] = ESP32_CONTROLLER_ANCHOR.position;
  return new Vector3(x - 0.22 + index * 0.04, y - 0.34, z + 0.09);
}

function sensorCablePoints(sensor: (typeof ESP32_SENSORS)[number], anchor: (typeof SENSOR_ANCHORS)[string], wireIndex: number): Vector3[] {
  const offset = (wireIndex - (sensor.wires.length - 1) / 2) * 0.012;
  const frontX = Math.sin(anchor.rotation);
  const frontZ = Math.cos(anchor.rotation);
  const start = new Vector3(
    anchor.position[0] + frontX * 0.065,
    anchor.position[1] - 0.045,
    anchor.position[2] + frontZ * 0.065,
  );
  const end = controllerPinPosition(sensor.wires[wireIndex].pin);
  const points: Vector3[] = [start];
  if (sensor.id === "soil") {
    points.push(
      new Vector3(start.x, GROUND + 0.08, start.z),
      new Vector3(start.x, GROUND + 0.08, 3.65),
      new Vector3(-4.65, GROUND + 0.08, 3.65),
      new Vector3(-4.65, CABLE_CEILING_Y, 3.65),
      new Vector3(-4.65, CABLE_CEILING_Y, CABLE_BACK_Z),
    );
  } else {
    points.push(
      new Vector3(start.x, CABLE_CEILING_Y, start.z),
      new Vector3(start.x, CABLE_CEILING_Y, CABLE_BACK_Z),
    );
  }
  points.push(new Vector3(end.x, CABLE_CEILING_Y, CABLE_BACK_Z), end);
  return points.map((point) => new Vector3(
    point.x + offset,
    point.y + wireIndex * 0.003,
    point.z + offset * 0.25,
  ));
}

function addEsp32Network(world: HavenWorld, parent: Object3D): void {
  const anchor = ESP32_CONTROLLER_ANCHOR;
  const controller = mark(group(parent, ...anchor.position), "controller", true);
  controller.rotation.y = anchor.rotation;
  controller.userData.sensorCount = ESP32_SENSORS.length;
  box(controller, 0.74, 0.92, 0.08, 0, 0, 0, world.materials.paleOak, 0.035);
  const pcb = standard("#276b55", { roughness: 0.48, metalness: 0.18 });
  box(controller, 0.62, 0.52, 0.035, 0, -0.06, 0.065, pcb, 0.025);
  box(controller, 0.2, 0.16, 0.025, -0.12, 0.08, 0.09, world.materials.black, 0.018);
  box(controller, 0.16, 0.12, 0.025, 0.16, 0.1, 0.09, world.materials.black, 0.018);
  for (let index = 0; index < 12; index += 1) {
    box(controller, 0.018, 0.07, 0.018, -0.22 + index * 0.04, -0.34, 0.09, world.materials.metal, 0.003);
  }
  const label = controllerLabelTexture();
  if (label) {
    const labelMesh = new Mesh(new PlaneGeometry(0.62, 0.31), new MeshBasicMaterial({ map: label, transparent: true }));
    labelMesh.position.set(0, 0.27, 0.095);
    controller.add(labelMesh);
  }
  const led = new MeshBasicMaterial({ color: "#84d39f" });
  sphere(controller, 0.025, 0.27, -0.27, 0.09, led, 8);
  world.controllerLed = led;
  world.esp32Controller = controller;

  const wireMaterials: Record<string, MeshStandardMaterial> = {
    red: standard("#c94f47", { roughness: 0.55 }),
    black: standard("#202727", { roughness: 0.62 }),
    green: standard("#4b9b72", { roughness: 0.55 }),
  };
  ESP32_SENSORS.forEach((sensor) => {
    const sensorAnchor = SENSOR_ANCHORS[sensor.id];
    if (!sensorAnchor) return;
    sensor.wires.forEach((wire, wireIndex) => {
      const points = sensorCablePoints(sensor, sensorAnchor, wireIndex);
      const curve = new CurvePath<Vector3>();
      for (let index = 0; index < points.length - 1; index += 1) {
        curve.add(new LineCurve3(points[index], points[index + 1]));
      }
      const cable = new Mesh(
        new TubeGeometry(curve, 64, 0.008, 5, false),
        wireMaterials[wire.color] || wireMaterials.green,
      );
      cable.name = `haven-cable-${sensor.id}-${wireIndex}-${wire.pin}`;
      cable.userData = { sensorId: sensor.id, roomId: sensor.roomId, pin: wire.pin, wireIndex };
      cable.castShadow = true;
      parent.add(cable);
      world.sensorCables.push(cable);
      world.sensorWireCount += 1;
    });
  });
  controller.userData.wireCount = world.sensorWireCount;
  controller.userData.sensorWireCount = HAVEN_SENSOR_WIRE_COUNT;
}

const OUTDOOR_DEVICE_IDS = new Set(["garden", "pool", "irrigation", "gate"]);

function deviceControllerPosition(index: number): Vector3 {
  const [x, y, z] = ESP32_CONTROLLER_ANCHOR.position;
  const slot = index - (HAVEN_DEVICE_LINK_COUNT - 1) / 2;
  return new Vector3(x + slot * 0.045, y - 0.43, z + 0.09);
}

function deviceCablePoints(link: (typeof HAVEN_DEVICE_LINKS)[number], index: number): Vector3[] {
  const anchor = HOTSPOTS[link.id as keyof typeof HOTSPOTS];
  if (!anchor) return [];
  const start = new Vector3(...anchor);
  const end = deviceControllerPosition(index);
  const offset = (index - (HAVEN_DEVICE_LINK_COUNT - 1) / 2) * 0.006;
  const points: Vector3[] = [start];
  if (OUTDOOR_DEVICE_IDS.has(link.id)) {
    points.push(
      new Vector3(start.x, GROUND + 0.08, start.z),
      new Vector3(start.x, GROUND + 0.08, 3.65),
      new Vector3(4.85, GROUND + 0.08, 3.65),
      new Vector3(4.85, CABLE_CEILING_Y, 3.65),
      new Vector3(4.85, CABLE_CEILING_Y, CABLE_BACK_Z),
    );
  } else {
    points.push(
      new Vector3(start.x, CABLE_CEILING_Y, start.z),
      new Vector3(start.x, CABLE_CEILING_Y, CABLE_BACK_Z),
    );
  }
  points.push(new Vector3(end.x, CABLE_CEILING_Y, CABLE_BACK_Z), end);
  return points.map((point) => new Vector3(
    point.x + offset,
    point.y + index * 0.002,
    point.z + offset * 0.25,
  ));
}

function addEsp32DeviceNetwork(world: HavenWorld, parent: Object3D): void {
  HAVEN_DEVICE_LINKS.forEach((link, index) => {
    const points = deviceCablePoints(link, index);
    if (points.length < 2) return;
    const curve = new CurvePath<Vector3>();
    for (let pointIndex = 0; pointIndex < points.length - 1; pointIndex += 1) {
      curve.add(new LineCurve3(points[pointIndex], points[pointIndex + 1]));
    }
    const cable = new Mesh(
      new TubeGeometry(curve, 64, 0.006, 5, false),
      standard(link.color, { roughness: 0.55 }),
    );
    cable.name = `haven-device-cable-${link.id}`;
    cable.userData = {
      device: link.id,
      deviceId: link.id,
      actuator: link.actuator,
      pin: link.pin,
      link: "esp32",
    };
    cable.castShadow = true;
    parent.add(cable);
    world.deviceCables.push(cable);
    world.deviceWireCount += 1;
  });
  if (world.esp32Controller) {
    world.esp32Controller.userData.deviceWireCount = world.deviceWireCount;
    world.esp32Controller.userData.totalWireCount = world.sensorWireCount + world.deviceWireCount;
  }
}

function addThermostat(world: HavenWorld, parent: Object3D): void {
  const thermostat = mark(group(parent, -0.82, 2.08, -3.105), "device", "climate");
  box(thermostat, 0.34, 0.28, 0.055, 0, 0, 0, world.materials.black, 0.045);
  const screen = standard("#ffd59d", { emissive: "#ffd59d", emissiveIntensity: 0.65 });
  box(thermostat, 0.2, 0.1, 0.012, 0, 0.025, 0.034, screen, 0.015);
  world.thermostatScreen = screen;
}

function addPool(world: HavenWorld, parent: Object3D): void {
  const pool = mark(group(parent), "device", "pool");
  box(pool, 4.3, 0.07, 5.0, 7.15, GROUND + 0.035, 2.5, world.materials.paleOak, 0.06);
  for (let index = 0; index < 10; index += 1) box(pool, 4.15, 0.012, 0.018, 7.15, GROUND + 0.075, 0.45 + index * 0.45, world.materials.darkWood, 0.004);
  box(pool, 3.16, 0.055, 3.92, 7.0, GROUND + 0.04, 2.45, world.materials.stone, 0.04);
  box(pool, 2.76, 0.02, 3.52, 7.0, GROUND + 0.075, 2.45, standard("#2f6c73", { roughness: 0.5 }), 0.02);
  const water = new Mesh(new PlaneGeometry(2.62, 3.36, 24, 32), world.materials.water);
  water.rotation.x = -Math.PI / 2;
  water.position.set(7.0, GROUND + 0.09, 2.45);
  water.userData.original = Array.from(water.geometry.attributes.position.array);
  pool.add(water);
  world.water = water;
  [3.1, 3.42].forEach((z) => {
    cylinder(pool, 0.025, 0.025, 0.62, 10, 8.44, GROUND + 0.16, z, world.materials.metal);
  });
  box(pool, 0.035, 0.035, 0.55, 8.44, GROUND + 0.46, 3.26, world.materials.metal, 0.01);
}

function makeGateLeaf(parent: Object3D, materials: Materials, x: number, mirrored = false): Group {
  const leaf = group(parent, x, GROUND + 0.15, 7.45);
  if (mirrored) leaf.scale.x = -1;
  box(leaf, 0.67, 0.055, 0.055, 0.335, 0.78, 0, materials.forest, 0.015);
  box(leaf, 0.67, 0.055, 0.055, 0.335, 0.035, 0, materials.forest, 0.015);
  for (let index = 0; index < 6; index += 1) box(leaf, 0.05, 0.68, 0.05, 0.06 + index * 0.11, 0.41, 0, materials.forest, 0.01);
  const diagonal = box(leaf, 0.035, 0.72, 0.035, 0.335, 0.41, 0, materials.forest, 0.008);
  diagonal.rotation.z = -0.72;
  sphere(leaf, 0.035, 0.59, 0.43, 0.04, materials.brass, 10);
  return leaf;
}

function addGate(world: HavenWorld, parent: Object3D): void {
  const gate = mark(group(parent), "device", "gate");
  [-2.45, -0.96].forEach((x) => {
    box(gate, 0.13, 1.0, 0.13, x, GROUND + 0.5, 7.45, world.materials.forest, 0.025);
    box(gate, 0.18, 0.06, 0.18, x, GROUND + 1.02, 7.45, world.materials.brass, 0.02);
  });
  world.gateLeft = makeGateLeaf(gate, world.materials, -2.375);
  world.gateRight = makeGateLeaf(gate, world.materials, -1.025, true);
}

function addGardenCamera(world: HavenWorld, parent: Object3D): void {
  const camera = mark(group(parent), "device", "camera");
  cylinder(camera, 0.035, 0.05, 0.88, 12, 4.4, 1.86, -2.8, world.materials.metal);
  box(camera, 0.06, 0.06, 0.15, 4.4, 2.3, -2.75, world.materials.metal, 0.015);
  const head = group(camera, 4.4, 2.32, -2.68);
  head.rotation.x = 0.3;
  box(head, 0.15, 0.13, 0.28, 0, 0, 0, world.materials.ivory, 0.035);
  const lens = cylinder(head, 0.052, 0.052, 0.12, 16, 0, 0, 0.18, world.materials.black);
  lens.rotation.x = Math.PI / 2;
  sphere(head, 0.035, 0, 0, 0.25, world.materials.glass, 12);
  const ledMaterial = new MeshBasicMaterial({ color: "#84d39f", transparent: true, opacity: 0.8 });
  sphere(head, 0.018, -0.05, 0.045, 0.145, ledMaterial, 8);
  world.cameraHead = head;
  world.cameraLed = ledMaterial;
}

function addGardenLights(world: HavenWorld, parent: Object3D): void {
  const lights = mark(group(parent), "device", "garden");
  [[-2.42, 4.95], [-0.52, 5.95], [-2.56, 6.62]].forEach(([x, z]) => {
    cylinder(lights, 0.08, 0.08, 0.05, 12, x, GROUND + 0.025, z, world.materials.black);
    cylinder(lights, 0.028, 0.04, 0.62, 10, x, GROUND + 0.33, z, world.materials.metal);
    const material = bulbMaterial("#ffe1b2");
    registerBulb(world, "garden", material);
    cylinder(lights, 0.058, 0.07, 0.13, 12, x, GROUND + 0.69, z, material);
    cylinder(lights, 0.075, 0.075, 0.025, 12, x, GROUND + 0.775, z, world.materials.forest);
  });
}

function addSprinkler(world: HavenWorld, parent: Object3D, x: number, z: number, seed: number): void {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(new Float32Array(72 * 3), 3));
  const points = new Points(
    geometry,
    new PointsMaterial({ color: "#d7edf5", size: 0.04, transparent: true, opacity: 0.86, depthWrite: false }),
  );
  points.position.set(x, GROUND, z);
  points.userData.seed = seed;
  points.frustumCulled = false;
  parent.add(points);
  world.sprinklers.push(points);
}

function addIrrigation(world: HavenWorld, parent: Object3D): void {
  const irrigation = mark(group(parent), "device", "irrigation");
  addSprinkler(world, irrigation, 2.7, 5.9, 1.3);
  addSprinkler(world, irrigation, -4.35, 6.02, 3.7);
  irrigation.visible = false;
  world.irrigation = irrigation;
}

function addTree(world: HavenWorld, parent: Object3D, x: number, z: number, scale = 1, phase = 0): void {
  const tree = group(parent, x, GROUND, z);
  tree.userData.phase = phase;
  cylinder(tree, 0.075 * scale + 0.035, 0.15 * scale + 0.055, 1.85 * scale, 10, 0, 0.925 * scale, 0, world.materials.darkWood);
  const branchA = cylinder(tree, 0.035 * scale, 0.055 * scale, 0.85 * scale, 8, -0.18 * scale, 1.65 * scale, 0, world.materials.darkWood);
  branchA.rotation.z = -0.55;
  const branchB = cylinder(tree, 0.03 * scale, 0.05 * scale, 0.72 * scale, 8, 0.2 * scale, 1.72 * scale, 0.05 * scale, world.materials.darkWood);
  branchB.rotation.z = 0.62;
  const canopy = group(tree, 0, 1.85 * scale + 0.52 * scale, 0);
  const palette = [world.materials.moss, world.materials.sage, world.materials.forest, standard("#7a926e", { roughness: 0.9 })];
  [[0, 0.12, 0, 1], [-0.42, -0.06, 0.08, 0.72], [0.4, -0.04, -0.08, 0.68], [0.05, 0.42, 0.04, 0.62], [-0.18, 0.28, -0.28, 0.58], [0.28, 0.22, 0.26, 0.54], [-0.3, 0.18, 0.3, 0.5]].forEach(([dx, dy, dz, size], index) => {
    const blob = new Mesh(new IcosahedronGeometry(scale * size, 1), palette[index % palette.length]);
    blob.position.set(dx * scale, dy * scale, dz * scale);
    blob.scale.y = 0.9;
    blob.castShadow = true;
    canopy.add(blob);
  });
  [[-0.25, 0.55, 0.1], [0.28, 0.48, -0.12], [0.05, 0.7, 0.2]].forEach(([dx, dy, dz]) => {
    const tip = new Mesh(new IcosahedronGeometry(scale * 0.3, 0), palette[1]);
    tip.position.set(dx * scale, dy * scale, dz * scale); tip.castShadow = true; canopy.add(tip);
  });
  world.trees.push(tree);
}

function addBush(world: HavenWorld, parent: Object3D, x: number, z: number, scale = 1): void {
  const bush = group(parent, x, GROUND, z);
  for (let index = 0; index < 4; index += 1) {
    const blob = new Mesh(new IcosahedronGeometry(scale * (0.32 + index * 0.035), 1), index % 2 ? world.materials.moss : world.materials.sage);
    blob.position.set((index - 1.5) * scale * 0.22, 0.2 + (index % 2) * 0.08, (index % 2 - 0.5) * scale * 0.2);
    blob.scale.y = 0.82;
    blob.castShadow = true;
    bush.add(blob);
  }
}

function addPlant(world: HavenWorld, parent: Object3D, x: number, z: number, scale = 1): void {
  const plant = group(parent, x, GROUND, z);
  plant.scale.setScalar(scale);
  cylinder(plant, 0.19, 0.135, 0.32, 16, 0, 0.16, 0, world.materials.ivory);
  cylinder(plant, 0.018, 0.03, 0.68, 8, 0, 0.62, 0, world.materials.darkWood);
  for (let index = 0; index < 9; index += 1) {
    const angle = index * 2.4;
    const leaf = sphere(plant, 0.12, Math.sin(angle) * 0.18, 0.65 + index * 0.045, Math.cos(angle) * 0.18, index % 2 ? world.materials.moss : world.materials.sage, 10);
    leaf.scale.set(1.5, 0.22, 0.65);
    leaf.rotation.z = index % 2 ? -0.36 : 0.24;
  }
}

function addFlowers(world: HavenWorld, parent: Object3D, x: number, z: number, seed: number): void {
  const flowers = group(parent, x, GROUND, z);
  for (let index = 0; index < 10; index += 1) {
    const angle = seed + index * 2.4;
    const reach = 0.12 + (index % 4) * 0.09;
    const fx = Math.cos(angle) * reach;
    const fz = Math.sin(angle) * reach;
    const height = 0.18 + (index % 3) * 0.07;
    const stem = cylinder(flowers, 0.008, 0.012, height, 6, fx * 0.5, height * 0.5, fz * 0.5, world.materials.moss);
    stem.rotation.z = Math.cos(angle) * 0.25;
    const petalMaterial = index % 3 === 0 ? world.materials.clay : index % 3 === 1 ? world.materials.ivory : standard("#e7c96f", { roughness: 0.8 });
    for (let petal = 0; petal < 5; petal += 1) {
      const flower = sphere(flowers, 0.035, fx + Math.cos(petal * 1.256) * 0.035, height, fz + Math.sin(petal * 1.256) * 0.035, petalMaterial, 8);
      flower.scale.set(1.3, 0.35, 0.8);
    }
  }
}

function addLandscape(world: HavenWorld, parent: Object3D): void {
  addTree(world, parent, -6.55, -4.15, 1, 0.4);
  addTree(world, parent, 8.8, -4.05, 0.94, 1.4);
  addTree(world, parent, -7.1, 6.25, 0.82, 3.2);
  [[-5.72, 3.6, 0.8], [-4.86, 3.48, 0.58], [-6.52, 1.7, 0.72], [4.96, 3.5, 0.72], [5.2, -3.52, 0.66], [9.62, 6.35, 0.76]].forEach(([x, z, scale]) => addBush(world, parent, x, z, scale));
  addPlant(world, parent, 5.34, 4.63, 0.8);
  addPlant(world, parent, 8.94, 4.63, 0.76);
  addPlant(world, parent, -2.02, 4.19, 0.62);
  addPlant(world, parent, 0.52, 4.19, 0.58);
  addFlowers(world, parent, -5.2, 5.45, 2.4);
  addFlowers(world, parent, 3.65, 6.75, 5.8);
  box(parent, 4.62, 0.38, 0.46, -4.86, GROUND + 0.2, 7.45, world.materials.moss, 0.12);
  box(parent, 3.2, 0.38, 0.46, 0.77, GROUND + 0.2, 7.45, world.materials.moss, 0.12);
  box(parent, 3.1, 0.07, 1.1, -0.75, GROUND + 0.035, 3.85, world.materials.paleOak, 0.04);
  for (let index = 0; index < 6; index += 1) {
    const t = index / 5;
    const stone = box(parent, 0.5 + (index % 2) * 0.1, 0.035, 0.46 + (index % 3) * 0.045, -1.65 + 0.9 * t, GROUND + 0.012, 7.15 - 2.5 * t, world.materials.stone, 0.025);
    stone.rotation.y = Math.sin(1.7 * index) * 0.16;
  }
}

function addContactShadows(scene: ThreeScene): void {
  const shadow = new Mesh(new PlaneGeometry(30, 24), new ShadowMaterial({ color: "#332a20", opacity: 0.24 }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = -0.362;
  shadow.receiveShadow = true;
  scene.add(shadow);
  const soft = new Mesh(new PlaneGeometry(25, 19), new MeshBasicMaterial({ map: softShadowTexture(), transparent: true, opacity: 0.55, depthWrite: false }));
  soft.rotation.x = -Math.PI / 2;
  soft.position.set(2, -0.342, 2);
  soft.renderOrder = -1;
  scene.add(soft);
}

export function createHavenWorld(options: { skipSlab?: boolean } = {}): HavenWorld {
  const scene = new Scene();
  addContactShadows(scene);
  const plot = group(scene);
  const world: HavenWorld = {
    scene,
    plot,
    materials: createMaterials(),
    bulbs: {},
    lights: {},
    trees: [],
    sprinklers: [],
    sensorModules: [],
    sensorLeds: {},
    sensorCables: [],
    sensorWireCount: 0,
    deviceCables: [],
    deviceWireCount: 0,
  };

  if (!options.skipSlab) box(plot, 18.4, 0.52, 13.6, 1, -0.04, 1, world.materials.slab, 0.22);
  box(plot, 18.2, 0.09, 13.4, 1, 0.255, 1, world.materials.grass, 0.045);
  box(plot, 9.86, 0.3, 6.86, -0.3, 0.45, 0, world.materials.trim, 0.06);
  box(plot, 9.42, 0.05, 6.42, -0.3, FLOOR - 0.025, 0, world.materials.floor, 0.02);
  box(plot, 9.56, 2.5, 0.16, -0.3, 1.9, -3.2, world.materials.wall, 0.025);
  box(plot, 0.16, 2.5, 6.48, -5.0, 1.9, -0.04, world.materials.wall, 0.025);
  box(plot, 0.16, 0.72, 6.48, 4.4, 1.01, -0.04, world.materials.wall, 0.025);
  box(plot, 0.25, 0.05, 6.54, 4.4, 1.395, -0.04, world.materials.oak, 0.015);
  box(plot, 0.14, 2.5, 4.05, 1.15, 1.9, -1.175, world.materials.wall, 0.025);
  box(plot, 0.14, 2.5, 1.25, 1.15, 1.9, 2.575, world.materials.wall, 0.025);
  box(plot, 0.14, 0.6, 1.1, 1.15, 2.85, 1.4, world.materials.wall, 0.025);
  box(plot, 9.56, 0.05, 0.24, -0.3, 3.175, -3.2, world.materials.cut, 0.015);
  box(plot, 0.24, 0.05, 6.48, -5.0, 3.175, -0.04, world.materials.cut, 0.015);
  box(plot, 0.22, 0.05, 6.46, 1.15, 3.175, 0, world.materials.cut, 0.015);
  box(plot, 0.025, 0.12, 6.26, -4.905, FLOOR + 0.06, -0.04, world.materials.trim, 0.005);
  box(plot, 9.16, 0.12, 0.025, -0.35, FLOOR + 0.06, -3.105, world.materials.trim, 0.005);

  addLiving(world, plot);
  addKitchen(world, plot);
  addDiningSet(world, plot);
  addBedroom(world, plot);
  addThermostat(world, plot);
  addVentilation(world, plot);
  addEsp32Sensors(world, plot);
  addEsp32Network(world, plot);
  addEsp32DeviceNetwork(world, plot);
  const garden = mark(group(plot), "room", "garden");
  addPool(world, garden);
  addGate(world, garden);
  addGardenCamera(world, garden);
  addGardenLights(world, garden);
  addIrrigation(world, garden);
  addLandscape(world, garden);

  (Object.entries(PRACTICAL_LIGHTS) as [LightZone, PracticalLightConfig][]).forEach(([id, config]) => {
    const light = new PointLight(config.color, 0, config.distance, 2);
    light.position.set(...config.position);
    plot.add(light);
    world.lights[id] = light;
  });

  const hemisphere = new HemisphereLight("#ffe0c4", "#92847c", 0.46);
  scene.add(hemisphere);
  const sun = new DirectionalLight("#ffbd86", 2.45);
  sun.position.set(-12.5, 9.5, 6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -13;
  sun.shadow.camera.right = 13;
  sun.shadow.camera.top = 13;
  sun.shadow.camera.bottom = -13;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 64;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.04;
  sun.shadow.radius = 4;
  scene.add(sun);
  const fill = new DirectionalLight("#d8dcff", 0.36);
  fill.position.set(8, 7, 12);
  scene.add(fill);
  world.hemisphere = hemisphere;
  world.sun = sun;
  world.fill = fill;
  return world;
}

const damp = (current: number, target: number, lambda: number, delta: number): number => current + (target - current) * (1 - Math.exp(-lambda * delta));

export function updateHavenWorld(world: HavenWorld, state: HomeState, elapsed: number, delta: number): void {
  const levels: Record<string, number> = {};
  Object.keys(world.lights).forEach((key) => {
    const id = key as LightZone;
    const light = state.lights[id];
    const level = light.on ? light.brightness : 0;
    levels[id] = level;
    world.lights[id].intensity = level * PRACTICAL_LIGHTS[id].intensity;
    (world.bulbs[id] || []).forEach((material) => {
      material.emissiveIntensity = 0.08 + level * 2.1;
      material.color.set(level > 0.02 ? (id === "pool" ? "#a5e1e5" : "#ffe2a3") : "#e5d9c7");
    });
  });
  if (world.thermostatScreen) world.thermostatScreen.emissiveIntensity = state.climate.on ? 0.65 : 0.05;
  const fanOn = hardwareIsOn(state.hardware?.snapshot.device.state.actuators.fan);
  if (world.ventilationRotor && fanOn) world.ventilationRotor.rotation.y += delta * 8;
  const online = state.hardware?.snapshot.device.online === true;
  if (world.controllerLed) world.controllerLed.color.set(online ? "#84d39f" : "#a4aaa5");
  ESP32_SENSORS.forEach((sensor) => {
    const led = world.sensorLeds[sensor.id];
    if (!led) return;
    const sensorState = getEsp32SensorState(sensor, state.hardware?.snapshot.measurements, { online });
    led.color.set(sensorState.active ? "#84d39f" : "#a4aaa5");
  });
  (world.bulbs.speaker || []).forEach((material) => {
    material.emissiveIntensity = state.speaker.playing ? 0.25 + state.speaker.volume * 0.75 : 0.03;
    material.color.set(state.speaker.playing ? "#d99a52" : "#3a3d3a");
  });
  if (world.water) {
    world.water.material.emissiveIntensity = 0.035 + levels.pool * 0.55;
    const positions = world.water.geometry.attributes.position;
    const original = world.water.userData.original;
    for (let index = 0; index < positions.count; index += 1) {
      const x = original[index * 3];
      const y = original[index * 3 + 1];
      positions.setZ(index, 0.013 * Math.sin(4.6 * x + 1.15 * elapsed) + 0.01 * Math.cos(5.4 * y - 0.9 * elapsed) + 0.006 * Math.sin(3.1 * (x + y) + 0.6 * elapsed));
    }
    positions.needsUpdate = true;
    world.water.geometry.computeVertexNormals();
  }
  const gateTarget = state.gate.locked ? 0 : 1.32;
  if (world.gateLeft && world.gateRight) {
    world.gateLeft.rotation.y = damp(world.gateLeft.rotation.y, gateTarget, 3.4, delta);
    world.gateRight.rotation.y = damp(world.gateRight.rotation.y, -gateTarget, 3.4, delta);
  }
  if (world.shadePanel) {
    const cover = 1 - state.shades.open;
    const scaleY = Math.max(0.012, cover);
    world.shadePanel.scale.y = damp(world.shadePanel.scale.y, scaleY, 4, delta);
    world.shadePanel.position.y = 2.73 - (0.66 * world.shadePanel.scale.y) / 2;
  }
  if (world.cameraHead) {
    const target = state.camera.armed ? 0.42 * Math.sin(0.5 * elapsed) : 0;
    world.cameraHead.rotation.y = damp(world.cameraHead.rotation.y, target, 2.2, delta);
  }
  if (world.cameraLed) {
    world.cameraLed.color.set(state.camera.armed ? "#ff7a62" : "#84d39f");
    world.cameraLed.opacity = state.camera.armed ? 0.55 + 0.35 * Math.sin(3.4 * elapsed) : 0.8;
  }
  if (world.speakerRing) {
    const phase = (elapsed % 0.55) / 0.55;
    world.speakerRing.scale.setScalar(state.speaker.playing ? 0.75 + phase * 1.35 : 1);
    world.speakerRing.material.opacity = state.speaker.playing ? 0.5 * (1 - phase) : 0.12;
  }
  if (world.irrigation) world.irrigation.visible = state.irrigation.on;
  if (state.irrigation.on) {
    world.sprinklers.forEach((points) => {
      const positions = points.geometry.attributes.position;
      const seed = points.userData.seed;
      for (let index = 0; index < 72; index += 1) {
        const angle = (index / 72) * Math.PI * 2 + seed;
        const progress = (elapsed * (0.52 + (index % 7) * 0.06) + seed + index * 0.013) % 1;
        const reach = (0.34 + (index % 11) * 0.07) * progress;
        positions.setXYZ(index, reach * Math.cos(angle), Math.max(0.015, 0.08 + Math.sin(Math.PI * progress) * (0.34 + (index % 5) * 0.12) - 0.035 * progress * progress), reach * Math.sin(angle));
      }
      positions.needsUpdate = true;
    });
  }
  world.trees.forEach((tree) => {
    tree.rotation.z = 0.011 * Math.sin(0.52 * elapsed + tree.userData.phase);
    tree.rotation.x = 0.007 * Math.cos(0.41 * elapsed + 1.7 * tree.userData.phase);
  });
  const sun = world.sun;
  const fill = world.fill;
  const hemisphere = world.hemisphere;
  if (sun && fill && hemisphere) {
    const time = state.time;
    const blend = 1 - Math.exp(-2.2 * delta);
    const sunPosition: [number, number, number] = time === "night" ? [-9, 15, 9] : time === "dusk" ? [-12.5, 9.5, 6] : [-8.5, 17, 11.5];
    const fillPosition: [number, number, number] = time === "night" ? [8, 6, 12] : time === "dusk" ? [8, 7, 12] : [9, 7.5, 12];
    sun.color.lerp(SUN_COLORS[time], blend);
    sun.intensity = damp(sun.intensity, time === "night" ? 0.5 : time === "dusk" ? 2.45 : 2.65, 2.2, delta);
    sun.position.x = damp(sun.position.x, sunPosition[0], 2.2, delta);
    sun.position.y = damp(sun.position.y, sunPosition[1], 2.2, delta);
    sun.position.z = damp(sun.position.z, sunPosition[2], 2.2, delta);
    fill.color.lerp(FILL_COLORS[time], blend);
    fill.intensity = damp(fill.intensity, time === "night" ? 0.14 : time === "dusk" ? 0.36 : 0.5, 2.2, delta);
    fill.position.x = damp(fill.position.x, fillPosition[0], 2.2, delta);
    fill.position.y = damp(fill.position.y, fillPosition[1], 2.2, delta);
    fill.position.z = damp(fill.position.z, fillPosition[2], 2.2, delta);
    hemisphere.color.lerp(HEMISPHERE_SKY_COLORS[time], blend);
    hemisphere.groundColor.lerp(HEMISPHERE_GROUND_COLORS[time], blend);
    hemisphere.intensity = damp(hemisphere.intensity, time === "night" ? 0.25 : time === "dusk" ? 0.46 : 0.56, 2.2, delta);
  }
}

export function disposeHavenWorld(world: HavenWorld, root: Object3D = world.scene): void {
  const geometries = new Set<BufferGeometry>();
  const materials = new Set<Material>();
  const textures = new Set<Texture>();
  root.traverse((object) => {
    if (!(object instanceof Mesh) && !(object instanceof Points)) return;
    geometries.add(object.geometry);
    const objectMaterials = Array.isArray(object.material) ? object.material : [object.material];
    objectMaterials.forEach((material: Material) => {
      materials.add(material);
      Object.values(material).forEach((value: unknown) => { if (value instanceof Texture) textures.add(value); });
    });
  });
  geometries.forEach((geometry) => geometry.dispose());
  textures.forEach((texture) => texture.dispose());
  materials.forEach((material) => material.dispose());
}
