/**
 * Simple original icons, drawn for this app (no GGG artwork, no third-party icon set).
 *
 * Each icon is SVG "path data" on a 24 x 24 grid: a tiny drawing language where M moves the
 * pen, L/H/V draw lines, A draws arcs, C draws curves and Z closes the shape. The same string
 * works in two places: as an <svg><path d="…"/></svg> on the page, and as `new Path2D(d)` on
 * the passive tree's canvas.
 */

export interface Icon {
  d: string;
  /** Holes in the shape (rings, the crosshair) need the "even-odd" fill rule. */
  evenOdd?: boolean;
}

const ICON_DATA = {
  life: { d: "M12 21s-7-4.4-9.3-8.6C1 9 3 5 6.6 5c2 0 3.4 1.1 5.4 3.2C14 6.1 15.4 5 17.4 5 21 5 23 9 21.3 12.4 19 16.6 12 21 12 21z" },
  mana: { d: "M12 2s7 8 7 13a7 7 0 0 1-14 0c0-5 7-13 7-13z" },
  energyShield: { d: "M12 2l3 7 7 3-7 3-3 7-3-7-7-3 7-3z" },
  shield: { d: "M12 2l8 3v6c0 5.2-3.4 9.4-8 11-4.6-1.6-8-5.8-8-11V5z" },
  evasion: { d: "M20 3C12 3 6 8 5 16l-2 5 2 .6L7 17c7 0 12-6 13-14z" },
  fire: { d: "M12 2c1 4 5 6 5 11a5 5 0 0 1-10 0c0-2.2 1-3.6 2.2-4.8.2 1.6 1 2.6 2 3 .3-3.2-.7-6.2.8-9.2z" },
  cold: {
    d: "M11 2h2v7.3l6.3-3.6 1 1.7L14 11l6.3 3.6-1 1.7L13 12.7V22h-2v-9.3l-6.3 3.6-1-1.7L10 13 3.7 9.4l1-1.7L11 11.3z",
  },
  lightning: { d: "M13 2L4 14h6l-2 8 10-12h-6l1-8z" },
  chaos: { d: "M12 2a10 10 0 1 0 10 10h-3a7 7 0 1 1-7-7zM12 9a3 3 0 1 1 0 6 3 3 0 0 1 0-6z" },
  attack: { d: "M19 2h3v3l-9 9 1.5 1.5-1.5 1.5-1.5-1.5L8 19l1 1-2 2-5-5 2-2 1 1 3.5-3.5L7 11l1.5-1.5L10 11z" },
  spell: { d: "M12 2l2.4 7.2H22l-6.2 4.5 2.4 7.3L12 16.5 5.8 21l2.4-7.3L2 9.2h7.6z" },
  crit: {
    d: "M11 2h2v4h-2zM11 18h2v4h-2zM2 11h4v2H2zM18 11h4v2h-4zM12 7a5 5 0 1 1 0 10 5 5 0 0 1 0-10zm0 2.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z",
    evenOdd: true,
  },
  speed: { d: "M3 6l6 6-6 6-1.5-1.5L6 12 1.5 7.5zM11 6l6 6-6 6-1.5-1.5L14 12 9.5 7.5z" },
  minion: { d: "M12 3a4 4 0 1 1 0 8 4 4 0 0 1 0-8zM4 21c0-4.4 3.6-8 8-8s8 3.6 8 8z" },
  projectile: { d: "M2 11h14l-4-4 1.4-1.4L20 12l-6.6 6.4L12 17l4-4H2z" },
  area: {
    d: "M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18zm0 3a6 6 0 1 0 0 12 6 6 0 0 0 0-12zm0 3a3 3 0 1 1 0 6 3 3 0 0 1 0-6z",
    evenOdd: true,
  },
  flask: { d: "M9 2h6v2h-1v5l5 9a3 3 0 0 1-2.6 4H7.6A3 3 0 0 1 5 18l5-9V4H9z" },
  spirit: { d: "M12 7a5 5 0 1 1 0 10 5 5 0 0 1 0-10zM11 1h2v4h-2zM11 19h2v4h-2zM1 11h4v2H1zM19 11h4v2h-4z" },
  curse: { d: "M12 5C6 5 2 12 2 12s4 7 10 7 10-7 10-7-4-7-10-7zm0 3a4 4 0 1 1 0 8 4 4 0 0 1 0-8z", evenOdd: true },
  socket: { d: "M12 2l10 10-10 10L2 12zm0 5l-5 5 5 5 5-5z", evenOdd: true },
  // Equipment slots.
  helmet: { d: "M4 14a8 8 0 0 1 16 0v5h-5v-4H9v4H4z" },
  body: { d: "M8 3l4 2 4-2 5 3-2 5-2-1v11H7V10l-2 1-2-5z" },
  gloves: {
    d: "M7 22v-9L4.5 8.8l1.7-1L9 11V4.5a1.5 1.5 0 0 1 3 0V10h.5V3.5a1.5 1.5 0 0 1 3 0V10h.5V5a1.5 1.5 0 0 1 3 0v9l-2 8z",
  },
  boots: { d: "M7 2h6v11l6 3.5c1.3.8 2 1.9 2 3.5v1H4v-4l3-2z" },
  belt: { d: "M2 9h20v6H2zm9 1v4h2v-4z", evenOdd: true },
  amulet: { d: "M6 2c0 6 3 9 6 10 3-1 6-4 6-10h-1.5c0 4.8-2.2 7.2-4.5 8.3C9.7 9.2 7.5 6.8 7.5 2zM12 13a4 4 0 1 1 0 8 4 4 0 0 1 0-8z" },
  ring: { d: "M12 6a8 8 0 1 1 0 16 8 8 0 0 1 0-16zm0 3a5 5 0 1 0 0 10 5 5 0 0 0 0-10zM9 1h6l-1.5 4h-3z", evenOdd: true },
} satisfies Record<string, Icon>;

export type IconName = keyof typeof ICON_DATA;
export const ICONS: Record<IconName, Icon> = ICON_DATA;

/** Colour per category, matching the app's colours for each element. */
export const ICON_COLOURS: Partial<Record<IconName | "str" | "dex" | "int", string>> = {
  life: "#e06363",
  mana: "#5b8ee0",
  energyShield: "#8fa8e8",
  shield: "#b8ab8f",
  evasion: "#8fc46a",
  fire: "#e07a4f",
  cold: "#7fb2e5",
  lightning: "#e5d45f",
  chaos: "#b27fd6",
  attack: "#cfc8b8",
  spell: "#b993e6",
  crit: "#f0c050",
  speed: "#9fd67a",
  minion: "#a3c9a8",
  projectile: "#d4b483",
  area: "#d9b36c",
  flask: "#6fd0c0",
  spirit: "#ffd27f",
  curse: "#a58ae0",
  socket: "#c9c3b6",
  str: "#e06666",
  dex: "#8fc46a",
  int: "#6fa8dc",
};

/**
 * Picks an icon for a passive from its stat text. The first rule that matches wins, so the
 * order matters: "minion life" is a minion passive, "fire resistance" a fire one, "critical
 * spell damage" a critical one, "attack speed" a speed one.
 */
const RULES: [IconName, RegExp][] = [
  ["minion", /minion|companion|summon/],
  ["curse", /curse|hex|exposure|mark\b|blind|intimidate|debuff|ailment|decay/],
  ["spirit", /spirit|aura|presence|reservation|charge|infusion|archon/],
  ["flask", /flask|charm|potion/],
  ["fire", /fire|ignite|burn|flammability/],
  ["cold", /cold|freeze|chill/],
  ["lightning", /lightning|shock|electrocut/],
  ["chaos", /chaos|poison|wither/],
  ["crit", /critical/],
  ["speed", /speed|cooldown|duration/],
  ["energyShield", /energy shield/],
  ["life", /\blife\b/],
  ["mana", /\bmana\b/],
  ["evasion", /evasion|deflect|dodge/],
  ["shield", /armour|block|stun|ailment threshold|resistance|parry/],
  ["projectile", /projectile|bow|crossbow|arrow|bolt|pierce|chain|quiver/],
  ["area", /area of effect|radius|totem|remnant|hazard|grenade|plant|fissure/],
  ["spell", /spell|cast|grants skill|elemental|meta skill|arcane|energy\b/],
  ["attack", /attack|melee|physical|mace|sword|axe|dagger|spear|quarterstaff|claw|flail|strike|bleed|accuracy|rage|ambush|handed|impale|pin\b|pin buildup|thorns|immobilis|stance|glory|shapeshift/],
];

export function passiveIcon(stats: string[] | undefined): IconName | undefined {
  if (!stats?.length) return undefined;
  // The first line usually says what the passive is about; fall back to all of them.
  for (const text of [stats[0], stats.join(" ")]) {
    const lower = text.toLowerCase();
    for (const [icon, re] of RULES) if (re.test(lower)) return icon;
  }
  return undefined;
}

/** Attribute passives show the first letter of the chosen attribute (or + while unchosen). */
export function attributeLetter(chosen: string | undefined): { letter: string; colour: string } {
  if (!chosen) return { letter: "+", colour: "#c9c3b6" };
  const key = chosen.slice(0, 3).toLowerCase() as "str" | "dex" | "int";
  return { letter: chosen[0], colour: ICON_COLOURS[key] ?? "#c9c3b6" };
}
