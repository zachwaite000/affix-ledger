import { useMemo } from "react";
import { AREAS } from "./core/danger";
import type { PobSummary } from "./core/pobDiff";
import { defenceReport } from "./core/report";
import { equipItem, updateProfile, type Profile } from "./store";

/** The Defences tab: a grade for each defence, and the best fix already in your stash. */
export function ReportCard({ profile, summary }: { profile: Profile; summary?: PobSummary }) {
  const area = AREAS.find((a) => a.id === profile.area) ?? AREAS[0];
  const lines = useMemo(
    () => defenceReport(profile, profile.stash, area.id, summary?.stats),
    [profile, area.id, summary],
  );
  const grades = lines.map((l) => l.grade);
  const worst = ["F", "D", "C", "B", "A"].find((g) => grades.includes(g as never)) ?? "A";

  return (
    <section className="report">
      <h2>
        Defence report card{" "}
        <select value={area.id} onChange={(e) => updateProfile((p) => (p.area = e.target.value))}>
          {AREAS.map((a) => (
            <option key={a.id} value={a.id}>
              for {a.label}
            </option>
          ))}
        </select>
      </h2>
      <p className="muted small">
        Graded against careful Hardcore targets for the area you pick. {summary ? "Life, energy shield, max hits and layers come from Path of Building." : "Link a Path of Building build for max hits and defensive layers."}{" "}
        Fixes come from the items in your stash sweep list (Ctrl+Shift+S): the one that helps most without dropping
        another resistance below the cap or costing life.
      </p>
      <p className={`overall grade-${worst}`}>Weakest grade: {worst}</p>
      <table className="report-table">
        <tbody>
          {lines.map((l) => (
            <tr key={l.key}>
              <td className={`grade grade-${l.grade}`}>{l.grade}</td>
              <td>
                <strong>{l.label}</strong> <span className="muted">{l.value}</span>
                <div className="small">{l.note}</div>
                {l.fix && (
                  <div className="small fix">
                    Fix from your stash: <strong>{l.fix.item.name ?? l.fix.item.baseLine}</strong> in {l.fix.slot.toLowerCase()}
                    , {l.fix.gain}.{" "}
                    <button className="link" onClick={() => equipItem(l.fix!.text)}>
                      I've put it on
                    </button>
                  </div>
                )}
                {!l.fix && l.grade !== "A" && l.key !== "maxHit" && l.key !== "layers" && (
                  <div className="small muted">Nothing in your stash list helps with this yet.</div>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
