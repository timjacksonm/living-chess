import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { packAssets } from "./pack.ts";

const BLENDER = process.env["BLENDER"] ?? "/Applications/Blender.app/Contents/MacOS/Blender";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const work = process.env["ASSET_CACHE"] ?? join(tmpdir(), "chess-assets", "jungle");
const maps = join(work, "maps");
const geometry = join(work, "geometry");
mkdirSync(maps, { recursive: true });
mkdirSync(geometry, { recursive: true });

function blender(script: string, ...args: string[]): Promise<void> {
  const started = performance.now();
  const child = spawn(
    BLENDER,
    [
      "--background",
      "--factory-startup",
      "--python-exit-code",
      "1",
      "--python",
      join(root, "blender", "jungle", `${script}.py`),
      "--",
      ...args,
    ],
    { stdio: ["ignore", "pipe", "pipe"] },
  );
  let log = "";
  child.stdout.on("data", (chunk: Buffer) => (log += chunk.toString()));
  child.stderr.on("data", (chunk: Buffer) => (log += chunk.toString()));
  return new Promise((done, fail) => {
    child.on("error", fail);
    child.on("exit", (code) => {
      const seconds = ((performance.now() - started) / 1000).toFixed(1);
      if (code !== 0) {
        fail(new Error(`${script} ${args[0] ?? ""} failed:\n${log}`));
        return;
      }
      console.log(`${script} ${seconds}s`);
      done();
    });
  });
}

const steps = {
  leaves: () => blender("leaves", maps),
  field: () => blender("field", maps, "4096"),
  grounds: () => blender("grounds", maps),
  creatures: () => blender("creatures", geometry),
  birds: () => blender("birds", geometry),
  forest: () => blender("forest", geometry),
  moss: () => blender("tiles", "moss", maps),
  litter: () => blender("tiles", "litter", maps),
  board: () => blender("board", maps, geometry),
  carpet: () => blender("carpet", maps),
  pride_lion: () => blender("lions", maps, geometry, "pride"),
  outcast_lion: () => blender("lions", maps, geometry, "outcast"),
  pride_lioness: () => blender("lionesses", maps, geometry, "pride"),
  outcast_lioness: () => blender("lionesses", maps, geometry, "outcast"),
  pride_mandrill: () => blender("mandrills", maps, geometry, "pride"),
  outcast_mandrill: () => blender("mandrills", maps, geometry, "outcast"),
  pride_elephant: () => blender("elephants", maps, geometry, "pride"),
  outcast_elephant: () => blender("elephants", maps, geometry, "outcast"),
  pride_okapi: () => blender("okapis", maps, geometry, "pride"),
  outcast_okapi: () => blender("okapis", maps, geometry, "outcast"),
  pride_meerkat: () => blender("meerkats", maps, geometry, "pride"),
  outcast_mongoose: () => blender("mongooses", maps, geometry, "outcast"),
};
type Step = keyof typeof steps;
const early: Step[][] = [
  ["leaves", "field", "grounds", "creatures", "birds", "forest"],
  ["moss", "litter", "board"],
];
const names = Object.keys(steps) as Step[];
const last = names.filter((name) => !early.flat().includes(name));
const wanted = process.argv.slice(2);
for (const name of wanted)
  if (!names.some((step) => step === name)) throw new Error(`no asset step called ${name}`);

for (const stage of [...early, last]) {
  const chosen = stage.filter((name) => wanted.length === 0 || wanted.includes(name));
  await Promise.all(chosen.map((name) => steps[name]()));
}
await packAssets(maps, geometry, join(root, "public", "assets", "jungle"));
