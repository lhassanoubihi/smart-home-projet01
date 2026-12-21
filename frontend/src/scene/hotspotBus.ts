const pins = new Map<string, HTMLElement>();
export const plotOffset = { y: 0 };

export function registerPin(id: string, element: HTMLElement | null): void {
  if (element) pins.set(id, element);
  else pins.delete(id);
}
export function getPins(): ReadonlyMap<string, HTMLElement> { return pins; }
export function clearPins(): void { pins.clear(); }
