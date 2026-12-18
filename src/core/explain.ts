/**
 * One plain-English sentence for each verdict: what decided it.
 */
import type { Assessment } from "./assess";
import { changes, type PobStats, type PobVerdict, type PobLabel } from "./pobDiff";

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** "+12% cold resistance", "-40 life": a stat change written for a sentence. */
function phrase(delta: number, label: string): string {
  const percent = label.includes("%") || /resistance/i.test(label);
  const clean = label
    .replace(/, after cap.*$/i, "")
    .replace(/#%?\s*/g, "")
    .replace(/^\+/, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
  const amount = Math.round(Math.abs(delta) * 10) / 10;
  return `${amount}${percent ? "%" : ""} ${clean}`;
}

/** Why the stat-weight comparison came out as it did. */
export function explainAssessment(a: Assessment): string {
  if (a.same) return "This is the item you're wearing.";
  const c = a.comparison;
  const scored = c.diffs.filter((d) => d.score !== 0);
  const gains = scored.filter((d) => d.score > 0).sort((x, y) => y.score - x.score);
  const losses = scored.filter((d) => d.score < 0).sort((x, y) => x.score - y.score);
  const gain = gains[0] && `gain ${phrase(gains[0].delta, gains[0].label)}`;
  const loss = losses[0] && `lose ${phrase(losses[0].delta, losses[0].label)}`;
  const capNote = a.warnings.find((w) => /resistance/i.test(w)) ? " and drop below the resistance cap" : "";

  if (c.verdict === "better") {
    const why = [gain, loss && `even though you'd ${loss}`].filter(Boolean).join(", ");
    return a.warnings.length
      ? `Better on paper (you'd ${why || "gain overall"}), but risky: ${a.warnings[0]}`
      : `Better: you'd ${why || "gain a little everywhere"}.`;
  }
  if (c.verdict === "worse") {
    const why = [loss, gain && `while only gaining ${gains[0] ? phrase(gains[0].delta, gains[0].label) : ""}`]
      .filter(Boolean)
      .join(", ");
    return `Worse: you'd ${why || "lose a little everywhere"}${capNote}.`;
  }
  if (!gain && !loss) return "About the same: none of the stats you weight change.";
  return `About the same: you'd ${[gain, loss].filter(Boolean).join(" but ")}, which roughly cancel out.`;
}

/** Why Path of Building's verdict came out as it did. */
export function explainPob(before: PobStats, after: PobStats, labels: PobLabel[], verdict: PobVerdict): string {
  const rows = changes(before, after, labels);
  const get = (key: string) => rows.find((r) => r.key === key);
  const pct = (key: string) => {
    const r = get(key);
    if (!r || r.percent === undefined || Math.abs(r.percent) < 1) return undefined;
    return `${r.percent > 0 ? "+" : ""}${Math.round(r.percent)}% ${r.label.toLowerCase()}`;
  };
  const parts = [pct("DPS"), pct("TotalEHP"), pct("LowestMaxHit")].filter(Boolean) as string[];
  const res = rows.filter((r) => r.key.endsWith("Resist") && Math.abs(r.delta) >= 1);
  const resText = res
    .slice(0, 2)
    .map((r) => `${r.delta > 0 ? "+" : ""}${Math.round(r.delta)}% ${r.label.toLowerCase()}`)
    .join(", ");
  const detail = [...parts, resText].filter(Boolean).join(", ");
  switch (verdict) {
    case "better":
      return `Better: ${detail || "small gains"}, and nothing important gets worse.`;
    case "worse":
      return `Worse: ${detail || "small losses"}.`;
    case "risky":
      return `Risky: more damage, but less survivability (${detail}). On Hardcore, survival usually wins.`;
    case "safer":
      return `Safer: you'd survive more at the cost of damage (${detail}).`;
    default:
      return rows.length ? `Almost no difference (${plural(rows.length, "small change")}).` : "No difference at all.";
  }
}

/**
 * Vendor/loot mode's one-word answer. Path of Building's verdict wins when a build is linked;
 * otherwise the stat-weight comparison, where "better but risky" counts as no.
 */
export function quickVerdict(
  assessments: Assessment[],
  pob?: { before: PobStats; slots: { after: PobStats }[] },
  pobVerdict?: (b: PobStats, a: PobStats) => PobVerdict,
): { upgrade: boolean; text: string } {
  if (pob && pobVerdict && pob.slots.length) {
    const verdicts = pob.slots.map((s) => pobVerdict(pob.before, s.after));
    if (verdicts.includes("better")) return { upgrade: true, text: "Upgrade" };
    if (verdicts.includes("safer")) return { upgrade: true, text: "Safer (less damage)" };
    if (verdicts.includes("risky")) return { upgrade: false, text: "More damage, less safe" };
    return { upgrade: false, text: "Not an upgrade" };
  }
  if (!assessments.length) return { upgrade: true, text: "Empty slot: anything helps" };
  const better = assessments.some((a) => !a.same && a.comparison.verdict === "better" && a.warnings.length === 0);
  return better ? { upgrade: true, text: "Upgrade" } : { upgrade: false, text: "Not an upgrade" };
}
