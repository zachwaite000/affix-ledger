/**
 * Crafting advisor: given an item, which currency to reach for next and what it could do.
 *
 * Honest limits: the game data says which mods *can* roll, not how likely each is (GGG doesn't
 * publish weights for PoE2). So the odds here count every eligible mod tier as equally likely.
 * Real odds differ, often a lot; use them to compare options, not as promises.
 *
 * Currency behaviour follows the usual PoE2 rules (Exalted adds a mod to a rare, Chaos replaces
 * a random mod, Annulment removes one, the Sinistral/Dextral omens restrict to prefixes/suffixes,
 * Omen of Whittling makes Chaos remove the lowest-level mod). Source used:
 * https://poe-vault.com/poe2/guides/currency-and-crafting
 */
import { statKey, type Weights } from "./compare";
import type { AffixResult, Evaluation } from "./evaluate";
import type { GameData, GameMod } from "./gameData";

export interface Suggestion {
  /** The currency or combination, e.g. "Exalted Orb with Omen of Dextral Exaltation". */
  action: string;
  /** What it does here, in a sentence. */
  detail: string;
  /** Chance (0-1) of a result you value, counting eligible mod tiers equally. */
  chance?: number;
  /** How many eligible outcomes there are, and how many you value. */
  outcomes?: { total: number; valued: number };
  /** Higher = more recommended. */
  rank: number;
}

/** Does this data mod have any stat you have a weight for? */
const valued = (m: GameMod, w: Weights) => m.lines.some((l) => (w[statKey(l.template)] ?? 0) > 0);

/** Does this affix on the item have a stat you weight? */
const affixValued = (a: AffixResult, w: Weights) =>
  a.parsed.lines.some((l) => (w[statKey(l.template)] ?? 0) > 0);

/**
 * All mod tiers that could be added: right slot type, allowed at this item level, and not in a
 * mod group the item already has.
 */
function addable(ev: Evaluation, data: GameData, slots: Array<"prefix" | "suffix">): GameMod[] {
  if (!ev.base) return [];
  const taken = new Set(ev.affixes.flatMap((a) => a.match?.groups ?? []));
  const ilvl = ev.item.itemLevel ?? 100;
  return data
    .modsForBase(ev.base)
    .filter((m) => slots.includes(m.slot) && m.level <= ilvl && !m.groups.some((g) => taken.has(g)));
}

function odds(pool: GameMod[], w: Weights) {
  const good = pool.filter((m) => valued(m, w)).length;
  return { total: pool.length, valued: good, chance: pool.length ? good / pool.length : 0 };
}

const pct = (x: number) => `${Math.round(x * 100)}%`;
const tries = (p: number) => (p > 0 ? `about ${Math.max(1, Math.round(1 / p))} tries on average` : "no useful outcomes");

export function craftAdvice(ev: Evaluation, data: GameData, w: Weights): Suggestion[] {
  const item = ev.item;
  const out: Suggestion[] = [];
  if (item.corrupted) return [{ action: "Nothing", detail: "Corrupted items can't be changed further.", rank: 0 }];
  if (item.rarity === "Unique") return [{ action: "Nothing", detail: "Unique mods are fixed.", rank: 0 }];

  const openPrefix = ev.prefixes.used < (item.rarity === "Rare" ? 3 : 1);
  const openSuffix = ev.suffixes.used < (item.rarity === "Rare" ? 3 : 1);

  if (item.rarity === "Normal") {
    const pool = addable(ev, data, ["prefix", "suffix"]);
    const o = odds(pool, w);
    out.push({
      action: "Orb of Transmutation, then Augmentation",
      detail: `Makes it magic with up to two mods. Each roll lands on a mod you value ${pct(o.chance)} of the time.`,
      ...o,
      outcomes: o,
      rank: 3,
    });
    out.push({
      action: "Essence",
      detail: "Guarantees one specific mod (choose the essence for a stat you need), the safest start in SSF.",
      rank: 4,
    });
    out.push({
      action: "Orb of Alchemy",
      detail: "Straight to rare with four random mods: quick, but you can't steer it.",
      rank: 1,
    });
  }

  if (item.rarity === "Magic") {
    if (openPrefix || openSuffix) {
      const pool = addable(ev, data, [...(openPrefix ? ["prefix" as const] : []), ...(openSuffix ? ["suffix" as const] : [])]);
      const o = odds(pool, w);
      out.push({
        action: "Orb of Augmentation",
        detail: `Fills the empty ${openPrefix ? "prefix" : "suffix"}: ${o.valued} of ${o.total} possible mods are ones you value (${tries(o.chance)}).`,
        chance: o.chance,
        outcomes: o,
        rank: 4,
      });
    }
    const pool = addable(ev, data, ["prefix", "suffix"]);
    const o = odds(pool, w);
    out.push({
      action: "Regal Orb",
      detail: `Makes it rare and adds a mod; ${pct(o.chance)} chance it's one you value. Do this once both magic mods are good.`,
      chance: o.chance,
      outcomes: o,
      rank: ev.affixes.every((a) => affixValued(a, w)) ? 5 : 2,
    });
  }

  if (item.rarity === "Rare") {
    const freePrefixes = 3 - ev.prefixes.used;
    const freeSuffixes = 3 - ev.suffixes.used;
    if (freePrefixes > 0 || freeSuffixes > 0) {
      const both = odds(addable(ev, data, [...(freePrefixes ? ["prefix" as const] : []), ...(freeSuffixes ? ["suffix" as const] : [])]), w);
      out.push({
        action: "Exalted Orb",
        detail: `Adds a mod: ${both.valued} of ${both.total} possibilities are ones you value (${pct(both.chance)}, ${tries(both.chance)}).`,
        chance: both.chance,
        outcomes: both,
        rank: 4,
      });
      if (freePrefixes > 0 && freeSuffixes > 0) {
        const pre = odds(addable(ev, data, ["prefix"]), w);
        const suf = odds(addable(ev, data, ["suffix"]), w);
        const better = pre.chance >= suf.chance ? { side: "Sinistral", what: "prefix", o: pre } : { side: "Dextral", what: "suffix", o: suf };
        if (better.o.chance > both.chance) {
          out.push({
            action: `Exalted Orb with Omen of ${better.side} Exaltation`,
            detail: `Only adds a ${better.what}: ${better.o.valued} of ${better.o.total} are ones you value (${pct(better.o.chance)}).`,
            chance: better.o.chance,
            outcomes: better.o,
            rank: 5,
          });
        }
      }
      out.push({
        action: "Greater or Perfect Exalted Orb",
        detail: "Same, but only rolls higher-level mods, so the low tiers are cut from the pool. Worth it on a strong base.",
        rank: 3,
      });
    }

    // Weak mods: ones you don't value, or valued ones far below the best tier.
    const weak = ev.affixes.filter((a) => !affixValued(a, w) || (a.tierRank ?? 0) > 4);
    if (weak.length) {
      const n = ev.affixes.length;
      const removeOdds = weak.length / n;
      out.push({
        action: "Chaos Orb",
        detail: `Swaps a random mod. ${weak.length} of your ${n} mods are weak (${weak
          .map((a) => a.match?.name ?? a.parsed.lines[0]?.text)
          .join(", ")}), so ${pct(removeOdds)} of the time it removes one of those.`,
        chance: removeOdds,
        rank: 2,
      });
      const lowest = [...ev.affixes].filter((a) => a.match).sort((a, b) => a.match!.level - b.match!.level)[0];
      if (lowest && weak.includes(lowest)) {
        out.push({
          action: "Chaos Orb with Omen of Whittling",
          detail: `Removes the lowest-level mod, which is ${lowest.match!.name} (weak), then adds a new one. A targeted fix.`,
          rank: 5,
        });
      }
      out.push({
        action: "Orb of Annulment",
        detail: `Removes a random mod: ${pct(removeOdds)} chance it's a weak one. With the Sinistral or Dextral Annulment omen, only prefixes or suffixes.`,
        chance: removeOdds,
        rank: 1,
      });
    }

    const lowRolls = ev.affixes.filter((a) => affixValued(a, w) && (a.rollPercent ?? 100) < 40);
    if (lowRolls.length >= 2) {
      out.push({
        action: "Divine Orb",
        detail: `Rerolls the numbers. ${lowRolls.length} mods you value rolled low (under 40% of their range).`,
        rank: 2,
      });
    }
    if (!(freePrefixes > 0 || freeSuffixes > 0) && !weak.length) {
      out.push({ action: "Leave it", detail: "Full of mods you value. Divine Orb only if the rolls are low.", rank: 1 });
    }
  }

  return out.sort((a, b) => b.rank - a.rank);
}
