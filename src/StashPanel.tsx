/**
 * Stash tab: items captured with Ctrl+Shift+S, ranked against your gear with advice.
 */
import { useMemo } from "react";
import type { GameData } from "./core/gameData";
import { sweep, type Advice } from "./core/sweep";
import { updateProfile, type Profile } from "./store";

const ADVICE_CLASS: Record<Advice, string> = {
  Equip: "better",
  Keep: "similar",
  "Craft base": "craft",
  Salvage: "muted",
  Vendor: "muted",
  "Not gear": "muted",
};

export function StashPanel({ profile, data, onOpen }: { profile: Profile; data: GameData; onOpen: (text: string) => void }) {
  const results = useMemo(() => sweep(profile.stash, profile, data), [profile, data]);
  const counts = results.reduce<Record<string, number>>((c, r) => ((c[r.advice] = (c[r.advice] ?? 0) + 1), c), {});

  return (
    <section className="panel">
      <h3>Stash sweep</h3>
      <p className="muted small">
        Open a stash tab in game, hover each item and press Ctrl+Shift+S to add it here. Each one is compared with your
        gear (with resistance caps) and given a suggestion. No trade in SSF, so it's equip, keep, craft on, or break
        down at the salvage bench.
      </p>
      <p>
        {Object.entries(counts)
          .map(([k, v]) => `${v} ${k.toLowerCase()}`)
          .join(" · ") || "Nothing captured yet."}
        {results.length > 0 && (
          <button className="right" onClick={() => updateProfile((p) => (p.stash = []))}>
            Clear all
          </button>
        )}
      </p>
      <table className="affixes">
        <thead>
          <tr>
            <th>Advice</th>
            <th>Item</th>
            <th>Slot</th>
            <th>Score</th>
            <th>Why</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {results.map((r) => (
            <tr key={r.text}>
              <td className={`advice ${ADVICE_CLASS[r.advice]}`}>{r.advice}</td>
              <td>
                <a href="#" onClick={(e) => (e.preventDefault(), onOpen(r.text))} title="Open in Evaluate">
                  {r.item.name ?? r.item.baseLine}
                </a>
                <div className="muted small">
                  {r.item.rarity}
                  {r.item.itemLevel ? ` · item level ${r.item.itemLevel}` : ""}
                </div>
              </td>
              <td>{r.slot ?? ""}</td>
              <td>{r.score !== undefined ? (r.score > 0 ? `+${r.score}` : r.score) : ""}</td>
              <td className="small">{r.reason}</td>
              <td>
                <button
                  title="Remove from the list"
                  onClick={() => updateProfile((p) => (p.stash = p.stash.filter((t) => t !== r.text)))}
                >
                  ×
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
