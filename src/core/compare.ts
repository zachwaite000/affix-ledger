/**
 * Compares two items stat by stat and scores the difference with weights you choose.
 *
 * The idea: every stat line becomes a (template, amount) pair, e.g. "+# to maximum Life" -> 64.
 * Lines with the same template are added up across the item (implicit + explicit + runes).
 * The difference new - old per template, times that stat's weight, summed, is the score.
 * A positive score means the new item is better *by your weights*.
 */
import type { ParsedItem, StatLine } from "./types";

export type StatTotals = Map<string, { label: string; amount: number }>;

/** Normalised key for a template: no leading "+", single spaces, lower case. */
export const statKey = (template: string) => template.replace(/^\+/, "").replace(/\s+/g, " ").trim().toLowerCase();

/** One number for a line: the value, or the average for "Adds # to #" style ranges. */
function lineAmount(line: StatLine): number {
  if (line.values.length === 0) return 1; // a stat with no number, e.g. "Cannot be Frozen"
  if (line.values.length === 2 && /^adds # to #/i.test(line.template)) return (line.values[0] + line.values[1]) / 2;
  return line.values[0];
}

/** Adds up every stat on an item. */
export function itemStats(item: ParsedItem): StatTotals {
  const totals: StatTotals = new Map();
  for (const mod of [...item.implicits, ...item.runes, ...item.enchants, ...item.explicits]) {
    for (const line of mod.lines) {
      const key = statKey(line.template);
      const prev = totals.get(key);
      const amount = lineAmount(line);
      if (prev) prev.amount += amount;
      else totals.set(key, { label: line.template.replace(/^\+/, ""), amount });
    }
  }
  return totals;
}

export interface StatDiff {
  key: string;
  label: string;
  /** Amount on the item being considered. */
  next: number;
  /** Amount on the equipped item. */
  current: number;
  delta: number;
  weight: number;
  /** delta x weight. */
  score: number;
}

export interface Comparison {
  diffs: StatDiff[];
  score: number;
  verdict: "better" | "worse" | "similar";
}

/** Weights by stat key. A stat with no weight counts 0 but is still listed. */
export type Weights = Record<string, number>;

/**
 * Sensible starting weights for a generic build. Units differ (1 life is not 1% resistance), so
 * each weight is "how much is one point of this worth compared to one point of life".
 */
export const DEFAULT_WEIGHTS: Weights = {
  [statKey("+# to maximum Life")]: 1,
  [statKey("+# to maximum Energy Shield")]: 1,
  [statKey("+# to maximum Mana")]: 0.3,
  [statKey("+#% to Fire Resistance")]: 1.5,
  [statKey("+#% to Cold Resistance")]: 1.5,
  [statKey("+#% to Lightning Resistance")]: 1.5,
  [statKey("+#% to all Elemental Resistances")]: 4.5,
  [statKey("+#% to Chaos Resistance")]: 1.5,
  [statKey("+# to Strength")]: 0.5,
  [statKey("+# to Dexterity")]: 0.5,
  [statKey("+# to Intelligence")]: 0.5,
  [statKey("+# to all Attributes")]: 1.5,
  [statKey("#% increased Movement Speed")]: 4,
  [statKey("+# to Armour")]: 0.1,
  [statKey("+# to Evasion Rating")]: 0.1,
  [statKey("#% increased Rarity of Items found")]: 0.5,
};

/** How far apart (in score) two items must be before one is called better. */
const SIMILAR_WITHIN = 5;

export const verdictFor = (score: number): Comparison["verdict"] =>
  score > SIMILAR_WITHIN ? "better" : score < -SIMILAR_WITHIN ? "worse" : "similar";

export function compareItems(next: ParsedItem, current: ParsedItem, weights: Weights): Comparison {
  const a = itemStats(next);
  const b = itemStats(current);
  const keys = new Set([...a.keys(), ...b.keys()]);
  const diffs: StatDiff[] = [];
  for (const key of keys) {
    const n = a.get(key)?.amount ?? 0;
    const c = b.get(key)?.amount ?? 0;
    if (n === c) continue;
    const weight = weights[key] ?? 0;
    const delta = round(n - c);
    diffs.push({ key, label: (a.get(key) ?? b.get(key))!.label, next: n, current: c, delta, weight, score: round(delta * weight) });
  }
  // Weighted stats first (largest effect first), then unweighted ones.
  diffs.sort((x, y) => Math.abs(y.score) - Math.abs(x.score) || Math.abs(y.delta) - Math.abs(x.delta));
  const score = round(diffs.reduce((s, d) => s + d.score, 0));
  return { diffs, score, verdict: verdictFor(score) };
}

const round = (x: number) => Math.round(x * 10) / 10;

/** Equipment slot for an item class, as the game names classes in copied text. */
export function slotFor(itemClass: string | undefined): string | undefined {
  if (!itemClass) return undefined;
  const c = itemClass.toLowerCase();
  const direct: Record<string, string> = {
    helmets: "Helmet",
    "body armours": "Body Armour",
    gloves: "Gloves",
    boots: "Boots",
    belts: "Belt",
    amulets: "Amulet",
    rings: "Ring",
  };
  if (direct[c]) return direct[c];
  if (/shield|buckler|foci|focus|quiver/.test(c)) return "Off Hand";
  if (/charm|flask|jewel|gem|currency|map|tablet|waystone|relic/.test(c)) return undefined;
  return "Weapon";
}

/** One-handed weapon classes: these can also be held in the off hand (dual wielding). */
const ONE_HANDED = /^(claws|daggers|wands|sceptres|spears|flails|one hand (swords|axes|maces))$/;

export const isOneHanded = (itemClass: string | undefined) => !!itemClass && ONE_HANDED.test(itemClass.toLowerCase());

/** Every slot an item can go in: a one-handed weapon fits the main hand or the off hand. */
export function slotsFor(itemClass: string | undefined): string[] {
  const slot = slotFor(itemClass);
  if (!slot) return [];
  return slot === "Weapon" && isOneHanded(itemClass) ? ["Weapon", "Off Hand"] : [slot];
}

/**
 * Where a captured item goes when you don't say. A one-handed weapon fills an empty main hand
 * first, then an empty off hand when the main hand holds a one-hander too (dual wielding);
 * otherwise it replaces the main hand. An item you already have saved stays where it is.
 */
export function pickSlot(
  equipped: Record<string, string[] | undefined>,
  text: string,
  itemClass: string | undefined,
  mainHandClass: string | undefined,
): string | undefined {
  const slots = slotsFor(itemClass);
  if (slots.length <= 1) return slots[0];
  const already = slots.find((s) => equipped[s]?.includes(text));
  if (already) return already;
  if (!equipped.Weapon?.length) return "Weapon";
  if (!equipped["Off Hand"]?.length && isOneHanded(mainHandClass)) return "Off Hand";
  return "Weapon";
}

/**
 * Hardcore leaning: survival first. Resistances are worth more (the planner already ignores
 * any resistance above the cap), chaos resistance as much as elemental, and stun threshold counts.
 */
export const HARDCORE_WEIGHTS: Weights = {
  ...DEFAULT_WEIGHTS,
  [statKey("+#% to Fire Resistance")]: 2,
  [statKey("+#% to Cold Resistance")]: 2,
  [statKey("+#% to Lightning Resistance")]: 2,
  [statKey("+#% to all Elemental Resistances")]: 6,
  [statKey("+#% to Chaos Resistance")]: 2,
  [statKey("+# to maximum Energy Shield")]: 0.8,
  [statKey("+# to Stun Threshold")]: 0.1,
  [statKey("#% increased Movement Speed")]: 3,
  [statKey("+# to Armour")]: 0.15,
  [statKey("+# to Evasion Rating")]: 0.15,
  [statKey("#% increased Rarity of Items found")]: 0.3,
};
