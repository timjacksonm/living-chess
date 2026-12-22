import type { Animal } from "./words.ts";

interface Silhouette {
  readonly width: number;
  readonly body: string;
  readonly limbs: readonly (readonly [path: string, thickness: number])[];
}

const SILHOUETTES: Record<Exclude<Animal, "lion">, Silhouette> = {
  meerkat: {
    width: 44,
    body: "M20 13C21 7 27 4 32 7C34 8 36 11 41 13C43 14 42 16 40 17C36 18 33 19 31 20C31 25 33 30 33 38C34 48 33 58 30 64L31 74L38 75C40 76 40 78 38 78L25 78C20 78 17 75 16 70C13 60 14 48 17 38C19 30 21 24 20 13Z",
    limbs: [
      ["M29 32C33 36 35 41 36 48", 3.6],
      ["M18 73C13 77 8 77 3 75", 3],
    ],
  },
  mongoose: {
    width: 112,
    body: "M34 47C40 38 52 37 62 41C70 44 78 43 84 39C87 33 93 31 98 34C101 37 105 39 109 42C111 43 110 46 107 46C102 47 98 49 94 50C91 54 88 57 85 59L86 72L91 75L91 78L82 78L79 62C70 64 58 63 51 61C48 65 45 67 43 69L43 74L48 76L48 78L38 78L37 67C35 64 33 62 32 60C27 63 24 65 20 67C13 71 6 72 1 68C5 67 8 64 12 60C19 53 26 48 34 47Z",
    limbs: [
      ["M75 58L71 68L69 76L73 76.5", 4],
      ["M50 58L55 66L51 71L53 76.5L57 76.5", 4],
    ],
  },
  okapi: {
    width: 78,
    body: "M12 38C15 32 23 31 31 31C38 30 43 27 47 21C50 15 53 11 56 9L52 2C57 2 60 5 61 8L62 2L64.5 2L64.5 8C67 10 69 14 73 19C75 21 74 24 71 24C67 24 64 22 61 20C59 27 57 35 53 42C52 46 50 49 48 51L16 50C12 47 11 42 12 38Z",
    limbs: [
      ["M49 46L49 58M49 60.5L49.5 75.5", 4.4],
      ["M43 47L41 58M41 60.5L41 75.5", 4],
      ["M17 45L15 54M15 56L16 60M16 62L16 65M16 67L16 75.5", 5],
      ["M24 47L24 54M24 56L25 60M25 62L25 65M25 67L25 75.5", 4.4],
      ["M12 38C8 42 8 48 8 54", 1.8],
    ],
  },
  mandrill: {
    width: 88,
    body: "M12 40C15 32 25 28 36 27C42 20 48 12 57 9C64 7 70 10 72 15C73 18 77 17 77 21C80 24 83 27 85 30C87 32 86 36 82 37C77 38 73 37 70 36C68 41 66 45 63 48L62 60L62 72L68 75L68 78L56 78L54 62L50 51C43 54 36 54 31 53C29 58 27 61 25 63L25 73L31 75L31 78L18 78L17 63L18 53C12 50 10 46 12 40ZM71 23L79 32L80.5 31L73 22.5Z",
    limbs: [
      ["M46 48L43 62L42 75L46 76", 5.4],
      ["M28 50L35 60L33 68L34 76L38 76", 5],
      ["M14 38C11 35 10 32 11 28", 3.4],
    ],
  },
  elephant: {
    width: 104,
    body: "M13 42C12 26 26 17 42 18C50 18 55 16 60 14C68 9 80 12 84 21C87 27 87 34 87 42C87 50 88 56 89 61C90 67 95 67 96 61L100 62C100 74 85 76 82 64C80 58 79 53 76 49C73 51 70 51 67 50L67 77L54 77L53 57C46 60 39 60 34 57L34 77L21 77L20 57C15 53 13 48 13 42ZM63 20C51 21 48 38 59 48C62 47 65 44 67 40C64 43 62 44 60 44C53 37 54 26 63 20Z",
    limbs: [
      ["M13 38C8 44 9 50 8 57", 2.2],
      ["M81 47C85 52 91 53 95 49", 2.6],
      ["M46 54L46 73", 8],
    ],
  },
  lioness: {
    width: 114,
    body: "M18 38C19 31 29 28 42 30C54 32 64 32 72 28C77 23 82 19 88 18C88 13 93.5 13 94 18.5C97 20 99 23 103 25C105.5 26.5 105.5 30 104 32.5C102 36 97 36 93 36.5C90 40 86 45 82 49L84 62L88 73L93 75L93 78L83 78L77 63L71 50C62 53 50 51 43 47C41 54 36 60 32 64L32 73L37 75L37 78L27 78L24 64L26 53C19 50 16 44 18 38Z",
    limbs: [
      ["M69 48L65 62L59 75L64 76", 6],
      ["M38 50L46 60L43 68L47 75L51 76", 5.6],
      ["M20 34C10 36 13 50 7 58", 2.6],
      ["M7 58L4 62", 5],
    ],
  },
};

const ICONS = {
  moves: "M5 6h2M10 6h9M5 12h2M10 12h9M5 18h2M10 18h9",
  undo: "M8.5 5L4.5 9L8.5 13M4.5 9H14a5 5 0 0 1 0 10H9",
  hint: "M9 16.5c0-2-3-3.5-3-7a6 6 0 0 1 12 0c0 3.5-3 5-3 7zM9.5 19.5h5M10.5 22h3",
  view: "M12 4a8 8 0 1 0 8 8M12 1l3 3l-3 3M12 12m-2 0a2 2 0 1 0 4 0a2 2 0 1 0-4 0",
  calm: "M9.5 6l6 6l-6 6",
  swift: "M6.5 6l6 6l-6 6M12.5 6l6 6l-6 6",
  instant: "M4 6l6 6l-6 6M9.5 6l6 6l-6 6M15 6l6 6l-6 6",
  sound: "M4 9.5h3.5l4.5-4v13l-4.5-4H4zM15.5 9a4 4 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11",
  muted: "M4 9.5h3.5l4.5-4v13l-4.5-4H4zM16 9.5l5 5M21 9.5l-5 5",
  leave: "M13 4H5v16h8M10 12h10M16.5 8.5L20 12l-3.5 3.5",
} as const;

export type Icon = keyof typeof ICONS;

const SVG = "http://www.w3.org/2000/svg";

function makePath(d: string): SVGPathElement {
  const path = document.createElementNS(SVG, "path");
  path.setAttribute("d", d);
  return path;
}

function makeSvg(className: string, width: number, height: number): SVGSVGElement {
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("class", className);
  svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
  svg.setAttribute("aria-hidden", "true");
  return svg;
}

export function drawAnimal(animal: Animal): SVGSVGElement {
  const { width, body, limbs } = SILHOUETTES[animal === "lion" ? "lioness" : animal];
  const svg = makeSvg("animal", width, 80);
  svg.append(makePath(body));
  for (const [d, thickness] of limbs) {
    const limb = makePath(d);
    limb.setAttribute("class", "limb");
    limb.setAttribute("stroke-width", String(thickness));
    svg.append(limb);
  }
  return svg;
}

export function drawIcon(icon: Icon): SVGSVGElement {
  const svg = makeSvg("icon", 24, 24);
  svg.append(makePath(ICONS[icon]));
  return svg;
}

export function redrawIcon(svg: SVGSVGElement, icon: Icon): void {
  const path = svg.firstElementChild;
  if (path && path.getAttribute("d") !== ICONS[icon]) path.setAttribute("d", ICONS[icon]);
}
