import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { compareItems, DEFAULT_WEIGHTS, itemStats, pickSlot, slotFor, slotsFor, statKey } from "./compare";
import { parseItem } from "./parseItem";

const fixture = (name: string) => readFileSync(join(__dirname, "__fixtures__", name), "utf8");

describe("compare", () => {
  const boots = parseItem(fixture("rare-boots-plain.txt"));

  it("adds up stats by template", () => {
    const stats = itemStats(boots);
    expect(stats.get(statKey("+# to maximum Life"))?.amount).toBe(64);
    expect(stats.get(statKey("#% increased Movement Speed"))?.amount).toBe(30);
  });

  it("scores a straight upgrade as better", () => {
    const better = parseItem(fixture("rare-boots-plain.txt").replace("+64 to maximum Life", "+90 to maximum Life"));
    const c = compareItems(better, boots, DEFAULT_WEIGHTS);
    expect(c.verdict).toBe("better");
    expect(c.score).toBe(26);
    expect(c.diffs).toHaveLength(1);
  });

  it("weighs trade-offs", () => {
    // Lose 10% movement speed (-40), gain 30 life (+30): worse overall by default weights.
    const swap = parseItem(
      fixture("rare-boots-plain.txt")
        .replace("30% increased Movement Speed", "20% increased Movement Speed")
        .replace("+64 to maximum Life", "+94 to maximum Life"),
    );
    const c = compareItems(swap, boots, DEFAULT_WEIGHTS);
    expect(c.score).toBe(-10);
    expect(c.verdict).toBe("worse");
    expect(c.diffs[0].label).toBe("#% increased Movement Speed");
  });

  it("maps item classes to slots", () => {
    expect(slotFor("Boots")).toBe("Boots");
    expect(slotFor("Two Hand Maces")).toBe("Weapon");
    expect(slotFor("Foci")).toBe("Off Hand");
    expect(slotFor("Charms")).toBeUndefined();
  });
});

describe("off hand weapons", () => {
  it("lets one-handed weapons go in either hand, but not two-handers or shields", () => {
    expect(slotsFor("Daggers")).toEqual(["Weapon", "Off Hand"]);
    expect(slotsFor("One Hand Maces")).toEqual(["Weapon", "Off Hand"]);
    expect(slotsFor("Two Hand Maces")).toEqual(["Weapon"]);
    expect(slotsFor("Bows")).toEqual(["Weapon"]);
    expect(slotsFor("Shields")).toEqual(["Off Hand"]);
  });

  it("fills an empty off hand when dual wielding, otherwise the main hand", () => {
    expect(pickSlot({}, "d", "Daggers", undefined)).toBe("Weapon");
    expect(pickSlot({ Weapon: ["a"] }, "d", "Daggers", "Daggers")).toBe("Off Hand");
    expect(pickSlot({ Weapon: ["a"] }, "d", "Daggers", "Two Hand Maces")).toBe("Weapon");
    expect(pickSlot({ Weapon: ["a"], "Off Hand": ["b"] }, "d", "Daggers", "Daggers")).toBe("Weapon");
    expect(pickSlot({ Weapon: ["a"], "Off Hand": ["d"] }, "d", "Daggers", "Daggers")).toBe("Off Hand");
  });
});
