import { slotFor } from "./core/compare";
import type { Assessment } from "./core/assess";
import { explainAssessment } from "./core/explain";
import type { ParsedItem } from "./core/types";

/** "Compared with what you're wearing": one block per equipped item in the same slot. */
export function ComparisonView({ item, assessments }: { item: ParsedItem; assessments: Assessment[] }) {
  const slot = slotFor(item.itemClass);
  if (!slot) return null;
  if (assessments.length === 0) {
    return (
      <p className="muted small compare-empty">
        No equipped {slot.toLowerCase()} saved. Hover yours in game and press Ctrl+Shift+D to compare against it.
      </p>
    );
  }
  return (
    <section className="compare">
      <h3>Compared with your equipped {[...new Set(assessments.map((a) => (a.slot === "Off Hand" ? "off-hand weapon" : a.slot.toLowerCase())))].join(" and ")}</h3>
      {assessments.map((a) => {
        if (a.same) {
          return (
            <p key={`${a.slot}${a.index}`} className="muted small">
              This is your equipped {a.slot.toLowerCase()}.
            </p>
          );
        }
        const c = a.comparison;
        const weighted = c.diffs.filter((d) => d.weight !== 0);
        const other = c.diffs.filter((d) => d.weight === 0);
        return (
          <div key={`${a.slot}${a.index}`} className="compare-block">
            <p className={`verdict ${a.warnings.length && c.verdict !== "worse" ? "risky" : c.verdict}`}>
              {c.verdict === "better"
                ? a.warnings.length
                  ? "Better stats, but risky,"
                  : "Better"
                : c.verdict === "worse"
                  ? "Worse"
                  : "About the same"}{" "}
              than{" "}
              {a.current.name ?? a.current.baseLine}{" "}
              <span className="muted">
                (score {c.score > 0 ? "+" : ""}
                {c.score})
              </span>
            </p>
            <p className="why">{explainAssessment(a)}</p>
            {a.warnings.map((w) => (
              <p key={w} className="danger">
                ⚠ {w}
              </p>
            ))}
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
