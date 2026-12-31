/** Map markers fade against the furthest zoom-out, so every map and screen size behaves alike. */
export const ramp = (v: number, from: number, to: number) => Math.max(0, Math.min(1, (v - from) / (to - from)));

export function markerZoom(scale: number, grid: { width: number; height: number }, width: number, height: number) {
  const floor = Math.min(1, width / grid.width, height / grid.height, (0.7 * width) / (Math.min(grid.width, 320) + grid.height));
  const z = Math.log2(scale / floor); // 0 = fully zoomed out, 1 = twice as close
  return { symbol: ramp(z, 0.05, 0.45), capital: ramp(z, 0.2, 0.55), town: ramp(z, 0.45, 1), size: 0.65 + 0.35 * ramp(z, 0.3, 2.5) };
}
