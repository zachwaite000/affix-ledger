import { useMemo } from "react";
import { equippedItems } from "./core/assess";
import { campaignBonus } from "./core/campaign";
import { AREAS, dangerCheck, overall, type Check } from "./core/danger";
import { plan } from "./core/planner";
import { lowestMaxHit, type PobSummary } from "./core/pobDiff";
import { updateProfile, type Profile } from "./store";

const ICON = { ok: "✓", warn: "!", danger: "✕" };

export function useDanger(profile: Profile, summary?: PobSummary): Check[] {
  return useMemo(() => {
    const area = AREAS.find((a) => a.id === profile.area) ?? AREAS[0];
    const report = plan(
      equippedItems(profile).map((e) => e.item),
      profile.planner,
      campaignBonus(profile.campaign, area.stage),
    );
    const pob = summary
      ? { life: summary.stats.Life, energyShield: summary.stats.EnergyShield, lowestMaxHit: lowestMaxHit(summary.stats) }
      : undefined;
    return dangerCheck(area.id, report, pob);
  }, [profile, summary]);
}

/** "Ready for maps tier 6–10?" A one-line banner with the details a click away. */
export function DangerBanner({ profile, summary, compact }: { profile: Profile; summary?: PobSummary; compact?: boolean }) {
  const checks = useDanger(profile, summary);
  const status = overall(checks);
  const area = AREAS.find((a) => a.id === profile.area) ?? AREAS[0];
  const problems = checks.filter((c) => c.status !== "ok");

  if (compact) {
    return status === "ok" ? null : (
      <p className={`danger-line ${status}`}>
        {ICON[status]} {area.label}: {problems.map((c) => `${c.label.toLowerCase()} ${c.value}/${c.need}`).join(", ")}
      </p>
    );
  }

  return (
    <details className={`danger-banner ${status}`}>
      <summary>
        <span className="danger-icon">{ICON[status]}</span>{" "}
        {status === "ok" ? "Ready for " : status === "warn" ? "Take care in " : "Not safe yet for "}
        <select
          value={area.id}
          onClick={(e) => e.stopPropagation()}
          onChange={(e) => updateProfile((p) => (p.area = e.target.value))}
        >
          {AREAS.map((a) => (
            <option key={a.id} value={a.id}>
              {a.label}
            </option>
          ))}
        </select>{" "}
        {problems.length > 0 && <span className="small">{problems.map((c) => c.label.toLowerCase()).join(", ")}</span>}
      </summary>
      <table className="diffs">
        <tbody>
          {checks.map((c) => (
            <tr key={c.key}>
              <td className={c.status}>{ICON[c.status]}</td>
              <td>{c.label}</td>
              <td>
                {c.value}
                {c.key === "elemental" || c.key === "chaos" ? "%" : ""} / {c.need}
                {c.key === "elemental" || c.key === "chaos" ? "%" : ""}
              </td>
              <td className="small">{c.advice ?? <span className="muted">Fine. Figure from the {c.source}.</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="muted small">
        Advised numbers are careful rules of thumb for Hardcore, not official figures. Resistances use this area's
        penalty and the campaign rewards ticked on the Planner tab.
      </p>
    </details>
  );
}
