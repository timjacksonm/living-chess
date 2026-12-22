import * as THREE from "three/webgpu";
import { loadJungle, shapeOf } from "./assets.ts";
import { createCanopy } from "./canopy.ts";
import { createBones, createField, createIsland, createWood } from "./ground.ts";
import { createBlooms, createFoliage } from "./foliage.ts";
import { createForest } from "./forest.ts";
import { createInfluence } from "./influence.ts";
import { createLife } from "./life.ts";
import { createLight, createSurroundings } from "./light.ts";
import { createThicket } from "./thicket.ts";
import { createWater, createWaterfall } from "./water.ts";
import type { BoardView } from "../../render/contracts.ts";

function middleOf(shape: THREE.BufferGeometry): THREE.Vector3 {
  shape.computeBoundingBox();
  return shape.boundingBox!.getCenter(new THREE.Vector3());
}

export async function createJungle(
  renderer: THREE.WebGPURenderer,
  scene: THREE.Scene,
  onProgress: (share: number) => void,
): Promise<BoardView> {
  const assets = await loadJungle(onProgress);
  const influence = createInfluence(new THREE.Vector3(-0.52, 0.8, -0.38).normalize());
  const forest = createForest(assets, influence.sun, influence.time);
  scene.environment = await createSurroundings(renderer, forest);
  scene.environmentIntensity = 0.55;
  scene.background = new THREE.Color(0x010202);
  const canopy = createCanopy(renderer, assets, influence.sun);
  const light = createLight(influence.sun, canopy);
  const life = createLife(assets, influence, canopy.sunlight);
  const blooms = createBlooms(assets, influence);
  const foliage = createFoliage(assets, influence);
  const undergrowth = createThicket(assets, influence);
  let tick = 0;
  const root = new THREE.Group();
  root.add(
    createField(assets, influence),
    createIsland(assets, influence),
    createWood(assets, influence),
    createBones(assets),
    createWater(assets, influence),
    createWaterfall(assets, influence),
    foliage.group,
    light.group,
    forest.group,
    life.group,
    blooms,
    undergrowth.group,
  );
  scene.add(root);
  return {
    root,
    toSun: influence.sun,
    waterfall: middleOf(shapeOf(assets, "cascade")),
    beams: canopy.beams,
    partCanopy: canopy.part,
    heightAt: assets.heightAt,
    thicket: undergrowth.thicket,
    leaves: assets.maps.leaf_albedo,
    hull: ["field", "island", "underside"].map((name) => shapeOf(assets, name)),
    setControl: influence.setControl,
    setGlow: influence.setGlow,
    setChosen: influence.setChosen,
    step: (x, z, radius, weight) => {
      influence.stamp(x, z, radius, Math.min(1, 0.45 + weight * 0.5));
      influence.splash(x, z, weight);
    },
    bleed: influence.bleed,
    face: (camera) => {
      foliage.face(camera);
      forest.face(camera);
    },
    update: (dt) => {
      influence.update(renderer, dt);
      canopy.update(influence.time.value, dt);
      light.sun.shadow.needsUpdate = tick % 2 === 0;
      tick += 1;
      blooms.visible = tick < 4 || influence.isGlowing();
      undergrowth.update(dt);
      life.update(dt, influence.time.value);
    },
  };
}
