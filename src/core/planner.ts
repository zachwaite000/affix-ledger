/**
 * Resistance and attribute planner: adds up what your saved gear gives, together with what
 * you enter for other sources (passive tree, charms, the endgame resistance penalty), and
 * checks it against the resistance cap and the attributes your gems need.
 *
 * In Hardcore, being under the cap on any resistance is the classic way to die, so a swap that
 * drops you below it is flagged even when the item is "better" by raw stats.
 */
import { NO_CAMPAIGN, type CampaignBonus } from "./campaign";
import { compareItems, itemStats, statKey, verdictFor, type Comparison, type StatDiff, type Weights } from "./compare";
import type { ParsedItem } from "./types";

export const RESISTANCES = ["fire", "cold", "lightning", "chaos"] as const;
export type Resistance = (typeof RESISTANCES)[number];
export const ATTRIBUTES = ["strength", "dexterity", "intelligence"] as const;
export type Attribute = (typeof ATTRIBUTES)[number];

export interface PlannerSettings {
  /** Maximum resistance per element (75 unless you have "+% to maximum" sources). */
  cap: Record<Resistance, number>;
  /** Resistance from the passive tree, charms and anything else not tracked elsewhere. */
  otherRes: Record<Resistance, number>;
  /** Attributes from the passive tree and your character's base. */
  otherAttr: Record<Attribute, number>;
  /** Attributes your gems and gear need. */
  needAttr: Record<Attribute, number>;
}

export const DEFAULT_PLANNER: PlannerSettings = {
  cap: { fire: 75, cold: 75, lightning: 75, chaos: 75 },
  otherRes: { fire: 0, cold: 0, lightning: 0, chaos: 0 },
  otherAttr: { strength: 0, dexterity: 0, intelligence: 0 },
  needAttr: { strength: 0, dexterity: 0, intelligence: 0 },
};

export interface GearTotals {
  res: Record<Resistance, number>;
  attr: Record<Attribute, number>;
  life: number;
  energyShield: number;
}

const ELEMENTAL: Resistance[] = ["fire", "cold", "lightning"];

/**
 * Adds up resistances, attributes, life and energy shield across items.
 * Stat lines are recognised by their "#" template, so hybrids like
 * "+#% to Fire and Cold Resistances" and "+# to Strength and Dexterity" count for both.
 */
export function gearTotals(items: ParsedItem[]): GearTotals {
  const t: GearTotals = {
    res: { fire: 0, cold: 0, lightning: 0, chaos: 0 },
    attr: { strength: 0, dexterity: 0, intelligence: 0 },
    life: 0,
    energyShield: 0,
  };
  for (const item of items) {
    const stats = itemStats(item);
    // Armour pieces show their total energy shield as a property, which already includes the
    // local "+# to maximum Energy Shield" mods; count the property, not the mod, to avoid doubling.
    const esProperty = parseFloat(item.properties["Energy Shield"] ?? "");
    if (!Number.isNaN(esProperty)) t.energyShield += esProperty;

    for (const [key, { amount }] of stats) {
      const res = /^#% to (.+) resistances?$/.exec(key);
      if (res) {
        for (const r of resistancesIn(res[1])) t.res[r] += amount;
        continue;
      }
      const attr = /^# to (.+)$/.exec(key);
      if (attr && /strength|dexterity|intelligence|attributes/.test(attr[1])) {
        for (const a of attributesIn(attr[1])) t.attr[a] += amount;
        continue;
      }
      if (key === statKey("+# to maximum Life")) t.life += amount;
      if (key === statKey("+# to maximum Energy Shield") && Number.isNaN(esProperty)) t.energyShield += amount;
    }
  }
  return t;
}

function resistancesIn(words: string): Resistance[] {
  if (words.includes("all elemental")) return ELEMENTAL;
  return RESISTANCES.filter((r) => words.includes(r));
}

function attributesIn(words: string): Attribute[] {
  if (words.includes("all attributes")) return [...ATTRIBUTES];
  return ATTRIBUTES.filter((a) => words.includes(a));
}

export interface ResLine {
  name: Resistance;
  gear: number;
  total: number;
  cap: number;
  /** Positive: spare resistance above the cap. Negative: how far below it you are. */
  margin: number;
}

export interface PlanReport {
  totals: GearTotals;
  campaign: CampaignBonus;
  /** Flat life from gear and quests, before % increases from quests (passive tree not included). */
  life: number;
  res: ResLine[];
  attr: Array<{ name: Attribute; total: number; need: number; margin: number }>;
}

/**
 * Totals = gear + quest rewards + what you entered for other sources, and for fire, cold and
 * lightning, the penalty for where you are playing. Chaos resistance has no penalty.
 */
export function plan(items: ParsedItem[], s: PlannerSettings, campaign: CampaignBonus = NO_CAMPAIGN): PlanReport {
  const totals = gearTotals(items);
  const res = RESISTANCES.map((name) => {
    const penalty = name === "chaos" ? 0 : campaign.penalty;
    const total = totals.res[name] + campaign.res[name] + s.otherRes[name] + penalty;
    return { name, gear: totals.res[name], total, cap: s.cap[name], margin: total - s.cap[name] };
  });
  const attr = ATTRIBUTES.map((name) => {
    const total = totals.attr[name] + campaign.attr[name] + s.otherAttr[name];
    return { name, total, need: s.needAttr[name], margin: total - s.needAttr[name] };
  });
  return { totals, campaign, life: totals.life + campaign.life, res, attr };
}

/** Effective (capped) resistance: anything over the cap does nothing. */
export const capped = (line: ResLine) => Math.min(line.total, line.cap);

/**
 * Warnings for swapping in a new item: elemental or chaos resistance falling below the cap,
 * or attributes falling below what you need. Only changes for the worse are reported.
 */
export function swapWarnings(before: PlanReport, after: PlanReport): string[] {
  const out: string[] = [];
  before.res.forEach((b, i) => {
    const a = after.res[i];
    if (a.margin < 0 && a.total < b.total) {
      out.push(`${title(a.name)} resistance would fall to ${a.total}% (cap ${a.cap}%, ${-a.margin}% short).`);
    }
  });
  before.attr.forEach((b, i) => {
    const a = after.attr[i];
    if (a.need > 0 && a.margin < 0 && a.total < b.total) {
      out.push(`${title(a.name)} would fall to ${a.total}, below the ${a.need} you need.`);
    }
  });
  const lifeChange = after.totals.life - before.totals.life;
  if (lifeChange <= -20) out.push(`You would lose ${-lifeChange} life.`);
  return out;
}

const title = (s: string) => s[0].toUpperCase() + s.slice(1);

/**
 * The comparison, made cap-aware. Raw resistance differences are replaced by the change in
 * *effective* resistance: going from 90% to 80% fire with a 75% cap changes nothing, while
 * going from 75% to 65% is a real loss. Everything else is scored as compareItems does.
 */
export function compareWithCaps(
  next: ParsedItem,
  current: ParsedItem,
  weights: Weights,
  before: PlanReport,
  after: PlanReport,
): Comparison {
  const base = compareItems(next, current, weights);
  const isRes = (key: string) => /^#% to .+ resistances?$/.test(key);
  const diffs: StatDiff[] = base.diffs.filter((d) => !isRes(d.key));
  for (let i = 0; i < RESISTANCES.length; i++) {
    const b = before.res[i];
    const a = after.res[i];
    const delta = Math.round((capped(a) - capped(b)) * 10) / 10;
    const rawDelta = a.total - b.total;
    if (delta === 0 && rawDelta === 0) continue;
    const key = statKey(`+#% to ${title(a.name)} Resistance`);
    const weight = weights[key] ?? 0;
    diffs.push({
      key: `effective:${a.name}`,
      label: `${title(a.name)} Resistance, after cap${rawDelta !== delta ? ` (raw ${rawDelta > 0 ? "+" : ""}${rawDelta}%)` : ""}`,
      next: capped(a),
      current: capped(b),
      delta,
      weight: delta === 0 ? 0 : weight,
      score: Math.round(delta * weight * 10) / 10,
    });
  }
  diffs.sort((x, y) => Math.abs(y.score) - Math.abs(x.score) || Math.abs(y.delta) - Math.abs(x.delta));
  const score = Math.round(diffs.reduce((s, d) => s + d.score, 0) * 10) / 10;
  return { diffs, score, verdict: verdictFor(score) };
}
