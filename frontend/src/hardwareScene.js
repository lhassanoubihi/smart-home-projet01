import {
  BoxGeometry,
  CanvasTexture,
  CatmullRomCurve3,
  CylinderGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  SphereGeometry,
  SRGBColorSpace,
  TubeGeometry,
  Vector3,
} from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import {
  DISTRIBUTED_SENSORS,
  FLOOR_HEIGHT,
  SENSOR_CONTROLLER,
  planX,
  planZ,
  sensorFrontVector,
  sensorWorldPosition,
} from "./villaLayout";

// Le boîtier de commande est toujours visible, mais il ne contient plus les
// huit modules. Les capteurs sont des groupes indépendants dans la villa.
export const HARDWARE_PANEL_POSITION = {
  x: planX(SENSOR_CONTROLLER.plan.x),
  y: FLOOR_HEIGHT,
  z: planZ(SENSOR_CONTROLLER.plan.y) + 0.10,
};

function panelBox(parent, {
  x = 0, y = 0, z = 0, width, height, depth, material, radius = 0,
}) {
  const geometry = radius > 0
    ? new RoundedBoxGeometry(width, height, depth, 2, Math.min(radius, height / 3, depth / 3))
    : new BoxGeometry(width, height, depth);
  const mesh = new Mesh(geometry, material);
  mesh.position.set(x, y + height / 2, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function block(parent, x, y, z, width, height, depth, material, radius = 0) {
  return panelBox(parent, {
    x, y: y - height / 2, z, width, height, depth, material, radius,
  });
}

function panelCylinder(parent, material, x, y, z, radius, length, segments = 16) {
  const mesh = new Mesh(new CylinderGeometry(radius, radius, length, segments), material);
  mesh.position.set(x, y, z);
  mesh.rotation.x = Math.PI / 2;
  mesh.castShadow = true;
  parent.add(mesh);
  return mesh;
}

function panelLabel(parent, text, {
  x, y, z, width, height, accent = "#4b9b72", subtitle = "",
}) {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = Math.max(128, Math.min(512, Math.round(canvas.width / (width / height))));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Impossible de créer les étiquettes des capteurs.");
  context.fillStyle = "#f8faf7";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = accent;
  context.fillRect(0, 0, 18, canvas.height);
  context.fillStyle = "#26332d";
  const titleSize = Math.max(24, Math.round(canvas.height * (subtitle ? 0.25 : 0.42)));
  context.font = `700 ${titleSize}px sans-serif`;
  context.fillText(text, 38, subtitle ? canvas.height * 0.43 : canvas.height * 0.64, canvas.width - 58);
  if (subtitle) {
    context.fillStyle = "#66736c";
    context.font = `500 ${Math.max(18, Math.round(canvas.height * 0.16))}px sans-serif`;
    context.fillText(subtitle, 38, canvas.height * 0.76, canvas.width - 58);
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  const mesh = new Mesh(
    new PlaneGeometry(width, height),
    new MeshBasicMaterial({ map: texture, transparent: true }),
  );
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}

function addWire(parent, points, material, name) {
  const uniquePoints = points.filter((point, index) => index === 0
    || point.some((value, axis) => Math.abs(value - points[index - 1][axis]) > 0.0001));
  const curve = new CatmullRomCurve3(
    uniquePoints.map((point) => new Vector3(...point)),
    false,
    "centripetal",
  );
  const mesh = new Mesh(new TubeGeometry(curve, 36, 0.005, 5, false), material);
  mesh.name = name;
  mesh.castShadow = true;
  parent.add(mesh);
  return mesh;
}

function addSensorModule(parent, materials, hardwareMaterials, definition) {
  const { type, label, accent = "#4b9b72" } = definition;
  const module = new Group();
  module.name = `capteur-${definition.id}`;
  module.userData = {
    roomId: definition.roomId,
    mount: definition.mount,
    pins: definition.wires.map((wire) => wire.pin),
  };
  parent.add(module);

  // Patte de fixation, entretoise et vis : chaque module est réellement fixé
  // à son support, pas simplement flottant dans la pièce.
  block(module, 0, 0, -0.075, 0.30, 0.15, 0.07, materials.darkTrim, 0.012);
  [-0.11, 0.11].forEach((x) => [-0.045, 0.045].forEach((y) => {
    panelCylinder(module, materials.metal, x, y, -0.035, 0.018, 0.02, 10);
  }));
  const baseMaterial = type === "mq2" || type === "pm25" || type === "contact"
    ? materials.darkTrim
    : type === "ldr" || type === "sr04" || type === "soil"
      ? hardwareMaterials.sensorBlue
      : hardwareMaterials.sensorWhite;
  block(module, 0, 0, 0, 0.40, 0.22, 0.10, baseMaterial, 0.025);

  if (type === "dht") {
    for (let index = -1; index <= 1; index += 1) {
      block(module, 0, index * 0.045, 0.061, 0.25, 0.012, 0.008, materials.darkTrim);
    }
    panelCylinder(module, materials.metal, 0, 0.12, 0.02, 0.045, 0.12);
  } else if (type === "ldr") {
    panelCylinder(module, hardwareMaterials.sensorWhite, 0, 0, 0.075, 0.085, 0.025);
    panelCylinder(module, materials.darkTrim, 0, 0, 0.094, 0.035, 0.012);
  } else if (type === "pir") {
    const dome = new Mesh(new SphereGeometry(0.115, 18, 12), hardwareMaterials.sensorWhite);
    dome.scale.set(1, 1, 0.48);
    dome.position.set(0, 0, 0.085);
    dome.castShadow = true;
    module.add(dome);
    panelCylinder(module, materials.darkTrim, 0, -0.065, 0.075, 0.025, 0.018);
  } else if (type === "sr04") {
    [-0.12, 0.12].forEach((offset) => {
      panelCylinder(module, materials.metal, offset, 0, 0.075, 0.072, 0.045);
      panelCylinder(module, materials.darkTrim, offset, 0, 0.102, 0.035, 0.012);
    });
  } else if (type === "mq2") {
    panelCylinder(module, materials.metal, 0, 0, 0.09, 0.105, 0.17);
    panelCylinder(module, materials.darkTrim, 0, 0, 0.185, 0.055, 0.012);
  } else if (type === "soil") {
    [-0.235, 0.235].forEach((offset) => {
      block(module, offset, 0, 0.015, 0.035, 0.20, 0.025, materials.metal, 0.008);
    });
    block(module, 0, 0.055, 0.065, 0.20, 0.035, 0.012, materials.darkTrim);
  } else if (type === "pm25") {
    panelCylinder(module, materials.metal, 0, 0, 0.075, 0.078, 0.035);
    panelCylinder(module, materials.darkTrim, 0, 0, 0.098, 0.025, 0.012);
  } else if (type === "contact") {
    block(module, -0.095, 0, 0.065, 0.15, 0.18, 0.055, materials.ivory, 0.015);
    block(module, 0.095, 0, 0.065, 0.15, 0.18, 0.055, materials.ivory, 0.015);
    block(module, 0, 0, 0.10, 0.035, 0.08, 0.025, hardwareMaterials.wireRed, 0.008);
  }

  panelLabel(module, label, {
    x: 0, y: definition.type === "soil" ? -0.13 : -0.22, z: 0.065,
    width: 0.72, height: 0.16, accent,
    subtitle: `${definition.roomLabel} · ${definition.subtitle}`,
  });
  return module;
}

const ESP_PIN_INDEXES = {
  "3V3": 0, VIN: 1, GND: 2, D4: 3, D34: 4, D35: 5,
  D27: 6, D26: 7, D33: 8, D32: 9, D36: 10, D39: 11,
};

function controllerPinLocal(pin) {
  const index = ESP_PIN_INDEXES[pin];
  if (index === undefined) throw new Error(`Broche ESP32 inconnue : ${pin}`);
  return [-0.45 + index * 0.075, 0.67, 0.19];
}

function controllerPoint(local) {
  return [
    HARDWARE_PANEL_POSITION.x + local[0],
    HARDWARE_PANEL_POSITION.y + local[1],
    HARDWARE_PANEL_POSITION.z + local[2],
  ];
}

function createController(materials, hardwareMaterials) {
  const group = new Group();
  group.name = "esp32-controller";
  group.position.set(
    HARDWARE_PANEL_POSITION.x,
    HARDWARE_PANEL_POSITION.y,
    HARDWARE_PANEL_POSITION.z,
  );
  group.userData.controller = true;

  panelBox(group, {
    x: 0, y: 0, z: 0, width: 1.35, height: 1.65, depth: 0.08,
    material: materials.paleOak, radius: 0.035,
  });
  panelBox(group, {
    x: 0, y: 0.12, z: 0.065, width: 1.15, height: 0.07, depth: 0.08,
    material: materials.metal, radius: 0.015,
  });
  panelLabel(group, SENSOR_CONTROLLER.label, {
    x: 0, y: 1.43, z: 0.065, width: 1.15, height: 0.22,
    accent: "#4b9b72", subtitle: "Boîtier unique · capteurs déportés",
  });

  const board = new Group();
  board.name = "esp32-devkit";
  group.add(board);
  block(board, 0, 1.02, 0.13, 1.0, 0.48, 0.05, hardwareMaterials.pcb, 0.035);
  block(board, -0.28, 1.10, 0.165, 0.30, 0.22, 0.025, hardwareMaterials.pcbDark, 0.02);
  block(board, -0.43, 1.20, 0.17, 0.16, 0.12, 0.08, materials.metal, 0.015);
  block(board, 0.28, 1.12, 0.17, 0.18, 0.14, 0.045, materials.black, 0.025);
  for (let index = 0; index < 12; index += 1) {
    const x = -0.45 + index * 0.075;
    block(board, x, 0.67, 0.17, 0.026, 0.08, 0.026, materials.warmMetal);
  }
  panelLabel(board, "ESP32 DevKit", {
    x: 0, y: 0.79, z: 0.17, width: 0.82, height: 0.16, accent: "#4b9b72",
  });
  panelLabel(group, "MCP23017 · 9 ZONES", {
    x: 0, y: 0.43, z: 0.065, width: 1.05, height: 0.16,
    accent: "#7052a0", subtitle: "I2C · relais des pièces",
  });
  [-0.58, 0.58].forEach((x) => [0.18, 1.52].forEach((y) => {
    panelCylinder(group, materials.metal, x, y, 0.052, 0.028, 0.025, 12);
  }));
  return group;
}

export function createHardwarePanel(materials) {
  const group = new Group();
  group.name = "distributed-sensors-assembly";
  const hardwareMaterials = {
    pcb: new MeshStandardMaterial({ color: "#276b55", roughness: 0.48, metalness: 0.18 }),
    pcbDark: new MeshStandardMaterial({ color: "#173c35", roughness: 0.55 }),
    sensorBlue: new MeshStandardMaterial({ color: "#367ea0", roughness: 0.42 }),
    sensorWhite: new MeshStandardMaterial({ color: "#f1f3eb", roughness: 0.62 }),
    wireRed: new MeshStandardMaterial({ color: "#c94f47", roughness: 0.55 }),
    wireBlack: new MeshStandardMaterial({ color: "#202727", roughness: 0.62 }),
    wireGreen: new MeshStandardMaterial({ color: "#4b9b72", roughness: 0.55 }),
    wireYellow: new MeshStandardMaterial({ color: "#d5aa45", roughness: 0.55 }),
  };

  group.add(createController(materials, hardwareMaterials));
  const sensorsGroup = new Group();
  sensorsGroup.name = "capteurs-disperses";
  group.add(sensorsGroup);
  const cablesGroup = new Group();
  cablesGroup.name = "cables-capteurs-disperses";
  group.add(cablesGroup);
  const wireMaterials = {
    red: hardwareMaterials.wireRed,
    black: hardwareMaterials.wireBlack,
    green: hardwareMaterials.wireGreen,
  };

  let wireCount = 0;
  DISTRIBUTED_SENSORS.forEach((definition) => {
    const position = sensorWorldPosition(definition);
    const module = addSensorModule(sensorsGroup, materials, hardwareMaterials, definition);
    module.position.set(position.x, position.y, position.z);
    module.rotation.y = definition.rotation;
    module.userData.wireCount = definition.wires.length;
    const front = sensorFrontVector(definition);

    definition.wires.forEach((wire, wireIndex) => {
      const offset = (wireIndex - (definition.wires.length - 1) / 2) * 0.018;
      const start = [
        position.x - front.x * 0.11 + offset * 0.25,
        position.y - 0.05 + wireIndex * 0.006,
        position.z - front.z * 0.11 + offset * 0.25,
      ];
      // Le premier point du trajet est le module ; le dernier est le boîtier.
      // On conserve les points de gaine intermédiaires pour suivre les murs.
      const route = definition.route.slice(1, -1).map((point) => [
        planX(point.x) + offset,
        FLOOR_HEIGHT + point.h + wireIndex * 0.006,
        planZ(point.y) + offset * 0.35,
      ]);
      const end = controllerPoint(controllerPinLocal(wire.pin));
      end[0] += offset * 0.25;
      end[1] += wireIndex * 0.006;
      const cable = addWire(
        cablesGroup,
        [start, ...route, end],
        wireMaterials[wire.color],
        `cable-${definition.id}-${wireIndex}-${wire.pin}`,
      );
      cable.userData = { sensorId: definition.id, roomId: definition.roomId, pin: wire.pin };
      route.forEach((point) => {
        block(cablesGroup, point[0], point[1], point[2], 0.055, 0.035, 0.055, materials.darkTrim, 0.008);
      });
      wireCount += 1;
    });
  });

  group.userData.sensorCount = DISTRIBUTED_SENSORS.length;
  group.userData.wireCount = wireCount;
  group.userData.sensorLocations = DISTRIBUTED_SENSORS.map((sensor) => ({
    id: sensor.id,
    roomId: sensor.roomId,
    mount: sensor.mount,
    position: sensorWorldPosition(sensor),
    wires: sensor.wires.length,
  }));
  return group;
}
