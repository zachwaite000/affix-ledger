/**
 * The hotkey popup. It sits hidden until the Rust side sends an "item-copied" event with the
 * item text, then shows a compact evaluation. Escape, or clicking back into the game, hides it.
 */
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { useEffect, useMemo, useState } from "react";
import { evaluate, type Evaluation } from "./core/evaluate";
import { parseItem } from "./core/parseItem";
import { assess } from "./core/assess";
import { ComparisonView } from "./ComparisonView";
import { addToStash, equipItem, useStore } from "./store";
import { EvaluationView } from "./EvaluationView";
import { PaperDoll } from "./PaperDoll";
import { usePobBuild, usePobCompare, usePobStatus } from "./pob";
import { PobImpact } from "./PobImpact";
import { useGameData } from "./useGameData";
import "./App.css";

export default function Overlay() {
  const { data, error } = useGameData();
  const { profile } = useStore();
  const [text, setText] = useState<string | null>(null);
  /** Set when the last hotkey was Ctrl+Shift+D: which slot the item was saved to. */
  const [savedSlot, setSavedSlot] = useState<string | null>(null);

  useEffect(() => {
    const win = getCurrentWindow();
    const hide = () => void win.hide();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && hide();
    window.addEventListener("keydown", onKey);

    const unlisten = Promise.all([
      listen<string>("item-copied", (e) => {
        setSavedSlot(null);
        setText(e.payload);
      }),
      listen<string>("item-stashed", (e) => {
        setSavedSlot(`stash:${addToStash(e.payload)}`);
        setText(e.payload);
      }),
      listen<string>("item-equipped", (e) => {
        setSavedSlot(equipItem(e.payload) ?? "none");
        setText(e.payload);
      }),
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

  const assessments = useMemo(
    () => (result.ev && !savedSlot ? assess(result.ev.item, profile) : []),
    [result.ev, savedSlot, profile],
  );

  const pobStatus = usePobStatus();
  const pob = usePobBuild(profile, pobStatus);
  const pobResult = usePobCompare(result.ev && !savedSlot ? (text ?? undefined) : undefined, pob.summary);

  return (
    <main className="overlay" data-tauri-drag-region>
      {error && <p className="warn">{error}</p>}
      {result.error && <p className="warn">{result.error}</p>}
      {savedSlot && (
        <p className="saved">
          {savedSlot === "none"
            ? "That isn't equipment, so nothing was saved."
            : savedSlot.startsWith("stash:")
              ? `Added to the stash sweep (${savedSlot.slice(6)} items). See the Stash tab.`
              : `Saved as ${profile.name}'s equipped ${savedSlot.toLowerCase()}.`}
        </p>
      )}
      {result.ev && (
        <PaperDoll
          equipped={profile.equipped}
          candidate={savedSlot ? undefined : result.ev.item}
          assessments={assessments}
          compact
        />
      )}
      {result.ev && !savedSlot && pob.summary && <PobImpact result={pobResult} compact />}
      {result.ev && !savedSlot && <ComparisonView item={result.ev.item} assessments={assessments} />}
      {result.ev ? <EvaluationView ev={result.ev} compact /> : <p className="muted">Waiting for an item…</p>}
      <p className="muted small hint">Esc to close</p>
    </main>
  );
}
