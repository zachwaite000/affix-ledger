import { compareItems, slotFor, type Weights } from "./core/compare";
import { parseItem } from "./core/parseItem";
import type { ParsedItem } from "./core/types";
import type { Equipped } from "./equipped";

/** "Compared with what you're wearing": one block per equipped item in the same slot. */
export function ComparisonView({ item, equipped, weights }: { item: ParsedItem; equipped: Equipped; weights: Weights }) {
  const slot = slotFor(item.itemClass);
  if (!slot) return null;
  const worn = equipped[slot] ?? [];
  if (worn.length === 0) {
    return (
      <p className="muted small compare-empty">
        No equipped {slot.toLowerCase()} saved. Hover yours in game and press Ctrl+Shift+D to compare against it.
      </p>
    );
  }
  return (
    <section className="compare">
      <h3>Compared with your equipped {slot.toLowerCase()}</h3>
      {worn.map((text, i) => {
        const current = parseItem(text);
        if (sameItem(item, current)) {
          return (
            <p key={i} className="muted small">
              This is your equipped {slot.toLowerCase()}.
            </p>
          );
        }
        const c = compareItems(item, current, weights);
        const weighted = c.diffs.filter((d) => d.weight !== 0);
        const other = c.diffs.filter((d) => d.weight === 0);
        return (
          <div key={i} className="compare-block">
            <p className={`verdict ${c.verdict}`}>
              {c.verdict === "better" ? "Better" : c.verdict === "worse" ? "Worse" : "About the same"} than{" "}
              {current.name ?? current.baseLine} <span className="muted">(score {c.score > 0 ? "+" : ""}{c.score})</span>
            </p>
            <table className="diffs">
              <tbody>
                {weighted.map((d) => (
                  <tr key={d.key}>
                    <td className={d.delta > 0 ? "up" : "down"}>
                      {d.delta > 0 ? "+" : ""}
                      {d.delta}
                    </td>
                    <td>{d.label}</td>
                    <td className="muted small">
                      ×{d.weight} = {d.score > 0 ? "+" : ""}
                      {d.score}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {other.length > 0 && (
              <p className="muted small">
                Not weighted: {other.map((d) => `${d.delta > 0 ? "+" : ""}${d.delta} ${d.label}`).join("; ")}
              </p>
            )}
          </div>
        );
      })}
    </section>
  );
}

/** True when two parsed items are the same piece of gear (same name, base and mods). */
function sameItem(a: ParsedItem, b: ParsedItem): boolean {
  const mods = (x: ParsedItem) => JSON.stringify(x.explicits.map((m) => m.lines.map((l) => l.text)));
  return a.name === b.name && a.baseLine === b.baseLine && mods(a) === mods(b);
}
