/**
 * Permanent campaign rewards ("story passives") and the elemental resistance penalty, for
 * Path of Exile 2 version 1.0. You tick off what you have done; the planner adds the bonuses.
 *
 * Sources (checked December 2026, third-party guides, so verify in game):
 *   https://conquestcapped.com/guides/path-of-exile-2/permanent-stats/
 *   https://allthings.how/path-of-exile-2-permanent-quest-bonuses/
 *   https://conquestcapped.com/guides/path-of-exile-2/resistances/
 * Rewards marked `unconfirmed` appear in only one of those guides.
 */
import type { Attribute, Resistance } from "./planner";

export interface Effect {
  res?: Partial<Record<Resistance, number>>;
  attr?: Partial<Record<Attribute, number>>;
  life?: number;
  /** % increased maximum life. */
  lifePct?: number;
  manaPct?: number;
  spirit?: number;
  passivePoints?: number;
}

export interface RewardOption {
  id: string;
  label: string;
  effect: Effect;
}

export interface Reward {
  id: string;
  act: string;
  /** Where or from whom. */
  source: string;
  label: string;
  /** A plain reward, or a choice between options (tattoos, lessons). */
  effect?: Effect;
  options?: RewardOption[];
  unconfirmed?: boolean;
}

const pts = (n: number): Effect => ({ passivePoints: n });

export const REWARDS: Reward[] = [
  // Act 1
  { id: "a1-beira", act: "Act 1", source: "Beira of the Rotten Pack, Clearfell", label: "+10% Cold Resistance", effect: { res: { cold: 10 } } },
  { id: "a1-crowbell", act: "Act 1", source: "Crowbell, The Hunting Grounds", label: "+2 passive points", effect: pts(2) },
  { id: "a1-gembloom", act: "Act 1", source: "King in the Mists, Freythorn", label: "+30 Spirit", effect: { spirit: 30 } },
  { id: "a1-lute", act: "Act 1", source: "Una's Lute", label: "+2 passive points", effect: pts(2) },
  { id: "a1-candlemass", act: "Act 1", source: "Candlemass, Ogham Manor", label: "+20 maximum Life", effect: { life: 20 } },
  // Act 2
  { id: "a2-kabala", act: "Act 2", source: "Kabala, Constrictor Queen, Keth", label: "+2 passive points", effect: pts(2) },
  { id: "a2-letter", act: "Act 2", source: "Final letter to Shambrin, Deshar", label: "+2 passive points", effect: pts(2) },
  { id: "a2-garukhan", act: "Act 2", source: "Sisters of Garukhan, Spires of Deshar", label: "+10% Lightning Resistance", effect: { res: { lightning: 10 } } },
  { id: "a2-relics", act: "Act 2", source: "Relic Altar, Valley of the Titans", label: "+1 Charm Slot and a charm bonus", effect: {} },
  // Act 3
  { id: "a3-silverfist", act: "Act 3", source: "Mighty Silverfist, Jungle Ruins", label: "+2 passive points", effect: pts(2) },
  { id: "a3-venom", act: "Act 3", source: "Servi, Venom Crypts", label: "Stun, ailment threshold or mana regeneration", effect: {} },
  { id: "a3-gemrot", act: "Act 3", source: "Ignagduk, Azak Bog", label: "+30 Spirit", effect: { spirit: 30 } },
  { id: "a3-flamecore", act: "Act 3", source: "Blackjaw, Jiquani's Machinarium", label: "+10% Fire Resistance", effect: { res: { fire: 10 } } },
  { id: "a3-heart", act: "Act 3", source: "Sacrificial Heart, Aggorat", label: "+2 passive points", effect: pts(2) },
  // Act 4
  { id: "a4-omniphobia", act: "Act 4", source: "Omniphobia, Journey's End", label: "+2 passive points", effect: pts(2) },
  { id: "a4-yama", act: "Act 4", source: "Yama the White, Halls of the Dead", label: "+2 passive points", effect: pts(2) },
  { id: "a4-hinekora", act: "Act 4", source: "Eye of Hinekora", label: "5% increased maximum Mana", effect: { manaPct: 5 } },
  {
    id: "a4-tawhoa", act: "Act 4", source: "Tawhoa's test, Halls of the Dead", label: "Tattoo",
    options: [
      { id: "dex", label: "+5 Dexterity", effect: { attr: { dexterity: 5 } } },
      { id: "lightning", label: "+5% Lightning Resistance", effect: { res: { lightning: 5 } } },
    ],
  },
  {
    id: "a4-tasalio", act: "Act 4", source: "Tasalio's test, Halls of the Dead", label: "Tattoo",
    options: [
      { id: "int", label: "+5 Intelligence", effect: { attr: { intelligence: 5 } } },
      { id: "cold", label: "+5% Cold Resistance", effect: { res: { cold: 5 } } },
    ],
  },
  {
    id: "a4-ngamahu", act: "Act 4", source: "Ngamahu's test, Halls of the Dead", label: "Tattoo",
    options: [
      { id: "str", label: "+5 Strength", effect: { attr: { strength: 5 } } },
      { id: "fire", label: "+5% Fire Resistance", effect: { res: { fire: 5 } } },
    ],
  },
  { id: "a4-justice", act: "Act 4", source: "Goddess of Justice, Abandoned Prison", label: "Flask life or mana recovery", effect: {} },
  { id: "a4-lesson", act: "Act 4", source: "Great White One, Whakapanu Island", label: "Kaom's or Rakiata's Lesson", effect: {} },
  { id: "a4-sulphite", act: "Act 4", source: "Sulphite Potion, Isle of Kin", label: "+10% Lightning Resistance", effect: { res: { lightning: 10 } }, unconfirmed: true },
  // Act 5
  { id: "a5-vial", act: "Act 5", source: "Mysterious Vial, The Cisterns", label: "5% increased maximum Life", effect: { lifePct: 5 } },
  { id: "a5-thrax", act: "Act 5", source: "Thrax, The Grand Arena", label: "+2 passive points", effect: pts(2) },
  { id: "a5-gemcrust", act: "Act 5", source: "Heart of the Blight, Blighted Crypt", label: "+40 Spirit", effect: { spirit: 40 } },
  { id: "a5-armando", act: "Act 5", source: "Armando, Den of Pleasure", label: "+2 passive points", effect: pts(2) },
  // Act 6
  { id: "a6-oriana", act: "Act 6", source: "Oriana, the Fractured", label: "+2 passive points", effect: pts(2) },
  { id: "a6-doryani", act: "Act 6", source: "Doryani, The Ziggurat Refuge", label: "+2 passive points", effect: pts(2) },
  // Kingsmarch (Expedition remnants)
  { id: "km-vorana", act: "Kingsmarch", source: "Vorana's Boon", label: "+5% to all Elemental Resistances", effect: { res: { fire: 5, cold: 5, lightning: 5 } }, unconfirmed: true },
  { id: "km-uhtred", act: "Kingsmarch", source: "Uhtred's Boon", label: "+10 Spirit", effect: { spirit: 10 }, unconfirmed: true },
  { id: "km-medved", act: "Kingsmarch", source: "Medved's Boon", label: "5% increased maximum Life and Mana", effect: { lifePct: 5, manaPct: 5 }, unconfirmed: true },
];

/** Where you are playing, which sets the elemental resistance penalty. Chaos is never penalised. */
export const STAGES = [
  { id: "act1", label: "Act 1", penalty: 0 },
  { id: "act2", label: "Act 2", penalty: -10 },
  { id: "act3", label: "Act 3", penalty: -20 },
  { id: "act4", label: "Act 4", penalty: -30 },
  { id: "act5", label: "Act 5", penalty: -40 },
  { id: "act6", label: "Act 6", penalty: -50 },
  { id: "maps", label: "Endgame maps", penalty: -60 },
] as const;
export type StageId = (typeof STAGES)[number]["id"];

/** What you have ticked: reward id -> true, or the chosen option id for choices. */
export type CampaignProgress = Record<string, true | string>;

export interface CampaignBonus {
  res: Record<Resistance, number>;
  attr: Record<Attribute, number>;
  life: number;
  lifePct: number;
  manaPct: number;
  spirit: number;
  passivePoints: number;
  /** Elemental resistance penalty for the current stage (0 or negative). */
  penalty: number;
}

export function campaignBonus(progress: CampaignProgress, stage: StageId): CampaignBonus {
  const b: CampaignBonus = {
    res: { fire: 0, cold: 0, lightning: 0, chaos: 0 },
    attr: { strength: 0, dexterity: 0, intelligence: 0 },
    life: 0,
    lifePct: 0,
    manaPct: 0,
    spirit: 0,
    passivePoints: 0,
    penalty: STAGES.find((s) => s.id === stage)?.penalty ?? 0,
  };
  for (const r of REWARDS) {
    const got = progress[r.id];
    if (!got) continue;
    const effect = r.options ? r.options.find((o) => o.id === got)?.effect : r.effect;
    if (!effect) continue;
    for (const [k, v] of Object.entries(effect.res ?? {})) b.res[k as Resistance] += v;
    for (const [k, v] of Object.entries(effect.attr ?? {})) b.attr[k as Attribute] += v;
    b.life += effect.life ?? 0;
    b.lifePct += effect.lifePct ?? 0;
    b.manaPct += effect.manaPct ?? 0;
    b.spirit += effect.spirit ?? 0;
    b.passivePoints += effect.passivePoints ?? 0;
  }
  return b;
}

export const NO_CAMPAIGN: CampaignBonus = campaignBonus({}, "act1");
