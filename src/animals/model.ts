import * as THREE from "three/webgpu";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { MeshoptSimplifier } from "meshoptimizer/simplifier";

const THINNING = { skin: 0.22, hard: 0.14, dress: 0.3 };
export const PARTS = ["skin", "mane", "tuft", "whiskers", "eyes", "hard", "dress"] as const;
export type PartName = (typeof PARTS)[number];

export interface AnimalModel {
  skeleton: THREE.Skeleton;
  roots: THREE.Bone[];
  shapes: Record<PartName, THREE.BufferGeometry>;
  distant: Record<keyof typeof THINNING, THREE.BufferGeometry>;
  albedo: THREE.Texture;
  coat: THREE.Texture;
  grain: number;
  frame: THREE.Matrix4;
}

async function loadMap(url: string, colorSpace: string): Promise<THREE.Texture> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${String(response.status)}`);
  const bitmap = await createImageBitmap(await response.blob(), {
    colorSpaceConversion: "none",
    premultiplyAlpha: "none",
  });
  const map = new THREE.Texture(bitmap);
  map.flipY = false;
  map.colorSpace = colorSpace;
  map.generateMipmaps = true;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.anisotropy = 8;
  map.needsUpdate = true;
  return map;
}

function thinned(shape: THREE.BufferGeometry, share: number): THREE.BufferGeometry {
  const position = shape.getAttribute("position");
  const index = shape.getIndex();
  if (!index) throw new Error("the shape has no index");
  const points = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++)
    points.set([position.getX(i), position.getY(i), position.getZ(i)], i * 3);
  const target = Math.floor((index.count * share) / 3) * 3;
  const [kept] = MeshoptSimplifier.simplify(new Uint32Array(index.array), points, 3, target, 0.02);
  const thin = new THREE.BufferGeometry();
  for (const [name, attribute] of Object.entries(shape.attributes))
    thin.setAttribute(name, attribute);
  thin.setIndex(new THREE.BufferAttribute(kept, 1));
  return thin;
}

function metresAcross(shape: THREE.BufferGeometry): number {
  const position = shape.getAttribute("position");
  const uv = shape.getAttribute("uv");
  const index = shape.getIndex();
  if (!index) throw new Error("the skin has no index");
  const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const [p, q, r] = [new THREE.Vector2(), new THREE.Vector2(), new THREE.Vector2()];
  let solid = 0;
  let flat = 0;
  for (let i = 0; i < index.count; i += 3) {
    const [x, y, z] = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
    a.fromBufferAttribute(position, x);
    b.fromBufferAttribute(position, y).sub(a);
    c.fromBufferAttribute(position, z).sub(a);
    solid += b.cross(c).length();
    p.set(uv.getX(x), uv.getY(x));
    q.set(uv.getX(y), uv.getY(y)).sub(p);
    r.set(uv.getX(z), uv.getY(z)).sub(p);
    flat += Math.abs(q.cross(r));
  }
  return Math.sqrt(solid / flat);
}

function restingFrame({ bones, boneInverses }: THREE.Skeleton): THREE.Matrix4 {
  const [bone, inverse] = [bones[0], boneInverses[0]];
  if (!bone || !inverse) throw new Error("the skeleton is empty");
  return new THREE.Matrix4().multiplyMatrices(bone.matrixWorld, inverse);
}

export async function loadAnimal(
  base: string,
  name: string,
  arrived: () => void,
): Promise<AnimalModel> {
  const counted = async <T>(file: Promise<T>): Promise<T> => {
    const loaded = await file;
    arrived();
    return loaded;
  };
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const [{ scene }, albedo, coat] = await Promise.all([
    counted(loader.loadAsync(`${base}${name}.glb`)),
    counted(loadMap(`${base}${name}_albedo.webp`, THREE.SRGBColorSpace)),
    counted(loadMap(`${base}${name}_coat.webp`, THREE.NoColorSpace)),
    MeshoptSimplifier.ready,
  ]);
  const found = new Map<string, THREE.BufferGeometry>();
  let skeleton: THREE.Skeleton | null = null;
  scene.traverse((object) => {
    if (!(object instanceof THREE.SkinnedMesh)) return;
    const mesh = object as THREE.SkinnedMesh;
    found.set(mesh.name, mesh.geometry);
    skeleton ??= mesh.skeleton;
  });
  const shapes = Object.fromEntries(
    PARTS.map((part) => {
      const shape = found.get(part);
      if (!shape) throw new Error(`${name}.glb has no ${part}`);
      return [part, shape];
    }),
  ) as Record<PartName, THREE.BufferGeometry>;
  if (!skeleton) throw new Error(`${name}.glb has no skeleton`);
  const roots = scene.children.filter((child): child is THREE.Bone => child instanceof THREE.Bone);
  scene.updateMatrixWorld(true);
  const frame = restingFrame(skeleton);
  return {
    skeleton,
    roots,
    frame,
    shapes,
    distant: {
      skin: thinned(shapes.skin, THINNING.skin),
      hard: thinned(shapes.hard, THINNING.hard),
      dress: thinned(shapes.dress, THINNING.dress),
    },
    albedo,
    coat,
    grain: metresAcross(shapes.skin) * frame.getMaxScaleOnAxis(),
  };
}
