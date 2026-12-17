/**
 * Main-window panel: the items saved as equipped, and the stat weights used to compare.
 */
import { useState } from "react";
import type { Assessment } from "./core/assess";
import { DEFAULT_WEIGHTS, HARDCORE_WEIGHTS, statKey, type Weights } from "./core/compare";
import type { ParsedItem } from "./core/types";
import { PaperDoll } from "./PaperDoll";
import { saveWeights, type Equipped } from "./store";

export function EquippedPanel({
  equipped,
  weights,
  candidate,
  assessments,
}: {
  equipped: Equipped;
  weights: Weights;
  candidate?: ParsedItem;
  assessments?: Assessment[];
}) {
  const [newStat, setNewStat] = useState("");

  const setWeight = (key: string, value: number) => saveWeights({ ...weights, [key]: value });
  const removeWeight = (key: string) => {
    const next = { ...weights };
    delete next[key];
    saveWeights(next);
  };

  return (
    <section className="panel">
      <h3>Your equipped gear</h3>
      <p className="muted small">In game, hover each item you're wearing and press Ctrl+Shift+D. Rings keep your last two. Hover a slot to see its mods. The slot of the item you are looking at glows green if it is an upgrade, red if not.</p>
      <PaperDoll equipped={equipped} candidate={candidate} assessments={assessments} />

      <h3>Stat weights</h3>
      <p className="muted small">
        How much one point of each stat is worth to your build, compared with one point of life. Stats without a
        weight count as 0. Use # for the number, exactly as the stat reads in game.
      </p>
      <table className="affixes weights">
        <tbody>
          {Object.entries(weights)
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([key, w]) => (
              <tr key={key}>
                <td>{key}</td>
                <td>
                  <input
                    type="number"
                    step="0.1"
                    value={w}
                    onChange={(e) => setWeight(key, parseFloat(e.target.value) || 0)}
                  />
                </td>
                <td>
                  <button onClick={() => removeWeight(key)}>Remove</button>
                </td>
              </tr>
            ))}
        </tbody>
      </table>
      <div className="add-weight">
        <input
          placeholder="e.g. #% increased Attack Speed"
          value={newStat}
          onChange={(e) => setNewStat(e.target.value)}
        />
        <button
          disabled={!newStat.includes("#")}
          onClick={() => {
            setWeight(statKey(newStat), 1);
            setNewStat("");
          }}
        >
          Add stat
        </button>
        <button onClick={() => saveWeights({ ...HARDCORE_WEIGHTS })}>Hardcore preset</button>
        <button onClick={() => saveWeights({ ...DEFAULT_WEIGHTS })}>Balanced preset</button>
      </div>
    </section>
  );
}
