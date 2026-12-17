/**
 * The evaluator: given a parsed item and the game data, works out for each affix which
 * data mod it is, its tier and how good its roll is, then lists what could still roll.
 */
import { type GameData, type GameMod, type RawBase } from "./gameData";
import type { ParsedItem, ParsedMod, StatLine } from "./types";

export interface AffixResult {
  parsed: ParsedMod;
  /** Resolved slot: from the advanced copy, or from the matched data mod. */
  slot: "prefix" | "suffix" | "unknown";
  match?: GameMod;
  /** 1 = the best tier that exists for this base. */
  tierRank?: number;
  tierCount?: number;
  /** The best tier this item level allows, when it's better than the current one. */
  bestAtItemLevel?: GameMod;
  /** 0 to 100: where the roll sits between the tier's minimum and maximum. */
  rollPercent?: number;
}

export interface Candidate {
  slot: "prefix" | "suffix";
  /** The highest tier this item level permits. */
  best: GameMod;
  /** How many tiers exist for this base at any item level. */
  tierCount: number;
}

export interface Evaluation {
  item: ParsedItem;
  base?: RawBase;
  affixes: AffixResult[];
  prefixes: { used: number; max: number };
  suffixes: { used: number; max: number };
  /** Mods that could still be added in the open slots, best tier first per mod. */
  candidates: Candidate[];
  warnings: string[];
}

const MAX_AFFIXES: Record<string, number> = { Normal: 0, Magic: 1, Rare: 3 };

export function evaluate(item: ParsedItem, data: GameData): Evaluation {
  const warnings: string[] = [];
  const base = data.findBase(item.baseLine);
  if (!base) warnings.push(`Unknown base type "${item.baseLine}". Tiers are matched against every item type.`);
  if (!item.advanced && item.explicits.length) {
    warnings.push("Plain copy (Ctrl+C): hybrid mods can't be told apart. Use Ctrl+Alt+C for exact tiers.");
  }
  if (item.rarity === "Unique") warnings.push("Unique item: its mods are fixed, so tiers and open slots don't apply.");

  const pool = base ? data.modsForBase(base) : data.mods;
  const ladders = buildLadders(pool);

  const affixes = item.explicits.map((mod) => matchAffix(mod, pool, ladders, item.itemLevel));

  const max = MAX_AFFIXES[item.rarity] ?? 0;
  const prefixes = { used: affixes.filter((a) => a.slot === "prefix").length, max };
  const suffixes = { used: affixes.filter((a) => a.slot === "suffix").length, max };

  const candidates =
    item.rarity === "Unique" || item.corrupted
      ? []
      : // Measured against a rare's 3 + 3, since normal and magic items can be upgraded to rare.
        findCandidates(ladders, affixes, item.itemLevel ?? 100, {
          prefix: prefixes.used < 3,
          suffix: suffixes.used < 3,
        });

  if (item.corrupted) warnings.push("Corrupted: the item can no longer be crafted.");
  return { item, base, affixes, prefixes, suffixes, candidates, warnings };
}

/** Tiers of the same mod (same type and slot), best (highest level) first. */
type Ladders = Map<string, GameMod[]>;
const ladderKey = (m: GameMod) => `${m.slot}:${m.type}`;

function buildLadders(pool: GameMod[]): Ladders {
  const ladders: Ladders = new Map();
  for (const m of pool) {
    const k = ladderKey(m);
    const list = ladders.get(k);
    if (list) list.push(m);
    else ladders.set(k, [m]);
  }
  for (const list of ladders.values()) list.sort((a, b) => b.level - a.level);
  return ladders;
}

/** Templates compare without a leading "+", case and spacing differences. */
const norm = (t: string) => t.replace(/^\+/, "").replace(/\s+/g, " ").trim().toLowerCase();

function sameText(parsed: StatLine[], mod: GameMod): boolean {
  return parsed.length === mod.lines.length && parsed.every((l, i) => norm(l.template) === norm(mod.lines[i].template));
}

/** True when every rolled value fits the data mod's ranges. */
function valuesFit(parsed: StatLine[], mod: GameMod): boolean {
  return parsed.every((line, i) =>
    line.values.every((v, j) => {
      const r = mod.lines[i].ranges[j];
      return r !== undefined && Math.abs(v) >= Math.abs(r.min) - 1e-9 && Math.abs(v) <= Math.abs(r.max) + 1e-9;
    }),
  );
}

function matchAffix(mod: ParsedMod, pool: GameMod[], ladders: Ladders, itemLevel?: number): AffixResult {
  const slotKnown = mod.slot === "prefix" || mod.slot === "suffix";
  const sameShape = pool.filter((m) => (!slotKnown || m.slot === mod.slot) && sameText(mod.lines, m));

  // Prefer: the name from the advanced copy and the values fitting; then just the values; then anything.
  const byName = mod.name ? sameShape.filter((m) => m.name === mod.name) : [];
  const match =
    byName.find((m) => valuesFit(mod.lines, m)) ??
    byName[0] ??
    sameShape.find((m) => valuesFit(mod.lines, m)) ??
    undefined;

  const result: AffixResult = {
    parsed: mod,
    slot: slotKnown ? (mod.slot as "prefix" | "suffix") : (match?.slot ?? "unknown"),
    match,
  };
  if (!match) return result;

  const ladder = ladders.get(ladderKey(match)) ?? [match];
  result.tierRank = ladder.indexOf(match) + 1;
  result.tierCount = ladder.length;
  result.rollPercent = rollPercent(mod.lines, match);

  const reachable = ladder.find((m) => m.level <= (itemLevel ?? 100));
  if (reachable && reachable !== match && reachable.level > match.level) result.bestAtItemLevel = reachable;
  return result;
}

/** Average position of each rolled value within its range, 0 to 100. Fixed values are skipped. */
export function rollPercent(lines: StatLine[], mod: GameMod): number | undefined {
  const parts: number[] = [];
  lines.forEach((line, i) =>
    line.values.forEach((v, j) => {
      const r = mod.lines[i]?.ranges[j];
      if (!r || r.max === r.min) return;
      const lo = Math.abs(r.min) < Math.abs(r.max) ? r.min : r.max;
      const hi = lo === r.min ? r.max : r.min;
      parts.push(Math.min(1, Math.max(0, (v - lo) / (hi - lo))));
    }),
  );
  if (!parts.length) return undefined;
  return Math.round((parts.reduce((a, b) => a + b, 0) / parts.length) * 100);
}

function findCandidates(
  ladders: Ladders,
  affixes: AffixResult[],
  itemLevel: number,
  open: { prefix: boolean; suffix: boolean },
): Candidate[] {
  // An item can't hold two mods from the same group, e.g. two flat Life mods.
  const takenGroups = new Set(affixes.flatMap((a) => a.match?.groups ?? []));
  const out: Candidate[] = [];
  for (const ladder of ladders.values()) {
    const top = ladder[0];
    if (!open[top.slot]) continue;
    if (top.groups.some((g) => takenGroups.has(g))) continue;
    const best = ladder.find((m) => m.level <= itemLevel);
    if (!best) continue;
    out.push({ slot: top.slot, best, tierCount: ladder.length });
  }
  return out.sort((a, b) => a.slot.localeCompare(b.slot) || a.best.display.localeCompare(b.best.display));
}
