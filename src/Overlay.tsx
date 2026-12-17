/**
 * The hotkey popup. It sits hidden until the Rust side sends an "item-copied" event with the
 * item text, then shows a compact evaluation. Escape, or clicking back into the game, hides it.
 */
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { useEffect, useMemo, useState } from "react";
import { evaluate, type Evaluation } from "./core/evaluate";
import { parseItem } from "./core/parseItem";
import { EvaluationView } from "./EvaluationView";
import { useGameData } from "./useGameData";
import "./App.css";

export default function Overlay() {
  const { data, error } = useGameData();
  const [text, setText] = useState<string | null>(null);

  useEffect(() => {
    const win = getCurrentWindow();
    const hide = () => void win.hide();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && hide();
    window.addEventListener("keydown", onKey);

    const unlisten = Promise.all([
      listen<string>("item-copied", (e) => setText(e.payload)),
      // Clicking anywhere else (such as back into the game) takes focus away: hide.
      win.onFocusChanged(({ payload: focused }) => !focused && hide()),
    ]);
    return () => {
      window.removeEventListener("keydown", onKey);
      void unlisten.then((fns) => fns.forEach((f) => f()));
    };
  }, []);

  const result = useMemo((): { ev?: Evaluation; error?: string } => {
    if (!data || !text) return {};
    try {
      return { ev: evaluate(parseItem(text), data) };
    } catch (e) {
      return { error: (e as Error).message };
    }
  }, [data, text]);

  return (
    <main className="overlay" data-tauri-drag-region>
      {error && <p className="warn">{error}</p>}
      {result.error && <p className="warn">{result.error}</p>}
      {result.ev ? <EvaluationView ev={result.ev} compact /> : <p className="muted">Waiting for an item…</p>}
      <p className="muted small hint">Esc to close</p>
    </main>
  );
}
