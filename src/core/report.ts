/**
 * The defence report card: a grade for each defensive layer, measured against what the
 * chosen area asks for (see danger.ts), and for the weakest ones, the best fix already sitting
 * in your stash.
 */
import { equippedItems, type BuildState } from "./assess";
import { campaignBonus } from "./campaign";
import { slotsFor } from "./compare";
import { AREAS, NEEDS, type AreaId } from "./danger";
import { parseItem } from "./parseItem";
import { capped, plan, type PlanReport, type Resistance } from "./planner";
import type { PobStats } from "./pobDiff";
import { lowestMaxHit } from "./pobDiff";
import type { ParsedItem } from "./types";

export type Grade = "A" | "B" | "C" | "D" | "F";

export interface ReportLine {
  key: string;
  label: string;
  value: string;
  grade: Grade;
  note: string;
  fix?: Fix;
}

export interface Fix {
  /** The stash item to wear. */
  item: ParsedItem;
  text: string;
  slot: string;
  /** e.g. "+23% cold resistance (to 75%)". */
  gain: string;
}

/** Grade from how much of the target you have: 100% = A, 90% = B, 75% = C, 50% = D. */
export function grade(ratio: number): Grade {
  if (ratio >= 1) return "A";
  if (ratio >= 0.9) return "B";
  if (ratio >= 0.75) return "C";
  if (ratio >= 0.5) return "D";
  return "F";
}

function areaReport(b: BuildState, area: AreaId, items: ParsedItem[]): PlanReport {
  const stage = AREAS.find((a) => a.id === area)?.stage ?? b.stage;
  return plan(items, b.planner, campaignBonus(b.campaign, stage));
}

/**
 * Tries every stash item in every slot it fits, and returns the one that raises `metric` the
 * most without lowering any resistance below the cap or costing more than 20 life.
 */
export function bestFix(
  b: BuildState,
  stash: string[],
  area: AreaId,
  metric: (r: PlanReport) => number,
  describe: (before: number, after: number) => string,
): Fix | undefined {
  const equipped = equippedItems(b);
  const items = equipped.map((e) => e.item);
  const before = areaReport(b, area, items);
  const base = metric(before);
  let best: { fix: Fix; gain: number } | undefined;
  for (const text of stash) {
    const candidate = parseItem(text);
    const slots = slotsFor(candidate.itemClass);
    if (!slots.length) continue;
    const places = equipped.filter((e) => slots.includes(e.slot));
    const slot = slots[0];
    // An empty slot counts too: the item can simply be added.
    const options = places.length ? places.map((p) => items.map((it) => (it === p.item ? candidate : it))) : [[...items, candidate]];
    for (const swapped of options) {
      const after = areaReport(b, area, swapped);
      const gain = metric(after) - base;
      const breaksCap = after.res.some((r, i) => r.margin < 0 && capped(r) < capped(before.res[i]));
      const losesLife = after.totals.life < before.totals.life - 20;
      if (gain > 0 && !breaksCap && !losesLife && (!best || gain > best.gain)) {
        best = { fix: { item: candidate, text, slot, gain: describe(base, metric(after)) }, gain };
      }
    }
  }
  return best?.fix;
}

export function defenceReport(b: BuildState, stash: string[], area: AreaId, pob?: PobStats): ReportLine[] {
  const need = NEEDS[area] ?? NEEDS.act1;
  const report = areaReport(b, area, equippedItems(b).map((e) => e.item));
  const lines: ReportLine[] = [];

  for (const r of report.res) {
    const target = r.name === "chaos" ? need.chaos : need.elemental;
    const value = capped(r);
    // Chaos targets can be 0 or negative: grade by the shortfall in points instead.
    const ratio = target <= 0 ? (value >= target ? 1 : 1 - (target - value) / 40) : value / target;
    const g = grade(ratio);
    const metric = (p: PlanReport) => capped(p.res.find((x) => x.name === r.name)!);
    lines.push({
      key: r.name,
      label: `${title(r.name)} resistance`,
      value: `${value}%`,
      grade: g,
      note: value >= target ? `At or above the ${target}% advised here.` : `${target - value}% short of the ${target}% advised here.`,
      fix:
        g !== "A"
          ? bestFix(b, stash, area, metric, (x, y) => `+${Math.round(y - x)}% ${r.name as Resistance} resistance (to ${y}%)`)
          : undefined,
    });
  }

  const life = pob?.Life ?? report.life;
  const es = pob?.EnergyShield ?? report.totals.energyShield;
  const pool = life + es;
  const poolGrade = grade(pool / need.pool);
  lines.push({
    key: "pool",
    label: "Life + energy shield",
    value: `${Math.round(pool)}`,
    grade: poolGrade,
    note: `${Math.round(life)} life, ${Math.round(es)} energy shield${pob ? "" : " (gear only; link a PoB build for the full number)"}. Advised: ${need.pool}.`,
    fix:
      poolGrade !== "A"
        ? bestFix(b, stash, area, (p) => p.life + p.totals.energyShield, (x, y) => `+${Math.round(y - x)} life / energy shield`)
        : undefined,
  });

  if (pob) {
    const hit = lowestMaxHit(pob);
    if (hit !== undefined) {
      lines.push({
        key: "maxHit",
        label: "Lowest max hit",
        value: `${Math.round(hit)}`,
        grade: grade(hit / need.maxHit),
        note: `The biggest hit of your weakest damage type you can survive. Advised: ${need.maxHit}.`,
      });
    }
    // Layers: each one you have counts. Having none of armour, evasion or block is the worry.
    const layers = [
      { label: "Armour", value: pob.Armour ?? 0, has: (pob.Armour ?? 0) >= 1000 },
      { label: "Evasion", value: pob.Evasion ?? 0, has: (pob.Evasion ?? 0) >= 1000 },
      { label: "Block", value: pob.EffectiveBlockChance ?? 0, has: (pob.EffectiveBlockChance ?? 0) >= 15 },
      { label: "Energy shield", value: pob.EnergyShield ?? 0, has: (pob.EnergyShield ?? 0) >= 500 },
    ];
    const count = layers.filter((l) => l.has).length;
    lines.push({
      key: "layers",
      label: "Defensive layers",
      value: `${count} of 4`,
      grade: count >= 3 ? "A" : count === 2 ? "B" : count === 1 ? "C" : "F",
      note: `Have: ${layers.filter((l) => l.has).map((l) => l.label).join(", ") || "none"}. Missing: ${
        layers.filter((l) => !l.has).map((l) => l.label).join(", ") || "none"
      }. Layers stack: each one catches hits the others miss.`,
    });
  }
  return lines;
}

const title = (s: string) => s[0].toUpperCase() + s.slice(1);
