import * as THREE from "three/webgpu";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { thinning } from "../../render/thin.ts";

const BASE = `${import.meta.env.BASE_URL}assets/jungle/`;

const COLOR_MAPS = [
  "field_albedo",
  "moss_albedo",
  "litter_albedo",
  "rock_albedo",
  "clay_albedo",
  "bark_albedo",
  "leaf_albedo",
] as const;

const DATA_MAPS = [
  "field_normal",
  "field_surface",
  "field_masks",
  "field_level",
  "moss_relief",
  "carpet_occlusion",
  "litter_relief",
  "rock_relief",
  "clay_relief",
  "bark_relief",
  "leaf_normal",
  "leaf_surface",
] as const;

export type MapName = (typeof COLOR_MAPS)[number] | (typeof DATA_MAPS)[number];
export type Placement = [
  x: number,
  y: number,
  z: number,
  spin: number,
  scale: number,
  side: number,
  tiltX: number,
  tiltZ: number,
];

export type Point = [x: number, y: number, z: number];
export type PerchSpot = [
  x: number,
  y: number,
  z: number,
  awayX: number,
  awayZ: number,
  level: number,
];

export interface BirdFrame {
  neck: Point;
  head: Point;
  jaw: Point;
  crest: Point;
  hip: Point;
  ankle: Point;
  sole: number;
  tail: Point;
  wing: { at: Point; fold: Point; turn: [x: number, y: number, z: number, w: number] }[];
}

interface PlacementFile extends Record<string, Placement[] | Point[] | PerchSpot[]> {
  perch_spots: PerchSpot[];
  ant_trail: Point[];
  frog_spots: Point[];
  bone_spots: Point[];
  splash_spots: Point[];
  drip_spots: Point[];
  glow_spots: Point[];
}

export interface JungleAssets {
  maps: Record<MapName, THREE.Texture>;
  shapes: Map<string, THREE.Mesh>;
  placements: Record<string, Placement[]>;
  heightAt: (x: number, z: number) => number;
  antTrail: Point[];
  frogSpots: Point[];
  boneSpots: Point[];
  splashSpots: Point[];
  dripSpots: Point[];
  glowSpots: Point[];
  perchSpots: PerchSpot[];
  birds: Record<string, BirdFrame>;
}

const LEVELS = 512;
export const SPAN = 18;
export const LOWEST = -0.25;
export const RELIEF = 0.6;

function readHeights(map: THREE.Texture): (x: number, z: number) => number {
  const canvas = new OffscreenCanvas(LEVELS, LEVELS);
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("no 2D canvas to read the board's heights with");
  context.drawImage(map.image as ImageBitmap, 0, 0, LEVELS, LEVELS);
  const { data } = context.getImageData(0, 0, LEVELS, LEVELS);
  return (x, z) => {
    const u = Math.min(LEVELS - 1, Math.max(0, Math.floor((x / SPAN + 0.5) * LEVELS)));
    const v = Math.min(LEVELS - 1, Math.max(0, Math.floor((z / SPAN + 0.5) * LEVELS)));
    return ((data[(v * LEVELS + u) * 4] ?? 0) / 255) * RELIEF + LOWEST;
  };
}

export async function loadJungle(onProgress: (share: number) => void): Promise<JungleAssets> {
  const total = COLOR_MAPS.length + DATA_MAPS.length + 6;
  let done = 0;
  const track = async <T>(work: Promise<T>): Promise<T> => {
    const result = await work;
    done += 1;
    onProgress(done / total);
    return result;
  };

  const loadMap = async (name: MapName, colorSpace: string): Promise<[MapName, THREE.Texture]> => {
    const response = await fetch(`${BASE}${name}.webp`);
    if (!response.ok) throw new Error(`${name}.webp: ${String(response.status)}`);
    const bitmap = await createImageBitmap(await response.blob(), {
      colorSpaceConversion: "none",
      premultiplyAlpha: "none",
    });
    const map = new THREE.Texture(bitmap);
    map.flipY = false;
    map.colorSpace = colorSpace;
    map.generateMipmaps = true;
    map.minFilter = THREE.LinearMipmapLinearFilter;
    map.anisotropy = 6;
    const tiled = !name.startsWith("field") && !name.startsWith("leaf");
    map.wrapS = map.wrapT = tiled ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
    map.needsUpdate = true;
    return [name, map];
  };

  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const [maps, model, creatures, forest, flock, birds, file] = await Promise.all([
    Promise.all([
      ...COLOR_MAPS.map((name) => track(loadMap(name, THREE.SRGBColorSpace))),
      ...DATA_MAPS.map((name) => track(loadMap(name, THREE.NoColorSpace))),
    ]),
    track(loader.loadAsync(`${BASE}board.glb`)),
    track(loader.loadAsync(`${BASE}creatures.glb`)),
    track(loader.loadAsync(`${BASE}forest.glb`)),
    track(loader.loadAsync(`${BASE}birds.glb`)),
    track(
      fetch(`${BASE}birds.json`).then(
        (response) => response.json() as Promise<Record<string, BirdFrame>>,
      ),
    ),
    track(
      fetch(`${BASE}placements.json`).then((response) => response.json() as Promise<PlacementFile>),
    ),
    thinning,
  ]);

  const shapes = new Map<string, THREE.Mesh>();
  for (const { scene } of [model, creatures, forest, flock]) {
    scene.updateMatrixWorld(true);
    scene.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      const geometry = object.geometry as THREE.BufferGeometry;
      flatten(geometry, object.matrixWorld);
      const mesh = new THREE.Mesh(geometry);
      mesh.name = object.name;
      shapes.set(object.name, mesh);
    });
  }
  const {
    ant_trail: antTrail,
    frog_spots: frogSpots,
    bone_spots: boneSpots,
    splash_spots: splashSpots,
    drip_spots: dripSpots,
    glow_spots: glowSpots,
    perch_spots: perchSpots,
    ...placements
  } = file;
  const named = Object.fromEntries(maps) as Record<MapName, THREE.Texture>;
  return {
    maps: named,
    heightAt: readHeights(named.field_level),
    shapes,
    placements: placements as Record<string, Placement[]>,
    antTrail,
    frogSpots,
    boneSpots,
    splashSpots,
    dripSpots,
    glowSpots,
    perchSpots,
    birds,
  };
}

function flatten(geometry: THREE.BufferGeometry, matrix: THREE.Matrix4) {
  for (const name of ["position", "normal"]) {
    const source = geometry.getAttribute(name);
    const plain = new THREE.BufferAttribute(new Float32Array(source.count * 3), 3);
    const vector = new THREE.Vector3();
    const turn = new THREE.Matrix3().getNormalMatrix(matrix);
    for (let i = 0; i < source.count; i++) {
      vector.fromBufferAttribute(source, i);
      if (name === "position") vector.applyMatrix4(matrix);
      else vector.applyMatrix3(turn).normalize();
      plain.setXYZ(i, vector.x, vector.y, vector.z);
    }
    geometry.setAttribute(name, plain);
  }
  geometry.computeBoundingSphere();
}

export function shapeOf(assets: JungleAssets, name: string): THREE.BufferGeometry {
  const mesh = assets.shapes.get(name);
  if (!mesh) throw new Error(`board.glb has no ${name}`);
  return mesh.geometry;
}
