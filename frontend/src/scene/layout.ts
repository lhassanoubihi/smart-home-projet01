import { Vector3 } from "three";
import type { DeviceId, ViewRoom } from "../store";

export const GROUND_Y = 0.3;
export const FLOOR_Y = 0.65;
export const CAMERA_FOV = 32;
export const HOUSE = { xMin: -5, xMax: 4.4, zMin: -3.2, zMax: 3.2, cx: -0.3, wallTop: 3.15, partitionX: 1.15, rightWallTop: FLOOR_Y + 0.72 } as const;
export const DIRECTION = new Vector3(0.5329, 0.5, 0.6823).normalize();

export interface SceneView { target: Vector3; position: Vector3; distance: number }
const view = (target: [number, number, number], distance: number): SceneView => {
  const destination = new Vector3(...target);
  return { target: destination, position: destination.clone().add(DIRECTION.clone().multiplyScalar(distance)), distance };
};
export const VIEWS: Record<ViewRoom, SceneView> = {
  home: view([1, 1.6, 1], 40.5),
  living: view([-3.35, 1.3, 1.75], 12),
  kitchen: view([-2.6, 1.35, -1.55], 12.5),
  dining: view([-0.45, 1.35, 1.55], 11.5),
  bedroom: view([2.8, 1.3, 0.55], 15),
  garden: view([5.2, 0.75, 3.7], 19),
};

export function viewFor(room: ViewRoom, aspect = 1.4): SceneView {
  const base = VIEWS[room] || VIEWS.home;
  const factor = room === "home"
    ? Math.min(1.36, Math.max(1, 1.02 / Math.min(1, aspect / 1.1)))
    : aspect < 0.95 ? 1.18 : 1.02;
  return { target: base.target.clone(), position: base.target.clone().add(DIRECTION.clone().multiplyScalar(base.distance * factor)), distance: base.distance * factor };
}

export const HOTSPOTS: Record<DeviceId, [number, number, number]> = {
  living: [-4.55, 2.64, 2.97], climate: [-0.82, 2.08, -3.02],
  kitchen: [-2.55, 2.66, -1.38], speaker: [-2.08, 1.9, -1.38],
  dining: [-0.45, 2.68, 1.72], bedroom: [1.63, 1.72, -2.86],
  shades: [2.85, 2.51, -3], garden: [-2.42, 1.15, 4.95],
  pool: [7, 0.66, 2.45], irrigation: [2.7, 0.95, 5.9],
  gate: [-1.7, 1.44, 7.45], camera: [4.4, 2.5, -2.62],
  ventilation: [-3.3, 2.55, 1.8],
};

// The ESP32 plan and the Haven diorama use different scales. Keep the
// canonical sensor IDs and room assignments, but use explicit anchors inside
// this diorama instead of applying the villa's plan coordinates directly.
export const SENSOR_ROOM_MAP: Record<string, ViewRoom> = {
  chambre: "bedroom",
  salon: "living",
  cuisine: "kitchen",
  entree: "living",
  bureau: "living",
  salleDeBain: "bedroom",
  jardin: "garden",
};

export interface SensorAnchor {
  position: [number, number, number];
  rotation: number;
}

export const ESP32_CONTROLLER_ANCHOR: SensorAnchor = {
  position: [1.65, 2.45, -3.08],
  rotation: 0,
};

export const ESP32_CONTROLLER_HOTSPOT: [number, number, number] = [1.65, 3.08, -2.98];

export const SENSOR_ANCHORS: Record<string, SensorAnchor> = {
  dht: { position: [3.82, 1.95, -3.08], rotation: 0 },
  ldr: { position: [-0.15, 1.75, -3.08], rotation: 0 },
  pir: { position: [1.04, 1.55, 0.45], rotation: -Math.PI / 2 },
  sr04: { position: [-4.88, 1.45, -1.4], rotation: Math.PI / 2 },
  mq2: { position: [-1.75, 1.55, -3.08], rotation: 0 },
  soil: { position: [-4.35, 0.52, 4.3], rotation: 0 },
  pm25: { position: [4.28, 1.65, 0.8], rotation: -Math.PI / 2 },
  contact: { position: [0.35, 1.35, 3.08], rotation: Math.PI },
};
