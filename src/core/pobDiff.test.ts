import { describe, expect, it } from "vitest";
import { changes, fmt, gearForPob, lowestMaxHit, pobVerdict } from "./pobDiff";

const labels = [
  { key: "DPS", label: "DPS" },
  { key: "Life", label: "Life" },
  { key: "TotalEHP", label: "Effective HP" },
  { key: "FireResist", label: "Fire resistance" },
  { key: "PhysicalMaximumHitTaken", label: "Max physical hit" },
  { key: "FireMaximumHitTaken", label: "Max fire hit" },
];

// Numbers taken from a real run of the engine: the test boots on a level 60 character.
const before = { DPS: 195.6, Life: 876, TotalEHP: 828, FireResist: -38, PhysicalMaximumHitTaken: 1122, FireMaximumHitTaken: 900 };
const after = { DPS: 195.6, Life: 943, TotalEHP: 1037, FireResist: 0, PhysicalMaximumHitTaken: 1272, FireMaximumHitTaken: 1400 };

describe("PoB comparison", () => {
  it("lists only the stats that moved, with lowest max hit added", () => {
    const c = changes(before, after, labels);
    expect(c.map((x) => x.key)).toEqual(["Life", "TotalEHP", "FireResist", "LowestMaxHit", "PhysicalMaximumHitTaken", "FireMaximumHitTaken"]);
    expect(c.find((x) => x.key === "FireResist")?.delta).toBe(38);
    // Fire was the weakest (900); now physical is (1272).
    expect(c.find((x) => x.key === "LowestMaxHit")).toMatchObject({ before: 900, after: 1272 });
  });

  it("finds the lowest max hit", () => {
    expect(lowestMaxHit(before)).toBe(900);
    expect(lowestMaxHit({})).toBeUndefined();
  });

  it("gives Hardcore-minded verdicts", () => {
    expect(pobVerdict(before, after)).toBe("better");
    expect(pobVerdict(after, before)).toBe("worse");
    expect(pobVerdict(before, { ...before, DPS: 300, TotalEHP: 700 })).toBe("risky");
    expect(pobVerdict(before, { ...before, DPS: 150, TotalEHP: 1000 })).toBe("safer");
    expect(pobVerdict(before, { ...before, Life: 877 })).toBe("same");
  });

  it("formats numbers and percentages", () => {
    expect(fmt("Life", 943.4)).toBe("943");
    expect(fmt("FireResist", 5.25)).toBe("5.3%");
    expect(fmt("FireResist", 75)).toBe("75%");
  });

  it("maps our slots to Path of Building's", () => {
    expect(gearForPob({ Ring: ["a", "b"], Weapon: ["w"], "Off Hand": ["o"], Boots: ["x"] })).toEqual([
      { slot: "Boots", text: "x" },
      { slot: "Ring 1", text: "a" },
      { slot: "Ring 2", text: "b" },
      { slot: "Weapon 1", text: "w" },
      { slot: "Weapon 2", text: "o" },
    ]);
  });
});
