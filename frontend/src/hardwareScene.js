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
import { FLOOR_HEIGHT, planX, planZ } from "./villaLayout";

// Le panneau est monté sur le mur arrière du salon, dans la zone pleine entre
// la fenêtre et la cloison de cuisine. Les coordonnées sont locales au panneau :
// x horizontal, y vertical, z vers l'intérieur de la pièce.
export const HARDWARE_PANEL_POSITION = {
  // Centre de la zone pleine entre la fenêtre centrée au plan 291 (largeur
  // 1,55 m) et la cloison au plan 509 (épaisseur 0,12 m) : 2,87 m disponibles.
  x: -1.028,
  y: FLOOR_HEIGHT,
  // Face intérieure du mur : planZ(68) + 0,07 ; demi-épaisseur du support : 0,04.
  z: planZ(68) + 0.11,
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
  // Les modules sont fixés verticalement : les cylindres pointent vers +z.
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
  if (!context) throw new Error("Impossible de créer les étiquettes du panneau ESP32.");
  context.fillStyle = "#f8faf7";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = accent;
  context.fillRect(0, 0, 18, canvas.height);
  context.fillStyle = "#26332d";
  const titleSize = Math.max(24, Math.round(canvas.height * (subtitle ? 0.25 : 0.42)));
  context.font = `700 ${titleSize}px sans-serif`;
  context.fillText(text, 38, subtitle ? canvas.height * 0.43 : canvas.height * 0.64);
  if (subtitle) {
    context.fillStyle = "#66736c";
    context.font = `500 ${Math.max(18, Math.round(canvas.height * 0.16))}px sans-serif`;
    context.fillText(subtitle, 38, canvas.height * 0.76);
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
  const curve = new CatmullRomCurve3(
    points.map((point) => new Vector3(...point)),
    false,
    "centripetal",
  );
  const mesh = new Mesh(new TubeGeometry(curve, 20, 0.009, 6, false), material);
  mesh.name = name;
  mesh.castShadow = true;
  parent.add(mesh);
  return mesh;
}

function addSensorModule(parent, materials, hardwareMaterials, definition) {
  const { type, label, x, y, accent } = definition;
  const module = new Group();
  module.name = `capteur-${type}`;
  module.position.set(x, y, 0.14);
  parent.add(module);

  // Petite entretoise et patte de fixation derrière chaque module.
  block(module, 0, 0, -0.075, 0.30, 0.15, 0.07, materials.darkTrim, 0.012);
  const baseMaterial = type === "mq2" || type === "pm25" || type === "contact"
    ? materials.darkTrim
    : type === "ldr" || type === "sr04" || type === "soil"
      ? hardwareMaterials.sensorBlue
      : hardwareMaterials.sensorWhite;
  block(module, 0, 0, 0, 0.40, 0.22, 0.10, baseMaterial, 0.025);

  if (type === "dht") {
    // DHT22 : corps blanc et grille de ventilation.
    for (let index = -1; index <= 1; index += 1) {
      block(module, 0, index * 0.045, 0.061, 0.25, 0.012, 0.008, materials.darkTrim);
    }
    panelCylinder(module, materials.metal, 0, 0.12, 0.02, 0.045, 0.12);
  } else if (type === "ldr") {
    // LDR : disque photosensible et son centre sombre.
    panelCylinder(module, hardwareMaterials.sensorWhite, 0, 0, 0.075, 0.085, 0.025);
    panelCylinder(module, materials.darkTrim, 0, 0, 0.094, 0.035, 0.012);
  } else if (type === "pir") {
    // PIR : dôme blanc orienté vers la pièce.
    const dome = new Mesh(new SphereGeometry(0.115, 18, 12), hardwareMaterials.sensorWhite);
    dome.scale.set(1, 1, 0.48);
    dome.position.set(0, 0, 0.085);
    dome.castShadow = true;
    module.add(dome);
    panelCylinder(module, materials.darkTrim, 0, -0.065, 0.075, 0.025, 0.018);
  } else if (type === "sr04") {
    // HC-SR04 : carte bleue et deux transducteurs métal.
    [-0.12, 0.12].forEach((offset) => {
      panelCylinder(module, materials.metal, offset, 0, 0.075, 0.072, 0.045);
      panelCylinder(module, materials.darkTrim, offset, 0, 0.102, 0.035, 0.012);
    });
  } else if (type === "mq2") {
    // MQ-2 : corps cylindrique métallisé et base noire.
    panelCylinder(module, materials.metal, 0, 0, 0.09, 0.105, 0.17);
    panelCylinder(module, materials.darkTrim, 0, 0, 0.185, 0.055, 0.012);
  } else if (type === "soil") {
    // Sonde capacitive : deux pointes métalliques latérales.
    [-0.235, 0.235].forEach((offset) => {
      block(module, offset, 0, 0.015, 0.035, 0.20, 0.025, materials.metal, 0.008);
    });
    block(module, 0, 0.055, 0.065, 0.20, 0.035, 0.012, materials.darkTrim);
  } else if (type === "pm25") {
    // Proxy PM2.5 : petit module avec ventilateur visible.
    panelCylinder(module, materials.metal, 0, 0, 0.075, 0.078, 0.035);
    panelCylinder(module, materials.darkTrim, 0, 0, 0.098, 0.025, 0.012);
  } else if (type === "contact") {
    // Contact magnétique : deux parties séparées par un petit aimant.
    block(module, -0.095, 0, 0.065, 0.15, 0.18, 0.055, materials.ivory, 0.015);
    block(module, 0.095, 0, 0.065, 0.15, 0.18, 0.055, materials.ivory, 0.015);
    block(module, 0, 0, 0.10, 0.035, 0.08, 0.025, hardwareMaterials.wireRed, 0.008);
  }

  panelLabel(module, label, {
    x: 0, y: -0.22, z: 0.065, width: 0.62, height: 0.14, accent,
    subtitle: definition.subtitle,
  });
  return module;
}

export function createHardwarePanel(materials) {
  const group = new Group();
  group.name = "esp32-sensors-assembly";
  group.position.set(
    HARDWARE_PANEL_POSITION.x,
    HARDWARE_PANEL_POSITION.y,
    HARDWARE_PANEL_POSITION.z,
  );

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

  // Support mural, rail de fixation, gaine et vis apparents.
  panelBox(group, {
    x: 0, y: 0.10, z: 0, width: 2.70, height: 2.0, depth: 0.08,
    material: materials.paleOak, radius: 0.035,
  });
  panelBox(group, {
    x: -0.05, y: 0.32, z: 0.065, width: 2.30, height: 0.07, depth: 0.08,
    material: materials.metal, radius: 0.015,
  });
  panelBox(group, {
    x: -0.05, y: 0.16, z: 0.12, width: 2.50, height: 0.12, depth: 0.12,
    material: materials.darkTrim, radius: 0.025,
  });
  panelBox(group, {
    x: 1.22, y: 0.28, z: 0.12, width: 0.12, height: 1.48, depth: 0.12,
    material: materials.darkTrim, radius: 0.025,
  });
  [-1.28, 1.28].forEach((x) => [0.22, 1.91].forEach((y) => {
    panelCylinder(group, materials.metal, x, y, 0.052, 0.035, 0.025, 12);
  }));

  panelLabel(group, "ESP32 · CAPTEURS", {
    x: 0, y: 1.91, z: 0.065, width: 2.30, height: 0.30,
    accent: "#4b9b72", subtitle: "Montage technique · 3V3 / GND / signal",
  });

  // Carte ESP32 DevKit avec USB, antenne, puce et rangée de connecteurs.
  const board = new Group();
  board.name = "esp32-devkit";
  board.position.x = 0.25;
  group.add(board);
  block(board, -1.05, 1.12, 0.13, 1.05, 0.62, 0.05, hardwareMaterials.pcb, 0.035);
  block(board, -1.05, 1.12, 0.165, 0.34, 0.25, 0.025, hardwareMaterials.pcbDark, 0.02);
  block(board, -1.43, 1.28, 0.17, 0.18, 0.12, 0.08, materials.metal, 0.015);
  block(board, -1.43, 1.28, 0.215, 0.12, 0.065, 0.012, materials.darkTrim, 0.008);
  block(board, -0.67, 1.34, 0.17, 0.20, 0.15, 0.045, materials.black, 0.025);
  for (let index = 0; index < 12; index += 1) {
    block(board, -1.46 + index * 0.075, 0.76, 0.17, 0.026, 0.075, 0.026, materials.warmMetal);
  }
  for (let index = 0; index < 5; index += 1) {
    block(board, -1.53, 0.91 + index * 0.09, 0.17, 0.026, 0.045, 0.026, materials.warmMetal);
  }
  panelLabel(board, "ESP32 DevKit", {
    x: -1.05, y: 0.57, z: 0.17, width: 0.88, height: 0.20, accent: "#4b9b72",
  });

  const sensorsGroup = new Group();
  sensorsGroup.name = "capteurs-montes";
  group.add(sensorsGroup);
  // Les connexions et les broches reprennent firmware/diagram.json. Le fil
  // rouge alimente, le noir relie à la masse et le vert porte le signal.
  const definitions = [
    {
      type: "dht", label: "DHT22", x: 0.20, y: 1.55, accent: "#e8a23c",
      subtitle: "D4 · 3V3", wires: [{ pin: "3V3", color: "red" }, { pin: "GND", color: "black" }, { pin: "D4", color: "green" }],
    },
    {
      type: "ldr", label: "LDR", x: 0.88, y: 1.55, accent: "#d5aa45",
      subtitle: "D34 · 3V3", wires: [{ pin: "3V3", color: "red" }, { pin: "GND", color: "black" }, { pin: "D34", color: "green" }],
    },
    {
      type: "pir", label: "PIR", x: 0.20, y: 1.18, accent: "#4b9b72",
      subtitle: "D27 · VIN", wires: [{ pin: "VIN", color: "red" }, { pin: "GND", color: "black" }, { pin: "D27", color: "green" }],
    },
    {
      type: "sr04", label: "HC-SR04", x: 0.88, y: 1.18, accent: "#4b9b72",
      subtitle: "D26 / D33 · VIN", wires: [{ pin: "VIN", color: "red" }, { pin: "GND", color: "black" }, { pin: "D26", color: "green" }, { pin: "D33", color: "green" }],
    },
    {
      type: "mq2", label: "MQ-2", x: 0.20, y: 0.81, accent: "#c77b54",
      subtitle: "D35 · VIN", wires: [{ pin: "VIN", color: "red" }, { pin: "GND", color: "black" }, { pin: "D35", color: "green" }],
    },
    {
      type: "soil", label: "SOL", x: 0.88, y: 0.81, accent: "#4b9b72",
      subtitle: "D36 · 3V3", wires: [{ pin: "3V3", color: "red" }, { pin: "GND", color: "black" }, { pin: "D36", color: "green" }],
    },
    {
      type: "pm25", label: "PM2.5", x: 0.20, y: 0.44, accent: "#7052a0",
      subtitle: "D39 · VIN", wires: [{ pin: "VIN", color: "red" }, { pin: "GND", color: "black" }, { pin: "D39", color: "green" }],
    },
    {
      type: "contact", label: "PORTE", x: 0.88, y: 0.44, accent: "#4b9b72",
      subtitle: "D32 · GND", wires: [{ pin: "D32", color: "green" }, { pin: "GND", color: "black" }],
    },
  ];
  definitions.forEach((definition) => {
    addSensorModule(sensorsGroup, materials, hardwareMaterials, definition);
  });

  // Les douze points de la rangée basse représentent les alimentation, masse
  // et signaux utilisés par les huit capteurs. Plusieurs fils peuvent partager
  // une broche d'alimentation, comme dans le schéma Wokwi.
  const wiresGroup = new Group();
  wiresGroup.name = "cables-capteurs";
  group.add(wiresGroup);
  const wireMaterials = {
    red: hardwareMaterials.wireRed,
    black: hardwareMaterials.wireBlack,
    green: hardwareMaterials.wireGreen,
  };
  const espPinIndexes = {
    "3V3": 0, VIN: 1, GND: 2, D4: 3, D34: 4, D35: 5,
    D27: 6, D26: 7, D33: 8, D32: 9, D36: 10, D39: 11,
  };
  let wireCount = 0;
  definitions.forEach((definition) => {
    definition.wires.forEach((wire, wireIndex) => {
      const pinIndex = espPinIndexes[wire.pin];
      if (pinIndex === undefined) throw new Error(`Broche ESP32 inconnue : ${wire.pin}`);
      const boardX = -1.21 + pinIndex * 0.075;
      const offset = (wireIndex - (definition.wires.length - 1) / 2) * 0.045;
      addWire(wiresGroup, [
        [boardX + offset * 0.2, 0.76 - wireIndex * 0.008, 0.19 + wireIndex * 0.004],
        [boardX + offset * 0.2, 0.55, 0.12],
        [boardX + offset, 0.39 + offset * 0.2, 0.075],
        [definition.x + offset, 0.34 + offset * 0.2, 0.075],
        [definition.x + offset, definition.y - 0.12 + offset * 0.2, 0.105],
        [definition.x + offset, definition.y - 0.045, 0.14],
      ], wireMaterials[wire.color], `cable-${definition.type}-${wireIndex}`);
      wireCount += 1;
    });
    // Attache de gaine sous chaque module.
    block(group, definition.x, 0.27, 0.16, 0.045, 0.065, 0.08, materials.darkTrim, 0.008);
  });

  group.userData.sensorCount = definitions.length;
  group.userData.wireCount = wireCount;
  return group;
}
