import * as THREE from "three/webgpu";
import { type Coat, LAYERS, type Surroundings, type Wear, createCoat, putOn } from "./coat.ts";
import type { AnimalModel } from "./model.ts";
import type { Species } from "./species.ts";

const MANE = 42;
const TUFT = 30;
const SHELLS_PER_PIXEL = 0.7;

export interface Breed {
  species: Species;
  model: AnimalModel;
  coat: Coat;
}

export interface Animal {
  group: THREE.Group;
  bones: Map<string, THREE.Bone>;
  wear: Wear;
  restOf: (name: string) => THREE.Vector3;
  dispose: () => void;
  face: (camera: THREE.PerspectiveCamera, pixels: number) => void;
}

export const createBreed = (species: Species, model: AnimalModel, around: Surroundings): Breed => ({
  species,
  model,
  coat: createCoat(model, species, around),
});

function shared(shape: THREE.BufferGeometry): THREE.BufferGeometry {
  const copy = new THREE.BufferGeometry();
  for (const [name, attribute] of Object.entries(shape.attributes))
    copy.setAttribute(name, attribute);
  copy.setIndex(shape.getIndex());
  return copy;
}

export function createAnimal({ species, model, coat }: Breed): Animal {
  const group = new THREE.Group();
  const roots = model.roots.map((root) => root.clone(true));
  const bones = new Map<string, THREE.Bone>();
  for (const root of roots) {
    group.add(root);
    root.traverse((bone) => bones.set(bone.name, bone as THREE.Bone));
  }
  const skeleton = new THREE.Skeleton(
    model.skeleton.bones.map(({ name }) => {
      const bone = bones.get(name);
      if (!bone) throw new Error(`the skeleton lost its ${name}`);
      return bone;
    }),
    model.skeleton.boneInverses,
  );
  const resting = new Map([...bones].map(([name, bone]) => [name, bone.position.clone()]));
  const wear: Wear = {
    eye: new THREE.Vector3(),
    wind: new THREE.Vector3(),
    layers: LAYERS,
    thicken: 1,
    stains: [new THREE.Vector4(0, 0, 0, 0), new THREE.Vector4(0, 0, 0, 0)],
    overgrown: 0,
    lit: 0,
  };
  const meshes: THREE.SkinnedMesh[] = [];
  const put = (shape: THREE.BufferGeometry, material: THREE.Material, casts: boolean) => {
    const mesh = new THREE.SkinnedMesh(shape, material);
    mesh.bind(skeleton, new THREE.Matrix4());
    mesh.frustumCulled = false;
    mesh.castShadow = casts;
    mesh.receiveShadow = true;
    putOn(mesh, wear);
    group.add(mesh);
    meshes.push(mesh);
    return mesh;
  };
  const { shapes, distant } = model;
  const skin = put(shapes.skin, coat.skin, true);
  skin.renderOrder = 1;
  const fur = species.fur.long > 0 ? put(shapes.skin, coat.fur, false) : null;
  const strands = [
    { shape: shared(shapes.mane), each: MANE },
    { shape: shared(shapes.tuft), each: TUFT },
  ].map(({ shape, each }) => ({ shape, each, all: shape.getIndex()?.count ?? 0 }));
  for (const { shape } of strands) put(shape, coat.hair, true);
  const whiskers = put(shapes.whiskers, coat.whisker, false);
  const eyes = put(shapes.eyes, coat.eyes, false);
  const hard = put(shapes.hard, coat.hard, false);
  const dress = put(shapes.dress, coat.dress, true);

  const seen = new THREE.Vector3();
  const frustum = new THREE.Frustum();
  const view = new THREE.Matrix4();
  const ball = new THREE.Sphere();
  let near = true;
  return {
    group,
    bones,
    wear,
    restOf: (name) => {
      const at = new THREE.Vector3();
      for (let bone = bones.get(name); bone; bone = bones.get(bone.parent?.name ?? ""))
        at.add(resting.get(bone.name) ?? bone.position);
      return at;
    },
    dispose: () => {
      group.removeFromParent();
      for (const mesh of meshes) mesh.dispatchEvent({ type: "dispose" });
      skeleton.dispose();
    },
    face: (camera, pixels) => {
      group.updateMatrixWorld();
      ball.center.set(0, species.middle, 0).applyMatrix4(group.matrixWorld);
      ball.radius = 1.9 * species.size * species.scale;
      view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      frustum.setFromProjectionMatrix(view, camera.coordinateSystem);
      const shown = frustum.intersectsSphere(ball);
      seen.setFromMatrixPosition(camera.matrixWorld);
      const far = Math.max(0.5, seen.distanceTo(ball.center) - ball.radius * 0.25);
      const sharp = (pixels * camera.projectionMatrix.elements[5] * species.scale) / (2 * far);
      const detail = sharp * species.size;
      near = detail > (near ? 300 : 360);
      const from = near ? shapes : distant;
      skin.geometry = from.skin;
      hard.geometry = from.hard;
      dress.geometry = from.dress;
      wear.layers = THREE.MathUtils.clamp(
        Math.ceil(sharp * species.fur.long * SHELLS_PER_PIXEL),
        3,
        LAYERS,
      );
      if (fur) {
        fur.geometry = skin.geometry;
        fur.count = wear.layers;
        fur.visible = shown;
      }
      whiskers.visible = shown && detail > 170;
      eyes.visible = hard.visible = shown && detail > 45;
      const share = THREE.MathUtils.clamp(detail / 620, 0.16, 1);
      wear.thicken = share ** -0.75;
      for (const { shape, each, all } of strands)
        shape.setDrawRange(0, Math.floor((all / each) * share) * each);
      wear.eye.copy(group.worldToLocal(seen));
    },
  };
}
