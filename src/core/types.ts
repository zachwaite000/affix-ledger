/**
 * Shared types for the item evaluator's core.
 *
 * The "core" is pure TypeScript: no UI, no network, no Tauri. That makes it easy
 * to unit-test with saved item texts, and lets it run unchanged in a browser later.
 */

export type Rarity = "Normal" | "Magic" | "Rare" | "Unique" | "Currency" | "Gem" | "Other";

/** Where an affix sits on the item. "unknown" when the plain Ctrl+C copy doesn't say. */
export type ModSlot = "prefix" | "suffix" | "implicit" | "rune" | "enchant" | "unknown";

/** One line of stat text, e.g. "+64(60-69) to maximum Life". */
export interface StatLine {
  /** The line as shown in game, with roll ranges removed: "+64 to maximum Life". */
  text: string;
  /** The line with every number replaced by "#": "+# to maximum Life". Used to match game data. */
  template: string;
  /** The rolled numbers, in order: [64]. */
  values: number[];
  /**
   * The roll range for each value when the advanced copy (Ctrl+Alt+C) included it,
   * e.g. [{ min: 60, max: 69 }]. null for a value that had no range shown.
   */
  ranges: Array<{ min: number; max: number } | null>;
}

/** One modifier: a header from the advanced copy (if any) plus its stat lines. */
export interface ParsedMod {
  slot: ModSlot;
  /** Affix name from the advanced copy, e.g. "Vivid". */
  name?: string;
  /** Tier as printed in game ("Tier: 2"). */
  tier?: number;
  /** Tags from the advanced copy header, e.g. ["Life"]. */
  tags: string[];
  lines: StatLine[];
  fractured: boolean;
  desecrated: boolean;
  crafted: boolean;
}

export interface ParsedItem {
  itemClass?: string;
  rarity: Rarity;
  /** Rare/unique name, e.g. "Doom Shell". Absent on normal and magic items. */
  name?: string;
  /** Base type line as shown. For magic items this still includes the affix words. */
  baseLine: string;
  itemLevel?: number;
  quality?: number;
  requirements: Record<string, number>;
  /** Other "Key: value" property lines, e.g. { "Energy Shield": "252 (augmented)" }. */
  properties: Record<string, string>;
  implicits: ParsedMod[];
  /** Rune / soul core socket bonuses. */
  runes: ParsedMod[];
  enchants: ParsedMod[];
  explicits: ParsedMod[];
  corrupted: boolean;
  unidentified: boolean;
  /** True when the text came from the advanced copy (Ctrl+Alt+C), which carries tiers and ranges. */
  advanced: boolean;
}
