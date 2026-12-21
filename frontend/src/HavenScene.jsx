import React, { useEffect, useRef, useState } from "react";
import {
  ACESFilmicToneMapping,
  Clock,
  PCFShadowMap,
  PerspectiveCamera,
  Raycaster,
  SRGBColorSpace,
  Vector2,
  Vector3,
  WebGLRenderer,
} from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import {
  Bed,
  Camera,
  DoorOpen,
  Droplets,
  Lightbulb,
  SlidersHorizontal,
  Sprout,
  Thermometer,
  Volume2,
  Waves,
} from "lucide-react";
import { createHavenWorld, disposeHavenWorld, HAVEN_HOTSPOTS, updateHavenWorld } from "./havenScene";
import { deviceIsOn, HAVEN_DEVICES } from "./havenStore";

const DIRECTION = new Vector3(0.5329, 0.5, 0.6823).normalize();
const VIEW_TARGETS = {
  home: [0.8, 1.4, 0.8],
  living: [-3.35, 1.3, 1.75],
  kitchen: [-2.6, 1.35, -1.55],
  dining: [-0.45, 1.35, 1.55],
  bedroom: [2.8, 1.3, 0.55],
  garden: [5.2, 0.75, 3.7],
};
const VIEW_DISTANCES = { home: 31, living: 12, kitchen: 12.5, dining: 11.5, bedroom: 15, garden: 19 };

const PIN_ICONS = {
  living: Lightbulb,
  climate: Thermometer,
  kitchen: Lightbulb,
  speaker: Volume2,
  dining: Lightbulb,
  bedroom: Bed,
  shades: SlidersHorizontal,
  garden: Sprout,
  pool: Waves,
  irrigation: Droplets,
  gate: DoorOpen,
  camera: Camera,
};

function viewFor(room) {
  const target = new Vector3(...(VIEW_TARGETS[room] || VIEW_TARGETS.home));
  const distance = VIEW_DISTANCES[room] || VIEW_DISTANCES.home;
  return { target, position: target.clone().add(DIRECTION.clone().multiplyScalar(distance)) };
}

function disposeRenderer(renderer) {
  renderer?.dispose();
  renderer?.domElement?.remove();
}

export default function HavenScene({ state, view, onSelectDevice, onFocusRoom }) {
  const mountRef = useRef(null);
  const worldRef = useRef(null);
  const pinRefs = useRef(new Map());
  const propsRef = useRef({});
  propsRef.current = { state, view, onSelectDevice, onFocusRoom };
  const [error, setError] = useState("");

  useEffect(() => {
    if (worldRef.current) {
      worldRef.current.goal = viewFor(propsRef.current.view.room);
    }
  }, [view.room, view.nonce]);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount || typeof window === "undefined") return undefined;
    let disposed = false;
    let renderer;
    let world;
    let controls;
    let animationFrame = 0;
    let resizeObserver;
    const pinElements = pinRefs.current;

    try {
      world = createHavenWorld();
      const camera = new PerspectiveCamera(32, 1, 0.1, 160);
      renderer = new WebGLRenderer({ alpha: true, antialias: true, powerPreference: "high-performance" });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(mount.clientWidth || 800, mount.clientHeight || 600);
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = PCFShadowMap;
      renderer.toneMapping = ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.02;
      renderer.outputColorSpace = SRGBColorSpace;
      renderer.domElement.setAttribute("aria-label", "Interactive 3D model of Meadow House");
      renderer.domElement.style.touchAction = "none";
      mount.appendChild(renderer.domElement);

      const initialView = viewFor(propsRef.current.view.room);
      camera.position.copy(initialView.position);
      controls = new OrbitControls(camera, renderer.domElement);
      controls.target.copy(initialView.target);
      controls.enableDamping = true;
      controls.dampingFactor = 0.07;
      controls.enablePan = true;
      controls.rotateSpeed = 0.65;
      controls.zoomSpeed = 0.8;
      controls.panSpeed = 0.8;
      controls.minDistance = 7.5;
      controls.maxDistance = 58;
      controls.minPolarAngle = 0.32;
      controls.maxPolarAngle = Math.PI * 0.46;
      controls.autoRotateSpeed = 0.42;
      controls.update();

      const runtime = { world, camera, controls, goal: null };
      worldRef.current = runtime;
      controls.addEventListener("start", () => { runtime.goal = null; });

      const resize = () => {
        const width = mount.clientWidth || 800;
        const height = mount.clientHeight || 600;
        renderer.setSize(width, height);
        camera.aspect = width / Math.max(height, 1);
        camera.updateProjectionMatrix();
      };
      resize();
      resizeObserver = new ResizeObserver(resize);
      resizeObserver.observe(mount);

      const raycaster = new Raycaster();
      const pointer = new Vector2();
      let pointerStart = null;
      const onPointerDown = (event) => { pointerStart = { x: event.clientX, y: event.clientY }; };
      const onPointerUp = (event) => {
        if (!pointerStart || Math.hypot(event.clientX - pointerStart.x, event.clientY - pointerStart.y) > 6) return;
        const rect = renderer.domElement.getBoundingClientRect();
        pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
        raycaster.setFromCamera(pointer, camera);
        const hits = raycaster.intersectObjects(world.scene.children, true);
        for (const hit of hits) {
          let object = hit.object;
          while (object) {
            if (object.userData.device) {
              propsRef.current.onSelectDevice?.(object.userData.device);
              return;
            }
            if (object.userData.room) {
              propsRef.current.onFocusRoom?.(object.userData.room);
              return;
            }
            object = object.parent;
          }
        }
      };
      renderer.domElement.addEventListener("pointerdown", onPointerDown);
      renderer.domElement.addEventListener("pointerup", onPointerUp);

      const clock = new Clock();
      const projected = new Vector3();
      const animate = () => {
        if (disposed) return;
        animationFrame = requestAnimationFrame(animate);
        const delta = Math.min(clock.getDelta(), 0.1);
        const elapsed = clock.elapsedTime;
        const current = propsRef.current;
        if (runtime.goal) {
          const step = 1 - Math.exp(-2.8 * Math.min(delta, 0.06));
          camera.position.lerp(runtime.goal.position, step);
          controls.target.lerp(runtime.goal.target, step);
          if (camera.position.distanceTo(runtime.goal.position) < 0.018 && controls.target.distanceTo(runtime.goal.target) < 0.018) {
            camera.position.copy(runtime.goal.position);
            controls.target.copy(runtime.goal.target);
            runtime.goal = null;
          }
        }
        controls.autoRotate = current.state.autoRotate;
        controls.update();
        world.plot.position.y = Math.sin(elapsed * 0.5) * 0.028;
        updateHavenWorld(world, current.state, elapsed, delta);
        renderer.toneMappingExposure = current.state.time === "night" ? 1.08 : current.state.time === "dusk" ? 1.02 : 1;

        const width = mount.clientWidth || 1;
        const height = mount.clientHeight || 1;
        HAVEN_DEVICES.forEach((device) => {
          const pin = pinElements.get(device.id);
          const anchor = HAVEN_HOTSPOTS[device.id];
          if (!pin || !anchor) return;
          projected.set(...anchor);
          projected.y += world.plot.position.y;
          projected.project(camera);
          const visible = current.state.showHotspots && projected.z > -1 && projected.z < 1
            && projected.x > -1.08 && projected.x < 1.08 && projected.y > -1.08 && projected.y < 1.08;
          pin.style.left = `${(projected.x * 0.5 + 0.5) * width}px`;
          pin.style.top = `${(-projected.y * 0.5 + 0.5) * height}px`;
          pin.style.opacity = visible ? "1" : "0";
          pin.style.pointerEvents = visible ? "auto" : "none";
        });
        renderer.render(world.scene, camera);
      };
      animate();

      worldRef.current.cleanup = () => {
        disposed = true;
        cancelAnimationFrame(animationFrame);
        resizeObserver?.disconnect();
        renderer.domElement.removeEventListener("pointerdown", onPointerDown);
        renderer.domElement.removeEventListener("pointerup", onPointerUp);
        controls.dispose();
        disposeHavenWorld(world);
        disposeRenderer(renderer);
        worldRef.current = null;
      };
    } catch (cause) {
      setError("WebGL is unavailable. The dashboard is still ready to use.");
      if (world) disposeHavenWorld(world);
      disposeRenderer(renderer);
      worldRef.current = null;
    }

    return () => {
      worldRef.current?.cleanup?.();
      if (worldRef.current) {
        worldRef.current.cleanup?.();
        worldRef.current = null;
      }
    };
  }, []);

  return (
    <div className="haven-scene-canvas" ref={mountRef} aria-label="Interactive 3D model of Meadow House">
      <div className="haven-scene-pins" aria-label="Equipment shortcuts">
        {HAVEN_DEVICES.map((device) => {
          const Icon = PIN_ICONS[device.id] || Lightbulb;
          const active = deviceIsOn(state, device.id);
          return (
            <button
              type="button"
              key={device.id}
              ref={(element) => {
                if (element) pinRefs.current.set(device.id, element);
                else pinRefs.current.delete(device.id);
              }}
              className={`haven-scene-pin ${active ? "active" : ""} ${state.selected === device.id ? "selected" : ""}`}
              aria-label={`Open ${device.name}`}
              aria-pressed={state.selected === device.id}
              title={device.name}
              onClick={(event) => { event.stopPropagation(); onSelectDevice(device.id); }}
            >
              <Icon size={14} strokeWidth={1.8} aria-hidden="true" />
              <span className="haven-pin-label">{device.name}</span>
            </button>
          );
        })}
      </div>
      {error && <div className="haven-scene-fallback" role="status">{error}</div>}
    </div>
  );
}
