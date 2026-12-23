import { spawn } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { createServer } from "vite";

const BROWSER =
  process.env["BROWSER_BIN"] ?? "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    out: { type: "string", default: "shots" },
    size: { type: "string", default: "1600x900" },
    scale: { type: "string", default: "1" },
    wait: { type: "string", default: "2500" },
    eval: { type: "string" },
    after: { type: "string", default: "600" },
    uncapped: { type: "boolean", default: false },
  },
});

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = resolve(values.out);
const [width = 1600, height = 900] = values.size.split("x").map(Number);
const profile = mkdtempSync(join(tmpdir(), "chess-shot-"));
mkdirSync(outDir, { recursive: true });

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

const server = await createServer({ root, server: { port: 0, hmr: false }, logLevel: "silent" });
await server.listen();
const base = server.resolvedUrls?.local[0];
if (!base) throw new Error("vite gave no local URL");

const chrome = spawn(
  BROWSER,
  [
    "--headless=new",
    "--remote-debugging-port=0",
    `--user-data-dir=${profile}`,
    "--enable-unsafe-webgpu",
    "--use-angle=metal",
    "--hide-scrollbars",
    "--no-first-run",
    "--mute-audio",
    "--autoplay-policy=no-user-gesture-required",
    ...(values.uncapped ? ["--disable-gpu-vsync", "--disable-frame-rate-limit"] : []),
    `--window-size=${width},${height}`,
    "about:blank",
  ],
  { stdio: ["ignore", "ignore", "pipe"] },
);

const browserUrl = await new Promise<string>((found, fail) => {
  let log = "";
  chrome.stderr.on("data", (chunk: Buffer) => {
    log += chunk.toString();
    const match = /DevTools listening on (ws:\S+)/.exec(log);
    if (match?.[1]) found(match[1]);
  });
  chrome.on("exit", () => {
    fail(new Error(`Chrome exited early:\n${log}`));
  });
});

interface Reply {
  id?: number;
  method?: string;
  params?: Record<string, unknown>;
  result?: Record<string, unknown>;
  error?: { message: string };
}

const host = new URL(browserUrl).host;
const targets = (await (await fetch(`http://${host}/json`)).json()) as {
  type: string;
  webSocketDebuggerUrl: string;
}[];
const page = targets.find((target) => target.type === "page");
if (!page) throw new Error("Chrome opened no page");
const socket = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((open) => {
  socket.addEventListener("open", open, { once: true });
});

let nextId = 1;
let logged = 0;
let loaded = false;
const pending = new Map<number, (reply: Reply) => void>();
socket.addEventListener("message", (event) => {
  const reply = JSON.parse(event.data as string) as Reply;
  if (reply.id !== undefined) {
    pending.get(reply.id)?.(reply);
    pending.delete(reply.id);
    return;
  }
  if (reply.method === "Runtime.consoleAPICalled" && logged++ < 8) {
    const args = (reply.params?.["args"] ?? []) as {
      value?: string | number | boolean;
      description?: string;
    }[];
    const text = args.map((arg) => String(arg.value ?? arg.description ?? "")).join(" ");
    console.log(`[${String(reply.params?.["type"])}] ${text.slice(0, 500)}`);
  }
  if (reply.method === "Runtime.exceptionThrown") {
    console.log("[exception]", JSON.stringify(reply.params).slice(0, 1500));
  }
});

async function send(method: string, params: Record<string, unknown> = {}) {
  const id = nextId++;
  const reply = await new Promise<Reply>((done) => {
    pending.set(id, done);
    socket.send(JSON.stringify({ id, method, params }));
  });
  if (reply.error) throw new Error(`${method}: ${reply.error.message}`);
  return reply.result ?? {};
}

async function evaluate(expression: string) {
  const { result } = (await send("Runtime.evaluate", {
    expression,
    awaitPromise: true,
    returnByValue: true,
  })) as { result?: { value?: unknown; description?: string } };
  return result?.value ?? result?.description;
}

try {
  await send("Runtime.enable");
  await send("Page.enable");
  await send("Emulation.setDeviceMetricsOverride", {
    width,
    height,
    deviceScaleFactor: Number(values.scale),
    mobile: false,
  });
  for (const shot of positionals) {
    const [name = "shot", query = ""] = shot.split("::");
    const view = /^cam=([-\d.,]+)&at=([-\d.,]+)$/.exec(query);
    let ready: boolean = loaded && view !== null;
    if (ready) await evaluate(`__look([${view?.[1] ?? ""}], [${view?.[2] ?? ""}])`);
    else await send("Page.navigate", { url: `${base}?${query}` });
    for (let tries = 0; tries < 100 && !ready; tries++) {
      await sleep(250);
      ready = (await evaluate("globalThis.__ready === true")) === true;
    }
    if (!ready) console.log("not ready after 25 s");
    loaded = ready;
    await sleep(Number(values.wait));
    if (values.eval) {
      console.log("eval:", await evaluate(values.eval));
      await sleep(Number(values.after));
    }
    const { data } = (await send("Page.captureScreenshot", { format: "png" })) as { data: string };
    const file = join(outDir, `${name}.png`);
    writeFileSync(file, Buffer.from(data, "base64"));
    const stats = await evaluate("JSON.stringify(globalThis.__stats ?? null)");
    console.log(file, stats);
  }
} finally {
  socket.close();
  chrome.kill();
  await server.close();
  await sleep(300);
  rmSync(profile, { recursive: true, force: true });
}
process.exit(0);
