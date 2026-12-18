import { levellingNotes } from "./core/levelling";
import { parseItem } from "./core/parseItem";
import type { PobSummary } from "./core/pobDiff";
import type { ParsedItem } from "./core/types";
import type { Profile } from "./store";

/** During the campaign: weapon damage against yours, and whether you can wear it yet. */
export function LevellingNotes({ item, profile, summary }: { item: ParsedItem; profile: Profile; summary?: PobSummary }) {
  if (profile.stage === "maps") return null;
  const weaponText = profile.equipped.Weapon?.[0];
  const notes = levellingNotes(item, weaponText ? parseItem(weaponText) : undefined, summary?.level);
  if (!notes.length) return null;
  return (
    <section className="levelling">
      {notes.map((n) => (
        <p key={n.text} className={n.good ? "up" : "muted"}>
          Levelling: {n.text}
        </p>
      ))}
    </section>
  );
}
