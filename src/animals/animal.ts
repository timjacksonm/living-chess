import * as THREE from "three/webgpu";
import { LAYERS, LONGEST, createCoat } from "./coat.ts";
import type { AnimalModel } from "./model.ts";

export interface Animal {
  group: THREE.Group;
  bones: Map<string, THREE.Bone>;
  wind: THREE.Vector3;
  face: (camera: THREE.PerspectiveCamera, pixels: number) => void;
}

export function createAnimal(model: AnimalModel, leaves: THREE.Texture): Animal {
  const group = new THREE.Group();
  const coat = createCoat(model, leaves);
  group.add(...model.roots);
  const wear = (shape: THREE.BufferGeometry, material: THREE.Material, casts: boolean) => {
    const mesh = new THREE.SkinnedMesh(shape, material);
    mesh.bind(model.skeleton, new THREE.Matrix4());
    mesh.frustumCulled = false;
    mesh.castShadow = casts;
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };
  const skin = wear(model.shapes.skin, coat.skin, true);
  const fur = wear(model.shapes.skin, coat.fur, false);
  const mane = wear(model.shapes.mane, coat.hair, true);
  const tuft = wear(model.shapes.tuft, coat.hair, true);
  const small = [
    wear(model.shapes.whiskers, coat.whisker, false),
    wear(model.shapes.eyes, coat.eyes, false),
    wear(model.shapes.hard, coat.hard, false),
  ];
  wear(model.shapes.dress, coat.dress, true);
  const strands = [
    { shape: mane.geometry, each: 42, all: mane.geometry.getIndex()?.count ?? 0 },
    { shape: tuft.geometry, each: 30, all: tuft.geometry.getIndex()?.count ?? 0 },
  ];
  const seen = new THREE.Vector3();
  const frustum = new THREE.Frustum();
  const view = new THREE.Matrix4();
  const ball = new THREE.Sphere();
  let near = true;
  return {
    group,
    bones: new Map(model.skeleton.bones.map((bone) => [bone.name, bone])),
    wind: coat.wind.value,
    face: (camera, pixels) => {
      group.updateMatrixWorld();
      ball.center.set(0, 0.7, 0).applyMatrix4(group.matrixWorld);
      ball.radius = 1.9 * group.scale.x;
      view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      frustum.setFromProjectionMatrix(view, camera.coordinateSystem);
      const shown = frustum.intersectsSphere(ball);
      seen.setFromMatrixPosition(camera.matrixWorld);
      const far = Math.max(0.5, seen.distanceTo(ball.center) - 0.6);
      const sharp = (pixels * camera.projectionMatrix.elements[5] * group.scale.x) / (2 * far);
      near = sharp > (near ? 300 : 360);
      skin.geometry = fur.geometry = near ? model.shapes.skin : model.distant;
      coat.layers.value = fur.count = THREE.MathUtils.clamp(
        Math.ceil(sharp * LONGEST * 1.4),
        4,
        LAYERS,
      );
      fur.visible = shown;
      for (const part of small) part.visible = shown && sharp > 45;
      const share = THREE.MathUtils.clamp(sharp / 620, 0.22, 1);
      coat.thicken.value = share ** -0.75;
      for (const { shape, each, all } of strands)
        shape.setDrawRange(0, Math.floor((all / each) * share) * each);
      coat.eye.value.copy(group.worldToLocal(seen));
    },
  };
}
