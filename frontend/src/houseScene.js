import {
  BoxGeometry,
  CanvasTexture,
  ConeGeometry,
  CylinderGeometry,
  Color,
  DirectionalLight,
  DoubleSide,
  Fog,
  Group,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  PointLight,
  RepeatWrapping,
  Scene,
  SRGBColorSpace,
  SphereGeometry,
} from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

const PLAN_SCALE = 0.017;
const PLAN_CENTER_X = 481.5;
const PLAN_CENTER_Y = 278;
const FLOOR_HEIGHT = 0.16;
const WALL_HEIGHT = 2.65;
export const POOL_POSITION = { x: -3.7, z: 5.8, width: 4.4, depth: 1.8 };

const planX = (value) => (value - PLAN_CENTER_X) * PLAN_SCALE;
const planZ = (value) => (value - PLAN_CENTER_Y) * PLAN_SCALE;

function makeWoodTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Impossible de préparer la texture du parquet.");

  context.fillStyle = "#b8895f";
  context.fillRect(0, 0, 512, 512);
  for (let row = 0; row < 16; row += 1) {
    const y = row * 32;
    const tone = ["#c59a70", "#b98c62", "#c0966d", "#ae8057"][row % 4];
    context.fillStyle = tone;
    context.fillRect(0, y + 1, 512, 30);
    for (let joint = row % 2 ? -64 : 0; joint < 512; joint += 128) {
      context.fillStyle = "rgb(77 53 34 / 20%)";
      context.fillRect(joint, y, 1, 32);
    }
    for (let grain = 0; grain < 7; grain += 1) {
      const start = (row * 73 + grain * 61) % 512;
      context.strokeStyle = "rgb(89 58 34 / 13%)";
      context.lineWidth = 1;
      context.beginPath();
      context.moveTo(start, y + 5 + grain * 3);
      context.bezierCurveTo(start + 24, y + 3 + grain * 3, start + 48, y + 7 + grain * 3, start + 72, y + 5 + grain * 3);
      context.stroke();
    }
  }

  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.anisotropy = 4;
  return texture;
}

function makeTileTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Impossible de préparer la texture du carrelage.");

  context.fillStyle = "#d9dedb";
  context.fillRect(0, 0, 256, 256);
  for (let row = 0; row < 4; row += 1) {
    for (let column = 0; column < 4; column += 1) {
      const inset = 3;
      const shade = (row + column) % 2 ? "#eef0eb" : "#e8ebe7";
      context.fillStyle = shade;
      context.fillRect(column * 64 + inset, row * 64 + inset, 58, 58);
      context.fillStyle = "rgb(255 255 255 / 54%)";
      context.fillRect(column * 64 + inset, row * 64 + inset, 58, 2);
      context.fillRect(column * 64 + inset, row * 64 + inset, 2, 58);
    }
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.anisotropy = 4;
  return texture;
}

function makeGrassTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Impossible de préparer la texture du jardin.");
  context.fillStyle = "#73846c";
  context.fillRect(0, 0, 256, 256);
  for (let index = 0; index < 1400; index += 1) {
    const x = (index * 47) % 256;
    const y = (index * 83) % 256;
    const light = index % 3 === 0;
    context.fillStyle = light ? "rgb(164 177 132 / 18%)" : "rgb(38 70 48 / 14%)";
    context.fillRect(x, y, 1.5, 3 + (index % 4));
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.anisotropy = 4;
  return texture;
}

function makeWaterTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Impossible de préparer la texture de la piscine.");
  const gradient = context.createLinearGradient(0, 0, 256, 256);
  gradient.addColorStop(0, "#77c6d2");
  gradient.addColorStop(0.5, "#3d9fb5");
  gradient.addColorStop(1, "#79c9d2");
  context.fillStyle = gradient;
  context.fillRect(0, 0, 256, 256);
  for (let index = 0; index < 28; index += 1) {
    const y = index * 10 + 4;
    context.strokeStyle = index % 2 ? "rgb(230 255 255 / 24%)" : "rgb(19 99 125 / 18%)";
    context.lineWidth = 1.2;
    context.beginPath();
    context.moveTo(0, y);
    context.bezierCurveTo(55, y - 5, 105, y + 5, 160, y);
    context.bezierCurveTo(205, y - 4, 230, y + 3, 256, y);
    context.stroke();
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.repeat.set(2, 1);
  texture.anisotropy = 4;
  return texture;
}

function createMaterials() {
  const woodTexture = makeWoodTexture();
  const tileTexture = makeTileTexture();

  return {
    slab: new MeshStandardMaterial({ color: "#aaa69d", roughness: 0.92 }),
    grass: new MeshStandardMaterial({ map: makeGrassTexture(), color: "#b2bda4", roughness: 1 }),
    poolWater: new MeshStandardMaterial({ map: makeWaterTexture(), color: "#a5e1e5", roughness: 0.18, metalness: 0.12, transparent: true, opacity: 0.9 }),
    poolTile: new MeshStandardMaterial({ color: "#c5e1df", roughness: 0.48 }),
    deck: new MeshStandardMaterial({ color: "#c5ae91", roughness: 0.88 }),
    ceiling: new MeshStandardMaterial({ color: "#f3f0e8", roughness: 0.94, side: DoubleSide }),
    curtain: new MeshStandardMaterial({ color: "#d8d2c5", roughness: 0.96 }),
    screen: new MeshStandardMaterial({ color: "#26332f", emissive: "#14231e", emissiveIntensity: 0.35, roughness: 0.28 }),
    woodFloor: new MeshStandardMaterial({ map: woodTexture, roughness: 0.76 }),
    tileFloor: new MeshStandardMaterial({ map: tileTexture, roughness: 0.62 }),
    entryFloor: new MeshStandardMaterial({ color: "#b79b7c", roughness: 0.82 }),
    wall: new MeshStandardMaterial({ color: "#f0eee7", roughness: 0.9 }),
    outerWall: new MeshStandardMaterial({ color: "#e9e3d8", roughness: 0.88 }),
    roof: new MeshStandardMaterial({ color: "#53615e", roughness: 0.72, metalness: 0.08 }),
    trim: new MeshStandardMaterial({ color: "#fffaf0", roughness: 0.76 }),
    darkTrim: new MeshStandardMaterial({ color: "#263b3a", roughness: 0.45, metalness: 0.22 }),
    solarPanel: new MeshStandardMaterial({ color: "#173b52", roughness: 0.24, metalness: 0.48 }),
    solarFrame: new MeshStandardMaterial({ color: "#a9b8b5", roughness: 0.32, metalness: 0.68 }),
    solarGrid: new MeshStandardMaterial({ color: "#6e9aad", roughness: 0.3, metalness: 0.35 }),
    glass: new MeshStandardMaterial({
      color: "#b5d5df",
      roughness: 0.14,
      metalness: 0.04,
      transparent: true,
      opacity: 0.34,
      side: DoubleSide,
    }),
    oak: new MeshStandardMaterial({ color: "#b8895d", roughness: 0.56 }),
    paleOak: new MeshStandardMaterial({ color: "#d0b38c", roughness: 0.64 }),
    walnut: new MeshStandardMaterial({ color: "#76553d", roughness: 0.58 }),
    ivory: new MeshStandardMaterial({ color: "#f1eee7", roughness: 0.7 }),
    fabric: new MeshStandardMaterial({ color: "#b4b2a7", roughness: 0.94 }),
    cushion: new MeshStandardMaterial({ color: "#ded7ca", roughness: 0.96 }),
    rug: new MeshStandardMaterial({ color: "#b8c2bc", roughness: 1 }),
    counter: new MeshStandardMaterial({ color: "#d9d8d1", roughness: 0.4 }),
    stone: new MeshStandardMaterial({ color: "#bfc2bd", roughness: 0.42 }),
    ceramic: new MeshStandardMaterial({ color: "#f5f7f4", roughness: 0.22 }),
    metal: new MeshStandardMaterial({ color: "#899492", roughness: 0.3, metalness: 0.72 }),
    green: new MeshStandardMaterial({ color: "#667e62", roughness: 0.84 }),
    darkGreen: new MeshStandardMaterial({ color: "#405d4c", roughness: 0.88 }),
    pink: new MeshStandardMaterial({ color: "#d998a5", roughness: 0.8 }),
    lamp: new MeshStandardMaterial({
      color: "#ffe2a3",
      emissive: "#ffbd55",
      emissiveIntensity: 0.9,
      roughness: 0.35,
    }),
    warmMetal: new MeshStandardMaterial({ color: "#b99560", roughness: 0.32, metalness: 0.66 }),
    black: new MeshStandardMaterial({ color: "#303537", roughness: 0.38, metalness: 0.28 }),
  };
}

function addBox(scene, colliders, options) {
  const {
    x,
    y = FLOOR_HEIGHT,
    z,
    width,
    height,
    depth,
    material,
    radius = 0,
    rotationY = 0,
    collides = false,
    castShadow = true,
    receiveShadow = true,
  } = options;
  const geometry = radius > 0
    ? new RoundedBoxGeometry(width, height, depth, 3, Math.min(radius, height / 3, depth / 3))
    : new BoxGeometry(width, height, depth);
  const mesh = new Mesh(geometry, material);
  mesh.position.set(x, y + height / 2, z);
  mesh.rotation.y = rotationY;
  mesh.castShadow = castShadow;
  mesh.receiveShadow = receiveShadow;
  scene.add(mesh);

  if (collides) {
    const halfWidth = width / 2;
    const halfDepth = depth / 2;
    colliders.push({
      minX: x - halfWidth,
      maxX: x + halfWidth,
      minZ: z - halfDepth,
      maxZ: z + halfDepth,
    });
  }
  return mesh;
}

function addFloor(scene, x, z, width, depth, material, repeatScale = 1.7) {
  const geometry = new PlaneGeometry(width, depth);
  const mesh = new Mesh(geometry, material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(x, FLOOR_HEIGHT + 0.004, z);
  mesh.receiveShadow = true;
  if (material.map) {
    material.map.repeat.set(width / repeatScale, depth / repeatScale);
  }
  scene.add(mesh);
  return mesh;
}

function addWall(scene, colliders, materials, options) {
  const {
    axis,
    fixed,
    start,
    end,
    height = WALL_HEIGHT,
    thickness = 0.14,
    material,
    openings = [],
  } = options;
  const direction = axis === "x" ? "x" : "z";

  const addSegment = (segmentStart, segmentEnd, bottom, top, blocksWalkway = true) => {
    const length = segmentEnd - segmentStart;
    const segmentHeight = top - bottom;
    if (length <= 0.02 || segmentHeight <= 0.02) return;

    addBox(scene, colliders, {
      x: direction === "x" ? (segmentStart + segmentEnd) / 2 : fixed,
      y: FLOOR_HEIGHT + bottom,
      z: direction === "z" ? (segmentStart + segmentEnd) / 2 : fixed,
      width: direction === "x" ? length : thickness,
      height: segmentHeight,
      depth: direction === "z" ? length : thickness,
      material,
      collides: blocksWalkway && bottom < 1.7,
    });
  };

  const orderedOpenings = [...openings].sort((a, b) => a.center - b.center);
  let cursor = start;
  orderedOpenings.forEach((opening) => {
    const openingStart = Math.max(start, opening.center - opening.width / 2);
    const openingEnd = Math.min(end, opening.center + opening.width / 2);
    if (openingStart > cursor) addSegment(cursor, openingStart, 0, height);

    const sill = opening.sill ?? 0;
    const top = opening.top ?? (opening.kind === "window" ? 2.15 : 2.08);
    if (sill > 0) addSegment(openingStart, openingEnd, 0, sill);
    if (top < height) addSegment(openingStart, openingEnd, top, height);

    const frameMaterial = materials.trim;
    const frame = 0.045;
    const framePosition = (along, y, width, frameHeight, frameDepth = thickness * 0.5) => {
      addBox(scene, colliders, {
        x: direction === "x" ? along : fixed,
        y: FLOOR_HEIGHT + y,
        z: direction === "z" ? along : fixed,
        width: direction === "x" ? width : frameDepth,
        height: frameHeight,
        depth: direction === "z" ? width : frameDepth,
        material: frameMaterial,
        collides: false,
      });
    };

    if (opening.kind === "window") {
      const glass = new Mesh(
        new BoxGeometry(
          direction === "x" ? openingEnd - openingStart - 0.09 : thickness * 0.24,
          top - sill - 0.08,
          direction === "z" ? openingEnd - openingStart - 0.09 : thickness * 0.24,
        ),
        materials.glass,
      );
      glass.position.set(
        direction === "x" ? (openingStart + openingEnd) / 2 : fixed,
        FLOOR_HEIGHT + (top + sill) / 2,
        direction === "z" ? (openingStart + openingEnd) / 2 : fixed,
      );
      glass.receiveShadow = true;
      scene.add(glass);
      [openingStart + 0.13, openingEnd - 0.13].forEach((along) => {
        addBox(scene, colliders, {
          x: direction === "x" ? along : fixed,
          y: FLOOR_HEIGHT + sill,
          z: direction === "z" ? along : fixed,
          width: direction === "x" ? 0.18 : thickness * 0.72,
          height: top - sill,
          depth: direction === "z" ? 0.18 : thickness * 0.72,
          material: materials.curtain,
          radius: 0.025,
          collides: false,
        });
      });
      framePosition(openingStart + frame / 2, sill, frame, top - sill);
      framePosition(openingEnd - frame / 2, sill, frame, top - sill);
      framePosition((openingStart + openingEnd) / 2, sill, openingEnd - openingStart, frame);
      framePosition((openingStart + openingEnd) / 2, top - frame, openingEnd - openingStart, frame);
      framePosition((openingStart + openingEnd) / 2, sill + (top - sill) / 2, frame, top - sill, thickness * 0.25);
    } else {
      framePosition(openingStart + frame / 2, 0, frame, top);
      framePosition(openingEnd - frame / 2, 0, frame, top);
      framePosition((openingStart + openingEnd) / 2, top - frame, openingEnd - openingStart, frame);
    }
    cursor = Math.max(cursor, openingEnd);
  });
  if (cursor < end) addSegment(cursor, end, 0, height);
}

function addPlant(scene, materials, x, z, scale = 1) {
  const pot = new Mesh(new CylinderGeometry(0.16 * scale, 0.12 * scale, 0.28 * scale, 18), materials.walnut);
  pot.position.set(x, FLOOR_HEIGHT + 0.14 * scale, z);
  pot.castShadow = true;
  scene.add(pot);

  for (let index = 0; index < 5; index += 1) {
    const angle = (index / 5) * Math.PI * 2;
    const leaf = new Mesh(
      new ConeGeometry(0.12 * scale, 0.58 * scale, 9),
      index % 2 ? materials.green : materials.darkGreen,
    );
    leaf.position.set(
      x + Math.cos(angle) * 0.1 * scale,
      FLOOR_HEIGHT + 0.56 * scale,
      z + Math.sin(angle) * 0.1 * scale,
    );
    leaf.rotation.z = Math.cos(angle) * 0.24;
    leaf.rotation.x = Math.sin(angle) * 0.24;
    leaf.castShadow = true;
    scene.add(leaf);
  }
}

function addPendant(scene, materials, lights, x, z, color = 0xffd591) {
  const wire = new Mesh(new CylinderGeometry(0.012, 0.012, 0.3, 8), materials.darkTrim);
  wire.position.set(x, FLOOR_HEIGHT + 2.46, z);
  scene.add(wire);

  const shade = new Mesh(new ConeGeometry(0.19, 0.16, 20, 1, true), materials.warmMetal);
  shade.position.set(x, FLOOR_HEIGHT + 2.28, z);
  shade.rotation.x = Math.PI;
  shade.castShadow = true;
  scene.add(shade);

  const bulb = new Mesh(new SphereGeometry(0.07, 16, 12), materials.lamp);
  bulb.position.set(x, FLOOR_HEIGHT + 2.18, z);
  scene.add(bulb);

  const light = new PointLight(color, 0, 4.4, 2);
  light.position.set(x, FLOOR_HEIGHT + 2.15, z);
  scene.add(light);
  lights.push({ light, bulb });
}

function addFan(scene, materials, x, z) {
  const rotor = new Group();
  rotor.position.set(x, FLOOR_HEIGHT + 2.42, z);
  const hub = new Mesh(new SphereGeometry(0.09, 16, 12), materials.warmMetal);
  hub.castShadow = true;
  rotor.add(hub);
  for (let index = 0; index < 4; index += 1) {
    const angle = (index * Math.PI) / 2;
    const blade = new Mesh(
      new RoundedBoxGeometry(0.16, 0.055, 0.68, 3, 0.025),
      materials.paleOak,
    );
    blade.position.set(-Math.sin(angle) * 0.34, 0, -Math.cos(angle) * 0.34);
    blade.rotation.y = angle;
    blade.castShadow = true;
    rotor.add(blade);
  }
  scene.add(rotor);
  return rotor;
}

function addHouseFurniture(scene, colliders, materials) {
  const sofaCenterX = planX(342);
  const sofaCenterZ = planZ(197);
  const sofaWidth = 2.52;
  const sofaDepth = 1.22;
  addBox(scene, colliders, {
    x: sofaCenterX, z: sofaCenterZ, y: FLOOR_HEIGHT + 0.12,
    width: sofaWidth, height: 0.28, depth: sofaDepth,
    material: materials.fabric, radius: 0.09, collides: true,
  });
  addBox(scene, colliders, {
    x: sofaCenterX, z: sofaCenterZ - 0.43, y: FLOOR_HEIGHT + 0.39,
    width: sofaWidth - 0.16, height: 0.58, depth: 0.3,
    material: materials.fabric, radius: 0.1,
  });
  for (let index = 0; index < 2; index += 1) {
    const cushion = new Mesh(
      new RoundedBoxGeometry(1.05, 0.16, 0.73, 4, 0.07),
      materials.cushion,
    );
    cushion.position.set(sofaCenterX + (index ? 0.55 : -0.55), FLOOR_HEIGHT + 0.39, sofaCenterZ + 0.1);
    cushion.castShadow = true;
    scene.add(cushion);
  }
  [-1, 1].forEach((side) => {
    addBox(scene, colliders, {
      x: sofaCenterX + side * (sofaWidth / 2 - 0.14),
      z: sofaCenterZ + 0.02,
      y: FLOOR_HEIGHT + 0.26,
      width: 0.26,
      height: 0.48,
      depth: sofaDepth,
      material: materials.fabric,
      radius: 0.08,
    });
  });
  addBox(scene, colliders, {
    x: sofaCenterX - 0.52, z: sofaCenterZ - 0.16, y: FLOOR_HEIGHT + 0.55,
    width: 0.42, height: 0.33, depth: 0.12,
    material: materials.rug, radius: 0.07,
  });
  addBox(scene, colliders, {
    x: sofaCenterX + 0.48, z: sofaCenterZ - 0.16, y: FLOOR_HEIGHT + 0.55,
    width: 0.42, height: 0.33, depth: 0.12,
    material: materials.paleOak, radius: 0.07,
  });

  const rug = new Mesh(new PlaneGeometry(3.0, 2.22), materials.rug);
  rug.rotation.x = -Math.PI / 2;
  rug.position.set(planX(344), FLOOR_HEIGHT + 0.014, planZ(341));
  rug.receiveShadow = true;
  scene.add(rug);
  addBox(scene, colliders, {
    x: planX(341), z: planZ(336), y: FLOOR_HEIGHT + 0.31,
    width: 1.6, height: 0.12, depth: 1.02,
    material: materials.oak, radius: 0.06, collides: true,
  });
  [0, 1].forEach((side) => {
    [-1, 1].forEach((front) => {
      addBox(scene, colliders, {
        x: planX(341) + (side ? 0.62 : -0.62),
        z: planZ(336) + front * 0.36,
        y: FLOOR_HEIGHT + 0.06,
        width: 0.07, height: 0.36, depth: 0.07,
        material: materials.walnut,
      });
    });
  });

  addBox(scene, colliders, {
    x: planX(157), z: planZ(333), y: FLOOR_HEIGHT + 0.1,
    width: 0.48, height: 0.42, depth: 1.8,
    material: materials.walnut, radius: 0.035, collides: true,
  });
  addBox(scene, colliders, {
    x: planX(157) + 0.28, z: planZ(333), y: FLOOR_HEIGHT + 0.58,
    width: 0.07, height: 0.72, depth: 1.14,
    material: materials.screen, radius: 0.035,
  });
  addBox(scene, colliders, {
    x: planX(322), z: planZ(330), y: FLOOR_HEIGHT + 0.44,
    width: 0.42, height: 0.035, depth: 0.3,
    material: materials.rug, radius: 0.012, collides: false,
  });
  const vase = new Mesh(new CylinderGeometry(0.075, 0.11, 0.22, 16), materials.ceramic);
  vase.position.set(planX(365), FLOOR_HEIGHT + 0.55, planZ(330));
  vase.castShadow = true;
  scene.add(vase);
  const vaseStem = new Mesh(new ConeGeometry(0.12, 0.28, 8), materials.green);
  vaseStem.position.set(planX(365), FLOOR_HEIGHT + 0.78, planZ(330));
  vaseStem.castShadow = true;
  scene.add(vaseStem);
  addPlant(scene, materials, planX(460), planZ(445), 0.84);

  const counterX = planX(671);
  const counterZ = planZ(131);
  addBox(scene, colliders, {
    x: counterX, z: counterZ, y: FLOOR_HEIGHT,
    width: 4.72, height: 0.81, depth: 0.74,
    material: materials.ivory, collides: true,
  });
  addBox(scene, colliders, {
    x: counterX, z: counterZ - 0.02, y: FLOOR_HEIGHT + 0.81,
    width: 4.82, height: 0.09, depth: 0.82,
    material: materials.stone, radius: 0.035,
  });
  for (let index = 0; index < 5; index += 1) {
    const doorX = counterX - 1.84 + index * 0.92;
    addBox(scene, colliders, {
      x: doorX, z: counterZ + 0.38, y: FLOOR_HEIGHT + 0.1,
      width: 0.82, height: 0.62, depth: 0.035,
      material: index % 2 ? materials.trim : materials.ivory,
    });
    addBox(scene, colliders, {
      x: doorX + 0.28, z: counterZ + 0.34, y: FLOOR_HEIGHT + 0.57,
      width: 0.12, height: 0.025, depth: 0.025,
      material: materials.warmMetal,
    });
  }
  addBox(scene, colliders, {
    x: planX(572), z: planZ(130), y: FLOOR_HEIGHT + 0.91,
    width: 0.68, height: 0.1, depth: 0.38,
    material: materials.darkTrim, radius: 0.05,
  });
  addBox(scene, colliders, {
    x: planX(572), z: planZ(130), y: FLOOR_HEIGHT + 0.94,
    width: 0.54, height: 0.07, depth: 0.27,
    material: materials.ceramic, radius: 0.06,
  });
  addBox(scene, colliders, {
    x: planX(782), z: planZ(132), y: FLOOR_HEIGHT + 0.93,
    width: 0.65, height: 0.045, depth: 0.48,
    material: materials.black, radius: 0.035,
  });
  [0, 1, 2, 3].forEach((index) => {
    const burner = new Mesh(new CylinderGeometry(0.085, 0.085, 0.018, 20), materials.darkTrim);
    burner.position.set(
      planX(768 + (index % 2) * 24),
      FLOOR_HEIGHT + 0.97,
      planZ(124 + Math.floor(index / 2) * 18),
    );
    scene.add(burner);
  });

  const tableX = planX(655);
  const tableZ = planZ(212);
  addBox(scene, colliders, {
    x: tableX, z: tableZ, y: FLOOR_HEIGHT + 0.72,
    width: 1.9, height: 0.12, depth: 0.96,
    material: materials.paleOak, radius: 0.07, collides: true,
  });
  [-1, 1].forEach((sideX) => [-1, 1].forEach((sideZ) => {
    addBox(scene, colliders, {
      x: tableX + sideX * 0.74,
      z: tableZ + sideZ * 0.32,
      y: FLOOR_HEIGHT + 0.06,
      width: 0.075, height: 0.66, depth: 0.075,
      material: materials.walnut,
    });
  }));
  [-1, 1].forEach((sideX) => [-1, 1].forEach((sideZ) => {
    const chairX = tableX + sideX * 0.68;
    const chairZ = tableZ + sideZ * 0.83;
    addBox(scene, colliders, {
      x: chairX, z: chairZ, y: FLOOR_HEIGHT + 0.45,
      width: 0.62, height: 0.12, depth: 0.58,
      material: materials.fabric, radius: 0.05, collides: true,
    });
    addBox(scene, colliders, {
      x: chairX, z: chairZ + sideZ * 0.24, y: FLOOR_HEIGHT + 0.65,
      width: 0.62, height: 0.48, depth: 0.1,
      material: materials.paleOak, radius: 0.04,
    });
  }));
  addPlant(scene, materials, planX(795), planZ(231), 0.64);

  addBox(scene, colliders, {
    x: planX(584), z: planZ(365), y: FLOOR_HEIGHT + 0.25,
    width: 1.92, height: 0.5, depth: 0.48,
    material: materials.walnut, radius: 0.04, collides: true,
  });
  addBox(scene, colliders, {
    x: planX(584), z: planZ(351), y: FLOOR_HEIGHT + 0.52,
    width: 2.02, height: 0.08, depth: 0.55,
    material: materials.paleOak, radius: 0.04,
  });
  const entryMat = new Mesh(new PlaneGeometry(1.48, 0.52), materials.rug);
  entryMat.rotation.x = -Math.PI / 2;
  entryMat.position.set(planX(577), FLOOR_HEIGHT + 0.015, planZ(442));
  entryMat.receiveShadow = true;
  scene.add(entryMat);

  const tubX = planX(751);
  const tubZ = planZ(354);
  addBox(scene, colliders, {
    x: tubX, z: tubZ, y: FLOOR_HEIGHT + 0.23,
    width: 2.23, height: 0.46, depth: 0.9,
    material: materials.ceramic, radius: 0.19, collides: true,
  });
  addBox(scene, colliders, {
    x: tubX, z: tubZ, y: FLOOR_HEIGHT + 0.38,
    width: 1.94, height: 0.045, depth: 0.62,
    material: materials.glass, radius: 0.14,
  });
  addBox(scene, colliders, {
    x: planX(713), z: planZ(429), y: FLOOR_HEIGHT + 0.4,
    width: 1.1, height: 0.8, depth: 0.72,
    material: materials.paleOak, radius: 0.05, collides: true,
  });
  addBox(scene, colliders, {
    x: planX(713), z: planZ(429), y: FLOOR_HEIGHT + 0.81,
    width: 1.16, height: 0.075, depth: 0.78,
    material: materials.stone, radius: 0.04,
  });
  const bathBasin = new Mesh(new SphereGeometry(0.25, 24, 16), materials.ceramic);
  bathBasin.scale.set(1.25, 0.3, 0.72);
  bathBasin.position.set(planX(713), FLOOR_HEIGHT + 0.87, planZ(429));
  bathBasin.castShadow = true;
  scene.add(bathBasin);
  addBox(scene, colliders, {
    x: planX(786), z: planZ(421), y: FLOOR_HEIGHT + 0.2,
    width: 0.48, height: 0.4, depth: 0.63,
    material: materials.ceramic, radius: 0.19, collides: true,
  });
  addBox(scene, colliders, {
    x: planX(786), z: planZ(397), y: FLOOR_HEIGHT + 0.2,
    width: 0.47, height: 0.38, depth: 0.34,
    material: materials.ceramic, radius: 0.04,
  });

  addPlant(scene, materials, planX(809), planZ(465), 0.78);
}

function addFrontDoor(scene, materials) {
  const doorWidth = (609 - 541) * PLAN_SCALE;
  const door = new Group();
  door.position.set(planX(541), FLOOR_HEIGHT, planZ(488) - 0.04);
  const panel = new Mesh(
    new RoundedBoxGeometry(doorWidth, 2.12, 0.075, 3, 0.035),
    materials.oak,
  );
  panel.position.set(doorWidth / 2, 1.06, 0);
  panel.castShadow = true;
  door.add(panel);

  const inset = new Mesh(
    new RoundedBoxGeometry(doorWidth * 0.64, 1.35, 0.018, 3, 0.03),
    materials.paleOak,
  );
  inset.position.set(doorWidth / 2, 1.06, 0.047);
  door.add(inset);

  const knob = new Mesh(new SphereGeometry(0.055, 16, 12), materials.warmMetal);
  knob.position.set(doorWidth * 0.83, 1.02, 0.09);
  door.add(knob);
  scene.add(door);
  return door;
}

function addAlarm(scene, materials) {
  const speaker = new Mesh(
    new RoundedBoxGeometry(0.34, 0.2, 0.11, 3, 0.035),
    materials.darkTrim,
  );
  speaker.position.set(planX(630), FLOOR_HEIGHT + 2.22, planZ(451));
  speaker.castShadow = true;
  scene.add(speaker);
  const light = new Mesh(new SphereGeometry(0.045, 12, 10), materials.pink);
  light.position.set(planX(630), FLOOR_HEIGHT + 2.22, planZ(451) + 0.06);
  scene.add(light);
  return light;
}

function addSolarArray(roof, materials, centerX, centerZ, baseY) {
  const panels = new Group();
  panels.name = "panneaux-solaires";
  const panelWidth = 2.65;
  const panelDepth = 1.25;
  const columns = [-3.8, 0, 3.8];
  const rows = [-1.35, 1.35];

  rows.forEach((offsetZ) => {
    columns.forEach((offsetX) => {
      const x = centerX + offsetX;
      const z = centerZ + offsetZ;
      addBox(panels, [], {
        x, y: baseY, z,
        width: panelWidth + 0.09, height: 0.045, depth: panelDepth + 0.09,
        material: materials.solarFrame, radius: 0.025,
      });
      addBox(panels, [], {
        x, y: baseY + 0.045, z,
        width: panelWidth, height: 0.045, depth: panelDepth,
        material: materials.solarPanel, radius: 0.018,
      });
      // Cellules photovoltaïques : quelques lignes suffisent à lire l'ensemble
      // sans alourdir le rendu WebGL sur mobile.
      [-0.66, 0, 0.66].forEach((offset) => {
        addBox(panels, [], {
          x: x + offset, y: baseY + 0.094, z,
          width: 0.018, height: 0.008, depth: panelDepth - 0.08,
          material: materials.solarGrid, castShadow: false,
        });
      });
      [-0.3, 0.3].forEach((offset) => {
        addBox(panels, [], {
          x, y: baseY + 0.094, z: z + offset,
          width: panelWidth - 0.08, height: 0.008, depth: 0.018,
          material: materials.solarGrid, castShadow: false,
        });
      });
    });
  });
  roof.add(panels);
  return panels;
}

function addTree(scene, materials, x, z, scale = 1) {
  const trunk = new Mesh(new CylinderGeometry(0.11 * scale, 0.16 * scale, 1.25 * scale, 10), materials.walnut);
  trunk.position.set(x, 0.42 * scale, z);
  trunk.castShadow = true;
  scene.add(trunk);
  const crowns = [
    [0, 1.35, 0, 0.72],
    [-0.32, 1.18, 0.08, 0.52],
    [0.3, 1.22, -0.08, 0.56],
    [0.02, 1.72, 0.03, 0.48],
  ];
  crowns.forEach(([offsetX, y, offsetZ, radius], index) => {
    const crown = new Mesh(new SphereGeometry(radius * scale, 14, 10), index % 2 ? materials.green : materials.darkGreen);
    crown.position.set(x + offsetX * scale, y * scale, z + offsetZ * scale);
    crown.scale.y = 0.88;
    crown.castShadow = true;
    crown.receiveShadow = true;
    scene.add(crown);
  });
}

function addLounger(scene, materials, x, z, rotation = 0) {
  const group = new Group();
  group.position.set(x, -0.04, z);
  group.rotation.y = rotation;
  const frame = new Mesh(new RoundedBoxGeometry(0.62, 0.09, 1.34, 2, 0.04), materials.paleOak);
  frame.position.y = 0.1;
  frame.castShadow = true;
  group.add(frame);
  const pad = new Mesh(new RoundedBoxGeometry(0.54, 0.08, 1.18, 3, 0.035), materials.fabric);
  pad.position.y = 0.17;
  pad.castShadow = true;
  group.add(pad);
  const back = new Mesh(new RoundedBoxGeometry(0.54, 0.08, 0.58, 3, 0.035), materials.cushion);
  back.position.set(0, 0.34, -0.47);
  back.rotation.x = -0.42;
  back.castShadow = true;
  group.add(back);
  scene.add(group);
}

function addPoolAndGarden(scene, materials) {
  const { x, z, width, depth } = POOL_POSITION;
  addBox(scene, [], { x, y: -0.18, z, width: width + 2.4, height: 0.12, depth: depth + 1.5, material: materials.deck, radius: 0.08, castShadow: false });
  addBox(scene, [], { x, y: -0.17, z, width, height: 0.02, depth, material: materials.poolTile, castShadow: false });
  const water = new Mesh(new PlaneGeometry(width, depth), materials.poolWater);
  water.rotation.x = -Math.PI / 2;
  water.position.set(x, -0.025, z);
  water.receiveShadow = true;
  scene.add(water);

  // Margelles en pierre claire, avec une bordure légèrement surélevée.
  [-1, 1].forEach((side) => {
    addBox(scene, [], { x: x + side * (width / 2 + 0.09), y: -0.1, z, width: 0.18, height: 0.14, depth: depth + 0.36, material: materials.stone, radius: 0.025 });
    addBox(scene, [], { x, y: -0.1, z: z + side * (depth / 2 + 0.09), width: width + 0.36, height: 0.14, depth: 0.18, material: materials.stone, radius: 0.025 });
  });
  [0, 1, 2].forEach((step) => {
    addBox(scene, [], { x: x - width / 2 + 0.48, y: -0.145 + step * 0.035, z: z - depth / 2 + 0.3 + step * 0.28, width: 0.72, height: 0.035, depth: 0.32, material: materials.poolTile, radius: 0.02, castShadow: false });
  });

  addLounger(scene, materials, x + width / 2 + 0.72, z - 0.55);
  addLounger(scene, materials, x + width / 2 + 0.72, z + 0.72);
  const table = new Mesh(new CylinderGeometry(0.28, 0.28, 0.06, 20), materials.stone);
  table.position.set(x + width / 2 + 0.72, 0.42, z + 0.08);
  table.castShadow = true;
  scene.add(table);
  const tableLeg = new Mesh(new CylinderGeometry(0.045, 0.06, 0.42, 12), materials.metal);
  tableLeg.position.set(x + width / 2 + 0.72, 0.18, z + 0.08);
  scene.add(tableLeg);

  const umbrellaX = x - width / 2 - 0.65;
  const umbrellaZ = z + depth / 2 + 0.55;
  const pole = new Mesh(new CylinderGeometry(0.025, 0.025, 2.05, 10), materials.metal);
  pole.position.set(umbrellaX, 0.96, umbrellaZ);
  pole.castShadow = true;
  scene.add(pole);
  const canopy = new Mesh(new ConeGeometry(0.95, 0.28, 12), materials.ivory);
  canopy.position.set(umbrellaX, 2.02, umbrellaZ);
  canopy.castShadow = true;
  scene.add(canopy);

  // Une basse clôture et des haies donnent un vrai extérieur au lieu d'un sol infini.
  addBox(scene, [], { x: 0, y: -0.18, z: -4.15, width: 14.2, height: 0.42, depth: 0.18, material: materials.stone, radius: 0.025 });
  [-7.1, 7.1].forEach((fenceX) => addBox(scene, [], { x: fenceX, y: -0.18, z: -0.15, width: 0.18, height: 0.42, depth: 7.85, material: materials.stone, radius: 0.025 }));
  [-5.8, -4.35, -2.9, 2.8, 4.25, 5.7].forEach((hedgeX, index) => {
    const hedge = new Mesh(new SphereGeometry(0.48 + (index % 2) * 0.08, 12, 8), index % 2 ? materials.green : materials.darkGreen);
    hedge.position.set(hedgeX, 0.12, 8.15);
    hedge.scale.set(1.25, 0.7, 0.72);
    hedge.castShadow = true;
    scene.add(hedge);
  });
  [-5.7, -4.9, 4.9, 5.7].forEach((flowerX, index) => {
    const flower = new Mesh(new SphereGeometry(0.09, 10, 8), index % 2 ? materials.pink : materials.ivory);
    flower.position.set(flowerX, 0.02, 7.82);
    scene.add(flower);
  });
  [1.4, 3.1, 4.8].forEach((offset, index) => {
    [-0.82, 0.82].forEach((side) => {
      const lightX = planX(575) + side;
      const lightZ = planZ(488) + offset;
      const post = new Mesh(new CylinderGeometry(0.035, 0.045, 0.38, 10), materials.darkTrim);
      post.position.set(lightX, 0.02, lightZ);
      scene.add(post);
      const globe = new Mesh(new SphereGeometry(0.075, 12, 8), materials.lamp);
      globe.position.set(lightX, 0.25, lightZ);
      scene.add(globe);
      if (index === 2) globe.scale.setScalar(0.85);
    });
  });
}

function addLandscape(scene, materials) {
  addPoolAndGarden(scene, materials);
  const pathX = planX(575);
  for (let index = 0; index < 7; index += 1) {
    const stone = new Mesh(new RoundedBoxGeometry(1.12, 0.055, 0.48, 2, 0.06), materials.stone);
    stone.position.set(pathX + Math.sin(index * 1.7) * 0.08, -0.135, planZ(488) + 0.48 + index * 0.62);
    stone.rotation.y = Math.sin(index) * 0.05;
    stone.receiveShadow = true;
    scene.add(stone);
  }
  addTree(scene, materials, -6.85, 5.0, 0.92);
  addTree(scene, materials, 6.9, 5.15, 1.05);
  addTree(scene, materials, -6.7, -4.9, 0.82);
  addTree(scene, materials, 6.5, -5.1, 0.76);
  [-4.7, -3.25, 3.55, 5.05].forEach((x, index) => {
    const shrub = new Mesh(new SphereGeometry(0.34 + (index % 2) * 0.08, 12, 8), index % 2 ? materials.green : materials.darkGreen);
    shrub.position.set(x, 0.12, planZ(488) + 0.32);
    shrub.scale.set(1.25, 0.72, 0.9);
    shrub.castShadow = true;
    scene.add(shrub);
  });
}

export function createHouseScene() {
  const scene = new Scene();
  const materials = createMaterials();
  const colliders = [];
  const lights = [];

  const hemisphere = new HemisphereLight(0xfff6e9, 0x829084, 1.55);
  scene.add(hemisphere);
  const sun = new DirectionalLight(0xfff0d7, 2.4);
  sun.position.set(-5.5, 10, 7);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1536, 1536);
  sun.shadow.camera.left = -11;
  sun.shadow.camera.right = 11;
  sun.shadow.camera.top = 10;
  sun.shadow.camera.bottom = -10;
  sun.shadow.bias = -0.00015;
  sun.shadow.radius = 4;
  scene.add(sun);
  const fill = new DirectionalLight(0xdce9f0, 1.15);
  fill.position.set(7, 5, -6);
  scene.add(fill);

  const environment = {
    sun,
    hemisphere,
    fill,
    dayBackground: new Color("#dce7e1"),
    nightBackground: new Color("#14232d"),
  };
  scene.background = environment.dayBackground.clone();
  scene.fog = new Fog(environment.dayBackground, 18, 48);

  materials.grass.map.repeat.set(18, 18);
  const ground = new Mesh(new PlaneGeometry(80, 80), materials.grass);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.18;
  ground.receiveShadow = true;
  scene.add(ground);
  addLandscape(scene, materials);

  const houseCenterX = planX((125 + 838) / 2);
  const houseCenterZ = planZ((68 + 488) / 2);
  addBox(scene, colliders, {
    x: houseCenterX,
    y: -0.16,
    z: houseCenterZ,
    width: (838 - 125) * PLAN_SCALE + 0.3,
    height: 0.32,
    depth: (488 - 68) * PLAN_SCALE + 0.3,
    material: materials.slab,
  });

  addFloor(scene, planX(315), planZ(278), 380 * PLAN_SCALE, 420 * PLAN_SCALE, materials.woodFloor);
  addFloor(scene, planX(675), planZ(172), 325 * PLAN_SCALE, 208 * PLAN_SCALE, materials.tileFloor);
  addFloor(scene, planX(585.5), planZ(386), 145 * PLAN_SCALE, 204 * PLAN_SCALE, materials.entryFloor);
  addFloor(scene, planX(752), planZ(386), 172 * PLAN_SCALE, 204 * PLAN_SCALE, materials.tileFloor, 1.2);

  const cutawayFront = new Group();
  const walkthroughFront = new Group();
  scene.add(cutawayFront, walkthroughFront);
  walkthroughFront.visible = false;

  addWall(scene, colliders, materials, {
    axis: "x", fixed: planZ(68), start: planX(125), end: planX(838),
    material: materials.outerWall,
    openings: [
      { center: planX(291), width: 1.55, kind: "window", sill: 0.82 },
      { center: planX(680), width: 1.12, kind: "window", sill: 0.9 },
    ],
  });
  addWall(cutawayFront, [], materials, {
    axis: "x", fixed: planZ(488), start: planX(125), end: planX(838),
    height: 0.94, material: materials.outerWall,
    openings: [{ center: planX(575), width: 1.2, kind: "door" }],
  });
  addWall(walkthroughFront, colliders, materials, {
    axis: "x", fixed: planZ(488), start: planX(125), end: planX(838),
    material: materials.outerWall,
    openings: [
      { center: planX(285), width: 1.72, kind: "window", sill: 0.82 },
      { center: planX(410), width: 1.35, kind: "window", sill: 0.82 },
      { center: planX(575), width: 1.2, kind: "door" },
    ],
  });
  // Lames de bois et appliques donnent une façade de villa lisible.
  for (let index = 0; index < 6; index += 1) {
    addBox(walkthroughFront, [], {
      x: planX(635) + index * 0.09, y: FLOOR_HEIGHT, z: planZ(488) + 0.1,
      width: 0.045, height: 2.08, depth: 0.06, material: materials.oak,
    });
  }
  [planX(525), planX(625)].forEach((lightX) => {
    addBox(walkthroughFront, [], {
      x: lightX, y: FLOOR_HEIGHT + 1.72, z: planZ(488) + 0.1,
      width: 0.12, height: 0.28, depth: 0.08, material: materials.darkTrim,
    });
    const globe = new Mesh(new SphereGeometry(0.065, 12, 8), materials.lamp);
    globe.position.set(lightX, FLOOR_HEIGHT + 1.86, planZ(488) + 0.16);
    walkthroughFront.add(globe);
  });

  addWall(scene, colliders, materials, {
    axis: "z", fixed: planX(125), start: planZ(68), end: planZ(488),
    material: materials.outerWall,
    openings: [{ center: planZ(236), width: 1.1, kind: "window", sill: 0.86 }],
  });
  addWall(scene, colliders, materials, {
    axis: "z", fixed: planX(838), start: planZ(68), end: planZ(488),
    material: materials.outerWall,
    openings: [
      { center: planZ(180), width: 0.86, kind: "window", sill: 0.95 },
      { center: planZ(380), width: 0.9, kind: "window", sill: 0.95 },
    ],
  });

  addWall(scene, colliders, materials, {
    axis: "z", fixed: planX(509), start: planZ(68), end: planZ(488),
    thickness: 0.12, material: materials.wall,
    openings: [
      { center: planZ(170), width: 0.94, kind: "door" },
      { center: planZ(386), width: 0.94, kind: "door" },
    ],
  });
  addWall(scene, colliders, materials, {
    axis: "x", fixed: planZ(280), start: planX(513), end: planX(666),
    thickness: 0.12, material: materials.wall,
    openings: [{ center: planX(581), width: 0.92, kind: "door" }],
  });
  addWall(scene, colliders, materials, {
    axis: "x", fixed: planZ(280), start: planX(666), end: planX(838),
    thickness: 0.12, material: materials.wall,
    openings: [{ center: planX(718), width: 0.86, kind: "door" }],
  });
  addWall(scene, colliders, materials, {
    axis: "z", fixed: planX(662), start: planZ(284), end: planZ(488),
    thickness: 0.12, material: materials.wall,
    openings: [{ center: planZ(366), width: 0.82, kind: "door" }],
  });

  addHouseFurniture(scene, colliders, materials);

  const fans = addFan(scene, materials, planX(220), planZ(332));
  [
    [planX(435), planZ(168)],
    [planX(781), planZ(174)],
    [planX(623), planZ(414)],
    [planX(803), planZ(397)],
  ].forEach(([x, z]) => addPendant(scene, materials, lights, x, z));

  const door = addFrontDoor(scene, materials);
  const alarm = addAlarm(scene, materials);

  const roof = new Group();
  roof.name = "toit-et-panneaux-solaires";
  roof.visible = false;
  const ceiling = new Mesh(
    new PlaneGeometry((838 - 125) * PLAN_SCALE + 0.3, (488 - 68) * PLAN_SCALE + 0.3),
    materials.ceiling,
  );
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.set(houseCenterX, FLOOR_HEIGHT + WALL_HEIGHT, houseCenterZ);
  ceiling.receiveShadow = true;
  roof.add(ceiling);
  const roofWidth = (838 - 125) * PLAN_SCALE + 0.58;
  const roofDepth = (488 - 68) * PLAN_SCALE + 0.58;
  addBox(roof, [], {
    x: houseCenterX, y: FLOOR_HEIGHT + WALL_HEIGHT + 0.02, z: houseCenterZ,
    width: roofWidth, height: 0.16, depth: roofDepth,
    material: materials.roof, radius: 0.035,
  });
  addBox(roof, [], {
    x: houseCenterX, y: FLOOR_HEIGHT + WALL_HEIGHT + 0.19, z: houseCenterZ,
    width: 1.1, height: 0.035, depth: 0.65, material: materials.glass, radius: 0.02,
  });
  // Toit-terrasse contemporain avec faible parapet et six panneaux.
  addBox(roof, [], { x: houseCenterX, y: FLOOR_HEIGHT + WALL_HEIGHT + 0.18, z: houseCenterZ - roofDepth / 2 + 0.06, width: roofWidth, height: 0.28, depth: 0.12, material: materials.trim });
  addBox(roof, [], { x: houseCenterX, y: FLOOR_HEIGHT + WALL_HEIGHT + 0.18, z: houseCenterZ + roofDepth / 2 - 0.06, width: roofWidth, height: 0.28, depth: 0.12, material: materials.trim });
  [-1, 1].forEach((side) => addBox(roof, [], {
    x: houseCenterX + side * (roofWidth / 2 - 0.06), y: FLOOR_HEIGHT + WALL_HEIGHT + 0.18, z: houseCenterZ,
    width: 0.12, height: 0.28, depth: roofDepth, material: materials.trim,
  }));
  [-2.2, 0, 2.2].forEach((offset) => {
    addBox(roof, [], {
      x: houseCenterX,
      y: FLOOR_HEIGHT + WALL_HEIGHT - 0.09,
      z: houseCenterZ + offset,
      width: (838 - 125) * PLAN_SCALE,
      height: 0.08,
      depth: 0.08,
      material: materials.trim,
      collides: false,
    });
  });
  const solarPanels = addSolarArray(
    roof,
    materials,
    houseCenterX,
    houseCenterZ,
    FLOOR_HEIGHT + WALL_HEIGHT + 0.23,
  );
  scene.add(roof);

  return {
    scene,
    environment,
    roof,
    solarPanels,
    materials,
    colliders,
    lights,
    fans,
    door,
    alarm,
    cutawayFront,
    walkthroughFront,
    bounds: {
      minX: planX(125) + 0.22,
      maxX: planX(838) - 0.22,
      minZ: planZ(68) + 0.22,
      maxZ: planZ(488) - 0.22,
    },
    startPosition: {
      x: planX(337),
      z: planZ(411),
      yaw: -0.55,
    },
  };
}
