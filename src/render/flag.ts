/** Cloth stirring in a light breeze: drawn column by column, still at the pole and loosest at the fly end. */
export interface Cloth { color: string; trim?: string; edge?: string; /** Rise and fall at the fly end, in cells. */ sway?: number }

/** (x, y) is the top of the hoist in screen pixels; cell is the size of one art pixel there. */
export function drawFlag(ctx: CanvasRenderingContext2D, x: number, y: number, cols: number, rows: number, cell: number, seed: number, { color, trim, edge, sway = 1 }: Cloth): void {
  const time = (performance.now() / 1000) * Math.PI * 2 * 1.6 + seed * 0.7;
  const columns = [...Array(cols).keys()].map((i) => [Math.round(x + i * cell), Math.round(y + Math.round((Math.sin(time - i * 0.7) * sway * i) / (cols - 1)) * cell)]);
  const wide = Math.ceil(cell), high = Math.ceil(rows * cell);
  const paint = (fill: string, grow: number, h: number) => { ctx.fillStyle = fill; for (const [cx, cy] of columns) ctx.fillRect(cx - grow, cy - grow, wide + grow * 2, h + grow * 2); };
  if (edge) paint(edge, 1, high);
  paint(color, 0, high);
  if (trim) paint(trim, 0, Math.ceil(cell));
}
