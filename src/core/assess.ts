/**
 * Puts the pieces together for one item you are looking at: for each equipped item in the same
 * slot, the cap-aware comparison and any survival warnings if you swapped it in.
 */
import { campaignBonus, type CampaignProgress, type StageId } from "./campaign";
import { slotFor, slotsFor, type Comparison, type Weights } from "./compare";
import { parseItem } from "./parseItem";
import { compareWithCaps, plan, swapWarnings, type PlannerSettings, type PlanReport } from "./planner";
import type { ParsedItem } from "./types";

export interface BuildState {
  equipped: Record<string, string[]>;
  weights: Weights;
  planner: PlannerSettings;
  campaign: CampaignProgress;
  stage: StageId;
}

export interface Assessment {
  slot: string;
  /** Which saved item in the slot (rings have two). */
  index: number;
  current: ParsedItem;
  same: boolean;
  comparison: Comparison;
  warnings: string[];
}

/** Every equipped item, parsed, with its slot and index. */
export function equippedItems(b: BuildState): Array<{ slot: string; index: number; item: ParsedItem }> {
  return Object.entries(b.equipped).flatMap(([slot, texts]) =>
    texts.map((t, index) => ({ slot, index, item: parseItem(t) })),
  );
}

/** The planner report for your saved gear as it is now. */
export function currentPlan(b: BuildState): PlanReport {
  return plan(
    equippedItems(b).map((e) => e.item),
    b.planner,
    campaignBonus(b.campaign, b.stage),
  );
}

export function assess(candidate: ParsedItem, b: BuildState): Assessment[] {
  const slots = slotsFor(candidate.itemClass);
  if (!slots.length) return [];
  const all = equippedItems(b);
  const bonus = campaignBonus(b.campaign, b.stage);
  const before = plan(all.map((e) => e.item), b.planner, bonus);
  return all
    // A one-hander is compared with your main hand, and with your off hand when that holds a
    // weapon too (a shield or focus isn't a fair comparison).
    .filter((e) => slots.includes(e.slot) && (e.slot !== "Off Hand" || slots.length === 1 || slotFor(e.item.itemClass) === "Weapon"))
    .map((e) => {
      const slot = e.slot;
      const swapped = all.map((x) => (x === e ? candidate : x.item));
      const after = plan(swapped, b.planner, bonus);
      return {
        slot,
        index: e.index,
        current: e.item,
        same: sameItem(candidate, e.item),
        comparison: compareWithCaps(candidate, e.item, b.weights, before, after),
        warnings: swapWarnings(before, after),
      };
    });
}

/** True when two parsed items are the same piece of gear (same name, base and mods). */
export function sameItem(a: ParsedItem, b: ParsedItem): boolean {
  const mods = (x: ParsedItem) => JSON.stringify(x.explicits.map((m) => m.lines.map((l) => l.text)));
  return a.name === b.name && a.baseLine === b.baseLine && mods(a) === mods(b);
}
