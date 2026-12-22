import { copyFileSync, mkdirSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { type Document, NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { dedup, meshopt, prune, simplifyPrimitive, weld } from "@gltf-transform/functions";
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from "meshoptimizer";

const GROWN = /_\d+$/;
const TOLERANCE = 0.0015;

function thinPlants(document: Document) {
  let before = 0;
  let after = 0;
  for (const mesh of document.getRoot().listMeshes()) {
    if (!GROWN.test(mesh.getName())) continue;
    for (const shape of mesh.listPrimitives()) {
      before += (shape.getIndices()?.getCount() ?? 0) / 3;
      simplifyPrimitive(shape, { simplifier: MeshoptSimplifier, ratio: 0, error: TOLERANCE });
      after += (shape.getIndices()?.getCount() ?? 0) / 3;
    }
  }
  if (before > 0) console.log(`plants: ${String(before)} triangles thinned to ${String(after)}`);
}

export async function packAssets(maps: string, geometry: string, out: string): Promise<void> {
  mkdirSync(out, { recursive: true });

  await MeshoptDecoder.ready;
  await MeshoptEncoder.ready;
  await MeshoptSimplifier.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
    "meshopt.decoder": MeshoptDecoder,
    "meshopt.encoder": MeshoptEncoder,
  });

  for (const file of readdirSync(geometry).filter((name) => name.endsWith("_raw.glb"))) {
    const document = await io.read(join(geometry, file));
    await document.transform(
      dedup(),
      prune({ keepAttributes: true, keepLeaves: true }),
      weld(),
      thinPlants,
      meshopt({
        encoder: MeshoptEncoder,
        level: "medium",
        quantizePosition: 16,
        quantizeTexcoord: 14,
        quantizationVolume: document.getRoot().listSkins().length > 0 ? "scene" : "mesh",
      }),
    );
    const packed = join(out, file.replace("_raw", ""));
    await io.write(packed, document);
    console.log(packed, statSync(packed).size);
  }
  for (const file of readdirSync(geometry).filter((name) => name.endsWith(".json")))
    copyFileSync(join(geometry, file), join(out, file));
  for (const file of readdirSync(maps).filter((name) => name.endsWith(".webp")))
    copyFileSync(join(maps, file), join(out, file));
}
