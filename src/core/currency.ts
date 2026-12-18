/**
 * "Craft with what I have": you enter how much of each currency you hold, and the app looks
 * across your equipped gear and stash for the best use of it. It reuses the crafting advisor's
 * suggestions and keeps only the ones you can actually pay for.
 */
import type { Weights } from "./compare";
import { craftAdvice, type Suggestion } from "./craft";
import type { Evaluation } from "./evaluate";
import type { GameData } from "./gameData";

export const CURRENCIES = [
  { id: "transmute", label: "Orb of Transmutation", match: /Transmutation/ },
  { id: "augment", label: "Orb of Augmentation", match: /Augmentation/ },
  { id: "alchemy", label: "Orb of Alchemy", match: /Alchemy/ },
  { id: "regal", label: "Regal Orb", match: /Regal/ },
  { id: "exalted", label: "Exalted Orb", match: /(?<!Greater or Perfect )Exalted Orb/ },
  { id: "greaterExalted", label: "Greater or Perfect Exalted Orb", match: /Greater or Perfect Exalted/ },
  { id: "chaos", label: "Chaos Orb", match: /Chaos Orb/ },
  { id: "annulment", label: "Orb of Annulment", match: /Annulment/ },
  { id: "divine", label: "Divine Orb", match: /Divine/ },
  { id: "essence", label: "Any Essence", match: /Essence/ },
  { id: "omenExalt", label: "Sinistral/Dextral Exalt Omen", match: /Omen of (Sinistral|Dextral)/ },
  { id: "omenWhittling", label: "Omen of Whittling", match: /Whittling/ },
] as const;

export type CurrencyId = (typeof CURRENCIES)[number]["id"];
export type Wallet = Partial<Record<CurrencyId, number>>;

/** The currencies a suggestion's action needs, e.g. "Exalted Orb with Omen of Dextral…" needs two. */
export function needs(action: string): CurrencyId[] {
  return CURRENCIES.filter((c) => c.match.test(action)).map((c) => c.id);
}

export function affordable(action: string, wallet: Wallet): boolean {
  const n = needs(action);
  return n.length > 0 && n.every((id) => (wallet[id] ?? 0) > 0);
}

export interface CraftOption {
  /** Where the item is: "Equipped boots", "Stash". */
  where: string;
  item: Evaluation;
  suggestion: Suggestion;
  /** Rank adjusted by the odds of a result you value. */
  score: number;
}

/** The best affordable step for each item, best first. */
export function craftWithWallet(
  items: Array<{ where: string; ev: Evaluation }>,
  data: GameData,
  weights: Weights,
  wallet: Wallet,
): CraftOption[] {
  const out: CraftOption[] = [];
  for (const { where, ev } of items) {
    const options = craftAdvice(ev, data, weights).filter((s) => affordable(s.action, wallet));
    if (!options.length) continue;
    const score = (s: Suggestion) => s.rank * (s.chance ?? 0.5);
    const best = options.reduce((a, b) => (score(b) > score(a) ? b : a));
    out.push({ where, item: ev, suggestion: best, score: score(best) });
  }
  return out.sort((a, b) => b.score - a.score);
}
