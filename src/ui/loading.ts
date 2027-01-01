/** Full-screen cover shown while a match is built, over a red-washed copy of the theatre map. */
import "./loading.css";

/** Two laurel branches: pairs of leaves up a circular stem, the right side mirrored from the left. */
const branch = [...Array(8).keys()].map((i) => {
  const turn = 108 + i * 19, rad = (turn * Math.PI) / 180, size = 1 - i * 0.045;
  const at = `translate(${(40 * Math.cos(rad)).toFixed(1)} ${(40 * Math.sin(rad)).toFixed(1)})`;
  return [-38, 34].map((lean) => `<path transform="${at} rotate(${turn + 90 + lean}) scale(${size.toFixed(2)})" d="M0 0Q8-7 19 0Q8 7 0 0Z"/>`).join("");
}).join("") + `<path class="stem" d="M-4 40A40 40 0 0 1-20-35"/>`;
const WREATH = `<svg viewBox="-60 -58 120 112" aria-hidden="true"><g>${branch}</g><g transform="scale(-1 1)">${branch}</g><circle cy="41" r="4"/></svg>`;

const e2e = () => /[?&]e2e/.test(location.search);

/** Resolves once the browser has painted. */
export const nextPaint = () => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())));

export class LoadingScreen {
  private readonly root = document.createElement("div");
  private stage = "";
  private since = performance.now();

  constructor(nation: string, details: string[], map?: HTMLCanvasElement) {
    this.root.id = "loading-screen";
    this.root.innerHTML = `<h1>Project Frontline</h1>
      <div class="arms">${WREATH}<h2></h2></div>
      <div class="load"><p role="status"></p><div class="bar" role="progressbar" aria-valuemin="0" aria-valuemax="100"><i></i></div></div>`;
    this.root.querySelector("h2")!.textContent = nation;
    for (const line of details) this.root.querySelector(".arms")!.appendChild(document.createElement("div")).textContent = line;
    if (map) { map.removeAttribute("id"); map.className = "theatre"; this.root.prepend(map); }
    document.body.appendChild(this.root);
  }

  /** Name the next step, and wait until it is on screen so the work that follows cannot hide it. */
  setStage(text: string, fraction: number): Promise<void> {
    // With ?e2e, report how long each step took.
    if (e2e() && this.stage) console.info(`[load] ${this.stage}: ${Math.round(performance.now() - this.since)} ms`);
    this.stage = text;
    this.since = performance.now();
    this.root.querySelector("p")!.textContent = text;
    this.root.querySelector(".bar")!.setAttribute("aria-valuenow", String(Math.round(fraction * 100)));
    this.root.querySelector("i")!.style.transform = `scaleX(${fraction})`;
    return nextPaint();
  }

  /** Fill the bar and fade away. */
  finish(): void {
    void this.setStage("Ready", 1);
    this.root.classList.add("done");
    setTimeout(() => this.dispose(), 200);
  }

  dispose(): void { this.root.remove(); }
}
