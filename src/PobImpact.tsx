import { explainPob } from "./core/explain";
import { changes, fmt, pobVerdict, type PobComparison, type PobVerdict } from "./core/pobDiff";

const VERDICT_TEXT: Record<PobVerdict, string> = {
  better: "Better for this build",
  worse: "Worse for this build",
  risky: "More damage, but less survivable",
  safer: "Safer, but less damage",
  same: "Makes almost no difference",
};

const VERDICT_CLASS: Record<PobVerdict, string> = {
  better: "better",
  worse: "worse",
  risky: "risky",
  safer: "better",
  same: "similar",
};

/** Path of Building's verdict: the real change in DPS, effective HP, max hits and the rest. */
export function PobImpact({ result, compact }: { result?: PobComparison; compact?: boolean }) {
  if (!result) return <p className="muted small">Path of Building is calculating…</p>;
  if (result.error) return <p className="warn small">Path of Building: {result.error}</p>;
  if (result.slots.length === 0) return null;
  return (
    <section className="compare pob">
      <h3>
        Path of Building <span className="muted small">(your tree, gems and config included)</span>
      </h3>
      {result.slots.map((s) => {
        const rows = changes(result.before, s.after, result.labels);
        const verdict = pobVerdict(result.before, s.after);
        const shown = compact ? rows.slice(0, 8) : rows;
        return (
          <div key={s.slot} className="compare-block">
            <p className={`verdict ${VERDICT_CLASS[verdict]}`}>
              {VERDICT_TEXT[verdict]}{" "}
              <span className="muted">
                in {s.label}
                {s.replacing ? `, replacing ${s.replacing}` : " (empty now)"}
              </span>
            </p>
            <p className="why">{explainPob(result.before, s.after, result.labels, verdict)}</p>
            {rows.length === 0 ? (
              <p className="muted small">No stat changes.</p>
            ) : (
              <table className="diffs">
                <tbody>
                  {shown.map((c) => (
                    <tr key={c.key}>
                      <td className={c.delta > 0 ? "up" : "down"}>
                        {c.delta > 0 ? "+" : ""}
                        {fmt(c.key, c.delta)}
                      </td>
                      <td>{c.label}</td>
                      <td className="muted small">
                        {fmt(c.key, c.before)} → {fmt(c.key, c.after)}
                        {c.percent !== undefined && Math.abs(c.percent) >= 1 && !c.key.endsWith("Resist")
                          ? ` (${c.percent > 0 ? "+" : ""}${Math.round(c.percent)}%)`
                          : ""}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {shown.length < rows.length && (
              <p className="muted small">…and {rows.length - shown.length} more in the main window.</p>
            )}
          </div>
        );
      })}
    </section>
  );
}
