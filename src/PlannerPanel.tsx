/**
 * Resistances, attributes and campaign rewards for the active profile.
 */
import { REWARDS, STAGES, type StageId } from "./core/campaign";
import { currentPlan } from "./core/assess";
import type { Attribute, Resistance } from "./core/planner";
import { updateProfile, type Profile } from "./store";

const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

export function PlannerPanel({ profile }: { profile: Profile }) {
  const report = currentPlan(profile);
  const c = report.campaign;
  const acts = [...new Set(REWARDS.map((r) => r.act))];

  const setNum = (fn: (p: Profile, v: number) => void) => (e: React.ChangeEvent<HTMLInputElement>) =>
    updateProfile((p) => fn(p, parseFloat(e.target.value) || 0));

  return (
    <section className="panel">
      <div className="row">
        <label>
          Playing in{" "}
          <select
            value={profile.stage}
            onChange={(e) => updateProfile((p) => (p.stage = e.target.value as StageId))}
          >
            {STAGES.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label} ({s.penalty}% elemental)
              </option>
            ))}
          </select>
        </label>
        <span className="muted small">
          Life from gear and quests: {report.life}
          {c.lifePct ? ` (+${c.lifePct}% increased)` : ""} · Energy shield on gear: {report.totals.energyShield} · Spirit
          from quests: {c.spirit} · Quest passive points: {c.passivePoints}
        </span>
      </div>

      <h3>Resistances</h3>
      <table className="affixes planner">
        <thead>
          <tr>
            <th>Element</th>
            <th>Gear</th>
            <th>Quests</th>
            <th>Penalty</th>
            <th>Passives / other</th>
            <th>Total / cap</th>
            <th>Cap</th>
          </tr>
        </thead>
        <tbody>
          {report.res.map((r) => (
            <tr key={r.name}>
              <td className={`el-${r.name}`}>{cap(r.name)}</td>
              <td>{r.gear}%</td>
              <td>{c.res[r.name]}%</td>
              <td>{r.name === "chaos" ? "none" : `${c.penalty}%`}</td>
              <td>
                <input
                  type="number"
                  value={profile.planner.otherRes[r.name]}
                  onChange={setNum((p, v) => (p.planner.otherRes[r.name as Resistance] = v))}
                />
              </td>
              <td>
                <ResBar total={r.total} cap={r.cap} />
              </td>
              <td>
                <input
                  type="number"
                  value={profile.planner.cap[r.name]}
                  onChange={setNum((p, v) => (p.planner.cap[r.name as Resistance] = v))}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <h3>Attributes</h3>
      <table className="affixes planner">
        <thead>
          <tr>
            <th>Attribute</th>
            <th>Gear + quests</th>
            <th>Base and passives</th>
            <th>Total</th>
            <th>Needed by gems and gear</th>
          </tr>
        </thead>
        <tbody>
          {report.attr.map((a) => (
            <tr key={a.name}>
              <td>{cap(a.name)}</td>
              <td>{a.total - profile.planner.otherAttr[a.name]}</td>
              <td>
                <input
                  type="number"
                  value={profile.planner.otherAttr[a.name]}
                  onChange={setNum((p, v) => (p.planner.otherAttr[a.name as Attribute] = v))}
                />
              </td>
              <td className={a.need > 0 && a.margin < 0 ? "danger" : ""}>
                {a.total}
                {a.need > 0 && a.margin < 0 ? ` (${-a.margin} short)` : ""}
              </td>
              <td>
                <input
                  type="number"
                  value={profile.planner.needAttr[a.name]}
                  onChange={setNum((p, v) => (p.planner.needAttr[a.name as Attribute] = v))}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <h3>Campaign rewards</h3>
      <p className="muted small">
        Tick what this character has done. Rewards marked "check in game" appear in only one guide, so confirm them on
        your character sheet. List for version 1.0, from{" "}
        <a href="https://conquestcapped.com/guides/path-of-exile-2/permanent-stats/" target="_blank">
          ConquestCapped
        </a>{" "}
        and{" "}
        <a href="https://allthings.how/path-of-exile-2-permanent-quest-bonuses/" target="_blank">
          AllThings.How
        </a>
        .
      </p>
      <div className="campaign">
        {acts.map((act) => (
          <div key={act} className="act">
            <h4>{act}</h4>
            {REWARDS.filter((r) => r.act === act).map((r) => {
              const got = profile.campaign[r.id];
              return (
                <div key={r.id} className="reward">
                  {r.options ? (
                    <div>
                      <span>{r.source}: </span>
                      {r.options.map((o) => (
                        <label key={o.id} className="choice">
                          <input
                            type="radio"
                            name={r.id}
                            checked={got === o.id}
                            onChange={() => updateProfile((p) => (p.campaign[r.id] = o.id))}
                          />
                          {o.label}
                        </label>
                      ))}
                      {got && (
                        <button className="link" onClick={() => updateProfile((p) => delete p.campaign[r.id])}>
                          clear
                        </button>
                      )}
                    </div>
                  ) : (
                    <label>
                      <input
                        type="checkbox"
                        checked={!!got}
                        onChange={(e) =>
                          updateProfile((p) => {
                            if (e.target.checked) p.campaign[r.id] = true;
                            else delete p.campaign[r.id];
                          })
                        }
                      />
                      <b>{r.label}</b> <span className="muted">{r.source}</span>
                      {r.unconfirmed && <span className="tag">check in game</span>}
                    </label>
                  )}
                </div>
              );
            })}
          </div>
        ))}
      </div>
      <p className="muted small">
        Life shown is flat life only; your passive tree and the % increases are not included.
      </p>
    </section>
  );
}

function ResBar({ total, cap }: { total: number; cap: number }) {
  const pct = Math.max(0, Math.min(100, (total / Math.max(cap, 1)) * 100));
  const state = total >= cap ? "ok" : total >= cap - 10 ? "close" : "low";
  return (
    <span className={`resbar ${state}`} title={total > cap ? `${total - cap}% over the cap: spare` : undefined}>
      <span className="fill" style={{ width: `${pct}%` }} />
      <span className="label">
        {total}% / {cap}%{total > cap ? ` (+${total - cap})` : total < cap ? ` (${total - cap})` : ""}
      </span>
    </span>
  );
}
