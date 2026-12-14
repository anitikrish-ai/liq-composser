/** Where a drop lands on the icon, in layout units: percent of the icon, from its centre. */
export interface LayoutPoint {
  x: number;
  y: number;
}

export interface ClientRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

const clamp = (v: number) => Math.min(100, Math.max(-100, Math.round(v * 10) / 10));

export function layoutPointFromRect(rect: ClientRect, clientX: number, clientY: number): LayoutPoint | null {
  if (rect.width <= 0 || rect.height <= 0) return null;
  return {
    x: clamp(((clientX - rect.left) / rect.width - 0.5) * 100),
    y: clamp(((clientY - rect.top) / rect.height - 0.5) * 100),
  };
}
