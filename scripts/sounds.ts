import { execFile } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import type { Noise } from "../src/sound/noises.ts";

type Fades = [rise: number, fall: number];
type Cut = [source: string, from: number, to: number, rate?: number, fades?: Fades];

const run = promisify(execFile);
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const cache = process.env["SOUND_CACHE"] ?? join(tmpdir(), "chess-sounds");
const out = join(root, "public", "assets", "sound");
const read = <T>(name: string) => JSON.parse(readFileSync(join(root, "sound", name), "utf8")) as T;
type Source = [item: string, file: string, title?: string];
const sources = read<Record<string, Source>>("sources.json");
const cuts = read<Record<Noise, Cut[]>>("cuts.json");
mkdirSync(cache, { recursive: true });
mkdirSync(out, { recursive: true });

const RATE = 44_100;
const GAP = 0.08;
const PEAK = 0.86;
const LOUD = 0.17;
const ATTACK = 0.006;
const RUMBLING: Record<string, number> = {
  bush: 240,
  mongooses: 420,
  african_otter: 260,
  grey_parrot: 500,
  hornbill: 260,
};
const FREESOUND = "freesound/";
const cleaned = (source: string) => {
  const rumble = RUMBLING[source];
  const high = rumble ? `${String(rumble)}:p=2,highpass=f=${String(rumble)}` : "45";
  return `highpass=f=${high},afftdn=nr=12:nf=-42,lowpass=f=13000`;
};
const homeOf = (item: string) =>
  item.startsWith(FREESOUND)
    ? `https://freesound.org/s/${item.slice(FREESOUND.length)}/`
    : `https://archive.org/details/${item}`;

async function download(source: string): Promise<string> {
  const path = join(cache, `${source}.wav`);
  if (existsSync(path)) return path;
  const [item, file] = sources[source]!;
  const from = item.startsWith(FREESOUND)
    ? "https://cdn.freesound.org/previews"
    : `https://archive.org/download/${item}`;
  const url = `${from}/${file.split("/").map(encodeURIComponent).join("/")}`;
  await run("curl", ["-sfL", "--retry", "2", "-o", `${path}.part`, url]);
  renameSync(`${path}.part`, path);
  return path;
}

const downloads = new Map<string, Promise<string>>();
function fetched(source: string): Promise<string> {
  const path = downloads.get(source) ?? download(source);
  downloads.set(source, path);
  return path;
}

async function samples(source: string, from: number, to: number, filter: string) {
  const { stdout } = await run(
    "ffmpeg",
    [
      ["-v", "error", "-ss", String(from), "-to", String(to), "-i", await fetched(source)],
      ["-ac", "1", "-af", `aresample=${String(RATE)},${filter}`, "-f", "f32le", "-"],
    ].flat(),
    { encoding: "buffer", maxBuffer: 1e9 },
  );
  return new Float32Array(new Uint8Array(stdout).buffer);
}

function level(pcm: Float32Array, [rise, fall]: Fades): Float32Array {
  let peak = 0;
  let power = 0;
  for (const value of pcm) {
    peak = Math.max(peak, Math.abs(value));
    power += value * value;
  }
  const gain = Math.min(PEAK / peak, LOUD / Math.sqrt(power / pcm.length));
  const start = rise * RATE;
  const end = fall * RATE;
  return pcm.map(
    (value, i) => value * gain * Math.min(1, i / start) * Math.min(1, (pcm.length - i) / end),
  );
}

async function cut([source, from, to, rate = 1, fades]: Cut) {
  const pitched = `${cleaned(source)},asetrate=${String(Math.round(RATE * rate))},aresample=${String(RATE)}`;
  const pcm = await samples(source, from, to, pitched);
  return level(pcm, fades ?? [ATTACK, Math.min(0.25, (0.3 * pcm.length) / RATE)]);
}

async function encode(pcm: Float32Array, name: string, bitrate: string) {
  const raw = join(cache, `${name}.f32`);
  writeFileSync(raw, pcm);
  await run("ffmpeg", [
    ...["-v", "error", "-y", "-f", "f32le", "-ar", String(RATE), "-ac", "1", "-i", raw],
    ...["-codec:a", "libmp3lame", "-b:a", bitrate, "-map_metadata", "-1", join(out, `${name}.mp3`)],
  ]);
}

const bed = async (source: string, from: number, to: number) =>
  encode(level(await samples(source, from, to, cleaned(source)), [ATTACK, 0.001]), source, "64k");

const names = Object.keys(cuts) as Noise[];
const clips = await Promise.all(
  names.flatMap((name) => cuts[name].map(async (one) => ({ name, pcm: await cut(one) }))),
);
const index: Record<string, [start: number, length: number][]> = {};
const gap = Math.round(GAP * RATE);
const reel = new Float32Array(clips.reduce((sum, { pcm }) => sum + pcm.length + gap, gap));
let at = gap;
for (const { name, pcm } of clips) {
  reel.set(pcm, at);
  (index[name] ??= []).push([+(at / RATE).toFixed(4), +(pcm.length / RATE).toFixed(4)]);
  at += pcm.length + gap;
}
await Promise.all([
  encode(reel, "voices", "96k"),
  bed("jungle", 1, 60),
  bed("canopy", 4, 64),
  bed("stream", 2, 34),
  bed("rain", 4, 64),
]);
writeFileSync(join(out, "voices.json"), `${JSON.stringify(index)}\n`);
const items = [...new Set(Object.values(sources).map(([item]) => item))].sort();
const credits = items.map((item) => {
  const files = Object.values(sources).filter(([from]) => from === item);
  const list = files.map(([, file, title]) => `  - ${title ?? file.split("/").at(-1)!}`).join("\n");
  return `- [${item}](${homeOf(item)})\n${list}`;
});
writeFileSync(
  join(root, "public", "assets", "CREDITS.md"),
  `# Credits

Every model, texture and animation in this game was made for it. The sounds are cut from recordings that
their owners released under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/), hosted by the
Internet Archive and Freesound. Most come from the USC Cinema and Sunset Editorial sound effects collections.
\`npm run sounds\` cuts them again from the originals and writes this list.

${credits.join("\n")}
`,
);
console.log(`${String(clips.length)} clips, ${(at / RATE).toFixed(1)} s`);
