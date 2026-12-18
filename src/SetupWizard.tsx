/**
 * First-run setup: a few guided steps so you never wonder where to begin. It can be run again
 * from Settings.
 */
import { useState } from "react";
import { STAGES, type StageId } from "./core/campaign";
import { BUILD_TYPES, starterWeights, type BuildType } from "./core/presets";
import { savePrefs } from "./prefs";
import { updateProfile, type Profile } from "./store";

const STEPS = ["Welcome", "Your character", "Where you are", "Your build", "Your gear", "Ready"] as const;

export function SetupWizard({
  profile,
  keys,
  onGoTo,
}: {
  profile: Profile;
  keys: { evaluateKey: string; equipKey: string; stashKey: string; quickKey: string };
  onGoTo: (tab: string) => void;
}) {
  const [step, setStep] = useState(0);
  const [name, setName] = useState(profile.name);
  const [type, setType] = useState<BuildType>((profile.buildType as BuildType) ?? "melee");
  const captured = Object.values(profile.equipped).reduce((n, list) => n + list.length, 0);
  const finish = (tab?: string) => {
    savePrefs({ setupDone: true });
    if (tab) onGoTo(tab);
  };
  const next = () => setStep((s) => Math.min(s + 1, STEPS.length - 1));

  return (
    <div className="modal-back">
      <div className="modal wizard">
        <p className="muted small">
          Step {step + 1} of {STEPS.length}: {STEPS[step]}
        </p>

        {step === 0 && (
          <>
            <h2>Welcome to Affix Ledger</h2>
            <p>
              A few quick questions and the app will be set up for your Hardcore character. Every answer can be changed
              later.
            </p>
          </>
        )}

        {step === 1 && (
          <>
            <h2>Your character</h2>
            <label>
              Name for this profile{" "}
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. HC Titan" />
            </label>
            <p>What does your character mostly do? This sets starter stat weights for comparing items.</p>
            {(Object.keys(BUILD_TYPES) as BuildType[]).map((t) => (
              <label key={t} className="choice">
                <input type="radio" checked={type === t} onChange={() => setType(t)} /> {BUILD_TYPES[t].label}
              </label>
            ))}
          </>
        )}

        {step === 2 && (
          <>
            <h2>Where are you playing?</h2>
            <p>This sets the resistance penalty and what the danger check expects.</p>
            <select value={profile.stage} onChange={(e) => updateProfile((p) => (p.stage = e.target.value as StageId))}>
              {STAGES.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label} (resistances {s.penalty}%)
                </option>
              ))}
            </select>
            <p className="muted small">
              Tick the campaign rewards you've collected on the Planner tab later; they add resistances and life.
            </p>
          </>
        )}

        {step === 3 && (
          <>
            <h2>Your build</h2>
            <p>
              For real DPS and survivability numbers, link your Path of Building build, or plan your passive tree right
              here. You can skip this and do it later.
            </p>
            <div className="row">
              <button onClick={() => finish("Build")}>Link a Path of Building build</button>
              <button onClick={() => finish("Tree")}>Plan my tree here</button>
            </div>
          </>
        )}

        {step === 4 && (
          <>
            <h2>Capture your gear</h2>
            <p>In game, open your character screen. Hover each item you're wearing and press:</p>
            <p className="key-line">
              <kbd>{keys.equipKey}</kbd> saves it as equipped
            </p>
            <p>
              Captured so far: <strong>{captured}</strong> item{captured === 1 ? "" : "s"}. (This updates as you go.)
            </p>
            <p>After that, these work anywhere in game:</p>
            <p className="key-line">
              <kbd>{keys.evaluateKey}</kbd> the item under the mouse: tiers, comparison and verdict
            </p>
            <p className="key-line">
              <kbd>{keys.stashKey}</kbd> add it to the stash sweep
            </p>
            <p className="key-line">
              <kbd>{keys.quickKey}</kbd> vendor/loot mode on or off: a quick upgrade-or-not for each item
            </p>
          </>
        )}

        {step === 5 && (
          <>
            <h2>All set</h2>
            <p>
              Press <kbd>F1</kbd> in this window at any time for a list of every hotkey and tab.
            </p>
          </>
        )}

        <div className="row wizard-buttons">
          {step > 0 && <button onClick={() => setStep(step - 1)}>Back</button>}
          {step === 1 ? (
            <button
              onClick={() => {
                updateProfile((p) => {
                  p.name = name.trim() || p.name;
                  p.buildType = type;
                  p.weights = starterWeights(type);
                });
                next();
              }}
            >
              Save and continue
            </button>
          ) : step < STEPS.length - 1 ? (
            <button onClick={next}>{step === 0 ? "Start" : "Next"}</button>
          ) : (
            <button onClick={() => finish()}>Finish</button>
          )}
          <button className="link" onClick={() => finish()}>
            Skip setup
          </button>
        </div>
      </div>
    </div>
  );
}
