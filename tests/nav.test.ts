import { describe, expect, it } from "vitest";
import { Nav } from "../src/ui/nav";

describe("side window navigation", () => {
  it("steps back one level and ends closed", () => {
    const nav = new Nav();
    nav.open("recruit", 2);
    nav.push("nation", 3);
    nav.back();
    expect(nav.top).toMatchObject({ kind: "recruit", id: 2 });
    nav.back();
    expect(nav.top).toBeUndefined();
    nav.back();
    expect(nav.depth).toBe(0);
  });

  it("swaps tabs in place and never loops through a page already visited", () => {
    const nav = new Nav();
    nav.open("town", 1);
    nav.swap("recruit", 1);
    expect(nav.depth).toBe(1);
    nav.push("nation", 3);
    nav.push("diplomacy");
    nav.push("nation", 3);
    expect(nav.depth).toBe(2);
    nav.open("diplomacy");
    expect(nav.depth).toBe(1);
  });
}
);
