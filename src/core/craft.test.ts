import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { HARDCORE_WEIGHTS } from "./compare";
import { craftAdvice } from "./craft";
import { evaluate } from "./evaluate";
import { GameData } from "./gameData";
import { parseItem } from "./parseItem";

const root = join(__dirname, "..", "..");
const data = new GameData(JSON.parse(readFileSync(join(root, "public", "data", "poe2-data.json"), "utf8")));
const fx = (n: string) => readFileSync(join(__dirname, "__fixtures__", n), "utf8");

describe("craft advisor", () => {
  it("suggests exalting a rare with open slots, with plausible odds", () => {
    const ev = evaluate(parseItem(fx("rare-boots-plain.txt")), data);
    const a = craftAdvice(ev, data, HARDCORE_WEIGHTS);
    const ex = a.find((s) => s.action === "Exalted Orb")!;
    expect(ex.outcomes!.total).toBeGreaterThan(ex.outcomes!.valued);
    expect(ex.chance).toBeGreaterThan(0);
    expect(ex.chance).toBeLessThan(1);
  });

  it("does nothing for corrupted items", () => {
    const ev = evaluate(parseItem(fx("rare-body-advanced.txt")), data);
    expect(craftAdvice(ev, data, HARDCORE_WEIGHTS)[0].action).toBe("Nothing");
  });

  it("recommends Whittling when the lowest-level mod is the weak one", () => {
    const text = fx("rare-weapon-hybrid.txt");
    const ev = evaluate(parseItem(text), data);
    // The weapon's mods are all unweighted under hardcore weights: everything is "weak".
    const a = craftAdvice(ev, data, HARDCORE_WEIGHTS);
    expect(a.some((s) => s.action === "Chaos Orb with Omen of Whittling")).toBe(true);
  });
});
