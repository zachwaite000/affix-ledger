import { craftAdvice } from "./core/craft";
import type { Weights } from "./core/compare";
import type { Evaluation } from "./core/evaluate";
import type { GameData } from "./core/gameData";

/** Evaluate tab: what to craft with next, best suggestion first. */
export function CraftAdvisor({ ev, data, weights }: { ev: Evaluation; data: GameData; weights: Weights }) {
  const advice = craftAdvice(ev, data, weights);
  if (!advice.length) return null;
  return (
    <section className="craft">
      <h3>Crafting advisor</h3>
      <p className="muted small">
        Best first. Odds count every possible mod tier as equally likely, because the game doesn't publish how likely
        each mod is; treat them as a way to compare options, not a promise. "Valued" means a stat with a weight above 0.
      </p>
      <ol>
        {advice.map((s) => (
          <li key={s.action}>
            <b>{s.action}</b>
            {s.chance !== undefined && <span className="chance">{Math.round(s.chance * 100)}%</span>}
            <div className="small">{s.detail}</div>
          </li>
        ))}
      </ol>
    </section>
  );
}
