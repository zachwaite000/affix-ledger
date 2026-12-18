/**
 * The danger check: is the character ready for the area they are about to enter?
 *
 * The numbers are rules of thumb for Hardcore, chosen to be on the careful side. They are not
 * published by GGG: there is no official "safe" figure. They follow the usual advice:
 * elemental resistances near the cap from the middle of the campaign onward and capped in maps,
 * chaos resistance creeping up with map tier, and a life + energy shield pool and a lowest max
 * hit that grow with each area. Edit the table below to suit your own risk tolerance.
 */
import { STAGES, type StageId } from "./campaign";
import { capped, type PlanReport } from "./planner";

export const AREAS = [
  ...STAGES.filter((s) => s.id !== "maps").map((s) => ({ id: s.id as string, label: s.label, stage: s.id as StageId })),
  { id: "maps-low", label: "Maps, tier 1–5", stage: "maps" as StageId },
  { id: "maps-mid", label: "Maps, tier 6–10", stage: "maps" as StageId },
  { id: "maps-high", label: "Maps, tier 11–15", stage: "maps" as StageId },
  { id: "pinnacle", label: "Tier 16+ and pinnacle bosses", stage: "maps" as StageId },
];
export type AreaId = string;

interface Need {
  /** Lowest effective fire, cold and lightning resistance. */
  elemental: number;
  chaos: number;
  /** Life + energy shield. */
  pool: number;
  /** Lowest max hit, from Path of Building. */
  maxHit: number;
}

export const NEEDS: Record<string, Need> = {
  act1: { elemental: 0, chaos: -20, pool: 150, maxHit: 250 },
  act2: { elemental: 30, chaos: -20, pool: 300, maxHit: 450 },
  act3: { elemental: 45, chaos: -10, pool: 500, maxHit: 750 },
  act4: { elemental: 60, chaos: 0, pool: 800, maxHit: 1100 },
  act5: { elemental: 70, chaos: 0, pool: 1100, maxHit: 1500 },
  act6: { elemental: 75, chaos: 0, pool: 1400, maxHit: 1900 },
  "maps-low": { elemental: 75, chaos: 0, pool: 2200, maxHit: 2600 },
  "maps-mid": { elemental: 75, chaos: 20, pool: 3000, maxHit: 3600 },
  "maps-high": { elemental: 75, chaos: 30, pool: 4000, maxHit: 5000 },
  pinnacle: { elemental: 75, chaos: 40, pool: 5000, maxHit: 7000 },
};

export type Status = "ok" | "warn" | "danger";

export interface Check {
  key: "elemental" | "chaos" | "pool" | "maxHit";
  label: string;
  value: number;
  need: number;
  status: Status;
  /** One sentence: what is wrong and roughly what to do. */
  advice?: string;
  /** Where the number came from. */
  source: string;
}

/** Numbers from Path of Building, when a build is linked. */
export interface PobNumbers {
  life?: number;
  energyShield?: number;
  lowestMaxHit?: number;
}

/**
 * `report` must be the planner report for the area's resistance penalty (so a character at
 * 75% in Act 3 shows the right shortfall for maps).
 */
export function dangerCheck(area: AreaId, report: PlanReport, pob?: PobNumbers): Check[] {
  const need = NEEDS[area] ?? NEEDS.act1;
  const checks: Check[] = [];

  const ele = report.res.filter((r) => r.name !== "chaos");
  const weakest = ele.reduce((a, b) => (capped(a) <= capped(b) ? a : b));
  const eleValue = capped(weakest);
  checks.push({
    key: "elemental",
    label: "Elemental resistances",
    value: eleValue,
    need: need.elemental,
    status: eleValue >= need.elemental ? "ok" : eleValue >= need.elemental - 10 ? "warn" : "danger",
    advice:
      eleValue < need.elemental
        ? `${title(weakest.name)} is your weakest at ${eleValue}%; get it to ${need.elemental}% before going in.`
        : undefined,
    source: "Planner tab (gear, campaign rewards and the area's penalty)",
  });

  const chaos = report.res.find((r) => r.name === "chaos")!;
  const chaosValue = capped(chaos);
  checks.push({
    key: "chaos",
    label: "Chaos resistance",
    value: chaosValue,
    need: need.chaos,
    status: chaosValue >= need.chaos ? "ok" : chaosValue >= need.chaos - 15 ? "warn" : "danger",
    advice: chaosValue < need.chaos ? `Raise chaos resistance to ${need.chaos}% (a ring or amulet suffix is the usual source).` : undefined,
    source: "Planner tab",
  });

  const hasPob = pob?.life !== undefined;
  const pool = hasPob ? (pob!.life ?? 0) + (pob!.energyShield ?? 0) : report.life + report.totals.energyShield;
  checks.push({
    key: "pool",
    label: "Life + energy shield",
    value: Math.round(pool),
    need: need.pool,
    status: ratioStatus(pool, need.pool),
    advice: pool < need.pool ? `About ${Math.round(need.pool - pool)} more life or energy shield is advised.` : undefined,
    source: hasPob ? "Path of Building" : "Gear only (link a Path of Building build for the full number)",
  });

  if (pob?.lowestMaxHit !== undefined) {
    checks.push({
      key: "maxHit",
      label: "Lowest max hit",
      value: Math.round(pob.lowestMaxHit),
      need: need.maxHit,
      status: ratioStatus(pob.lowestMaxHit, need.maxHit),
      advice:
        pob.lowestMaxHit < need.maxHit
          ? "A single big hit of your weakest damage type could kill you. Raise that resistance, or add armour, evasion or energy shield."
          : undefined,
      source: "Path of Building",
    });
  }
  return checks;
}

function ratioStatus(value: number, need: number): Status {
  if (value >= need) return "ok";
  return value >= need * 0.8 ? "warn" : "danger";
}

/** The worst status of all the checks. */
export function overall(checks: Check[]): Status {
  return checks.some((c) => c.status === "danger") ? "danger" : checks.some((c) => c.status === "warn") ? "warn" : "ok";
}

const title = (s: string) => s[0].toUpperCase() + s.slice(1);
