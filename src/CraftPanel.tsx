import { useMemo } from "react";
import { equippedItems } from "./core/assess";
import { CURRENCIES, craftWithWallet } from "./core/currency";
import { evaluate } from "./core/evaluate";
import type { GameData } from "./core/gameData";
import { parseItem } from "./core/parseItem";
import { updateProfile, type Profile } from "./store";

/** The Craft tab: enter the currency you hold, see the best use of it across your items. */
export function CraftPanel({ profile, data }: { profile: Profile; data: GameData }) {
  const options = useMemo(() => {
    const items = [
      ...equippedItems(profile).map((e) => ({ where: `Equipped ${e.slot.toLowerCase()}`, item: e.item })),
      ...profile.stash.map((t) => ({ where: "Stash", item: parseItem(t) })),
    ].flatMap(({ where, item }) => {
      try {
        return [{ where, ev: evaluate(item, data) }];
      } catch {
        return [];
      }
    });
    return craftWithWallet(items, data, profile.weights, profile.wallet);
  }, [profile, data]);

  const set = (id: string, n: number) => updateProfile((p) => (p.wallet = { ...p.wallet, [id]: Math.max(0, n) }));

  return (
    <section className="craft-wallet">
      <h2>Craft with what I have</h2>
      <p className="muted small">
        Enter how many of each you hold. The app checks every equipped item and everything in your stash sweep list,
        and suggests the best step for each that you can pay for, best first. Odds treat every eligible mod as equally
        likely (GGG doesn't publish the real weights), so use them to compare, not as promises.
      </p>
      <div className="wallet">
        {CURRENCIES.map((c) => (
          <label key={c.id}>
            <input
              type="number"
              min={0}
              value={profile.wallet[c.id] ?? 0}
              onChange={(e) => set(c.id, Number(e.target.value))}
            />{" "}
            {c.label}
          </label>
        ))}
      </div>
      {options.length === 0 ? (
        <p className="muted">
          Nothing to suggest yet. Enter some currency above, and capture gear (Ctrl+Shift+D) or stash items
          (Ctrl+Shift+S).
        </p>
      ) : (
        <table className="diffs craft-options">
          <tbody>
            {options.map((o, i) => (
              <tr key={i}>
                <td className="muted small">{o.where}</td>
                <td>
                  <strong>{o.item.item.name ?? o.item.item.baseLine}</strong>
                  <div className="small">
                    <span className="advice">{o.suggestion.action}</span>: {o.suggestion.detail}
                  </div>
                </td>
                <td className="small">
                  {o.suggestion.chance !== undefined ? `${Math.round(o.suggestion.chance * 100)}% useful` : ""}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
