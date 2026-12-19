/**
 * The hotkey popup. It sits hidden until the Rust side sends an "item-copied" event with the
 * item text, then shows a compact evaluation. Escape closes it and hands the keyboard back to the
 * game; so do Equip and Save to stash (after a short confirmation). Clicking elsewhere hides it.
 */
import { invoke } from "@tauri-apps/api/core";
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
import { quickVerdict } from "./core/explain";
import { ItemActions } from "./ItemActions";
import { slotsFor } from "./core/compare";
import { pobVerdict } from "./core/pobDiff";
import { DangerBanner } from "./DangerBanner";
import { LevellingNotes } from "./LevellingNotes";
import { loadPrefs, savePrefs, usePrefs } from "./prefs";
import { useGameData } from "./useGameData";
import "./App.css";

/** Closes the popup and hands the keyboard back to the game (see focus.rs). */
function closePopup() {
  invoke("hide_popup").catch(() => void getCurrentWindow().hide());
}

export default function Overlay() {
  const { data, error } = useGameData();
  const { profile } = useStore();
  const [text, setText] = useState<string | null>(null);
  /** Set when the last hotkey was Ctrl+Shift+D: which slot the item was saved to. */
  const [savedSlot, setSavedSlot] = useState<string | null>(null);
  /** A short message shown alone, e.g. "Vendor/loot mode on". */
  const [notice, setNotice] = useState<string | null>(null);
  const prefs = usePrefs();

  useEffect(() => {
    const win = getCurrentWindow();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && closePopup();
    window.addEventListener("keydown", onKey);

    const unlisten = Promise.all([
      listen<string>("item-copied", (e) => {
        setSavedSlot(null);
        setNotice(null);
        setText(e.payload);
      }),
      // The vendor/loot mode hotkey: flip the mode and say so briefly.
      listen("toggle-quick-mode", () => {
        const on = !loadPrefs().quickMode;
        savePrefs({ quickMode: on });
        setNotice(on ? "Vendor/loot mode ON: quick verdicts only." : "Vendor/loot mode OFF: full details.");
        void win.show();
        setTimeout(closePopup, 1400);
      }),
      listen<string>("item-stashed", (e) => {
        setNotice(null);
        setSavedSlot(`stash:${addToStash(e.payload)}`);
        setText(e.payload);
      }),
      listen<string>("item-equipped", (e) => {
        setNotice(null);
        setSavedSlot(equipItem(e.payload) ?? "none");
        setText(e.payload);
      }),
      // Clicking anywhere else (such as back into the game) takes focus away: hide.
      // (Just hide: you chose where focus went.)
      win.onFocusChanged(({ payload: focused }) => !focused && void win.hide()),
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

  // Vendor/loot mode: one big answer, and the popup closes itself when it's a "no".
  const quick = prefs.quickMode && result.ev && !savedSlot && !notice;
  const verdict = quick ? quickVerdict(assessments, pob.summary ? pobResult : undefined, pobVerdict) : undefined;
  const waitingForPob = quick && pob.summary && !pobResult;
  // Pointing at the popup keeps it open, so there's time to press Equip or Save to stash.
  const [held, setHeld] = useState(false);
  useEffect(() => setHeld(false), [text]);
  useEffect(() => {
    if (!verdict || waitingForPob || verdict.upgrade || held) return;
    const timer = setTimeout(closePopup, 1200);
    return () => clearTimeout(timer);
  }, [verdict?.text, verdict?.upgrade, waitingForPob, text, held]);

  // After saving (a button or the Ctrl+Shift+D / Ctrl+Shift+S hotkeys), show the confirmation
  // briefly, then close and give the game the keyboard back. Pointing at the popup keeps it.
  useEffect(() => {
    if (!savedSlot || held) return;
    const timer = setTimeout(closePopup, 1500);
    return () => clearTimeout(timer);
  }, [savedSlot, held, text]);

  if (notice) {
    return (
      <main className="overlay" data-tauri-drag-region>
        <p className="quick-verdict">{notice}</p>
      </main>
    );
  }

  if (quick && verdict && result.ev) {
    return (
      <main className="overlay" data-tauri-drag-region onMouseEnter={() => setHeld(true)}>
        <p className={`quick-verdict ${waitingForPob ? "" : verdict.upgrade ? "yes" : "no"}`}>
          {waitingForPob ? "Checking…" : verdict.text}
        </p>
        <p className="muted">{result.ev.item.name ?? result.ev.item.baseLine}</p>
        {text && <ItemActions text={text} item={result.ev.item} profile={profile} onSaved={(slot) => {
            setSavedSlot(slot);
            setHeld(false); // close shortly, even though the mouse is on the popup
          }} />}
        {verdict.upgrade && !waitingForPob && <ComparisonView item={result.ev.item} assessments={assessments} />}
        <p className="muted small hint">Vendor/loot mode. Point at this box to keep it open. Esc to close.</p>
      </main>
    );
  }

  return (
    <main className="overlay" data-tauri-drag-region onMouseEnter={() => setHeld(true)}>
      <DangerBanner profile={profile} summary={pob.summary} compact />
      {error && <p className="warn">{error}</p>}
      {result.error && <p className="warn">{result.error}</p>}
      {savedSlot && (
        <p className="saved">
          {savedSlot === "none"
            ? "That isn't equipment, so nothing was saved."
            : savedSlot.startsWith("stash:")
              ? `Added to the stash sweep (${savedSlot.slice(6)} items). See the Stash tab.`
              : `Saved as ${profile.name}'s equipped ${savedSlot === "Off Hand" ? "off-hand weapon" : savedSlot.toLowerCase()}.`}
          {text && (savedSlot === "Weapon" || savedSlot === "Off Hand") && slotsFor(parseItem(text).itemClass).length > 1 && (
            <>
              {" "}
              <button className="link" onClick={() => setSavedSlot(equipItem(text, savedSlot === "Weapon" ? "Off Hand" : "Weapon") ?? "none")}>
                {savedSlot === "Weapon" ? "Put it in the off hand instead" : "Put it in the main hand instead"}
              </button>
            </>
          )}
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
      {result.ev && !savedSlot && text && <ItemActions text={text} item={result.ev.item} profile={profile} onSaved={(slot) => {
            setSavedSlot(slot);
            setHeld(false); // close shortly, even though the mouse is on the popup
          }} />}
      {result.ev && !savedSlot && <LevellingNotes item={result.ev.item} profile={profile} summary={pob.summary} />}
      {result.ev && !savedSlot && pob.summary && <PobImpact result={pobResult} compact />}
      {result.ev && !savedSlot && <ComparisonView item={result.ev.item} assessments={assessments} />}
      {result.ev ? <EvaluationView ev={result.ev} compact /> : <p className="muted">Waiting for an item…</p>}
      <p className="muted small hint">Esc to close and return to the game</p>
    </main>
  );
}
