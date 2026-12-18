/**
 * Starter stat weights by build type. Every type starts from the Hardcore weights (life,
 * resistances, movement speed first) and adds what its damage scales with. They are a starting
 * point: adjust them on the Gear tab, and once a Path of Building build is linked its real
 * numbers take over for anything it can calculate.
 */
import { HARDCORE_WEIGHTS, statKey, type Weights } from "./compare";

export const BUILD_TYPES = {
  melee: {
    label: "Melee (maces, spears, quarterstaves…)",
    extra: {
      "#% increased Physical Damage": 1,
      "Adds # to # Physical Damage": 1.5,
      "Adds # to # Fire Damage": 1,
      "Adds # to # Cold Damage": 1,
      "Adds # to # Lightning Damage": 1,
      "#% increased Attack Speed": 3,
      "+# to Accuracy Rating": 0.1,
      "#% increased Critical Hit Chance": 1,
      "+# to Strength": 0.8,
      "+# to Armour": 0.15,
    },
  },
  ranged: {
    label: "Ranged attacks (bows, crossbows)",
    extra: {
      "#% increased Physical Damage": 1,
      "Adds # to # Physical Damage": 1.5,
      "Adds # to # Lightning Damage": 1,
      "Adds # to # Cold Damage": 1,
      "#% increased Attack Speed": 3,
      "+# to level of all Projectile Skills": 20,
      "+# to Accuracy Rating": 0.15,
      "#% increased Critical Hit Chance": 1,
      "+# to Dexterity": 0.8,
      "+# to Evasion Rating": 0.15,
    },
  },
  caster: {
    label: "Spellcaster",
    extra: {
      "#% increased Spell Damage": 1.5,
      "+# to Level of all Spell Skills": 25,
      "#% increased Cast Speed": 3,
      "#% increased Critical Hit Chance for Spells": 1,
      "+# to Intelligence": 0.8,
      "+# to maximum Mana": 0.5,
      "#% increased Mana Regeneration Rate": 0.5,
      "#% increased Energy Shield": 0.8,
    },
  },
  minion: {
    label: "Minions",
    extra: {
      "+# to Level of all Minion Skills": 25,
      "+# to Spirit": 2,
      "Minions have #% increased maximum Life": 1,
      "Minions deal #% increased Damage": 1,
      "+# to Intelligence": 0.6,
      "+# to maximum Mana": 0.4,
    },
  },
} as const satisfies Record<string, { label: string; extra: Record<string, number> }>;

export type BuildType = keyof typeof BUILD_TYPES;

export function starterWeights(type: BuildType): Weights {
  const w: Weights = { ...HARDCORE_WEIGHTS };
  for (const [template, weight] of Object.entries(BUILD_TYPES[type].extra)) w[statKey(template)] = weight;
  return w;
}
