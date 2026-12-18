import { useEffect, useState } from "react";

export interface KeyNames {
  evaluateKey: string;
  equipKey: string;
  stashKey: string;
  quickKey: string;
}

/** F1 opens it, F1 or Esc closes it. Lists every hotkey and what each tab is for. */
export function HelpOverlay({ keys }: { keys: KeyNames }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "F1") {
        e.preventDefault();
        setOpen((o) => !o);
      } else if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  if (!open) return null;
  return (
    <div className="modal-back" onClick={() => setOpen(false)}>
      <div className="modal help" onClick={(e) => e.stopPropagation()}>
        <h2>Hotkeys (in game)</h2>
        <table className="diffs">
          <tbody>
            <tr>
              <td><kbd>{keys.evaluateKey}</kbd></td>
              <td>Popup for the item under the mouse: tiers, comparison with your gear, verdict</td>
            </tr>
            <tr>
              <td><kbd>{keys.equipKey}</kbd></td>
              <td>Save the item under the mouse as equipped</td>
            </tr>
            <tr>
              <td><kbd>{keys.stashKey}</kbd></td>
              <td>Add the item under the mouse to the stash sweep</td>
            </tr>
            <tr>
              <td><kbd>{keys.quickKey}</kbd></td>
              <td>Vendor/loot mode on or off: the popup shows only "upgrade or not" and closes itself</td>
            </tr>
            <tr>
              <td><kbd>Esc</kbd></td>
              <td>Close the popup (clicking back into the game works too)</td>
            </tr>
          </tbody>
        </table>
        <h2>Tabs</h2>
        <ul className="help-list">
          <li><b>Evaluate</b>: paste or capture an item; tiers, comparison, Path of Building numbers, crafting advice.</li>
          <li><b>Gear</b>: your equipment screen, stat weights, and an upgrade shopping list.</li>
          <li><b>Build</b>: link your Path of Building build or paste a code.</li>
          <li><b>Tree</b>: plan your passive tree; hover any passive to see what it would do.</li>
          <li><b>Defences</b>: report card for each defence, with the best fix from your stash.</li>
          <li><b>Craft</b>: enter your currency; it finds the best use for it across your gear.</li>
          <li><b>Planner</b>: resistances and attributes, campaign rewards.</li>
          <li><b>Stash</b>: the stash sweep: equip, keep, craft, salvage or vendor.</li>
          <li><b>Loot filter</b>: rules that highlight the bases you want.</li>
          <li><b>Settings</b>: hotkeys, popup, theme, backups, and the setup wizard.</li>
        </ul>
        <p className="muted small">The banner at the top checks whether you're ready for the area you pick. F1 or Esc to close.</p>
      </div>
    </div>
  );
}
