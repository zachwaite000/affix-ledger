/**
 * Game data: the slim export written by scripts/build-data.mjs, plus the lookups the
 * evaluator needs. Built once when the app starts; every query afterwards is a Map lookup.
 */

/** One base item as stored in public/data/poe2-data.json. */
export interface RawBase {
  name: string;
  itemClass: string;
  tags: string[];
  dropLevel: number;
  implicits: string[];
}

/** One prefix or suffix as stored in public/data/poe2-data.json. */
export interface RawMod {
  id: string;
  name: string;
  slot: "prefix" | "suffix";
  type: string;
  groups: string[];
  level: number;
  /** Game text with ranges and markup, e.g. "+(60-79) to maximum Life". Lines split by "\n". */
  text: string;
  tags: string[];
  spawn: Array<[tag: string, weight: number]>;
}

export interface RawGameData {
  source: string;
  generatedAt: string;
  bases: RawBase[];
  mods: RawMod[];
}

/** A stat line of a data mod, in the same "#" template form the item parser produces. */
export interface ModLine {
  template: string;
  /** One range per "#": a fixed number has min === max. */
  ranges: Array<{ min: number; max: number }>;
}

/** A data mod with its text pre-processed for matching. */
export interface GameMod extends RawMod {
  lines: ModLine[];
  /** Plain display text without markup, e.g. "+(60-79) to maximum Life". */
  display: string;
  /** Families of mods that cannot coexist on one item share this key (the first group). */
  family: string;
}

export class GameData {
  readonly bases: RawBase[];
  readonly mods: GameMod[];
  readonly generatedAt: string;
  private readonly baseByName = new Map<string, RawBase>();
  /** Base names sorted longest first, for finding the base inside a magic item's name. */
  private readonly baseNamesLongestFirst: string[];

  constructor(raw: RawGameData) {
    this.generatedAt = raw.generatedAt;
    this.bases = raw.bases;
    for (const b of raw.bases) if (!this.baseByName.has(b.name)) this.baseByName.set(b.name, b);
    this.baseNamesLongestFirst = [...this.baseByName.keys()].sort((a, b) => b.length - a.length);
    this.mods = raw.mods.map(prepareMod);
  }

  /**
   * Finds the base type from the item's base line. Rare items show the bare base name; magic
   * items wrap it in affix words ("Stout Ruby Ring of the Polar Bear").
   */
  findBase(baseLine: string): RawBase | undefined {
    const exact = this.baseByName.get(baseLine);
    if (exact) return exact;
    const name = this.baseNamesLongestFirst.find((n) => containsWords(baseLine, n));
    return name ? this.baseByName.get(name) : undefined;
  }

  /** Every prefix and suffix that can roll on a base, at any item level. */
  modsForBase(base: RawBase): GameMod[] {
    return this.mods.filter((m) => spawnWeight(m, base.tags) > 0);
  }
}

/**
 * PoE's spawn rule: walk the mod's weight list in order; the first tag the item has decides
 * the weight. A "default" entry at the end usually sets weight 0 for everything else.
 *
 * Note: the PoE2 data export only carries 0 or 1 here, so it says *whether* a mod can roll,
 * not how likely it is. Real relative weights are community estimates.
 */
export function spawnWeight(mod: Pick<RawMod, "spawn">, itemTags: string[]): number {
  for (const [tag, weight] of mod.spawn) if (itemTags.includes(tag)) return weight;
  return 0;
}

const NUM = String.raw`[+-]?\d+(?:\.\d+)?`;
/** A range in data text: (60-79), (-8--3), (1.5-2.5). */
const DATA_RANGE = new RegExp(String.raw`\((${NUM})-(${NUM})\)`, "g");

/** Removes the wiki-link markup: "[Resistances|Cold Resistance]" -> "Cold Resistance", "[Evasion]" -> "Evasion". */
export function stripMarkup(text: string): string {
  return text.replace(/\[([^|\]]+)\|([^\]]+)\]/g, "$2").replace(/\[([^\]]+)\]/g, "$1");
}

/** Converts one line of data text to a template and ranges, e.g. "+(60-79) to maximum Life". */
export function parseDataLine(line: string): ModLine {
  const ranges: ModLine["ranges"] = [];
  // Mark ranges first so their numbers aren't picked up again as fixed numbers.
  let marked = line.replace(DATA_RANGE, (_m, a: string, b: string) => {
    const x = parseFloat(a);
    const y = parseFloat(b);
    ranges.push({ min: Math.min(x, y), max: Math.max(x, y) });
    return `\u0000${ranges.length - 1}\u0000`;
  });
  // Fixed numbers ("Adds 1 to (4-6)") become single-value ranges, kept in reading order.
  const ordered: ModLine["ranges"] = [];
  marked = marked.replace(/\u0000(\d+)\u0000|(\d+(?:\.\d+)?)/g, (_m, idx: string | undefined, num: string | undefined) => {
    if (idx !== undefined) ordered.push(ranges[Number(idx)]);
    else ordered.push({ min: parseFloat(num!), max: parseFloat(num!) });
    return "#";
  });
  return { template: marked, ranges: ordered };
}

function prepareMod(raw: RawMod): GameMod {
  const display = stripMarkup(raw.text);
  return {
    ...raw,
    display,
    lines: display.split("\n").map(parseDataLine),
    family: raw.groups[0] ?? raw.type,
  };
}

function containsWords(haystack: string, needle: string): boolean {
  const i = haystack.indexOf(needle);
  if (i < 0) return false;
  const before = i === 0 || haystack[i - 1] === " ";
  const after = i + needle.length === haystack.length || haystack[i + needle.length] === " ";
  return before && after;
}
