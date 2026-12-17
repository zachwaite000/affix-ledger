/**
 * Turning Path of Building's numbers into something you can read at a glance.
 *
 * The engine (in Rust, running PoB's own Lua) hands back two sets of stats for each slot an
 * item fits: your character now ("before"), and your character wearing the new item ("after").
 * PoB has already done the hard part: your passive tree, gems, ascendancy, config and every
 * other item are all in those numbers. Here we only work out the differences and a verdict.
 */

export type PobStats = Record<string, number>;

export interface PobLabel {
  key: string;
  label: string;
}

export interface PobSlotResult {
  slot: string;
  label: string;
  /** Name of the item PoB has in that slot now, if any. */
  replacing?: string;
  after: PobStats;
}

export interface PobComparison {
  before: PobStats;
  slots: PobSlotResult[];
  labels: PobLabel[];
  error?: string;
}

export interface PobSummary {
  className?: string;
  ascendancy?: string;
  level?: number;
  mainSkill?: string;
  stats: PobStats;
  labels: PobLabel[];
  /** PoB slot name -> item name. */
  equipped: Record<string, string>;
  /** Slots where your captured gear replaced the build's. */
  replaced: string[];
  /** Captured items PoB could not read. */
  skipped: string[];
}

export interface StatChange {
  key: string;
  label: string;
  before: number;
  after: number;
  delta: number;
  /** Change as a percentage of before; undefined when before is 0. */
  percent?: number;
}

/** The five "biggest hit you can survive" numbers; the lowest is the one that kills you. */
const MAX_HIT_KEYS = ["Physical", "Fire", "Cold", "Lightning", "Chaos"].map((t) => `${t}MaximumHitTaken`);

export function lowestMaxHit(stats: PobStats): number | undefined {
  const hits = MAX_HIT_KEYS.map((k) => stats[k]).filter((v): v is number => typeof v === "number");
  return hits.length ? Math.min(...hits) : undefined;
}

/** Stats shown as percentages rather than flat numbers. */
export function isPercent(key: string): boolean {
  return key.endsWith("Resist") || key.endsWith("Chance") || key === "EffectiveMovementSpeedMod";
}

/** Rounds for display: whole numbers, except small percentages keep one decimal. */
export function fmt(key: string, n: number): string {
  const abs = Math.abs(n);
  const rounded = isPercent(key) && abs < 10 ? Math.round(n * 10) / 10 : Math.round(n);
  return `${rounded.toLocaleString()}${isPercent(key) ? "%" : ""}`;
}

/** Every stat that moved by a visible amount, in PoB's display order. */
export function changes(before: PobStats, after: PobStats, labels: PobLabel[]): StatChange[] {
  const out: StatChange[] = [];
  for (const { key, label } of labels) {
    const b = before[key];
    const a = after[key];
    if (typeof b !== "number" || typeof a !== "number") continue;
    const delta = a - b;
    if (Math.abs(delta) < (isPercent(key) ? 0.05 : 0.5)) continue;
    out.push({ key, label, before: b, after: a, delta, percent: b !== 0 ? (delta / Math.abs(b)) * 100 : undefined });
  }
  const lb = lowestMaxHit(before);
  const la = lowestMaxHit(after);
  if (lb !== undefined && la !== undefined && Math.abs(la - lb) >= 0.5) {
    // Put "lowest max hit" right after effective HP: for Hardcore it is the number that matters.
    const at = out.findIndex((c) => c.key.endsWith("MaximumHitTaken"));
    const change = {
      key: "LowestMaxHit",
      label: "Lowest max hit",
      before: lb,
      after: la,
      delta: la - lb,
      percent: lb !== 0 ? ((la - lb) / lb) * 100 : undefined,
    };
    out.splice(at === -1 ? out.length : at, 0, change);
  }
  return out;
}

export type PobVerdict = "better" | "worse" | "risky" | "safer" | "same";

/**
 * A Hardcore-minded verdict from three numbers: damage (DPS), and two survival measures,
 * effective HP and the lowest max hit. A change under 1% is treated as no change.
 *
 * - better: nothing important got worse and something got better
 * - worse: nothing important got better and something got worse
 * - risky: more damage, but you can survive less
 * - safer: less damage, but you can survive more
 */
export function pobVerdict(before: PobStats, after: PobStats): PobVerdict {
  const pct = (b?: number, a?: number) => (b && a !== undefined ? ((a - b) / Math.abs(b)) * 100 : 0);
  const dps = pct(before.DPS, after.DPS);
  const ehp = pct(before.TotalEHP, after.TotalEHP);
  const hit = pct(lowestMaxHit(before), lowestMaxHit(after));
  const up = (x: number) => x > 1;
  const down = (x: number) => x < -1;
  const defenceDown = down(ehp) || down(hit);
  const defenceUp = (up(ehp) || up(hit)) && !defenceDown;
  if (defenceDown && up(dps)) return "risky";
  if (defenceUp && down(dps)) return "safer";
  if (!defenceDown && !down(dps) && (defenceUp || up(dps))) return "better";
  if (defenceDown || down(dps)) return "worse";
  return "same";
}

/**
 * Our slot names -> Path of Building's. PoB numbers its rings and calls the off hand
 * "Weapon 2". Returns the captured gear in the shape the engine expects.
 */
export function gearForPob(equipped: Record<string, string[]>): { slot: string; text: string }[] {
  const out: { slot: string; text: string }[] = [];
  for (const [slot, texts] of Object.entries(equipped)) {
    texts.forEach((text, i) => {
      const pobSlot =
        slot === "Ring" ? `Ring ${i + 1}` : slot === "Weapon" ? "Weapon 1" : slot === "Off Hand" ? "Weapon 2" : slot;
      out.push({ slot: pobSlot, text });
    });
  }
  return out.sort((a, b) => a.slot.localeCompare(b.slot));
}
