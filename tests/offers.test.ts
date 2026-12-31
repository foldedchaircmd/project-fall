import { describe, expect, it } from "vitest";
import { offer, tickPacts } from "../src/sim/pacts";
import { createWorld } from "../src/sim/world";

describe("queued offers", () => {
  it("only counts down the offer on screen, and drops an alliance offer once at war", () => {
    const w = createWorld({ seed: 7, playerName: "Rome", opponents: 5, width: 480, height: 270 });
    offer(w, 1, "alliance", "a");
    offer(w, 2, "alliance", "b");
    const step = (n: number) => { for (let i = 0; i < n; i++) { w.tick++; tickPacts(w); } };
    step(299);
    expect(w.offers.map((o) => o.from)).toEqual([1, 2]);
    step(1);
    expect(w.offers.map((o) => o.from)).toEqual([2]);
    expect(w.offers[0].until - w.tick).toBe(300);
    w.wars.push({ by: 2, on: 0, reason: "test", since: w.tick, from: w.tick, wave: 0 });
    step(1);
    expect(w.offers).toEqual([]);
  });
});
