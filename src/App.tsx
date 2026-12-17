import { useEffect, useMemo, useState } from "react";
import { evaluate, type AffixResult, type Evaluation } from "./core/evaluate";
import { GameData, type RawGameData } from "./core/gameData";
import { parseItem } from "./core/parseItem";
import "./App.css";

/** Loads public/data/poe2-data.json once (written by `npm run data`). */
function useGameData() {
  const [data, setData] = useState<GameData | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    fetch("/data/poe2-data.json")
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json() as Promise<RawGameData>;
      })
      .then((raw) => setData(new GameData(raw)))
      .catch((e) => setError(`Could not load game data (${e.message}). Run "npm run data" first.`));
  }, []);
  return { data, error };
}

export default function App() {
  const { data, error } = useGameData();
  const [text, setText] = useState("");

  const result = useMemo((): { ev?: Evaluation; error?: string } => {
    if (!data || !text.trim()) return {};
    try {
      return { ev: evaluate(parseItem(text), data) };
    } catch (e) {
      return { error: (e as Error).message };
    }
  }, [data, text]);

  return (
    <main className="app">
      <header className="top">
        <h1>Affix Ledger</h1>
        <span className="muted">
          {data ? `Game data from ${new Date(data.generatedAt).toLocaleDateString()}` : "Loading game data…"}
        </span>
      </header>

      {error && <p className="warn">{error}</p>}

      <textarea
        className="paste"
        placeholder="Hover an item in game, press Ctrl+Alt+C, then paste here (Ctrl+V)."
        value={text}
        onChange={(e) => setText(e.target.value)}
        spellCheck={false}
      />

      {result.error && <p className="warn">{result.error}</p>}
      {result.ev && <EvaluationView ev={result.ev} />}

      <footer className="muted small">
        Personal tool. Not affiliated with or endorsed by Grinding Gear Games.
      </footer>
    </main>
  );
}

function EvaluationView({ ev }: { ev: Evaluation }) {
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
            <th>Better tier at this item level</th>
          </tr>
        </thead>
        <tbody>
          {ev.affixes.map((a, i) => (
            <AffixRow key={i} a={a} />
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

function AffixRow({ a }: { a: AffixResult }) {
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
        </span>
      </td>
      <td>{a.tierRank ? `${a.tierRank} of ${a.tierCount}` : "?"}</td>
      <td>{a.rollPercent !== undefined ? <RollBar pct={a.rollPercent} /> : "fixed"}</td>
      <td className="small">{a.bestAtItemLevel ? `${a.bestAtItemLevel.name}: ${a.bestAtItemLevel.display}` : ""}</td>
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
