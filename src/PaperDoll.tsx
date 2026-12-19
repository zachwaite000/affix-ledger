/**
 * An equipment screen: your saved gear laid out by body slot, like a character sheet.
 *
 * The layout is a CSS grid with named areas. Each slot says which area it occupies
 * (grid-area: helmet, weapon, ...), and the grid template in App.css draws the arrangement,
 * so moving a slot means editing one line of CSS, not the markup.
 */
import { ICONS, type IconName } from "./core/icons";
import type { Assessment } from "./core/assess";
import { slotsFor, type Comparison } from "./core/compare";
import { parseItem } from "./core/parseItem";
import type { ParsedItem } from "./core/types";
import { clearSlot, type Equipped } from "./store";

interface SlotDef {
  /** CSS grid area name. */
  area: string;
  /** Slot name as used in the equipped store. */
  slot: string;
  /** Which of the saved items (rings have two). */
  index: number;
  label: string;
  /** A simple original icon for the slot. */
  icon: IconName;
}

const SLOTS: SlotDef[] = [
  { area: "weapon", slot: "Weapon", index: 0, label: "Weapon", icon: "attack" },
  { area: "helmet", slot: "Helmet", index: 0, label: "Helmet", icon: "helmet" },
  { area: "amulet", slot: "Amulet", index: 0, label: "Amulet", icon: "amulet" },
  { area: "offhand", slot: "Off Hand", index: 0, label: "Off hand", icon: "shield" },
  { area: "ring1", slot: "Ring", index: 0, label: "Ring", icon: "ring" },
  { area: "body", slot: "Body Armour", index: 0, label: "Body armour", icon: "body" },
  { area: "ring2", slot: "Ring", index: 1, label: "Ring", icon: "ring" },
  { area: "gloves", slot: "Gloves", index: 0, label: "Gloves", icon: "gloves" },
  { area: "belt", slot: "Belt", index: 0, label: "Belt", icon: "belt" },
  { area: "boots", slot: "Boots", index: 0, label: "Boots", icon: "boots" },
];

export function PaperDoll({
  equipped,
  candidate,
  assessments = [],
  compact = false,
}: {
  equipped: Equipped;
  /** The item being looked at: its slot lights up green (better) or red (worse). */
  candidate?: ParsedItem;
  assessments?: Assessment[];
  compact?: boolean;
}) {
  return (
    <div className={`doll ${compact ? "compact" : ""}`}>
      {SLOTS.map((def) => {
        const text = equipped[def.slot]?.[def.index];
        const item = text ? parseItem(text) : undefined;
        const found = assessments.find((a) => a.slot === def.slot && a.index === def.index && !a.same);
        const verdict = found?.comparison;
        const risky = !!found?.warnings.length && verdict?.verdict !== "worse";
        const emptyTarget = candidate && !item && sameSlot(candidate, def);
        return (
          <Slot
            key={def.area}
            def={def}
            item={item}
            comparison={verdict}
            risky={risky}
            target={emptyTarget}
            compact={compact}
          />
        );
      })}
    </div>
  );
}

function Slot({
  def,
  item,
  comparison,
  risky,
  target,
  compact,
}: {
  def: SlotDef;
  item?: ParsedItem;
  comparison?: Comparison;
  risky?: boolean;
  target?: boolean;
  compact: boolean;
}) {
  const state = risky ? "risky" : (comparison?.verdict ?? (target ? "target" : ""));
  const rarity = item?.rarity.toLowerCase() ?? "empty";
  // The browser shows "title" as a tooltip on hover: a cheap way to show every mod.
  const tooltip = item
    ? [item.name, item.baseLine, "", ...[...item.implicits, ...item.explicits].flatMap((m) => m.lines.map((l) => l.text))]
        .filter((x) => x !== undefined)
        .join("\n")
    : `${def.label}: not saved. Hover yours in game and press Ctrl+Shift+D.`;

  return (
    <div className={`slot rarity-${rarity} ${state}`} style={{ gridArea: def.area }} title={tooltip}>
      <span className="slot-label">{def.label}</span>
      {item ? (
        <>
          <span className="slot-name">{item.name ?? item.baseLine}</span>
          {!compact && item.name && <span className="slot-base">{item.baseLine}</span>}
        </>
      ) : (
        <SlotIcon name={def.icon} />
      )}
      {comparison && (
        <span className="slot-score">
          {comparison.score > 0 ? "+" : ""}
          {comparison.score}
        </span>
      )}
      {!compact && item && (
        <button className="slot-clear" title="Forget this item" onClick={() => clearSlot(def.slot, def.index)}>
          ×
        </button>
      )}
    </div>
  );
}

function sameSlot(candidate: ParsedItem, def: SlotDef): boolean {
  return slotsFor(candidate.itemClass).includes(def.slot);
}

function SlotIcon({ name }: { name: IconName }) {
  const icon = ICONS[name];
  return (
    <svg className="slot-glyph" viewBox="0 0 24 24" aria-hidden>
      <path d={icon.d} fillRule={icon.evenOdd ? "evenodd" : "nonzero"} />
    </svg>
  );
}
