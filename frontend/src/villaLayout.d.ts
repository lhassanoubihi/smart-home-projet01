export interface VillaWire {
  pin: string;
  color: string;
}

export interface VillaSensorRoutePoint {
  x: number;
  y: number;
  h: number;
}

export interface VillaSensor {
  id: string;
  type: string;
  roomId: string;
  roomLabel: string;
  label: string;
  subtitle: string;
  mount: string;
  plan: { x: number; y: number };
  height: number;
  mountOffset?: number;
  rotation: number;
  wires: VillaWire[];
  route: VillaSensorRoutePoint[];
}

export interface VillaPlanRoom {
  id: string;
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
  texture: string;
}

export interface VillaLightFixture {
  id: string;
  roomId: string;
  x: number;
  y: number;
}

export const PLAN_SCALE: number;
export const PLAN_CENTER_X: number;
export const PLAN_CENTER_Y: number;
export const VILLA_LEFT_PLAN: number;
export const VILLA_RIGHT_PLAN: number;
export const FLOOR_HEIGHT: number;
export const WALL_HEIGHT: number;

export function planX(value: number): number;
export function planZ(value: number): number;
export function planToWorldX(value: number): number;
export function planToWorldZ(value: number): number;

export const POOL_POSITION: { x: number; z: number; width: number; depth: number };
export const POOL_PLAN_POSITION: { x: number; y: number; width: number; height: number };
export const VILLA_PLAN_ROOMS: VillaPlanRoom[];
export const FULL_VIEW: [number, number, number, number];
export const ROOM_VIEWS: Record<string, [number, number, number, number]>;
export const VILLA_SCENES: string[];

export const SENSOR_CONTROLLER: {
  id: string;
  plan: { x: number; y: number };
  rotation: number;
  connectionHeight: number;
  label: string;
};

export const DISTRIBUTED_SENSORS: VillaSensor[];
export const SENSOR_CABLE_ROUTES: Record<string, VillaSensorRoutePoint[]>;

export function sensorFrontVector(sensor: VillaSensor): { x: number; z: number };
export function sensorWorldPosition(
  sensor: VillaSensor,
  frontOffset?: number,
): { x: number; y: number; z: number };

export const PLAN_LIGHT_FIXTURES: VillaLightFixture[];
export const VISIBLE_PLAN_LIGHT_FIXTURES: VillaLightFixture[];
