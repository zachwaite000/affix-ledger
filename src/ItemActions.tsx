/**
 * Buttons under an evaluated item: save it as equipped (choosing the hand or the ring when
 * there's a choice) or add it to the stash sweep. Used by the popup.
 */
import { slotsFor } from "./core/compare";
import { parseItem } from "./core/parseItem";
import type { ParsedItem } from "./core/types";
import { addToStash, equipItem, type Profile } from "./store";

const short = (text: string) => {
  const it = parseItem(text);
  return it.name ?? it.baseLine ?? "current";
};

export function ItemActions({
  text,
  item,
  profile,
  onSaved,
}: {
  text: string;
  item: ParsedItem;
  profile: Profile;
  /** Called with the slot saved to, or "stash:<count>". */
  onSaved: (slot: string) => void;
}) {
  const slots = slotsFor(item.itemClass);
  const rings = profile.equipped.Ring ?? [];
  const equip: Array<{ label: string; run: () => string | undefined }> = [];
  if (slots[0] === "Ring" && rings.length === 2) {
    rings.forEach((r, i) =>
      equip.push({ label: `Equip, replacing ${short(r)}`, run: () => equipItem(text, "Ring", i) }),
    );
  } else if (slots.length > 1) {
    equip.push({ label: "Equip in main hand", run: () => equipItem(text, "Weapon") });
    equip.push({ label: "Equip in off hand", run: () => equipItem(text, "Off Hand") });
  } else if (slots.length === 1) {
    equip.push({ label: "Equip", run: () => equipItem(text) });
  }
  return (
    <div className="item-actions">
      {equip.map((e) => (
        <button
          key={e.label}
          onClick={() => {
            const slot = e.run();
            if (slot) onSaved(slot);
          }}
        >
          {e.label}
        </button>
      ))}
      <button onClick={() => onSaved(`stash:${addToStash(text)}`)}>Save to stash sweep</button>
    </div>
  );
}
