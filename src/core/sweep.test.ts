import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { BuildState } from "./assess";
import { HARDCORE_WEIGHTS } from "./compare";
import { GameData } from "./gameData";
import { DEFAULT_PLANNER } from "./planner";
import { sweep } from "./sweep";

const root = join(__dirname, "..", "..");
const data = new GameData(JSON.parse(readFileSync(join(root, "public", "data", "poe2-data.json"), "utf8")));
const fx = (n: string) => readFileSync(join(__dirname, "__fixtures__", n), "utf8");
const boots = fx("rare-boots-plain.txt");

const build: BuildState = {
  equipped: { Boots: [boots] },
  weights: HARDCORE_WEIGHTS,
  planner: { ...DEFAULT_PLANNER, otherRes: { fire: 60, cold: 75, lightning: 60, chaos: 0 } },
  campaign: {},
  stage: "act1",
};

describe("stash sweep", () => {
  it("advises equip, salvage and craft base", () => {
    const upgrade = boots.replace("Gale Stride", "Swift").replace("+64 to maximum Life", "+130 to maximum Life");
    const junk = boots.replace("Gale Stride", "Junk").replace("30% increased Movement Speed\n", "").replace("Item Level: 79", "Item Level: 40\n--------\nQuality: +12% (augmented)").replace("+64 to maximum Life\n", "");
    const base = "Item Class: Boots\nRarity: Normal\nSekhema Sandals\n--------\nItem Level: 82\n";
    const notGear = "Item Class: Stackable Currency\nRarity: Currency\nExalted Orb\n--------\nStack Size: 3/20\n";
    const r = sweep([junk, base, upgrade, notGear], build, data);
    expect(r.map((x) => [x.item.name ?? x.item.baseLine, x.advice])).toEqual([
      ["Swift", "Equip"],
      ["Sekhema Sandals", "Craft base"],
      ["Junk", "Salvage"],
      ["Exalted Orb", "Not gear"],
    ]);
  });
});
