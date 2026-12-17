import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { campaignBonus } from "./campaign";
import { DEFAULT_WEIGHTS } from "./compare";
import { parseItem } from "./parseItem";
import { compareWithCaps, DEFAULT_PLANNER, gearTotals, plan, swapWarnings } from "./planner";

const fx = (n: string) => readFileSync(join(__dirname, "__fixtures__", n), "utf8");
const boots = parseItem(fx("rare-boots-plain.txt")); // fire 38, lightning 22, life 64
const body = parseItem(fx("rare-body-advanced.txt")); // ES 252 (property), cold 31, int 33, +12% all ele (rune)
const ring = parseItem(fx("magic-ring-plain.txt")); // fire 25 (implicit), cold 31, life 64

describe("planner", () => {
  it("adds up gear, counting all-elemental for each element and ES from the property", () => {
    const t = gearTotals([boots, body, ring]);
    expect(t.res).toEqual({ fire: 38 + 12 + 25, cold: 31 + 12 + 31, lightning: 22 + 12, chaos: 0 });
    expect(t.attr.intelligence).toBe(33);
    expect(t.life).toBe(192);
    expect(t.energyShield).toBe(252);
  });

  it("applies other sources, the penalty and the cap", () => {
    const s = { ...DEFAULT_PLANNER, otherRes: { ...DEFAULT_PLANNER.otherRes, lightning: 30 } };
    // Act 2 (-10% elemental) with Garukhan's +10% lightning done.
    const r = plan([boots, body, ring], s, campaignBonus({ "a2-garukhan": true }, "act2"));
    const fire = r.res.find((x) => x.name === "fire")!;
    expect(fire.total).toBe(65);
    expect(fire.margin).toBe(-10);
    expect(r.res.find((x) => x.name === "lightning")!.total).toBe(64);
    expect(r.res.find((x) => x.name === "chaos")!.total).toBe(0); // no penalty on chaos
  });

  it("warns when a swap drops a resistance below the cap", () => {
    const s = { ...DEFAULT_PLANNER, otherRes: { fire: 40, cold: 10, lightning: 60, chaos: 0 } };
    const noRes = parseItem(fx("rare-boots-plain.txt").replace("+38% to Fire Resistance\n", "").replace("+64 to maximum Life", "+120 to maximum Life"));
    const before = plan([boots, body, ring], s);
    const after = plan([noRes, body, ring], s);
    const w = swapWarnings(before, after);
    expect(w.some((x) => x.startsWith("Fire resistance would fall to 77%"))).toBe(false); // 115 -> 77: still capped
    const tight = { ...s, otherRes: { ...s.otherRes, fire: 0 } };
    const w2 = swapWarnings(plan([boots, body, ring], tight), plan([noRes, body, ring], tight));
    expect(w2[0]).toBe("Fire resistance would fall to 37% (cap 75%, 38% short).");
  });

  it("ignores resistance above the cap when comparing", () => {
    const s = { ...DEFAULT_PLANNER, otherRes: { fire: 60, cold: 10, lightning: 60, chaos: 0 } };
    // Swapping in boots without fire: fire goes 135 -> 97, still over 75: no loss counted.
    const noFire = parseItem(fx("rare-boots-plain.txt").replace("+38% to Fire Resistance\n", ""));
    const c = compareWithCaps(noFire, boots, DEFAULT_WEIGHTS, plan([boots, body, ring], s), plan([noFire, body, ring], s));
    expect(c.score).toBe(0);
    expect(c.verdict).toBe("similar");
  });
});

describe("campaign", () => {
  it("adds ticked rewards and tattoo choices", () => {
    const b = campaignBonus({ "a1-beira": true, "a1-candlemass": true, "a4-tawhoa": "dex", "a4-ngamahu": "fire", "a1-crowbell": true }, "maps");
    expect(b.res.cold).toBe(10);
    expect(b.res.fire).toBe(5);
    expect(b.attr.dexterity).toBe(5);
    expect(b.life).toBe(20);
    expect(b.passivePoints).toBe(2);
    expect(b.penalty).toBe(-60);
  });
});
