import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { evaluate } from "./evaluate";
import { GameData, parseDataLine, stripMarkup } from "./gameData";
import { parseItem } from "./parseItem";

const root = join(__dirname, "..", "..");
const fixture = (name: string) => readFileSync(join(__dirname, "__fixtures__", name), "utf8");
let data: GameData;

beforeAll(() => {
  data = new GameData(JSON.parse(readFileSync(join(root, "public", "data", "poe2-data.json"), "utf8")));
});

describe("data text", () => {
  it("strips markup", () => {
    expect(stripMarkup("+(31-35)% to [Resistances|Cold Resistance]")).toBe("+(31-35)% to Cold Resistance");
    expect(stripMarkup("+(6-10) to [Evasion] Rating")).toBe("+(6-10) to Evasion Rating");
  });

  it("turns ranges and fixed numbers into templates", () => {
    expect(parseDataLine("Adds 1 to (4-6) Lightning Damage")).toEqual({
      template: "Adds # to # Lightning Damage",
      ranges: [
        { min: 1, max: 1 },
        { min: 4, max: 6 },
      ],
    });
  });
});

describe("evaluate", () => {
  it("finds the base inside a magic item's name", () => {
    expect(data.findBase("Stout Ruby Ring of the Polar Bear")?.name).toBe("Ruby Ring");
  });

  it("rates an advanced-copy rare", () => {
    const ev = evaluate(parseItem(fixture("rare-body-advanced.txt")), data);
    expect(ev.base?.name).toBe("Sacramental Robe");
    const summary = ev.affixes.map((a) => [a.match?.name, a.slot, a.rollPercent]);
    expect(summary).toEqual([
      ["Resplendent", "prefix", 40],
      ["Stout", "prefix", 21],
      ["of the Polar Bear", "suffix", 0],
      ["of the Virtuoso", "suffix", 100],
    ]);
    expect(ev.affixes[0].tierRank).toBe(1);
    // Item level 81 allows "of the Genius"? No: that Intelligence tier is helmet-only.
    expect(ev.affixes[3].bestAtItemLevel).toBeUndefined();
    // Stout (level 33) on an item level 81 robe: better life tiers are available.
    expect(ev.affixes[1].bestAtItemLevel?.level).toBeGreaterThan(33);
    expect(ev.prefixes).toEqual({ used: 2, max: 3 });
    expect(ev.suffixes).toEqual({ used: 2, max: 3 });
    expect(ev.warnings.some((w) => w.startsWith("Corrupted"))).toBe(true);
    expect(ev.candidates).toEqual([]); // corrupted
  });

  it("resolves slots and suggests open mods on a plain-copy rare", () => {
    const ev = evaluate(parseItem(fixture("rare-boots-plain.txt")), data);
    expect(ev.base?.name).toBe("Sekhema Sandals");
    expect(ev.affixes.map((a) => a.slot)).toEqual(["prefix", "prefix", "suffix", "suffix"]);
    expect(ev.affixes[0].match?.name).toBe("Cheetah's");
    // One prefix and one suffix are open; life and the two resistances can't roll again.
    expect(ev.candidates.length).toBeGreaterThan(0);
    const texts = ev.candidates.map((c) => c.best.display);
    expect(texts.some((t) => t.includes("Cold Resistance"))).toBe(true);
    expect(texts.some((t) => t.includes("to maximum Life"))).toBe(false);
    expect(texts.some((t) => t.includes("Fire Resistance"))).toBe(false);
    // Item level 79 caps candidates below level-80+ tiers.
    expect(ev.candidates.every((c) => c.best.level <= 79)).toBe(true);
  });

  it("handles hybrid and two-value mods on a weapon", () => {
    const ev = evaluate(parseItem(fixture("rare-weapon-hybrid.txt")), data);
    expect(ev.affixes.map((a) => a.match?.name)).toEqual(["Tyrannical", "Dictator's", "of Celebration", "Crackling"]);
    expect(ev.affixes[0].tierRank).toBe(2);
    expect(ev.affixes[3].match?.id).toMatch(/TwoHand/);
    expect(ev.prefixes.used).toBe(3);
    expect(ev.candidates.every((c) => c.slot === "suffix")).toBe(true);
  });
});
