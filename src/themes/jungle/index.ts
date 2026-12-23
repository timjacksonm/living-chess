import * as THREE from "three/webgpu";
import { loadJungle, shapeOf } from "./assets.ts";
import { createBirds } from "./birds.ts";
import { createCanopy } from "./canopy.ts";
import { createBones, createField, createIsland, createWood } from "./ground.ts";
import { createBlooms, createFoliage } from "./foliage.ts";
import { createCurrent } from "./current.ts";
import { createForest } from "./forest.ts";
import { createInfluence } from "./influence.ts";
import { createLife } from "./life.ts";
import { createLight, createSurroundings } from "./light.ts";
import { createThicket } from "./thicket.ts";
import { createRain } from "./rain.ts";
import { createWater, createWaterfall } from "./water.ts";
import { createWeather, isSeason } from "./weather.ts";
import type { BoardView } from "../../render/contracts.ts";

function middleOf(shape: THREE.BufferGeometry): THREE.Vector3 {
  shape.computeBoundingBox();
  return shape.boundingBox!.getCenter(new THREE.Vector3());
}

export async function createJungle(
  renderer: THREE.WebGPURenderer,
  scene: THREE.Scene,
  onProgress: (share: number) => void,
  season: string | null = null,
): Promise<BoardView> {
  const assets = await loadJungle(onProgress);
  const influence = createInfluence(new THREE.Vector3(-0.52, 0.8, -0.38).normalize());
  const current = createCurrent(assets, influence);
  const forest = createForest(assets, influence);
  scene.environment = await createSurroundings(renderer, forest);
  scene.environmentIntensity = 0.55;
  scene.background = new THREE.Color(0x010202);
  const canopy = createCanopy(renderer, assets, influence);
  const light = createLight(influence, canopy);
  const birds = createBirds(assets, influence);
  const life = createLife(assets, influence, canopy.sunlight);
  const blooms = createBlooms(assets, influence);
  const foliage = createFoliage(assets, influence);
  const undergrowth = createThicket(assets, influence);
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const weather = createWeather(Math.random, calm ? 0 : 1);
  if (isSeason(season)) weather.turn(season);
  const rain = createRain(influence, assets.heightAt);
  let tick = 0;
  const root = new THREE.Group();
  root.add(
    createField(assets, influence),
    createIsland(assets, influence),
    createWood(assets, influence),
    createBones(assets),
    createWater(assets, influence, current),
    createWaterfall(assets, influence, current),
    foliage.group,
    light.group,
    forest.group,
    life.group,
    birds.group,
    blooms,
    undergrowth.group,
    rain,
  );
  scene.add(root);
  return {
    root,
    weather,
    toSun: influence.sun,
    wet: influence.sky.wet,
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
      birds.startle(x, z, weight);
    },
    bleed: current.bleed,
    heardBy: birds.heardBy,
    waterNear: current.waterNear,
    face: (camera) => {
      foliage.face(camera);
      forest.face(camera);
    },
    update: (dt) => {
      weather.update(dt);
      influence.setSky(weather.sky);
      influence.update(renderer, dt);
      current.update(renderer, dt);
      rain.visible = tick < 4 || weather.sky.rain > 0.004;
      canopy.update(influence.time.value, dt);
      light.sun.shadow.needsUpdate = tick % 2 === 0;
      tick += 1;
      blooms.visible = tick < 4 || influence.isGlowing();
      undergrowth.update(dt);
      life.update(dt, influence.time.value);
      birds.update(dt, influence.time.value);
    },
  };
}
