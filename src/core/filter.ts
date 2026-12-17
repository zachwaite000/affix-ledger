/**
 * Loot filter generator: writes item filter rules that make the game itself highlight drops
 * worth picking up for this build.
 *
 * A filter is a text file of blocks. Each block starts with Show or Hide, lists conditions
 * (Class, BaseType, Rarity, ItemLevel) that must all match, then actions that style the label
 * (SetBorderColor, SetFontSize, PlayAlertSound, MinimapIcon). The game uses the *first* block
 * that matches an item, so these blocks go at the top of your usual filter.
 *
 * We only ever Show (never Hide), so pasting this above another filter can't hide anything.
 */
import type { GameData, RawBase } from "./gameData";
import { parseItem } from "./parseItem";
import type { PlanReport } from "./planner";

export interface FilterOptions {
  profileName: string;
  equipped: Record<string, string[]>;
  /** Minimum item level for crafting bases. */
  craftItemLevel: number;
  report?: PlanReport;
}

/** Defence-type tags that make bases interchangeable for a build (e.g. all int_armour bases). */
const FAMILY_TAGS = ["str_armour", "dex_armour", "int_armour", "str_dex_armour", "str_int_armour", "dex_int_armour", "str_dex_int_armour"];

/** Bases of the same class and defence type as one you wear, best (highest drop level) first. */
export function siblingBases(base: RawBase, data: GameData, limit = 4): RawBase[] {
  const family = base.tags.find((t) => FAMILY_TAGS.includes(t));
  return data.bases
    .filter((b) => b.itemClass === base.itemClass && (!family || b.tags.includes(family)))
    .filter((b) => !/runeforged|runemastered/i.test(b.name)) // special variants, not normal drops
    .sort((a, b) => b.dropLevel - a.dropLevel)
    .slice(0, limit);
}

const quote = (names: string[]) => names.map((n) => `"${n}"`).join(" ");

export function buildFilter(data: GameData, o: FilterOptions): string {
  const lines: string[] = [
    `# Affix Ledger rules for "${o.profileName}", generated ${new Date().toISOString().slice(0, 10)}.`,
    `# Paste these at the TOP of your loot filter. They only Show (never Hide), so nothing is lost.`,
    "",
  ];

  const resShort = (o.report?.res ?? []).filter((r) => r.margin < 0 && r.name !== "chaos");
  if (resShort.length) {
    lines.push(
      `# You are short on ${resShort.map((r) => r.name).join(", ")} resistance: rare jewellery is loud.`,
      "Show",
      '    Class == "Rings" "Amulets" "Belts"',
      "    Rarity Rare",
      "    SetBorderColor 255 80 60 255",
      "    SetFontSize 42",
      "    PlayAlertSound 2 250",
      "    MinimapIcon 1 Red Circle",
      "",
    );
  }

  for (const [slot, texts] of Object.entries(o.equipped)) {
    const worn = texts[0] ? parseItem(texts[0]) : undefined;
    const base = worn ? data.findBase(worn.baseLine) : undefined;
    if (!worn?.itemClass || !base) continue;
    const bases = siblingBases(base, data);
    const names = quote(bases.map((b) => b.name));

    lines.push(
      `# ${slot}: crafting bases like your ${base.name}, item level ${o.craftItemLevel}+.`,
      "Show",
      `    Class == "${worn.itemClass}"`,
      `    BaseType == ${names}`,
      "    Rarity Normal Magic",
      `    ItemLevel >= ${o.craftItemLevel}`,
      "    SetBorderColor 90 150 255 255",
      "    SetFontSize 40",
      "    PlayAlertSound 4 200",
      "    MinimapIcon 2 Blue Square",
      "",
      `# ${slot}: rares on the same bases, to check against your ${worn.name ?? base.name}.`,
      "Show",
      `    Class == "${worn.itemClass}"`,
      `    BaseType == ${names}`,
      "    Rarity Rare",
      "    SetBorderColor 230 200 90 255",
      "    SetFontSize 38",
      "    MinimapIcon 2 Yellow Diamond",
      "",
    );
  }

  if (lines.length <= 3) lines.push("# Save some equipped gear (Ctrl+Shift+D) and rules will appear here.");
  return lines.join("\n");
}
