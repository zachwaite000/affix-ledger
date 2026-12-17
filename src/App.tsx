import { listen } from "@tauri-apps/api/event";
import { useEffect, useMemo, useState } from "react";
import { evaluate, type Evaluation } from "./core/evaluate";
import { parseItem } from "./core/parseItem";
import { ComparisonView } from "./ComparisonView";
import { EquippedPanel } from "./EquippedPanel";
import { useStored } from "./equipped";
import { EvaluationView } from "./EvaluationView";
import { useGameData } from "./useGameData";
import "./App.css";

export default function App() {
  const { data, error } = useGameData();
  const [text, setText] = useState("");
  const { equipped, weights } = useStored();

  // In the desktop app, items captured with the hotkeys also show up here.
  useEffect(() => {
    if (!("__TAURI_INTERNALS__" in window)) return;
    const unlisten = listen<string>("item-copied", (e) => setText(e.payload));
    return () => void unlisten.then((f) => f());
  }, []);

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
        placeholder="In game, hover an item and press Ctrl+D for a popup. Or copy it with Ctrl+Alt+C and paste it here."
        value={text}
        onChange={(e) => setText(e.target.value)}
        spellCheck={false}
      />

      {result.error && <p className="warn">{result.error}</p>}
      {result.ev && <ComparisonView item={result.ev.item} equipped={equipped} weights={weights} />}
      {result.ev && <EvaluationView ev={result.ev} />}

      <EquippedPanel equipped={equipped} weights={weights} candidate={result.ev?.item} />

      <footer className="muted small">
        Personal tool. Not affiliated with or endorsed by Grinding Gear Games.
      </footer>
    </main>
  );
}
