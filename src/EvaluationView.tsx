import type { AffixResult, Evaluation } from "./core/evaluate";

export function EvaluationView({ ev, compact = false }: { ev: Evaluation; compact?: boolean }) {
  const { item } = ev;
  return (
    <section>
      <h2>
        {item.name ? `${item.name}, ` : ""}
        {ev.base?.name ?? item.baseLine}
        <span className="muted">
          {" "}
          · {item.rarity}
          {item.itemLevel ? ` · item level ${item.itemLevel}` : ""}
        </span>
      </h2>

      {ev.warnings.map((w) => (
        <p key={w} className="warn">
          {w}
        </p>
      ))}

      <p className="slots">
        Prefixes {ev.prefixes.used}/{ev.prefixes.max} · Suffixes {ev.suffixes.used}/{ev.suffixes.max}
      </p>

      <table className="affixes">
        <thead>
          <tr>
            <th>Slot</th>
            <th>Mod</th>
            <th>Tier</th>
            <th>Roll</th>
            {!compact && <th>Better tier at this item level</th>}
          </tr>
        </thead>
        <tbody>
          {ev.affixes.map((a, i) => (
            <AffixRow key={i} a={a} compact={compact} />
          ))}
        </tbody>
      </table>

      {ev.candidates.length > 0 && (
        <>
          <h3>Could still roll</h3>
          <p className="muted small">
            Best tier this item level allows, for mod types not already on the item.
            {item.rarity !== "Rare" ? " Counted as if the item were rare." : ""}
          </p>
          <div className="candidates">
            {(["prefix", "suffix"] as const).map((slot) => (
              <ul key={slot}>
                <li className="head">{slot === "prefix" ? "Prefixes" : "Suffixes"}</li>
                {!ev.candidates.some((c) => c.slot === slot) && <li className="muted">No open slots</li>}
                {ev.candidates
                  .filter((c) => c.slot === slot)
                  .map((c) => (
                    <li key={c.best.id}>
                      {lines(c.best.display)}
                      <span className="muted small"> {c.best.name}, level {c.best.level}</span>
                    </li>
                  ))}
              </ul>
            ))}
          </div>
        </>
      )}
    </section>
  );
}

function AffixRow({ a, compact }: { a: AffixResult; compact: boolean }) {
  const flags = [a.parsed.fractured && "fractured", a.parsed.desecrated && "desecrated", a.parsed.crafted && "crafted"]
    .filter(Boolean)
    .join(", ");
  return (
    <tr>
      <td>{a.slot}</td>
      <td>
        {a.parsed.lines.map((l, i) => (
          <div key={i}>{l.text}</div>
        ))}
        <span className="muted small">
          {a.match ? a.match.name : "no match in game data"}
          {flags ? ` · ${flags}` : ""}
          {compact && a.bestAtItemLevel ? ` · up to ${a.bestAtItemLevel.name} at this item level` : ""}
        </span>
      </td>
      <td>{a.tierRank ? `${a.tierRank} of ${a.tierCount}` : "?"}</td>
      <td>{a.rollPercent !== undefined ? <RollBar pct={a.rollPercent} /> : "fixed"}</td>
      {compact ? null : (
        <td className="small">{a.bestAtItemLevel ? `${a.bestAtItemLevel.name}: ${a.bestAtItemLevel.display}` : ""}</td>
      )}
    </tr>
  );
}

function RollBar({ pct }: { pct: number }) {
  return (
    <span className="roll" title={`${pct}% of the way from the tier's minimum to its maximum`}>
      <span className="bar" style={{ width: `${pct}%` }} />
      <span className="label">{pct}%</span>
    </span>
  );
}

function lines(text: string) {
  return text.split("\n").map((l, i) => <div key={i}>{l}</div>);
}
