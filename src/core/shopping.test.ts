import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { HARDCORE_WEIGHTS } from "./compare";
import { GameData } from "./gameData";
import { parseItem } from "./parseItem";
import { itemValue, shoppingList } from "./shopping";

const root = join(__dirname, "..", "..");
const data = new GameData(JSON.parse(readFileSync(join(root, "public", "data", "poe2-data.json"), "utf8")));
const boots = parseItem(readFileSync(join(__dirname, "__fixtures__", "rare-boots-plain.txt"), "utf8"));

describe("shopping list", () => {
  it("values the equipped item by weights", () => {
    // 30 ms x3 + 64 life + 38 fire x2 + 22 lightning x2
    expect(itemValue(boots, HARDCORE_WEIGHTS)).toBe(90 + 64 + 76 + 44);
  });

  it("builds a recipe that beats the equipped item within affix limits", () => {
    const s = shoppingList(boots, data, HARDCORE_WEIGHTS, 80);
    expect(s.baseName).toBe("Sekhema Sandals");
    expect(s.idealValue).toBeGreaterThan(s.currentValue);
    const total = s.recipe.reduce((t, p) => t + p.value, 0);
    expect(total).toBeGreaterThan(s.currentValue);
    expect(s.recipe.filter((p) => p.mod.slot === "prefix").length).toBeLessThanOrEqual(3);
    expect(s.recipe.filter((p) => p.mod.slot === "suffix").length).toBeLessThanOrEqual(3);
    expect(s.recipe.every((p) => p.mod.level <= 80)).toBe(true);
    // With these weights a top life roll outranks movement speed on boots; both are listed.
    expect(s.options[0].mod.type).toBe("IncreasedLife");
    expect(s.options.some((p) => p.mod.type === "MovementVelocity")).toBe(true);
  });
});
