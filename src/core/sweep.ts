/**
 * Stash sweeper: ranks items you captured from your stash against your gear and suggests what
 * to do with each. Solo Self-Found has no trade, so nothing is "sell to a player"; the choices
 * are equip, keep, craft on, or break down.
 */
import { assess, type BuildState } from "./assess";
import { slotFor, statKey } from "./compare";
import { evaluate } from "./evaluate";
import type { GameData } from "./gameData";
import { parseItem } from "./parseItem";
import type { ParsedItem } from "./types";

export type Advice = "Equip" | "Keep" | "Craft base" | "Salvage" | "Vendor" | "Not gear";

export interface SweepResult {
  text: string;
  item: ParsedItem;
  slot?: string;
  advice: Advice;
  reason: string;
  /** Best score against the equipped item(s) in its slot, if any. */
  score?: number;
}

/** Item levels from here up can roll the top tiers of most mods. */
const CRAFT_ILVL = 80;

export function sweep(texts: string[], build: BuildState, data: GameData): SweepResult[] {
  const out = texts.map((text) => judge(text, build, data));
  const order: Advice[] = ["Equip", "Keep", "Craft base", "Salvage", "Vendor", "Not gear"];
  return out.sort((a, b) => order.indexOf(a.advice) - order.indexOf(b.advice) || (b.score ?? 0) - (a.score ?? 0));
}

function judge(text: string, build: BuildState, data: GameData): SweepResult {
  const item = parseItem(text);
  const slot = slotFor(item.itemClass);
  if (!slot) return { text, item, advice: "Not gear", reason: "Not an equipment item." };

  const results = assess(item, build).filter((a) => !a.same);
  const best = results.sort((a, b) => b.comparison.score - a.comparison.score)[0];
  const score = best?.comparison.score;

  if (!results.length && !build.equipped[slot]?.length) {
    return { text, item, slot, advice: "Keep", reason: `No ${slot.toLowerCase()} saved to compare with.` };
  }
  if (best && best.comparison.verdict === "better") {
    return best.warnings.length
      ? { text, item, slot, score, advice: "Keep", reason: `Better stats but risky: ${best.warnings[0]}` }
      : { text, item, slot, score, advice: "Equip", reason: `Beats ${best.current.name ?? best.current.baseLine}.` };
  }
  if (best && best.comparison.verdict === "similar") {
    return { text, item, slot, score, advice: "Keep", reason: "About as good as what you wear: a spare for Hardcore." };
  }
  if (item.rarity === "Unique") {
    return { text, item, slot, score, advice: "Keep", reason: "Unique: worth keeping for another build or a later level." };
  }

  // Not an upgrade. Is it worth crafting on?
  const ev = evaluate(item, data);
  const strong = ev.affixes.filter((a) => (a.tierRank ?? 99) <= 2 && (build.weights[statKey(a.parsed.lines[0]?.template ?? "")] ?? 0) > 0);
  const open = ev.prefixes.used < 3 || ev.suffixes.used < 3;
  if (!item.corrupted && (item.rarity === "Normal" || item.rarity === "Magic") && (item.itemLevel ?? 0) >= CRAFT_ILVL) {
    return { text, item, slot, score, advice: "Craft base", reason: `Item level ${item.itemLevel} ${item.rarity.toLowerCase()} base: can reach top tiers.` };
  }
  if (!item.corrupted && item.rarity === "Rare" && open && strong.length >= 2) {
    return { text, item, slot, score, advice: "Craft base", reason: `${strong.length} top-tier mods you value and an open slot.` };
  }

  // Break it down. The salvage bench turns quality into quality currency and sockets into shards.
  if ((item.quality ?? 0) > 0) return { text, item, slot, score, advice: "Salvage", reason: `Has ${item.quality}% quality.` };
  if (item.properties["Sockets"] !== undefined) return { text, item, slot, score, advice: "Salvage", reason: "Has sockets." };
  return { text, item, slot, score, advice: "Vendor", reason: "Not an upgrade, nothing to salvage." };
}
