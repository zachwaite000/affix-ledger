/**
 * The upgrade shopping list: the comparison run in reverse. Instead of "is this item better?",
 * it answers "what would an item need to roll to beat what I'm wearing?".
 *
 * How:
 *  1. Value the equipped item with your weights (sum of weight x amount for each stat).
 *  2. For every mod that can roll on that base, value a typical roll (the middle of the best
 *     tier your target item level allows).
 *  3. Pick the most valuable mods, at most 3 prefixes and 3 suffixes and one per mod group,
 *     until their value passes the equipped item's. That is the "recipe" to look for.
 * Stats you are short on (resistances under the cap, attributes below what you need) are
 * called out so you know which rolls matter most right now.
 */
import { itemStats, statKey, type Weights } from "./compare";
import type { GameData, GameMod } from "./gameData";
import type { PlanReport } from "./planner";
import type { ParsedItem } from "./types";

export interface Pick {
  mod: GameMod;
  /** Typical value of each line (middle of its range), for display. */
  typical: number[];
  value: number;
}

export interface ShoppingEntry {
  currentValue: number;
  /** Best possible item value with typical rolls at this item level. */
  idealValue: number;
  /** The fewest high-value mods that together beat the equipped item. */
  recipe: Pick[];
  /** The full list of valuable mods, best first, for browsing. */
  options: Pick[];
  /** Short notes on stats you're short of. */
  focus: string[];
  baseName?: string;
}

/** Your weighted value of an item. */
export function itemValue(item: ParsedItem, weights: Weights): number {
  let v = 0;
  for (const [key, { amount }] of itemStats(item)) v += (weights[key] ?? 0) * amount;
  return round(v);
}

/** Middle of a data range. */
const mid = (r: { min: number; max: number }) => (r.min + r.max) / 2;

/** Weighted value of a typical roll of a data mod. */
export function modValue(mod: GameMod, weights: Weights): { value: number; typical: number[] } {
  let value = 0;
  const typical: number[] = [];
  for (const line of mod.lines) {
    const w = weights[statKey(line.template)] ?? 0;
    // "Adds # to #": the average of the two ends; otherwise the first number on the line.
    const amount =
      line.ranges.length === 2 && /^adds # to #/i.test(line.template)
        ? (mid(line.ranges[0]) + mid(line.ranges[1])) / 2
        : line.ranges[0]
          ? mid(line.ranges[0])
          : 1;
    typical.push(round(amount));
    value += w * amount;
  }
  return { value: round(value), typical };
}

export function shoppingList(
  equipped: ParsedItem,
  data: GameData,
  weights: Weights,
  itemLevel: number,
  report?: PlanReport,
): ShoppingEntry {
  const currentValue = itemValue(equipped, weights);
  const base = data.findBase(equipped.baseLine);
  const pool = base ? data.modsForBase(base) : [];

  // Best tier per mod type at this item level.
  const best = new Map<string, GameMod>();
  for (const m of pool) {
    if (m.level > itemLevel) continue;
    const key = `${m.slot}:${m.type}`;
    const cur = best.get(key);
    if (!cur || m.level > cur.level) best.set(key, m);
  }
  const options: Pick[] = [...best.values()]
    .map((mod) => ({ mod, ...modValue(mod, weights) }))
    .filter((p) => p.value > 0)
    .sort((a, b) => b.value - a.value);

  // Greedy: most valuable first, respecting 3 prefixes, 3 suffixes, one mod per group.
  const choose = (stopAt: number) => {
    const picked: Pick[] = [];
    const groups = new Set<string>();
    const count = { prefix: 0, suffix: 0 };
    let total = 0;
    for (const p of options) {
      if (total > stopAt) break;
      if (count[p.mod.slot] >= 3 || p.mod.groups.some((g) => groups.has(g))) continue;
      picked.push(p);
      p.mod.groups.forEach((g) => groups.add(g));
      count[p.mod.slot]++;
      total += p.value;
    }
    return { picked, total: round(total) };
  };

  const ideal = choose(Infinity);
  const recipe = choose(currentValue);

  return {
    currentValue,
    idealValue: ideal.total,
    recipe: recipe.total > currentValue ? recipe.picked : [],
    options: options.slice(0, 12),
    focus: report ? focusNotes(report) : [],
    baseName: base?.name,
  };
}

/** Which stats you are short of right now, from the planner. */
export function focusNotes(report: PlanReport): string[] {
  const out: string[] = [];
  for (const r of report.res) {
    if (r.margin < 0) out.push(`${cap(r.name)} resistance is ${-r.margin}% under the cap: favour it.`);
  }
  for (const a of report.attr) {
    if (a.need > 0 && a.margin < 0) out.push(`${cap(a.name)} is ${-a.margin} short of what you need.`);
  }
  return out;
}

const round = (x: number) => Math.round(x * 10) / 10;
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
