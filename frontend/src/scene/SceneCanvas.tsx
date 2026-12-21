import { Component, useEffect, useRef, type ReactNode } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { OrbitControls, RoundedBox } from "@react-three/drei";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import {
  ACESFilmicToneMapping,
  Clock,
  Group,
  PCFShadowMap,
  Raycaster,
  Vector2,
  Vector3,
  PMREMGenerator,
  SRGBColorSpace,
} from "three";
import type { Mesh, Object3D } from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { createHavenWorld, disposeHavenWorld, updateHavenWorld, type HavenWorld } from "./world";
import { DEVICES, useHome, type ViewRoom } from "../store";
import { ESP32_SENSORS, ESP32_SENSOR_BY_ID } from "../esp32Sensors.js";
import { CAMERA_FOV, ESP32_CONTROLLER_HOTSPOT, HOTSPOTS, SENSOR_ANCHORS, SENSOR_ROOM_MAP, VIEWS, viewFor } from "./layout";
import { getPins, plotOffset } from "./hotspotBus";

type ControlsRef = React.RefObject<OrbitControlsImpl | null>;
type GoalRef = React.RefObject<{ position: Vector3; target: Vector3 } | null>;

function SceneEnvironment() {
  const { gl, scene } = useThree();
  useEffect(() => {
    gl.toneMapping = ACESFilmicToneMapping;
    gl.toneMappingExposure = 1.02;
    gl.outputColorSpace = SRGBColorSpace;
    gl.shadowMap.enabled = true;
    gl.shadowMap.type = PCFShadowMap;
    const generator = new PMREMGenerator(gl);
    const environment = new RoomEnvironment();
    const target = generator.fromScene(environment, 0.04);
    scene.environment = target.texture;
    scene.environmentIntensity = 0.34;
    return () => {
      scene.environment = null;
      target.dispose();
      environment.dispose();
      generator.dispose();
    };
  }, [gl, scene]);
  return null;
}

function ProceduralWorld({ rootRef, worldRef, onFocusRoom }: { rootRef: React.RefObject<Group | null>; worldRef: React.RefObject<HavenWorld | null>; onFocusRoom?: (room: ViewRoom) => void }) {
  const { scene, gl, camera, size } = useThree();
  const raycaster = useRef(new Raycaster());
  const pointer = useRef(new Vector2());
  const projected = useRef(new Vector3());
  const slabRef = useRef<Mesh>(null);

  useEffect(() => {
    // Textures and canvases are deliberately created here, never during SSR.
    const world = createHavenWorld({ skipSlab: true });
    const root = new Group();
    root.name = "Haven procedural diorama";
    root.add(world.plot);
    [...world.scene.children].filter((child) => child !== world.plot).forEach((child) => root.add(child));
    scene.add(root);
    rootRef.current = root;
    worldRef.current = world;
    return () => {
      scene.remove(root);
      disposeHavenWorld(world, root);
      rootRef.current = null;
      worldRef.current = null;
    };
  }, [scene, rootRef, worldRef]);

  useEffect(() => {
    const sun = worldRef.current?.sun;
    if (!sun) return;
    const mapSize = size.width < 900 || size.height < 620 ? 1024 : 2048;
    if (sun.shadow.mapSize.x === mapSize) return;
    sun.shadow.mapSize.set(mapSize, mapSize);
    sun.shadow.map?.dispose();
    sun.shadow.map = null;
  }, [size.width, size.height, worldRef]);

  useEffect(() => {
    const canvas = gl.domElement;
    let pointerStart: { x: number; y: number } | null = null;
    const onPointerDown = (event: PointerEvent) => { pointerStart = { x: event.clientX, y: event.clientY }; };
    const onPointerUp = (event: PointerEvent) => {
      const root = rootRef.current;
      if (!root || !pointerStart || Math.hypot(event.clientX - pointerStart.x, event.clientY - pointerStart.y) > 6) return;
      const rect = canvas.getBoundingClientRect();
      pointer.current.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
      raycaster.current.setFromCamera(pointer.current, camera);
      const hits = raycaster.current.intersectObject(root, true);
      for (const hit of hits) {
        let object: Object3D | null = hit.object;
        while (object) {
          const controller = object.userData.controller as boolean | undefined;
          const sensor = object.userData.sensor as string | undefined;
          const device = object.userData.device as string | undefined;
          const room = object.userData.room as string | undefined;
          if (controller) {
            useHome.getState().setTab("hardware");
            return;
          }
          if (sensor) {
            useHome.getState().selectSensor(sensor);
            const definition = ESP32_SENSOR_BY_ID[sensor];
            const sensorRoom = definition ? SENSOR_ROOM_MAP[definition.roomId] : undefined;
            if (sensorRoom) {
              if (onFocusRoom) onFocusRoom(sensorRoom);
              else useHome.getState().focusRoom(sensorRoom);
            }
            return;
          }
          if (device) {
            useHome.getState().selectDevice(device as Parameters<ReturnType<typeof useHome.getState>["selectDevice"]>[0]);
            return;
          }
          if (room) {
            if (onFocusRoom) onFocusRoom(room as ViewRoom);
            else useHome.getState().focusRoom(room as ViewRoom);
            return;
          }
          object = object.parent;
        }
      }
    };
    canvas.addEventListener("pointerdown", onPointerDown);
    canvas.addEventListener("pointerup", onPointerUp);
    return () => {
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointerup", onPointerUp);
    };
  }, [gl, camera, rootRef, onFocusRoom]);

  const clock = useRef(new Clock());
  useFrame((_, delta) => {
    const world = worldRef.current;
    if (!world) return;
    const dt = Math.min(delta, 0.1);
    const elapsed = clock.current.getElapsedTime();
    world.plot.position.y = Math.sin(elapsed * 0.5) * 0.028;
    if (slabRef.current) slabRef.current.position.y = -0.04 + world.plot.position.y;
    plotOffset.y = world.plot.position.y;
    const state = useHome.getState();
    updateHavenWorld(world, state, elapsed, dt);
    const exposureTarget = state.time === "night" ? 1.08 : state.time === "dusk" ? 1.02 : 1;
    const environmentTarget = state.time === "night" ? 0.13 : state.time === "dusk" ? 0.34 : 0.46;
    const blend = 1 - Math.exp(-2.2 * dt);
    gl.toneMappingExposure += (exposureTarget - gl.toneMappingExposure) * blend;
    scene.environmentIntensity += (environmentTarget - scene.environmentIntensity) * blend;
    camera.updateMatrixWorld();
    world.plot.updateMatrixWorld(true);
    const updatePin = (id: string, anchor: [number, number, number] | undefined) => {
      const element = getPins().get(id);
      if (!element || !anchor) return;
      projected.current.set(...anchor);
      projected.current.y += plotOffset.y;
      projected.current.project(camera);
      const visible = state.showHotspots && projected.current.z > -1 && projected.current.z < 1
        && projected.current.x > -1.08 && projected.current.x < 1.08 && projected.current.y > -1.08 && projected.current.y < 1.08;
      const x = (projected.current.x * 0.5 + 0.5) * size.width;
      const y = (-projected.current.y * 0.5 + 0.5) * size.height;
      element.style.transform = `translate3d(${x}px, ${y}px, 0)`;
      element.style.opacity = visible ? "1" : "0";
      element.style.pointerEvents = visible ? "auto" : "none";
    };
    DEVICES.forEach((device) => updatePin(device.id, HOTSPOTS[device.id]));
    ESP32_SENSORS.forEach((sensor) => {
      const anchor = SENSOR_ANCHORS[sensor.id];
      if (anchor) updatePin(sensor.id, [anchor.position[0], anchor.position[1] + 0.28, anchor.position[2]]);
    });
    updatePin("esp32-controller", ESP32_CONTROLLER_HOTSPOT);
  });
  return <RoundedBox ref={slabRef} args={[18.4, 0.52, 13.6]} radius={0.22} smoothness={3} position={[1, -0.04, 1]} castShadow receiveShadow>
    <meshStandardMaterial color="#c8b7a2" roughness={0.88} />
  </RoundedBox>;
}

function CameraRig({ controlsRef, goalRef }: { controlsRef: ControlsRef; goalRef: GoalRef }) {
  const { camera, size } = useThree();
  const view = useHome((state) => state.view);
  useEffect(() => {
    goalRef.current = viewFor(view.room, size.width / Math.max(size.height, 1));
  }, [view.room, view.nonce, size.width, size.height, goalRef]);
  useFrame((_, delta) => {
    const controls = controlsRef.current;
    const goal = goalRef.current;
    if (!controls || !goal) return;
    const step = 1 - Math.exp(-2.8 * Math.min(delta, 0.06));
    camera.position.lerp(goal.position, step);
    controls.target.lerp(goal.target, step);
    camera.lookAt(controls.target);
    controls.update();
    if (camera.position.distanceTo(goal.position) < 0.018 && controls.target.distanceTo(goal.target) < 0.018) {
      camera.position.copy(goal.position);
      controls.target.copy(goal.target);
      goalRef.current = null;
      controls.update();
    }
  });
  return null;
}

function SceneContent({ onFocusRoom }: { onFocusRoom?: (room: ViewRoom) => void }) {
  const controlsRef = useRef<OrbitControlsImpl | null>(null);
  const goalRef = useRef<{ position: Vector3; target: Vector3 } | null>(null);
  const rootRef = useRef<Group | null>(null);
  const worldRef = useRef<HavenWorld | null>(null);
  const autoRotate = useHome((state) => state.autoRotate);
  return <>
    <SceneEnvironment />
    <ProceduralWorld rootRef={rootRef} worldRef={worldRef} onFocusRoom={onFocusRoom} />
    <CameraRig controlsRef={controlsRef} goalRef={goalRef} />
    <OrbitControls
      ref={controlsRef}
      makeDefault
      target={VIEWS.home.target}
      enableDamping
      dampingFactor={0.07}
      enablePan
      rotateSpeed={0.65}
      zoomSpeed={0.8}
      panSpeed={0.8}
      minDistance={7.5}
      maxDistance={58}
      minPolarAngle={0.32}
      maxPolarAngle={Math.PI * 0.46}
      autoRotate={autoRotate}
      autoRotateSpeed={0.42}
      onStart={() => { goalRef.current = null; }}
    />
  </>;
}

export function detectWebGL(): boolean {
  if (typeof document === "undefined") return false;
  try {
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("webgl2") || canvas.getContext("webgl");
    const supported = Boolean(context);
    context?.getExtension("WEBGL_lose_context")?.loseContext();
    return supported;
  } catch {
    return false;
  }
}

function WebGLFallback() {
  return <div className="haven-scene-fallback" role="status">WebGL is unavailable. The dashboard is still ready to use.</div>;
}

class SceneErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError(): { failed: boolean } { return { failed: true }; }
  render() {
    return this.state.failed ? <WebGLFallback /> : this.props.children;
  }
}

export default function SceneCanvas({ onFocusRoom, webglSupported }: { onFocusRoom?: (room: ViewRoom) => void; webglSupported: boolean | null }) {
  if (webglSupported === null) return null;
  if (!webglSupported) return <WebGLFallback />;
  return <SceneErrorBoundary><Canvas
    shadows
    dpr={[1, 2]}
    camera={{ fov: CAMERA_FOV, near: 0.1, far: 160, position: VIEWS.home.position }}
    gl={{ alpha: true, antialias: true, powerPreference: "high-performance" }}
    fallback={<WebGLFallback />}
    aria-label="Interactive 3D model of Meadow House"
  ><SceneContent onFocusRoom={onFocusRoom} /></Canvas></SceneErrorBoundary>;
}
