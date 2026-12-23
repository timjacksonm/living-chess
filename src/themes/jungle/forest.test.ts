import { readFileSync } from "node:fs";
import * as THREE from "three/webgpu";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { describe, expect, it } from "vitest";
import { isClear } from "../../render/clearing.ts";
import { EYE_LEVEL, placed, plantForest } from "./forest.ts";

const file = readFileSync(new URL("../../../public/assets/jungle/forest.glb", import.meta.url));
const { scene } = await new GLTFLoader()
  .setMeshoptDecoder(MeshoptDecoder)
  .parseAsync(new Uint8Array(file).buffer, "");
scene.updateMatrixWorld(true);

describe("the forest", () => {
  it.each(Object.entries(plantForest()))("keeps every %s out of the clearing", (name, spots) => {
    const mesh = scene.getObjectByName(name) as THREE.Mesh;
    const points = mesh.geometry.getAttribute("position");
    const point = new THREE.Vector3();
    const matrix = new THREE.Matrix4();
    const intruders = spots.filter((spot) => {
      matrix.multiplyMatrices(placed(spot), mesh.matrixWorld);
      for (let i = 0; i < points.count; i++) {
        point.fromBufferAttribute(points, i).applyMatrix4(matrix);
        if (point.y < EYE_LEVEL.over && isClear(point)) return true;
      }
      return false;
    });
    expect(intruders.map((spot) => spot.map(Math.round))).toEqual([]);
  });
});
