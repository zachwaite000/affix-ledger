import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { buildFilter } from "./filter";
import { GameData } from "./gameData";

const root = join(__dirname, "..", "..");
const data = new GameData(JSON.parse(readFileSync(join(root, "public", "data", "poe2-data.json"), "utf8")));
const boots = readFileSync(join(__dirname, "__fixtures__", "rare-boots-plain.txt"), "utf8");

describe("loot filter", () => {
  it("writes Show blocks for bases like your boots, never Hide", () => {
    const f = buildFilter(data, { profileName: "Test", equipped: { Boots: [boots] }, craftItemLevel: 80 });
    expect(f).toContain('Class == "Boots"');
    expect(f).toContain('"Sekhema Sandals"');
    expect(f).toContain("ItemLevel >= 80");
    expect(f).not.toMatch(/^Hide/m);
    expect(f).not.toMatch(/Runeforged/);
  });
});
