/**
 * Gear tab: for each equipped item, what an upgrade would need to roll.
 */
import { useState } from "react";
import type { PlanReport } from "./core/planner";
import type { GameData } from "./core/gameData";
import { parseItem } from "./core/parseItem";
import { focusNotes, shoppingList } from "./core/shopping";
import type { Profile } from "./store";

export function ShoppingList({ profile, data, report }: { profile: Profile; data: GameData; report: PlanReport }) {
  const [itemLevel, setItemLevel] = useState(80);
  const entries = Object.entries(profile.equipped).flatMap(([slot, texts]) =>
    texts.map((t, i) => ({ slot, i, item: parseItem(t) })),
  );
  const focus = focusNotes(report);

  return (
    <section className="panel">
      <h3>Upgrade shopping list</h3>
      <p className="muted small">
        What a rare would need to beat each piece you wear, using typical rolls (the middle of the best tier) at item
        level{" "}
        <input type="number" className="ilvl" value={itemLevel} onChange={(e) => setItemLevel(parseInt(e.target.value) || 1)} />
        . Values use your stat weights; resistances count at full value here, so mind the planner.
      </p>
      {focus.map((f) => (
        <p key={f} className="warn">
          {f}
        </p>
      ))}
      {entries.length === 0 && <p className="muted">Save your gear with Ctrl+Shift+D first.</p>}
      <div className="shopping">
        {entries.map(({ slot, i, item }) => {
          const s = shoppingList(item, data, profile.weights, itemLevel);
          return (
            <div key={`${slot}-${i}`} className="shop-card">
              <h4>
                {slot}: {item.name ?? item.baseLine}
              </h4>
              <p className="muted small">
                Worth {s.currentValue} now · best possible on {s.baseName ?? "this base"} about {s.idealValue}
              </p>
              {s.recipe.length ? (
                <>
                  <p className="small">To beat it, look for:</p>
                  <ul>
                    {s.recipe.map((p) => (
                      <li key={p.mod.id}>
                        {p.mod.display.split("\n").map((l, k) => (
                          <span key={k}>
                            {l.replace(/\(([\d.]+)-([\d.]+)\)/g, "$1–$2")}
                            {k < p.mod.lines.length - 1 ? " / " : ""}
                          </span>
                        ))}{" "}
                        <span className="muted small">
                          {p.mod.slot}, worth ~{p.value}
                        </span>
                      </li>
                    ))}
                  </ul>
                </>
              ) : (
                <p className="small">This is already about as good as typical rolls get at this item level.</p>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
