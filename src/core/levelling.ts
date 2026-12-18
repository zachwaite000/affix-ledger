/**
 * Levelling helper: during the campaign, the quickest way to gain power is usually a better
 * weapon. This reads the damage straight off the item's property lines (the numbers the game
 * already shows, including quality and local mods) and compares damage per second.
 */
import type { ParsedItem } from "./types";

/** Average of every "a-b" range in a property value, summed: "10-20, 5-7" -> 21. */
function rangeAverage(value?: string): number {
  if (!value) return 0;
  let sum = 0;
  for (const m of value.matchAll(/(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)/g)) sum += (Number(m[1]) + Number(m[2])) / 2;
  return sum;
}

export interface WeaponDps {
  physical: number;
  elemental: number;
  chaos: number;
  total: number;
  attacksPerSecond: number;
}

/** Damage per second shown by a weapon, or undefined for anything that isn't one. */
export function weaponDps(item: ParsedItem): WeaponDps | undefined {
  const aps = Number.parseFloat(item.properties["Attacks per Second"] ?? "");
  if (!aps) return undefined;
  const physical = rangeAverage(item.properties["Physical Damage"]) * aps;
  const elemental =
    (rangeAverage(item.properties["Elemental Damage"]) +
      rangeAverage(item.properties["Fire Damage"]) +
      rangeAverage(item.properties["Cold Damage"]) +
      rangeAverage(item.properties["Lightning Damage"])) *
    aps;
  const chaos = rangeAverage(item.properties["Chaos Damage"]) * aps;
  const round = (n: number) => Math.round(n * 10) / 10;
  return {
    physical: round(physical),
    elemental: round(elemental),
    chaos: round(chaos),
    total: round(physical + elemental + chaos),
    attacksPerSecond: aps,
  };
}

export interface LevellingNote {
  text: string;
  good: boolean;
}

/**
 * Notes for an item while levelling: weapon DPS against the equipped weapon, and whether you
 * can wear it yet.
 */
export function levellingNotes(item: ParsedItem, equippedWeapon: ParsedItem | undefined, level?: number): LevellingNote[] {
  const notes: LevellingNote[] = [];
  const dps = weaponDps(item);
  if (dps) {
    const current = equippedWeapon && weaponDps(equippedWeapon);
    if (current && current.total > 0) {
      const change = ((dps.total - current.total) / current.total) * 100;
      notes.push({
        text: `${dps.total} weapon DPS vs ${current.total} on your weapon (${change > 0 ? "+" : ""}${Math.round(change)}%).`,
        good: change > 5,
      });
    } else {
      notes.push({ text: `${dps.total} weapon DPS (${dps.physical} physical, ${dps.elemental} elemental).`, good: true });
    }
  }
  const needLevel = item.requirements.Level;
  if (level !== undefined && needLevel !== undefined && needLevel > level) {
    notes.push({ text: `Needs level ${needLevel}; you're ${level}. Keep it for ${needLevel - level} more levels.`, good: false });
  }
  return notes;
}
