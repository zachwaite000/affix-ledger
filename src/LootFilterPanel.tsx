import { useMemo, useState } from "react";
import { currentPlan } from "./core/assess";
import { buildFilter } from "./core/filter";
import type { GameData } from "./core/gameData";
import type { Profile } from "./store";

/** Loot filter tab: rules generated from your saved gear and resistances. */
export function LootFilterPanel({ profile, data }: { profile: Profile; data: GameData }) {
  const [ilvl, setIlvl] = useState(80);
  const [copied, setCopied] = useState(false);
  const text = useMemo(
    () =>
      buildFilter(data, {
        profileName: profile.name,
        equipped: profile.equipped,
        craftItemLevel: ilvl,
        report: currentPlan(profile),
      }),
    [data, profile, ilvl],
  );

  return (
    <section className="panel">
      <h3>Loot filter rules</h3>
      <p className="muted small">
        Rules that make the game highlight crafting bases and rares like the gear you wear, and shout about rare
        jewellery while a resistance is under the cap. They only ever Show, never Hide.
      </p>
      <ol className="small">
        <li>Click Copy.</li>
        <li>
          Open your loot filter file (in <code>Documents\My Games\Path of Exile 2</code>, ending in <code>.filter</code>)
          in Notepad.
        </li>
        <li>Paste at the very top and save. In game: Options, Game, Item Filter, then reload.</li>
      </ol>
      <p>
        Crafting bases from item level{" "}
        <input type="number" className="ilvl" value={ilvl} onChange={(e) => setIlvl(parseInt(e.target.value) || 1)} />{" "}
        <button
          onClick={() =>
            void navigator.clipboard.writeText(text).then(() => {
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            })
          }
        >
          {copied ? "Copied" : "Copy"}
        </button>
      </p>
      <textarea className="paste filter" readOnly value={text} />
    </section>
  );
}
