import { useEffect, useRef, useState } from "react";
import {
  ACESFilmicToneMapping,
  PCFShadowMap,
  PerspectiveCamera,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
} from "three";
import { Cpu, DoorOpen, Eye, EyeOff, Fan, Info, KeyRound, Layers, Lightbulb, Maximize2, Sprout, X } from "lucide-react";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { PointerLockControls } from "three/addons/controls/PointerLockControls.js";
import { CAMERA_PRESETS, createHouseScene, getHardwareCameraPreset, getSensorCameraPreset } from "./houseScene";
import { getRoomLightStates, isLightOn, mergeLightActuators } from "./lighting";
import SensorIcon from "./SensorIcon";
import {
  ESP32_SENSORS,
  getEsp32SensorMarkerPosition,
  getEsp32SensorState,
} from "./esp32Sensors";
import "./scene-overlays.css";

const OVERLAY_STORAGE_KEY = "smart-home-scene-overlays";

function getInitialOverlays() {
  try {
    const saved = JSON.parse(localStorage.getItem(OVERLAY_STORAGE_KEY) || "null");
    if (saved && typeof saved === "object") return {
      badge: saved.badge !== false,
      information: saved.information !== false,
      hardware: saved.hardware !== false,
    };
  } catch { /* Defaults keep all accessories visible. */ }
  return { badge: true, information: true, hardware: true };
}

const WALK_KEYS = {
  w: "forward",
  arrowup: "forward",
  s: "backward",
  arrowdown: "backward",
  a: "left",
  arrowleft: "left",
  d: "right",
  arrowright: "right",
};

function isOn(value) {
  return isLightOn(value) || value === "open";
}

function getOverviewPosition(aspect = 1) {
  // The villa is intentionally wide: pull back on narrow screens instead of
  // cropping either wing.
  return aspect < 1 ? [28, 20, 38] : [20, 14, 26];
}

function syncHouseVisibility(house, { exterior, roofRemoved, walking = false }) {
  if (walking) {
    house.cutawayFront.visible = false;
    house.walkthroughFront.visible = true;
    if (house.roof) house.roof.visible = true;
    return;
  }
  const openInterior = roofRemoved || !exterior;
  house.cutawayFront.visible = openInterior;
  house.walkthroughFront.visible = !openInterior;
  if (house.roof) house.roof.visible = !roofRemoved;
}

function disposeScene(root) {
  const geometries = new Set();
  const materials = new Set();
  const textures = new Set();

  root.traverse((object) => {
    if (object.geometry) geometries.add(object.geometry);
    if (!object.material) return;
    const objectMaterials = Array.isArray(object.material)
      ? object.material
      : [object.material];
    objectMaterials.forEach((material) => {
      materials.add(material);
      Object.values(material).forEach((value) => {
        if (value?.isTexture) textures.add(value);
      });
    });
  });

  geometries.forEach((geometry) => geometry.dispose());
  textures.forEach((texture) => texture.dispose());
  materials.forEach((material) => material.dispose());
}

export default function HouseScene3D({
  deviceState = {},
  optimisticActuators = {},
  measurements = {},
  allowedActuators,
  commandBusy = "",
  onCommand,
  onShowPlan,
  focusRequest = 0,
  focusArea = "overview",
  onCameraChange,
  presentation = false,
  theme = "light",
  sensorMarkersVisible,
  onSensorMarkersChange,
  selectedSensorId = null,
  onSelectSensor,
  onFocusSensor,
  sensorOnline = true,
}) {
  const mountRef = useRef(null);
  const sceneRef = useRef(null);
  const markerRefs = useRef(new Map());
  const experienceRef = useRef("model");
  const movementRef = useRef({ forward: false, backward: false, left: false, right: false });
  const touchWalkRef = useRef(false);
  const lookPointerRef = useRef(null);
  const lookPositionRef = useRef({ x: 0, y: 0 });
  const cameraGoalRef = useRef(null);
  const propsRef = useRef({});
  propsRef.current = { deviceState, optimisticActuators, measurements, theme, sensorOnline, onSelectSensor };

  const [experience, setExperience] = useState("model");
  const [isLocked, setIsLocked] = useState(false);
  const [touchWalkActive, setTouchWalkActive] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [isTouchDevice] = useState(() =>
    typeof window !== "undefined"
      && (navigator.maxTouchPoints > 0 || window.matchMedia("(pointer: coarse)").matches),
  );
  const [activeCamera, setActiveCamera] = useState("overview");
  // La vue principale s'ouvre comme une maquette Haven pour rendre les modules
  // lisibles. La visite immersive et l'écran de connexion conservent leur toit.
  const [roofRemoved, setRoofRemoved] = useState(() => !presentation);
  const [visibleOverlays, setVisibleOverlays] = useState(getInitialOverlays);
  const [internalSensorMarkersVisible, setInternalSensorMarkersVisible] = useState(true);
  const markersVisible = sensorMarkersVisible ?? internalSensorMarkersVisible;
  propsRef.current.visibleOverlays = visibleOverlays;
  propsRef.current.sensorMarkersVisible = markersVisible;
  const roofRemovedRef = useRef(false);
  const activeCameraRef = useRef("overview");
  roofRemovedRef.current = roofRemoved;
  activeCameraRef.current = activeCamera;

  useEffect(() => {
    try { localStorage.setItem(OVERLAY_STORAGE_KEY, JSON.stringify(visibleOverlays)); } catch { /* Storage is optional. */ }
  }, [visibleOverlays]);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return undefined;

    let disposed = false;
    let renderer;
    let resizeObserver;
    let frameTime = 0;
    let fanVelocity = 0;
    let initialViewSized = false;
    let canvas;
    let viewportWidth = 0;
    let viewportHeight = 0;
    let onPointerDown;
    let onPointerMove;
    let onPointerUp;

    try {
      const house = createHouseScene();
      // La vue principale utilise la coupe interne pour lire les capteurs ;
      // le toit peut être rétabli avec le contrôle dédié.
      syncHouseVisibility(house, {
        exterior: true,
        roofRemoved: presentation ? false : roofRemovedRef.current,
      });
      const scene = house.scene;
      const camera = new PerspectiveCamera(presentation ? 42 : 38, 1, 0.08, 100);
      camera.position.set(20, 14, 26);
      const walkCamera = new PerspectiveCamera(74, 1, 0.06, 45);
      walkCamera.position.set(
        house.startPosition.x,
        1.72,
        house.startPosition.z,
      );
      walkCamera.rotation.order = "YXZ";
      walkCamera.rotation.y = house.startPosition.yaw;

      renderer = new WebGLRenderer({ alpha: true, antialias: true });
      renderer.setPixelRatio(
        Math.min(window.devicePixelRatio || 1, isTouchDevice ? 1.35 : 1.75),
      );
      renderer.outputColorSpace = SRGBColorSpace;
      renderer.toneMapping = ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.12;
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = PCFShadowMap;
      renderer.domElement.setAttribute(
        "aria-label",
        "Intérieur 3D de la maison : maquette orbitale et visite immersive",
      );
      canvas = renderer.domElement;
      mount.appendChild(renderer.domElement);

      const orbitControls = new OrbitControls(camera, renderer.domElement);
      orbitControls.enableDamping = true;
      orbitControls.dampingFactor = 0.065;
      orbitControls.enablePan = false;
      orbitControls.minDistance = 2.5;
      orbitControls.maxDistance = 60;
      orbitControls.maxPolarAngle = Math.PI * 0.47;
      orbitControls.target.set(0, 0.55, presentation ? 1.15 : 0);
      orbitControls.autoRotate = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      orbitControls.autoRotateSpeed = presentation ? 0.22 : 0.34;
      orbitControls.addEventListener("start", () => {
        orbitControls.autoRotate = false;
        cameraGoalRef.current = null;
        setActiveCamera("overview");
      });
      camera.lookAt(orbitControls.target);

      const walkControls = new PointerLockControls(walkCamera, renderer.domElement);
      walkControls.enabled = false;
      walkControls.pointerSpeed = 0.75;

      const resize = () => {
        if (disposed) return;
        const { width, height } = mount.getBoundingClientRect();
        if (!width || !height) return;
        viewportWidth = width;
        viewportHeight = height;
        renderer.setSize(width, height, false);
        const aspect = width / height;
        camera.aspect = aspect;
        camera.fov = presentation ? 46 : aspect < 1 ? 52 : aspect < 1.35 ? 42 : 38;
        if (!initialViewSized) {
          initialViewSized = true;
          const position = presentation ? [24, 17, 30] : getOverviewPosition(aspect);
          camera.position.set(...position);
          orbitControls.target.set(0, 0.55, presentation ? 1.15 : 0);
          camera.lookAt(orbitControls.target);
        }
        walkCamera.aspect = aspect;
        camera.updateProjectionMatrix();
        walkCamera.updateProjectionMatrix();
      };

      resizeObserver = new ResizeObserver(resize);
      resizeObserver.observe(mount);
      resize();

      const handleLock = () => setIsLocked(true);
      const handleUnlock = () => setIsLocked(false);
      walkControls.addEventListener("lock", handleLock);
      walkControls.addEventListener("unlock", handleUnlock);

      const canMoveTo = (x, z) => {
        const { bounds, colliders } = house;
        const radius = 0.25;
        if (
          x < bounds.minX
          || x > bounds.maxX
          || z < bounds.minZ
          || z > bounds.maxZ
        ) return false;
        return !colliders.some((collider) =>
          x + radius > collider.minX
          && x - radius < collider.maxX
          && z + radius > collider.minZ
          && z - radius < collider.maxZ);
      };

      const movePlayer = (delta) => {
        if (experienceRef.current !== "walk") return;
        if (!walkControls.isLocked && !touchWalkRef.current) return;

        const direction = walkControls.getDirection(new Vector3());
        direction.y = 0;
        direction.normalize();
        const right = new Vector3().crossVectors(direction, new Vector3(0, 1, 0)).normalize();
        const movement = new Vector3();
        const keys = movementRef.current;
        if (keys.forward) movement.add(direction);
        if (keys.backward) movement.sub(direction);
        if (keys.right) movement.add(right);
        if (keys.left) movement.sub(right);
        if (movement.lengthSq() === 0) return;

        movement.normalize().multiplyScalar(delta * 2.35);
        const x = walkCamera.position.x;
        const z = walkCamera.position.z;
        const nextX = x + movement.x;
        const nextZ = z + movement.z;
        if (canMoveTo(nextX, z)) walkCamera.position.x = nextX;
        if (canMoveTo(walkCamera.position.x, nextZ)) walkCamera.position.z = nextZ;
      };

      const handleKeyDown = (event) => {
        const key = event.key.toLowerCase();
        const direction = WALK_KEYS[key];
        if (!direction || experienceRef.current !== "walk") return;
        movementRef.current[direction] = true;
        event.preventDefault();
      };
      const handleKeyUp = (event) => {
        const direction = WALK_KEYS[event.key.toLowerCase()];
        if (direction) movementRef.current[direction] = false;
      };
      const stopMovement = () => {
        movementRef.current = { forward: false, backward: false, left: false, right: false };
      };
      const handlePointerLockError = () => {
        touchWalkRef.current = true;
        setTouchWalkActive(true);
        setIsLocked(false);
      };

      onPointerDown = (event) => {
        if (experienceRef.current !== "walk" || walkControls.isLocked) return;
        lookPointerRef.current = event.pointerId;
        lookPositionRef.current = { x: event.clientX, y: event.clientY };
        canvas.setPointerCapture?.(event.pointerId);
      };
      onPointerMove = (event) => {
        if (event.pointerId !== lookPointerRef.current) return;
        const last = lookPositionRef.current;
        const deltaX = event.clientX - last.x;
        const deltaY = event.clientY - last.y;
        lookPositionRef.current = { x: event.clientX, y: event.clientY };
        walkCamera.rotation.y -= deltaX * 0.004;
        walkCamera.rotation.x = Math.max(
          -1.2,
          Math.min(1.2, walkCamera.rotation.x - deltaY * 0.004),
        );
      };
      onPointerUp = (event) => {
        if (event.pointerId === lookPointerRef.current) lookPointerRef.current = null;
      };

      renderer.domElement.addEventListener("pointerdown", onPointerDown);
      renderer.domElement.addEventListener("pointermove", onPointerMove);
      renderer.domElement.addEventListener("pointerup", onPointerUp);
      renderer.domElement.addEventListener("pointercancel", onPointerUp);
      window.addEventListener("keydown", handleKeyDown);
      window.addEventListener("keyup", handleKeyUp);
      window.addEventListener("blur", stopMovement);
      window.addEventListener("pointerup", stopMovement);
      window.addEventListener("pointercancel", stopMovement);
      document.addEventListener("pointerlockerror", handlePointerLockError);

      sceneRef.current = { house, camera, walkCamera, orbitControls, walkControls, renderer };

      const projectedMarker = new Vector3();
      const updateSensorMarkers = (activeCamera, show) => {
        if (!viewportWidth || !viewportHeight) return;
        activeCamera.updateMatrixWorld();
        ESP32_SENSORS.forEach((sensor) => {
          const node = markerRefs.current.get(sensor.id);
          if (!node) return;
          const position = getEsp32SensorMarkerPosition(sensor);
          projectedMarker.set(position.x, position.y, position.z).project(activeCamera);
          const onScreen = show
            && projectedMarker.z >= -1 && projectedMarker.z <= 1
            && projectedMarker.x >= -1.08 && projectedMarker.x <= 1.08
            && projectedMarker.y >= -1.08 && projectedMarker.y <= 1.08;
          const x = (projectedMarker.x * 0.5 + 0.5) * viewportWidth;
          const y = (-projectedMarker.y * 0.5 + 0.5) * viewportHeight;
          node.style.transform = `translate3d(${x}px, ${y}px, 0) translate(-50%, -100%)`;
          node.style.visibility = onScreen ? "visible" : "hidden";
          node.style.opacity = onScreen ? "1" : "0";
          node.style.pointerEvents = onScreen ? "auto" : "none";
          node.tabIndex = onScreen ? 0 : -1;
          node.setAttribute("aria-hidden", onScreen ? "false" : "true");
        });
      };

      renderer.setAnimationLoop((time) => {
        const delta = frameTime ? Math.min((time - frameTime) / 1000, 0.05) : 0;
        frameTime = time;
        const state = propsRef.current;
        const actuators = state.deviceState?.actuators || {};
        const effectiveActuators = mergeLightActuators(actuators, state.optimisticActuators || {});
        const roomLightStates = getRoomLightStates(effectiveActuators, isLightOn(effectiveActuators.led));
        const lightOn = roomLightStates.salon;
        const fanOn = state.optimisticActuators?.fan ?? isOn(actuators.fan);
        const doorOpen = state.optimisticActuators?.door ?? isOn(actuators.door);
        const alarmOn = state.optimisticActuators?.buzzer ?? isOn(actuators.buzzer);
        const pumpOn = state.optimisticActuators?.pump ?? isOn(actuators.pump);
        const lux = Number(state.measurements?.light?.value);
        const daylight = Number.isFinite(lux) ? Math.max(0, Math.min(1, (lux - 60) / 1500)) : 0.72;
        if (house.badgeMarker) house.badgeMarker.visible = state.visibleOverlays?.badge !== false;
        if (house.informationCardMarker) house.informationCardMarker.visible = state.visibleOverlays?.information !== false;
        if (house.hardware) house.hardware.visible = state.visibleOverlays?.hardware !== false;
        if (house.environment) {
          const lightMode = state.theme === "light";
          if (lightMode) {
            // The reference light theme keeps a dark olive viewport while the
            // villa itself remains brightly lit. Dark mode is deeper still.
            house.scene.background?.copy(house.environment.lightBackground);
            house.environment.sun.intensity = 1.65 + daylight * 1.1;
            house.environment.hemisphere.intensity = 1.15 + daylight * 0.85;
            house.environment.fill.intensity = 0.85 + daylight * 0.55;
            renderer.toneMappingExposure = 1.18 + daylight * 0.1;
            house.environment.sun.color.set("#fff8e9");
            house.environment.hemisphere.color.set("#fffdf7");
            house.environment.hemisphere.groundColor.set("#66765a");
            house.environment.fill.color.set("#e6f0f2");
            house.materials.grass.color.set("#71805a");
          } else {
            house.scene.background?.copy(house.environment.darkNightBackground).lerp(house.environment.darkDayBackground, daylight);
            house.environment.sun.intensity = 0.32 + daylight * 0.85;
            house.environment.hemisphere.intensity = 0.42 + daylight * 0.5;
            house.environment.fill.intensity = 0.22 + daylight * 0.35;
            renderer.toneMappingExposure = 0.88 + daylight * 0.1;
            house.environment.sun.color.set("#fff0d7");
            house.environment.hemisphere.color.set("#fff6e9");
            house.environment.hemisphere.groundColor.set("#263526");
            house.environment.fill.color.set("#dce9f0");
            house.materials.grass.color.set("#3f5038");
          }
          house.scene.fog?.color.copy(house.scene.background);
        }
        house.lights.forEach(({ light, bulb, actuator, roomId }) => {
          const zoneOn = actuator
            ? roomLightStates[roomId] ?? isLightOn(effectiveActuators[actuator])
            : lightOn;
          const lampTarget = zoneOn ? (daylight < 0.35 ? 3.4 : 2.1) : 0;
          light.intensity += (lampTarget - light.intensity) * (1 - Math.exp(-delta * 3.2));
          bulb.material.emissiveIntensity += (
            (zoneOn ? 1.15 : 0.18) - bulb.material.emissiveIntensity
          ) * (1 - Math.exp(-delta * 3.2));
        });
        fanVelocity += ((fanOn ? 4.2 : 0) - fanVelocity) * (1 - Math.exp(-delta * 2.5));
        house.fans.rotation.y += fanVelocity * delta;
        house.door.rotation.y += (
          (doorOpen ? -Math.PI * 0.48 : 0) - house.door.rotation.y
        ) * (1 - Math.exp(-delta * 4));
        house.alarm.material.color.set(alarmOn ? "#d9574f" : "#c78891");
        house.alarm.material.emissive.set(alarmOn ? "#9e2925" : "#000000");
        house.alarm.material.emissiveIntensity = alarmOn ? 0.8 : 0;
        house.irrigation?.userData?.droplets?.forEach((drop, index) => {
          drop.visible = pumpOn;
          if (pumpOn) drop.position.y = drop.userData.baseY + Math.sin(time * 0.006 + index) * 0.08;
        });

        if (experienceRef.current === "model") {
          const goal = cameraGoalRef.current;
          if (goal) {
            const progress = Math.min(1, (time - goal.startedAt) / 950);
            const eased = progress * progress * (3 - 2 * progress);
            camera.position.lerpVectors(goal.fromPosition, goal.toPosition, eased);
            orbitControls.target.lerpVectors(goal.fromTarget, goal.toTarget, eased);
            if (progress >= 1) cameraGoalRef.current = null;
          }
          orbitControls.update();
          updateSensorMarkers(camera, state.sensorMarkersVisible !== false);
          renderer.render(scene, camera);
        } else {
          movePlayer(delta);
          updateSensorMarkers(walkCamera, false);
          renderer.render(scene, walkCamera);
        }
      });

      setLoaded(true);

      return () => {
        disposed = true;
        resizeObserver?.disconnect();
        window.removeEventListener("keydown", handleKeyDown);
        window.removeEventListener("keyup", handleKeyUp);
        window.removeEventListener("blur", stopMovement);
        window.removeEventListener("pointerup", stopMovement);
        window.removeEventListener("pointercancel", stopMovement);
        document.removeEventListener("pointerlockerror", handlePointerLockError);
        renderer.domElement.removeEventListener("pointerdown", onPointerDown);
        renderer.domElement.removeEventListener("pointermove", onPointerMove);
        renderer.domElement.removeEventListener("pointerup", onPointerUp);
        renderer.domElement.removeEventListener("pointercancel", onPointerUp);
        if (walkControls.isLocked) walkControls.unlock();
        walkControls.removeEventListener("lock", handleLock);
        walkControls.removeEventListener("unlock", handleUnlock);
        orbitControls.dispose();
        walkControls.dispose();
        renderer.setAnimationLoop(null);
        disposeScene(scene);
        renderer.dispose();
        renderer.domElement.remove();
        cameraGoalRef.current = null;
        sceneRef.current = null;
      };
    } catch (error) {
      setLoadError(
        `La scène 3D n’a pas pu démarrer : ${error instanceof Error ? error.message : "erreur inconnue"}`,
      );
      return () => {
        disposed = true;
        resizeObserver?.disconnect();
        renderer?.dispose();
        renderer?.domElement.remove();
      };
    }
  }, [isTouchDevice, presentation]);

  useEffect(() => {
    if (loaded && focusRequest > 0) moveCamera(focusArea);
  }, [loaded, focusRequest, focusArea]);

  useEffect(() => {
    if (!loaded || !sceneRef.current) return;
    const exterior = activeCameraRef.current === "overview" || activeCameraRef.current === "piscine" || activeCameraRef.current === "jardin";
    syncHouseVisibility(sceneRef.current.house, { exterior, roofRemoved });
  }, [loaded, roofRemoved]);

  function setMove(direction, active) {
    movementRef.current[direction] = active;
    if (active) {
      touchWalkRef.current = true;
      setTouchWalkActive(true);
    }
  }

  function movementButtonProps(direction) {
    const stop = () => setMove(direction, false);
    return {
      onPointerDown: (event) => {
        event.preventDefault();
        event.currentTarget.setPointerCapture?.(event.pointerId);
        setMove(direction, true);
      },
      onPointerUp: stop,
      onPointerCancel: stop,
      onPointerLeave: stop,
      onLostPointerCapture: stop,
      onKeyDown: (event) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        setMove(direction, true);
      },
      onKeyUp: (event) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        stop();
      },
      onBlur: stop,
    };
  }

  function moveCamera(id) {
    const resources = sceneRef.current;
    if (!resources) return;
    if (experienceRef.current === "walk") showModel();
    const preset = id === "overview"
      ? { ...CAMERA_PRESETS.overview, position: getOverviewPosition(resources.camera.aspect) }
      : id === "capteurs"
        ? getSensorCameraPreset(resources.camera.aspect)
        : id === "electronique"
          ? getHardwareCameraPreset(resources.camera.aspect)
          : CAMERA_PRESETS[id] || CAMERA_PRESETS.overview;
    const exterior = id === "overview" || id === "piscine" || id === "jardin";
    // En vue globale, les repères restent lisibles dans la coupe ouverte.
    // L'utilisateur peut toujours rétablir le toit avec son contrôle dédié.
    const nextRoofRemoved = id === "overview" && markersVisible ? true : !exterior;
    roofRemovedRef.current = nextRoofRemoved;
    setRoofRemoved(nextRoofRemoved);
    syncHouseVisibility(resources.house, {
      exterior,
      roofRemoved: nextRoofRemoved,
    });
    cameraGoalRef.current = {
      startedAt: performance.now(),
      fromPosition: resources.camera.position.clone(),
      toPosition: new Vector3(...preset.position),
      fromTarget: resources.orbitControls.target.clone(),
      toTarget: new Vector3(...preset.target),
    };
    resources.orbitControls.autoRotate = false;
    setActiveCamera(id);
    onCameraChange?.(id);
  }

  function toggleSensorMarkers() {
    const next = !markersVisible;
    if (onSensorMarkersChange) onSensorMarkersChange(next);
    else setInternalSensorMarkersVisible(next);
  }

  function toggleRoof() {
    const nextRemoved = !roofRemovedRef.current;
    roofRemovedRef.current = nextRemoved;
    setRoofRemoved(nextRemoved);
    const resources = sceneRef.current;
    if (!resources) return;
    const exterior = activeCameraRef.current === "overview" || activeCameraRef.current === "piscine" || activeCameraRef.current === "jardin";
    syncHouseVisibility(resources.house, { exterior, roofRemoved: nextRemoved });
  }

  function startWalkthrough() {
    const controls = sceneRef.current?.walkControls;
    const camera = sceneRef.current?.walkCamera;
    const house = sceneRef.current?.house;
    if (!controls || !camera || !house) return;

    experienceRef.current = "walk";
    setExperience("walk");
    roofRemovedRef.current = false;
    setRoofRemoved(false);
    syncHouseVisibility(house, { exterior: true, roofRemoved: false, walking: true });
    cameraGoalRef.current = null;
    sceneRef.current.orbitControls.enabled = false;
    controls.enabled = true;
    camera.position.set(house.startPosition.x, 1.72, house.startPosition.z);
    camera.rotation.set(0, house.startPosition.yaw, 0, "YXZ");
    movementRef.current = { forward: false, backward: false, left: false, right: false };

    if (isTouchDevice || typeof controls.domElement.requestPointerLock !== "function") {
      touchWalkRef.current = true;
      setTouchWalkActive(true);
    } else {
      touchWalkRef.current = false;
      setTouchWalkActive(false);
      controls.lock();
    }
  }

  function showModel() {
    const resources = sceneRef.current;
    if (!resources) return;
    experienceRef.current = "model";
    setExperience("model");
    touchWalkRef.current = false;
    setTouchWalkActive(false);
    setIsLocked(false);
    movementRef.current = { forward: false, backward: false, left: false, right: false };
    const exterior = activeCameraRef.current === "overview" || activeCameraRef.current === "piscine" || activeCameraRef.current === "jardin";
    syncHouseVisibility(resources.house, {
      exterior,
      roofRemoved: roofRemovedRef.current,
    });
    resources.orbitControls.enabled = true;
    resources.walkControls.enabled = false;
    if (resources.walkControls.isLocked) resources.walkControls.unlock();
  }

  const actuators = deviceState.actuators || {};
  const effectiveActuators = mergeLightActuators(actuators, optimisticActuators);
  const roomLightStates = getRoomLightStates(effectiveActuators, isLightOn(effectiveActuators.led));
  const lightOn = roomLightStates.salon;
  const fanOn = optimisticActuators.fan ?? isOn(actuators.fan);
  const doorOpen = optimisticActuators.door ?? isOn(actuators.door);
  const pumpOn = optimisticActuators.pump ?? isOn(actuators.pump);
  const canControl = (actuator) => allowedActuators ? allowedActuators.has(actuator) : true;
  const selectedSensor = ESP32_SENSORS.find((sensor) => sensor.id === selectedSensorId) || null;
  const selectedSensorState = selectedSensor
    ? getEsp32SensorState(selectedSensor, measurements, { online: sensorOnline })
    : null;

  return (
    <div className={`house-scene-3d ${experience === "walk" ? "walking" : ""} ${presentation ? "presentation" : ""}`} ref={mountRef}>
      {!presentation && (
        <div className="scene-experience-toggle" role="tablist" aria-label="Mode de visite 3D">
          <button
            type="button"
            role="tab"
            aria-selected={experience === "model"}
            className={experience === "model" ? "selected" : ""}
            onClick={showModel}
          >
            Maquette
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={experience === "walk"}
            className={experience === "walk" ? "selected" : ""}
            onClick={startWalkthrough}
          >
            Visite
          </button>
        </div>
      )}

      {!presentation && experience === "model" && (
        <button
          type="button"
          className={`scene-roof-control ${roofRemoved ? "removed" : ""}`}
          onClick={toggleRoof}
          aria-pressed={roofRemoved}
          aria-label={roofRemoved ? "Rétablir le toit" : "Retirer le toit"}
          title={roofRemoved ? "Rétablir le toit et les panneaux" : "Retirer le toit pour voir l’intérieur"}
        >
          <Layers size={14} />
          <span>{roofRemoved ? "Rétablir le toit" : "Retirer le toit"}</span>
        </button>
      )}

      {!presentation && experience === "model" && markersVisible && (
        <div className="esp32-scene-markers" aria-label="Repères des capteurs ESP32 dans la villa">
          {ESP32_SENSORS.map((sensor) => {
            const state = getEsp32SensorState(sensor, measurements, { online: sensorOnline });
            return (
              <button
                type="button"
                key={sensor.id}
                ref={(node) => {
                  if (node) markerRefs.current.set(sensor.id, node);
                  else markerRefs.current.delete(sensor.id);
                }}
                className={`esp32-scene-marker ${selectedSensorId === sensor.id ? "selected" : ""} ${state.active ? "active" : "inactive"}`}
                data-sensor-marker={sensor.id}
                data-sensor={sensor.id}
                data-room={sensor.roomId}
                aria-label={`${sensor.measurementLabel}, ${sensor.roomLabel}, ${state.status}`}
                aria-pressed={selectedSensorId === sensor.id}
                title={`${sensor.meaning} ${sensor.mount}`}
                onClick={() => onSelectSensor?.(sensor.id)}
              >
                <span className="esp32-marker-pin"><SensorIcon sensor={sensor} size={16} /><i aria-hidden="true" /></span>
                <span className="esp32-marker-label">{sensor.label}</span>
              </button>
            );
          })}
        </div>
      )}

      {!presentation && experience === "model" && selectedSensor && selectedSensorState && (
        <aside className="esp32-scene-selection" aria-label={`Capteur sélectionné : ${selectedSensor.measurementLabel}`}>
          <button type="button" className="esp32-scene-selection-close" aria-label="Fermer la fiche du capteur" onClick={() => onSelectSensor?.(null)}><X size={13} /></button>
          <div className="esp32-scene-selection-heading">
            <span className={`esp32-sensor-icon ${selectedSensor.tone}`}><SensorIcon sensor={selectedSensor} size={18} /></span>
            <div><span>{selectedSensor.roomLabel} · {selectedSensor.label}</span><strong>{selectedSensor.measurementLabel}</strong></div>
            <span className={`esp32-selection-status ${selectedSensorState.active ? "active" : "inactive"}`}><i />{selectedSensorState.status}</span>
          </div>
          <p>{selectedSensor.meaning}</p>
          <div className="esp32-scene-selection-reading">
            <strong>{selectedSensorState.value}</strong>
            {onFocusSensor && <button type="button" onClick={() => onFocusSensor(selectedSensor)}>Voir la pièce <span aria-hidden="true">→</span></button>}
          </div>
        </aside>
      )}

      {!presentation && experience === "model" && (
        <div className="scene-overlay-controls" aria-label="Affichage des accessoires 3D">
          <button type="button" role="switch" aria-checked={visibleOverlays.badge} aria-label="Afficher le badge RFID" className={visibleOverlays.badge ? "visible" : ""} onClick={() => setVisibleOverlays((current) => ({ ...current, badge: !current.badge }))}>
            <KeyRound size={13} /><span>Badge RFID</span><b>{visibleOverlays.badge ? "Affiché" : "Masqué"}</b>
          </button>
          <button type="button" role="switch" aria-checked={visibleOverlays.information} aria-label="Afficher la carte d’information" className={visibleOverlays.information ? "visible" : ""} onClick={() => setVisibleOverlays((current) => ({ ...current, information: !current.information }))}>
            <Info size={13} /><span>Carte info</span><b>{visibleOverlays.information ? "Affichée" : "Masquée"}</b>
          </button>
          <button type="button" role="switch" aria-checked={visibleOverlays.hardware} aria-label="Afficher l’ESP32, les capteurs et leurs câbles" className={visibleOverlays.hardware ? "visible" : ""} onClick={() => setVisibleOverlays((current) => ({ ...current, hardware: !current.hardware }))}>
            <Cpu size={13} /><span>Capteurs distribués</span><b>{visibleOverlays.hardware ? "Affiché" : "Masqué"}</b>
          </button>
          <button type="button" role="switch" aria-checked={markersVisible} aria-label={markersVisible ? "Masquer les repères des capteurs" : "Afficher les repères des capteurs"} className={markersVisible ? "visible" : ""} onClick={toggleSensorMarkers}>
            {markersVisible ? <Eye size={13} /> : <EyeOff size={13} />}<span>Repères capteurs</span><b>{markersVisible ? "Affichés" : "Masqués"}</b>
          </button>
        </div>
      )}

      {!presentation && experience === "model" && (
        <div className="scene-camera-bar" aria-label="Points de vue de la maison">
          <button type="button" className={activeCamera === "overview" ? "selected" : ""} onClick={() => moveCamera("overview")} title="Vue d’ensemble"><Maximize2 size={13} /><span>Vue globale</span></button>
          <button type="button" className={activeCamera === "salon" ? "selected" : ""} onClick={() => moveCamera("salon")}>Salon</button>
          <button type="button" className={activeCamera === "cuisine" ? "selected" : ""} onClick={() => moveCamera("cuisine")}>Cuisine</button>
          <button type="button" className={activeCamera === "salleDeBain" ? "selected" : ""} onClick={() => moveCamera("salleDeBain")}>Salle de bain</button>
          <button type="button" className={activeCamera === "entree" ? "selected" : ""} onClick={() => moveCamera("entree")}>Entrée</button>
          <button type="button" className={activeCamera === "piscine" ? "selected" : ""} onClick={() => moveCamera("piscine")}>Piscine</button>
          <button type="button" className={activeCamera === "jardin" ? "selected" : ""} onClick={() => moveCamera("jardin")}>Jardin</button>
          <button type="button" className={activeCamera === "capteurs" ? "selected" : ""} onClick={() => moveCamera("capteurs")} title="Voir les capteurs dans les pièces, leurs fixations et leurs câbles"><Cpu size={13} /><span>Capteurs + câbles</span></button>
          <button type="button" className={activeCamera === "chambre" ? "selected" : ""} onClick={() => moveCamera("chambre")}>Chambre</button>
          <button type="button" className={activeCamera === "bureau" ? "selected" : ""} onClick={() => moveCamera("bureau")}>Bureau</button>
          <button type="button" className={activeCamera === "gite" ? "selected" : ""} onClick={() => moveCamera("gite")}>Gîte</button>
          <button type="button" className={activeCamera === "garage" ? "selected" : ""} onClick={() => moveCamera("garage")}>Garage</button>
        </div>
      )}

      {!presentation && experience === "model" && (
        <div className="scene-quick-controls" aria-label="Commandes rapides">
          <button type="button" className={lightOn ? "active" : ""} disabled={!canControl("light_salon") || Boolean(commandBusy)} onClick={() => onCommand?.("light_salon", lightOn ? "off" : "on")} aria-pressed={lightOn} aria-label={lightOn ? "Éteindre le salon" : "Allumer le salon"}><Lightbulb size={15} /><span>Salon</span><i /></button>
          <button type="button" className={fanOn ? "active" : ""} disabled={!canControl("fan") || Boolean(commandBusy)} onClick={() => onCommand?.("fan", fanOn ? "off" : "on")} aria-pressed={fanOn}><Fan size={15} /><span>Air</span><i /></button>
          <button type="button" className={doorOpen ? "active" : ""} disabled={!canControl("door") || Boolean(commandBusy)} onClick={() => onCommand?.("door", doorOpen ? "closed" : "open")} aria-pressed={doorOpen} aria-label={doorOpen ? "Fermer la porte" : "Ouvrir la porte"}><DoorOpen size={15} /><span>{doorOpen ? "Fermer" : "Ouvrir"}</span><i /></button>
          <button type="button" className={pumpOn ? "active" : ""} disabled={!canControl("pump") || Boolean(commandBusy)} onClick={() => onCommand?.("pump", pumpOn ? "off" : "on")} aria-pressed={pumpOn} aria-label={pumpOn ? "Arrêter l’arrosage" : "Lancer l’arrosage"}><Sprout size={15} /><span>{pumpOn ? "Arrosage ON" : "Arrosage"}</span><i /></button>
        </div>
      )}

      {!loaded && !loadError && (
        <div className="scene-3d-loading" role="status">Construction de la maison en 3D…</div>
      )}
      {loadError && (
        <div className="scene-3d-error" role="alert">
          <strong>Vue 3D indisponible</strong>
          <span>{loadError}</span>
          {onShowPlan && <button type="button" onClick={onShowPlan}>Afficher le plan interactif</button>}
        </div>
      )}

      {experience === "walk" && !isLocked && !touchWalkActive && (
        <div className="walk-start-card">
          <span>VISITE IMMERSIVE</span>
          <strong>Entrez dans votre maison</strong>
          <p>WASD pour marcher · souris pour regarder · Échap pour sortir</p>
          <button type="button" onClick={startWalkthrough}>Commencer la visite <span>→</span></button>
        </div>
      )}

      {experience === "walk" && (
        <div className="walk-instructions" role="status">
          {isLocked
            ? "WASD pour marcher · Échap pour quitter"
            : "Glissez pour regarder · maintenez les flèches pour marcher"}
        </div>
      )}

      {experience === "walk" && (isTouchDevice || touchWalkActive) && (
        <div className="walk-touch-pad" role="group" aria-label="Commandes de déplacement" onContextMenu={(event) => event.preventDefault()}>
          <button
            type="button"
            aria-label="Avancer"
            {...movementButtonProps("forward")}
          >↑</button>
          <div>
            <button
              type="button"
              aria-label="Aller à gauche"
              {...movementButtonProps("left")}
            >←</button>
            <button
              type="button"
              aria-label="Reculer"
              {...movementButtonProps("backward")}
            >↓</button>
            <button
              type="button"
              aria-label="Aller à droite"
              {...movementButtonProps("right")}
            >→</button>
          </div>
        </div>
      )}

      {!presentation && (
        <div className="scene-3d-hint">
          <span className="scene-live-dot" />
          <div>
            <strong>{experience === "walk" ? "Visite immersive" : "Maquette 3D"}</strong>
            <span>{experience === "walk" ? "Explorez les pièces à hauteur d’homme" : "Glissez pour tourner · molette pour zoomer"}</span>
          </div>
        </div>
      )}
    </div>
  );
}
