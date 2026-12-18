import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { assess, currentPlan, type BuildState } from "./assess";
import { HARDCORE_WEIGHTS, statKey } from "./compare";
import { affordable, needs } from "./currency";
import { dangerCheck, overall } from "./danger";
import { explainAssessment, explainPob } from "./explain";
import { levellingNotes, weaponDps } from "./levelling";
import { parseItem } from "./parseItem";
import { DEFAULT_PLANNER, plan } from "./planner";
import { campaignBonus } from "./campaign";
import { starterWeights } from "./presets";
import { bestFix, defenceReport, grade } from "./report";

const fx = (n: string) => readFileSync(new URL(`./__fixtures__/${n}`, import.meta.url), "utf8");
const boots = fx("rare-boots-plain.txt");
const ring = fx("magic-ring-plain.txt");
const weapon = fx("rare-weapon-hybrid.txt");

const build = (equipped: Record<string, string[]>, stage: BuildState["stage"] = "maps"): BuildState => ({
  equipped,
  weights: HARDCORE_WEIGHTS,
  planner: DEFAULT_PLANNER,
  campaign: {},
  stage,
});

describe("starter weights", () => {
  it("adds what each build type scales with to the Hardcore weights", () => {
    const caster = starterWeights("caster");
    expect(caster[statKey("#% increased Spell Damage")]).toBe(1.5);
    expect(caster[statKey("+# to maximum Life")]).toBe(HARDCORE_WEIGHTS[statKey("+# to maximum Life")]);
    expect(starterWeights("melee")[statKey("#% increased Spell Damage")]).toBeUndefined();
  });
});

describe("danger check", () => {
  it("flags low resistances for maps but not for Act 1", () => {
    const b = build({ Boots: [boots] });
    const mapsReport = plan([parseItem(boots)], DEFAULT_PLANNER, campaignBonus({}, "maps"));
    const maps = dangerCheck("maps-low", mapsReport);
    expect(maps.find((c) => c.key === "elemental")?.status).toBe("danger");
    expect(overall(maps)).toBe("danger");
    const act1 = dangerCheck("act1", plan([parseItem(boots)], DEFAULT_PLANNER, campaignBonus({}, "act1")), {
      life: 400,
      energyShield: 0,
      lowestMaxHit: 600,
    });
    expect(act1.every((c) => c.status === "ok")).toBe(true);
    expect(currentPlan(b).res.length).toBe(4);
  });

  it("uses Path of Building numbers when given", () => {
    const report = plan([], DEFAULT_PLANNER, campaignBonus({}, "act3"));
    const checks = dangerCheck("act3", report, { life: 300, energyShield: 0, lowestMaxHit: 700 });
    const pool = checks.find((c) => c.key === "pool")!;
    expect(pool.value).toBe(300);
    expect(pool.source).toBe("Path of Building");
    expect(checks.find((c) => c.key === "maxHit")?.status).toBe("warn");
  });
});

describe("plain-English verdicts", () => {
  it("explains a stat-weight comparison", () => {
    const b = build({ Ring: [ring] });
    const candidate = parseItem(ring.replace("+64 to maximum Life", "+20 to maximum Life"));
    const [a] = assess(candidate, b);
    expect(explainAssessment(a)).toMatch(/^Worse: you'd lose 44 to maximum life/);
  });

  it("explains a Path of Building comparison", () => {
    const labels = [
      { key: "DPS", label: "DPS" },
      { key: "TotalEHP", label: "Effective HP" },
      { key: "ColdResist", label: "Cold resistance" },
    ];
    const text = explainPob({ DPS: 100, TotalEHP: 1000, ColdResist: 75 }, { DPS: 130, TotalEHP: 900, ColdResist: 57 }, labels, "risky");
    expect(text).toBe(
      "Risky: more damage, but less survivability (+30% dps, -10% effective hp, -18% cold resistance). On Hardcore, survival usually wins.",
    );
  });
});

describe("levelling helper", () => {
  it("reads weapon DPS from the item", () => {
    const dps = weaponDps(parseItem(weapon))!;
    expect(dps.physical).toBe(165); // (120 + 180) / 2 * 1.1
    expect(weaponDps(parseItem(boots))).toBeUndefined();
  });

  it("compares with the equipped weapon and checks the level", () => {
    const better = parseItem(weapon.replace("120-180", "200-260"));
    const notes = levellingNotes(better, parseItem(weapon), 40);
    expect(notes[0].text).toMatch(/\+53%/);
    expect(notes[0].good).toBe(true);
    expect(notes[1].text).toMatch(/Needs level 60/);
  });
});

describe("craft with what I have", () => {
  it("matches suggestions to the currency they need", () => {
    expect(needs("Exalted Orb with Omen of Dextral Exaltation")).toEqual(["exalted", "omenExalt"]);
    expect(needs("Greater or Perfect Exalted Orb")).toEqual(["greaterExalted"]);
    expect(affordable("Regal Orb", { regal: 1 })).toBe(true);
    expect(affordable("Chaos Orb with Omen of Whittling", { chaos: 3 })).toBe(false);
  });
});

describe("defence report card", () => {
  it("grades and finds the best fix in the stash", () => {
    expect(grade(1.2)).toBe("A");
    expect(grade(0.6)).toBe("D");
    const b = build({ Boots: [boots] });
    const lines = defenceReport(b, [ring], "maps-low");
    const cold = lines.find((l) => l.key === "cold")!;
    expect(cold.grade).toBe("F");
    // The ring adds cold resistance, so it is the suggested fix.
    expect(cold.fix?.slot).toBe("Ring");
    expect(cold.fix?.gain).toMatch(/^\+31% cold resistance/);
    expect(bestFix(b, [], "maps-low", () => 0, () => "")).toBeUndefined();
  });
});

describe("vendor/loot mode", () => {
  it("says upgrade or not", async () => {
    const { quickVerdict } = await import("./explain");
    const b = build({ Ring: [ring] });
    const worse = assess(parseItem(ring.replace("+64 to maximum Life", "+20 to maximum Life")), b);
    expect(quickVerdict(worse).upgrade).toBe(false);
    const better = assess(parseItem(ring.replace("+64 to maximum Life", "+90 to maximum Life")), b);
    expect(quickVerdict(better)).toEqual({ upgrade: true, text: "Upgrade" });
    expect(quickVerdict([]).upgrade).toBe(true);
  });
});
