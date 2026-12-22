import type { Screen } from "./state.ts";

export function make<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = "",
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  if (className) element.className = className;
  element.append(...children);
  return element;
}

export function makeButton(
  className: string,
  onClick: () => void,
  ...children: (Node | string)[]
): HTMLButtonElement {
  const button = make("button", className, ...children);
  button.type = "button";
  button.addEventListener("click", () => {
    if (button.getAttribute("aria-disabled") !== "true") onClick();
  });
  return button;
}

export function makeScreen(className: string, label: string): HTMLElement {
  const screen = make("section", `screen ${className}`);
  screen.setAttribute("aria-label", label);
  screen.tabIndex = -1;
  screen.inert = true;
  return screen;
}

export function show(screens: readonly Screen[], shown: Screen, focus: boolean): void {
  for (const screen of screens) {
    screen.element.classList.toggle("shown", screen === shown);
    screen.element.inert = screen !== shown;
  }
  if (focus) shown.element.focus({ preventScroll: true });
}

export function setText(element: Element, text: string): void {
  if (element.textContent !== text) element.textContent = text;
}

export function setAttribute(element: Element, name: string, value: string): void {
  if (element.getAttribute(name) !== value) element.setAttribute(name, value);
}
