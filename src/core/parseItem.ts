/**
 * Turns the text Path of Exile 2 puts on the clipboard (Ctrl+C or Ctrl+Alt+C over an item)
 * into a structured ParsedItem.
 *
 * How the text is laid out:
 *   - Sections are separated by a line of dashes: "--------".
 *   - The first section is the header: "Item Class: ...", "Rarity: ...", then the name/base lines.
 *   - Later sections hold properties, requirements, item level, implicits, runes and explicit mods.
 *   - The advanced copy (Ctrl+Alt+C) adds a header line in braces before each mod, e.g.
 *       { Prefix Modifier "Vivid" (Tier: 4) — Life }
 *     and shows each roll's range in brackets: "+64(60-69) to maximum Life".
 *
 * The parser is deliberately forgiving: anything it does not recognise is kept as a
 * property or an unknown mod rather than throwing, because the format shifts a little
 * between patches.
 */
import type { ModSlot, ParsedItem, ParsedMod, Rarity, StatLine } from "./types";

const SEPARATOR = /^-{8,}$/;

/** A number, optionally signed, optionally decimal. */
const NUM = String.raw`[+-]?\d+(?:\.\d+)?`;
/** A rolled value followed by its range in brackets: 64(60-69), -5(-8--3), 1.5(1.2-1.8). */
const VALUE_WITH_RANGE = new RegExp(String.raw`(${NUM})\((${NUM})-(${NUM})\)`, "g");
/** A range shown without a rolled value (seen on some hybrid lines): (60-69). */
const BARE_RANGE = new RegExp(String.raw`\((${NUM})-(${NUM})\)`, "g");
/** Any number for templating. */
const ANY_NUMBER = /\d+(?:\.\d+)?/g;

/** Suffixes the game appends to a stat line to say where it came from. */
const LINE_MARKERS = /\s*\((implicit|rune|enchant|crafted|fractured|desecrated|augmented)\)\s*$/i;

/** The advanced-copy header that precedes each modifier. */
const MOD_HEADER = /^\{\s*(.+?)\s*\}$/;

const RARITIES: Rarity[] = ["Normal", "Magic", "Rare", "Unique", "Currency", "Gem"];

export function parseItem(raw: string): ParsedItem {
  const lines = raw
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((l) => l.trim());

  const sections = splitSections(lines);
  if (sections.length === 0) throw new Error("Clipboard is empty or is not item text.");

  const item: ParsedItem = {
    rarity: "Other",
    baseLine: "",
    requirements: {},
    properties: {},
    implicits: [],
    runes: [],
    enchants: [],
    explicits: [],
    corrupted: false,
    unidentified: false,
    advanced: false,
  };

  parseHeader(sections[0], item);

  for (const section of sections.slice(1)) {
    parseSection(section, item);
  }
  return item;
}

function splitSections(lines: string[]): string[][] {
  const sections: string[][] = [];
  let current: string[] = [];
  for (const line of lines) {
    if (SEPARATOR.test(line)) {
      if (current.length) sections.push(current);
      current = [];
    } else if (line !== "") {
      current.push(line);
    }
  }
  if (current.length) sections.push(current);
  return sections;
}

function parseHeader(section: string[], item: ParsedItem) {
  const nameLines: string[] = [];
  for (const line of section) {
    const kv = splitKeyValue(line);
    if (kv?.key === "Item Class") item.itemClass = kv.value;
    else if (kv?.key === "Rarity") item.rarity = toRarity(kv.value);
    else nameLines.push(line);
  }
  // Rare and unique items print a name line then a base line; others print the base line only.
  if (nameLines.length >= 2) {
    item.name = nameLines[0];
    item.baseLine = nameLines[nameLines.length - 1];
  } else {
    item.baseLine = nameLines[0] ?? "";
  }
}

function parseSection(section: string[], item: ParsedItem) {
  const first = section[0];

  // Requirements block: "Requirements:" followed by "Level: 65", "Int: 121", ...
  if (first === "Requirements:") {
    for (const line of section.slice(1)) {
      const kv = splitKeyValue(line);
      if (kv) item.requirements[kv.key] = parseFloat(kv.value);
    }
    return;
  }

  // Single-word flags.
  if (section.length === 1 && first === "Corrupted") {
    item.corrupted = true;
    return;
  }
  if (section.length === 1 && first === "Unidentified") {
    item.unidentified = true;
    return;
  }

  // A section of modifiers: either has advanced-copy headers, or lines tagged (implicit)/(rune)
  // or plain stat lines on a rare/magic item.
  if (section.some((l) => MOD_HEADER.test(l)) || looksLikeModSection(section, item)) {
    parseModSection(section, item);
    return;
  }

  // Otherwise: key/value property lines ("Item Level: 81", "Quality: +20% (augmented)", ...).
  for (const line of section) {
    const kv = splitKeyValue(line);
    if (!kv) {
      item.properties[line] = "";
      continue;
    }
    if (kv.key === "Item Level") item.itemLevel = parseInt(kv.value, 10);
    else if (kv.key === "Quality") item.quality = parseInt(kv.value.replace(/[^\d-]/g, ""), 10);
    else item.properties[kv.key] = kv.value;
  }
}

/** Heuristic for plain Ctrl+C copies, where mods have no header lines. */
function looksLikeModSection(section: string[], item: ParsedItem): boolean {
  if (section.some((l) => LINE_MARKERS.test(l) && !/\(augmented\)$/i.test(l))) return true;
  if (item.itemLevel === undefined) return false; // mods always come after the item level
  // Property lines are "Key: value"; stat lines almost never contain ": ".
  return section.every((l) => !/^[A-Z][A-Za-z ]+: /.test(l));
}

function parseModSection(section: string[], item: ParsedItem) {
  let current: ParsedMod | null = null;

  const flush = () => {
    if (!current) return;
    if (current.slot === "unknown" && current.lines.length === 0) return;
    target(item, current.slot).push(current);
    current = null;
  };

  for (const line of section) {
    const header = MOD_HEADER.exec(line);
    if (header) {
      flush();
      current = parseModHeader(header[1]);
      item.advanced = true;
      continue;
    }

    const marker = LINE_MARKERS.exec(line)?.[1]?.toLowerCase();
    const stat = parseStatLine(line);

    if (current) {
      // Advanced copy: every line until the next header belongs to this mod.
      if (marker === "fractured") current.fractured = true;
      if (marker === "desecrated") current.desecrated = true;
      if (marker === "crafted") current.crafted = true;
      (current as ParsedMod).lines.push(stat);
      continue;
    }

    // Plain copy: each line is its own mod; the marker tells us the slot.
    const slot: ModSlot =
      marker === "implicit" ? "implicit" : marker === "rune" ? "rune" : marker === "enchant" ? "enchant" : "unknown";
    const mod = emptyMod(slot);
    mod.fractured = marker === "fractured";
    mod.desecrated = marker === "desecrated";
    mod.crafted = marker === "crafted";
    mod.lines.push(stat);
    target(item, slot).push(mod);
  }
  flush();
}

/**
 * Parses the inside of an advanced-copy header, for example:
 *   Prefix Modifier "Vivid" (Tier: 4) — Life
 *   Desecrated Suffix Modifier "of the Abyss" (Tier: 1) — Chaos, Resistance
 *   Implicit Modifier — Speed
 *   Fractured Prefix Modifier "Fleet" (Tier: 1) — Speed
 */
export function parseModHeader(inner: string): ParsedMod {
  const [head, tagPart] = inner.split(/\s+[—–-]\s+/, 2);
  const lower = head.toLowerCase();

  let slot: ModSlot = "unknown";
  if (lower.includes("prefix")) slot = "prefix";
  else if (lower.includes("suffix")) slot = "suffix";
  else if (lower.includes("implicit")) slot = "implicit";
  else if (lower.includes("rune") || lower.includes("socket")) slot = "rune";
  else if (lower.includes("enchant")) slot = "enchant";

  const mod = emptyMod(slot);
  mod.name = /"([^"]+)"/.exec(head)?.[1];
  const tier = /\b(?:Tier|Rank):\s*(\d+)/i.exec(head)?.[1];
  if (tier) mod.tier = parseInt(tier, 10);
  mod.fractured = lower.includes("fractured");
  mod.desecrated = lower.includes("desecrated");
  mod.crafted = lower.includes("crafted") || lower.includes("master");
  mod.tags = tagPart ? tagPart.split(",").map((t) => t.trim()).filter(Boolean) : [];
  return mod;
}

/** Splits one stat line into display text, matching template, values and ranges. */
export function parseStatLine(rawLine: string): StatLine {
  const line = rawLine.replace(LINE_MARKERS, "");
  const values: number[] = [];
  const ranges: StatLine["ranges"] = [];

  // Pass 1: "64(60-69)" -> keep 64, remember the range.
  let text = line.replace(VALUE_WITH_RANGE, (_m, v: string, lo: string, hi: string) => {
    const a = parseFloat(lo);
    const b = parseFloat(hi);
    values.push(parseFloat(v));
    ranges.push({ min: Math.min(a, b), max: Math.max(a, b) });
    return v;
  });
  // Pass 2: a bare "(60-69)" with no rolled value; drop it from the display text.
  text = text.replace(BARE_RANGE, "").replace(/\s{2,}/g, " ").trim();

  // If there were no ranges, collect the plain numbers in order.
  if (values.length === 0) {
    for (const m of text.matchAll(ANY_NUMBER)) {
      values.push(parseFloat(m[0]));
      ranges.push(null);
    }
  }

  const template = text.replace(ANY_NUMBER, "#");
  return { text, template, values, ranges };
}

function emptyMod(slot: ModSlot): ParsedMod {
  return { slot, tags: [], lines: [], fractured: false, desecrated: false, crafted: false };
}

function target(item: ParsedItem, slot: ModSlot): ParsedMod[] {
  switch (slot) {
    case "implicit":
      return item.implicits;
    case "rune":
      return item.runes;
    case "enchant":
      return item.enchants;
    default:
      return item.explicits;
  }
}

function splitKeyValue(line: string): { key: string; value: string } | null {
  const i = line.indexOf(": ");
  if (i <= 0) return null;
  return { key: line.slice(0, i), value: line.slice(i + 2).trim() };
}

function toRarity(value: string): Rarity {
  return (RARITIES as string[]).includes(value) ? (value as Rarity) : "Other";
}
