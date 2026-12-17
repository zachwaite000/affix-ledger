import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parseItem, parseStatLine } from "./parseItem";

const fixture = (name: string) => readFileSync(join(__dirname, "__fixtures__", name), "utf8");

describe("parseStatLine", () => {
  it("keeps the roll and records its range", () => {
    const s = parseStatLine("+64(60-69) to maximum Life");
    expect(s.text).toBe("+64 to maximum Life");
    expect(s.template).toBe("+# to maximum Life");
    expect(s.values).toEqual([64]);
    expect(s.ranges).toEqual([{ min: 60, max: 69 }]);
  });

  it("handles two rolls on one line", () => {
    const s = parseStatLine("Adds 5(4-6) to 70(66-74) Lightning Damage");
    expect(s.text).toBe("Adds 5 to 70 Lightning Damage");
    expect(s.template).toBe("Adds # to # Lightning Damage");
    expect(s.values).toEqual([5, 70]);
    expect(s.ranges).toEqual([{ min: 4, max: 6 }, { min: 66, max: 74 }]);
  });

  it("handles negative ranges", () => {
    const s = parseStatLine("-5(-8--3)% to Chaos Resistance");
    expect(s.values).toEqual([-5]);
    expect(s.ranges).toEqual([{ min: -8, max: -3 }]);
    expect(s.template).toBe("-#% to Chaos Resistance");
  });

  it("collects plain numbers when there are no ranges", () => {
    const s = parseStatLine("30% increased Movement Speed");
    expect(s.values).toEqual([30]);
    expect(s.ranges).toEqual([null]);
  });

  it("strips source markers", () => {
    expect(parseStatLine("+12% to all Elemental Resistances (rune)").text).toBe(
      "+12% to all Elemental Resistances",
    );
  });
});

describe("parseItem", () => {
  it("parses an advanced-copy rare", () => {
    const item = parseItem(fixture("rare-body-advanced.txt"));
    expect(item.itemClass).toBe("Body Armours");
    expect(item.rarity).toBe("Rare");
    expect(item.name).toBe("Doom Shell");
    expect(item.baseLine).toBe("Sacramental Robe");
    expect(item.itemLevel).toBe(81);
    expect(item.requirements).toEqual({ Level: 65, Int: 121 });
    expect(item.corrupted).toBe(true);
    expect(item.advanced).toBe(true);
    expect(item.runes).toHaveLength(1);
    expect(item.explicits.map((m) => [m.slot, m.name, m.tier])).toEqual([
      ["prefix", "Resplendent", 2],
      ["prefix", "Stout", 4],
      ["suffix", "of the Polar Bear", 3],
      ["suffix", "of the Virtuoso", 2],
    ]);
    expect(item.explicits[2].tags).toEqual(["Elemental", "Cold", "Resistance"]);
  });

  it("parses a plain-copy rare with unknown slots", () => {
    const item = parseItem(fixture("rare-boots-plain.txt"));
    expect(item.advanced).toBe(false);
    expect(item.baseLine).toBe("Sekhema Sandals");
    expect(item.explicits).toHaveLength(4);
    expect(item.explicits.every((m) => m.slot === "unknown")).toBe(true);
    expect(item.explicits[0].lines[0].template).toBe("#% increased Movement Speed");
  });

  it("parses a magic item with an implicit", () => {
    const item = parseItem(fixture("magic-ring-plain.txt"));
    expect(item.rarity).toBe("Magic");
    expect(item.name).toBeUndefined();
    expect(item.baseLine).toBe("Stout Ruby Ring of the Polar Bear");
    expect(item.implicits).toHaveLength(1);
    expect(item.explicits).toHaveLength(2);
  });

  it("groups hybrid lines and reads fractured / desecrated flags", () => {
    const item = parseItem(fixture("rare-weapon-hybrid.txt"));
    expect(item.properties["Physical Damage"]).toBe("120-180 (augmented)");
    const [frac, hybrid, desecrated, lightning] = item.explicits;
    expect(frac.fractured).toBe(true);
    expect(hybrid.lines).toHaveLength(2);
    expect(desecrated.desecrated).toBe(true);
    expect(desecrated.slot).toBe("suffix");
    expect(lightning.lines[0].values).toEqual([3, 60]);
  });

  it("accepts Windows line endings", () => {
    const item = parseItem(fixture("rare-boots-plain.txt").replace(/\n/g, "\r\n"));
    expect(item.itemLevel).toBe(79);
  });
});
