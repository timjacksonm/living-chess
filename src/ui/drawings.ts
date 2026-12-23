import outlines from "./silhouettes.json" with { type: "json" };
import type { Animal } from "./words.ts";

const SILHOUETTES: Record<Animal, { width: number; body: string }> = outlines;

const ICONS = {
  menu: "M4 7h16M4 12h16M4 17h16",
  close: "M6 6l12 12M18 6L6 18",
  taunt:
    "M4 6c5-2.5 11-2.5 16 0c1.2 8.5-3 14-8 14S2.8 14.5 4 6zM6.8 5l1.9 5.5l2-6.2M13.3 4.3l2 6.2l1.9-5.5M8.4 18.7l1.3-3.6l1.3 4.6M13 19.7l1.3-4.6l1.3 3.6",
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
  const { width, body } = SILHOUETTES[animal];
  const svg = makeSvg("animal", width, 80);
  svg.append(makePath(body));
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
