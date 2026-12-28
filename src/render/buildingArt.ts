/** Original pixel buildings in three growth stages, lit from the left. Painted into a W x H footprint. */
export type Art = "house" | "market" | "workshop" | "barn" | "hall";
type G = CanvasRenderingContext2D;

export function paintBuilding(g: G, kind: Art, stage: number, W: number, H: number): void {
  const r = (c: string, x: number, y: number, w: number, h: number) => { g.fillStyle = c; g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); };
  const poly = (c: string, pts: number[][]) => { g.fillStyle = c; g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.fill(); };
  /** Hip roof: lit left end, rows of tiles (or straw), ridge and eave shadow. */
  const roof = (x: number, y: number, w: number, h: number, thatch = false) => {
    const [base, lit, dark] = thatch ? ["#b8944f", "#d4b46c", "#86682f"] : ["#b4593a", "#d27a4c", "#813a29"];
    const hip = Math.min(w * 0.22, h);
    poly(base, [[x, y + h], [x + hip, y], [x + w - hip, y], [x + w, y + h]]);
    poly(lit, [[x, y + h], [x + hip, y], [x + hip * 1.5, y + h]]);
    poly(dark, [[x + w, y + h], [x + w - hip, y], [x + w - hip * 1.5, y + h]]);
    for (let row = y + 3; row < y + h; row += 3) {
      const inset = hip * (1 - (row - y) / h);
      r(dark, x + inset, row, w - inset * 2, 1);
      if (!thatch) for (let k = x + inset + ((row / 3) % 2) * 2; k < x + w - inset - 1; k += 4) r(lit, k, row - 2, 1, 2);
    }
    r("#e8a878", x + hip, y, w - hip * 2, 1);
    r("#3a2a1c", x, y + h, w, 1);
  };
  const window_ = (x: number, y: number) => { r("#7a2f24", x - 1, y - 1, 6, 7); r("#2e3a46", x, y, 4, 5); r("#cfd8dc", x + 1.5, y, 1, 5); };
  const door = (x: number, y: number, w: number, h: number) => {
    r("#d8d0bc", x - 1, y, w + 2, h); r("#d8d0bc", x, y - 1, w, 1);
    r("#5a3b22", x, y + 1, w, h - 1); r("#3a2a1c", x + w / 2, y + 1, 1, h - 1);
  };
  /** Front wall with a shaded right end and a fieldstone base. */
  const wall = (x: number, y: number, w: number, h: number, rough = false) => {
    r(rough ? "#9b7648" : "#e9e0c9", x, y, w, h);
    r(rough ? "#76552f" : "#c4b89c", x + w * 0.74, y, w * 0.26, h);
    if (rough) for (let k = x + 3; k < x + w; k += 4) r("#6a4a28", k, y, 1, h);
    else for (let i = 0, k = x; k < x + w - 2; i++, k += 4) { r(i % 2 ? "#a59e90" : "#8d877b", k, y + h - 4, 3, 2); r(i % 2 ? "#8d877b" : "#b8b1a2", k + 2, y + h - 2, 3, 2); }
    r("#3a2a1c", x, y + h, w, 1);
  };
  const awning = (x: number, y: number, w: number, c: string) => {
    for (let k = 0; k < w; k += 3) r(k % 6 ? "#efe6cc" : c, x + k, y, 3, 4);
    r("#5a3b22", x, y + 4, 1, 6); r("#5a3b22", x + w - 1, y + 4, 1, 6);
  };
  const barrel = (x: number, y: number) => { r("#8a5c30", x, y, 4, 5); r("#3a2a1c", x, y + 1, 4, 1); r("#3a2a1c", x, y + 3, 4, 1); };
  const ground = H - 2;

  if (kind === "house") {
    if (stage === 0) {
      wall(W * 0.2, ground - H * 0.3, W * 0.6, H * 0.3, true);
      door(W * 0.45, ground - H * 0.22, W * 0.1, H * 0.22);
      roof(W * 0.14, H * 0.3, W * 0.72, H * 0.38, true);
      return;
    }
    const tall = stage === 2, top = tall ? H * 0.38 : H * 0.54;
    wall(W * 0.08, top, W * 0.7, ground - top);
    door(W * 0.24, ground - H * 0.24, W * 0.12, H * 0.24);
    window_(W * 0.46, ground - H * 0.2); window_(W * 0.62, ground - H * 0.2);
    if (tall) {
      for (const x of [0.16, 0.36, 0.56]) window_(W * x, top + 4);
      r("#7a2f24", W * 0.06, top + H * 0.22, W * 0.74, 2);
      for (let k = W * 0.08; k < W * 0.78; k += 4) r("#7a2f24", k, top + H * 0.15, 1, H * 0.07);
    }
    roof(W * 0.02, tall ? H * 0.02 : H * 0.14, W * 0.82, top - (tall ? H * 0.02 : H * 0.14));
    awning(W * 0.74, ground - H * 0.3, W * 0.24, "#c9d3d6");
    barrel(W * 0.82, ground - 5);
    if (tall) for (let k = 0; k < 14; k++) r(k % 2 ? "#5f8040" : "#41692f", W * 0.08 + (k % 3) * 2, ground - k * 2, 3, 2);
  } else if (kind === "market") {
    r("#cfc6ab", 0, H * 0.3, W, H * 0.7);
    for (let y = H * 0.34; y < H; y += 5) for (let x = (y % 2) * 3; x < W; x += 7) r("#b5ac92", x, y, 4, 2);
    if (stage > 0) {
      wall(W * 0.1, H * 0.34, W * 0.8, H * 0.24);
      for (let x = 0.18; x < 0.8; x += 0.18) door(W * x, H * 0.4, W * 0.09, H * 0.18);
      roof(W * 0.04, stage === 2 ? H * 0.02 : H * 0.1, W * 0.92, stage === 2 ? H * 0.32 : H * 0.24);
    }
    awning(W * 0.06, H * 0.66, W * 0.3, "#3f6ea5"); awning(W * 0.62, H * 0.66, W * 0.3, "#b8452f");
    for (const x of [0.1, 0.2, 0.66, 0.78]) r("#d9a23a", W * x, H * 0.84, 4, 3);
    barrel(W * 0.46, H * 0.74);
  } else if (kind === "workshop") {
    wall(W * 0.06, H * 0.5, W * 0.6, ground - H * 0.5, stage === 0);
    door(W * 0.18, ground - H * 0.28, W * 0.2, H * 0.28);
    window_(W * 0.48, H * 0.64);
    roof(W * 0.02, H * 0.2, W * 0.68, H * 0.3, stage === 0);
    r("#8d877b", W * 0.72, H * 0.14, W * 0.14, ground - H * 0.14); r("#a5483a", W * 0.7, H * 0.12, W * 0.18, 3);
    r("#e8913a", W * 0.75, ground - 7, W * 0.08, 5);
    for (const [x, y] of [[0.79, 0.06], [0.84, 0.01]]) r("#d8d8d8aa", W * x, H * y, 4, 3);
    barrel(W * 0.9, ground - 5);
  } else if (kind === "barn") {
    wall(W * 0.1, H * 0.48, W * 0.64, ground - H * 0.48, true);
    door(W * 0.3, ground - H * 0.36, W * 0.24, H * 0.36);
    roof(W * 0.04, H * 0.1, W * 0.76, H * 0.38, stage < 2);
    for (const [x, y] of [[0.78, 0.8], [0.86, 0.82], [0.81, 0.7]]) { r("#d4b04e", W * x, H * y, 8, 6); r("#a8862f", W * x, H * y + 3, 8, 1); }
  } else {
    const top = H * (stage === 2 ? 0.42 : 0.5);
    r("#bdb6a4", 0, ground - 3, W, 4);
    wall(W * 0.08, top, W * 0.84, ground - 3 - top);
    if (stage > 0) for (let x = 0.12; x < 0.9; x += 0.15) { r("#f4efe0", W * x, top + 2, 4, ground - top - 6); r("#a59e90", W * x + 3, top + 2, 1, ground - top - 6); }
    door(W * 0.45, ground - H * 0.3, W * 0.1, H * 0.27);
    roof(W * 0.03, H * 0.18, W * 0.94, top - H * 0.18);
    if (stage === 2) { poly("#d27a4c", [[W * 0.38, H * 0.18], [W * 0.5, 0], [W * 0.62, H * 0.18]]); r("#e9e0c9", W * 0.38, H * 0.18, W * 0.24, H * 0.1); window_(W * 0.48, H * 0.19); }
    for (const x of [0.02, 0.92]) r(stage > 0 ? "#3f6ea5" : "#a57a43", W * x, top - 2, W * 0.05, H * 0.2);
  }
}
