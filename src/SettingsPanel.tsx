import { invoke } from "@tauri-apps/api/core";
import { useEffect, useRef, useState } from "react";
import { savePrefs, type Prefs } from "./prefs";
import { exportAll, importAll } from "./store";

export interface AppSettings {
  evaluateKey: string;
  equipKey: string;
  stashKey: string;
  quickKey: string;
  popupWidth: number;
  popupHeight: number;
  popupPosition: "cursor" | "top-left" | "top-right";
}

export const DEFAULT_SETTINGS: AppSettings = {
  evaluateKey: "Ctrl+D",
  equipKey: "Ctrl+Shift+D",
  stashKey: "Ctrl+Shift+S",
  quickKey: "Ctrl+Shift+Q",
  popupWidth: 560,
  popupHeight: 660,
  popupPosition: "cursor",
};

const inApp = () => "__TAURI_INTERNALS__" in window;

/** The hotkeys and popup settings, which live on the Rust side. */
export function useSettings(): [AppSettings, (s: AppSettings) => Promise<void>] {
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  useEffect(() => {
    if (inApp()) void invoke<AppSettings>("get_settings").then(setSettings);
  }, []);
  const save = async (s: AppSettings) => {
    if (!inApp()) return setSettings(s);
    setSettings(await invoke<AppSettings>("save_settings", { settings: s }));
  };
  return [settings, save];
}

/** Turns a key press into the "Ctrl+Shift+D" form the hotkey system understands. */
export function keyName(e: React.KeyboardEvent): string | undefined {
  if (["Control", "Shift", "Alt", "Meta"].includes(e.key)) return undefined;
  const parts = [];
  if (e.ctrlKey) parts.push("Ctrl");
  if (e.altKey) parts.push("Alt");
  if (e.shiftKey) parts.push("Shift");
  // e.code names the physical key ("KeyD", "Digit1", "F5"); shorten letters and digits.
  const code = e.code.replace(/^Key/, "").replace(/^Digit/, "");
  parts.push(code);
  return parts.join("+");
}

const KEY_LABELS: [keyof AppSettings, string][] = [
  ["evaluateKey", "Evaluate the hovered item"],
  ["equipKey", "Save the hovered item as equipped"],
  ["stashKey", "Add the hovered item to the stash sweep"],
  ["quickKey", "Vendor/loot mode on or off"],
];

export function SettingsPanel({
  settings,
  onSave,
  prefs,
  onRunSetup,
  children,
}: {
  settings: AppSettings;
  onSave: (s: AppSettings) => Promise<void>;
  prefs: Prefs;
  children?: React.ReactNode;
  onRunSetup: () => void;
}) {
  const [draft, setDraft] = useState(settings);
  const [message, setMessage] = useState<{ text: string; ok: boolean }>();
  const [listening, setListening] = useState<keyof AppSettings>();
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => setDraft(settings), [settings]);
  const changed = JSON.stringify(draft) !== JSON.stringify(settings);

  const save = async () => {
    try {
      await onSave(draft);
      setMessage({ text: "Saved. The new hotkeys work now.", ok: true });
    } catch (e) {
      setMessage({ text: String(e), ok: false });
    }
  };

  const backup = () => {
    const blob = new Blob([exportAll()], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `affix-ledger-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const restore = async (f: File) => {
    try {
      const n = importAll(await f.text());
      setMessage({ text: `Restored ${n} profile${n === 1 ? "" : "s"} from the backup.`, ok: true });
    } catch (e) {
      setMessage({ text: (e as Error).message, ok: false });
    }
  };

  return (
    <section className="settings">
      <h2>Hotkeys</h2>
      <p className="muted small">Click a box, then press the new key combination. Use at least one of Ctrl, Alt or Shift.</p>
      <table className="diffs">
        <tbody>
          {KEY_LABELS.map(([key, label]) => (
            <tr key={key}>
              <td>{label}</td>
              <td>
                <input
                  className={`hotkey ${listening === key ? "listening" : ""}`}
                  readOnly
                  value={listening === key ? "Press keys…" : String(draft[key])}
                  onFocus={() => setListening(key)}
                  onBlur={() => setListening(undefined)}
                  onKeyDown={(e) => {
                    e.preventDefault();
                    const name = keyName(e);
                    if (!name) return;
                    setDraft({ ...draft, [key]: name });
                    (e.target as HTMLInputElement).blur();
                  }}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <h2>Popup</h2>
      <div className="row">
        <label>
          Width{" "}
          <input
            type="number"
            min={360}
            max={1200}
            value={draft.popupWidth}
            onChange={(e) => setDraft({ ...draft, popupWidth: Number(e.target.value) })}
          />
        </label>
        <label>
          Height{" "}
          <input
            type="number"
            min={300}
            max={1400}
            value={draft.popupHeight}
            onChange={(e) => setDraft({ ...draft, popupHeight: Number(e.target.value) })}
          />
        </label>
        <label>
          Position{" "}
          <select
            value={draft.popupPosition}
            onChange={(e) => setDraft({ ...draft, popupPosition: e.target.value as AppSettings["popupPosition"] })}
          >
            <option value="cursor">Beside the mouse</option>
            <option value="top-left">Top left of the screen</option>
            <option value="top-right">Top right of the screen</option>
          </select>
        </label>
      </div>
      <p className="row">
        <button disabled={!changed} onClick={() => void save()}>
          Save hotkeys and popup
        </button>
        <button disabled={!changed} onClick={() => setDraft(settings)}>
          Undo changes
        </button>
        <button onClick={() => setDraft(DEFAULT_SETTINGS)}>Defaults</button>
      </p>
      {message && <p className={message.ok ? "saved" : "warn"}>{message.text}</p>}

      <h2>Look</h2>
      <div className="row">
        <label>
          Theme{" "}
          <select value={prefs.theme} onChange={(e) => savePrefs({ theme: e.target.value as Prefs["theme"] })}>
            <option value="ember">Ember (warm, default)</option>
            <option value="slate">Slate (cool grey)</option>
            <option value="contrast">High contrast</option>
          </select>
        </label>
        <label>
          Text size{" "}
          <select value={prefs.textSize} onChange={(e) => savePrefs({ textSize: Number(e.target.value) })}>
            {[90, 100, 110, 125, 140].map((n) => (
              <option key={n} value={n}>
                {n}%
              </option>
            ))}
          </select>
        </label>
        <label>
          <input type="checkbox" checked={prefs.quickMode} onChange={(e) => savePrefs({ quickMode: e.target.checked })} />{" "}
          Vendor/loot mode
        </label>
        <label>
          <input type="checkbox" checked={prefs.watchClipboard} onChange={(e) => savePrefs({ watchClipboard: e.target.checked })} />{" "}
          Offer to import builds I copy
        </label>
      </div>

      <h2>Backup</h2>
      <p className="muted small">
        One file with every profile, captured gear, stash list, build link and tree, weights and settings above.
      </p>
      <p className="row">
        <button onClick={backup}>Save a backup file</button>
        <button onClick={() => file.current?.click()}>Restore from a backup…</button>
        <input
          ref={file}
          type="file"
          accept=".json,application/json"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void restore(f);
            e.target.value = "";
          }}
        />
      </p>

      {children}

      <h2>Setup</h2>
      <p>
        <button onClick={onRunSetup}>Run the setup wizard again</button>
      </p>
    </section>
  );
}
