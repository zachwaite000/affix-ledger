import { listen } from "@tauri-apps/api/event";
import { useEffect, useMemo, useState } from "react";
import { assess, currentPlan } from "./core/assess";
import { evaluate, type Evaluation } from "./core/evaluate";
import { parseItem } from "./core/parseItem";
import { BuildPanel, EngineStatus } from "./BuildPanel";
import { ComparisonView } from "./ComparisonView";
import { CraftAdvisor } from "./CraftAdvisor";
import { EquippedPanel } from "./EquippedPanel";
import { EvaluationView } from "./EvaluationView";
import { LootFilterPanel } from "./LootFilterPanel";
import { PlannerPanel } from "./PlannerPanel";
import { pobUsable, usePobBuild, usePobCompare, usePobStatus } from "./pob";
import { TreePanel } from "./TreePanel";
import { CraftPanel } from "./CraftPanel";
import { DangerBanner } from "./DangerBanner";
import { HelpOverlay } from "./HelpOverlay";
import { LevellingNotes } from "./LevellingNotes";
import { ReportCard } from "./ReportCard";
import { SettingsPanel, useSettings } from "./SettingsPanel";
import { SetupWizard } from "./SetupWizard";
import { UpdateBanner, UpdateSettings, useUpdates } from "./Updates";
import { BuildLibrary, ClipboardOffer } from "./BuildLibrary";
import { savePrefs, usePrefs } from "./prefs";
import { PobImpact } from "./PobImpact";
import { ProfileBar } from "./ProfileBar";
import { ShoppingList } from "./ShoppingList";
import { StashPanel } from "./StashPanel";
import { addToStash, equipItem, useStore } from "./store";
import { slotsFor } from "./core/compare";
import { useGameData } from "./useGameData";
import "./App.css";

const TABS = ["Evaluate", "Gear", "Build", "Tree", "Defences", "Craft", "Planner", "Stash", "Loot filter", "Settings"] as const;
type Tab = (typeof TABS)[number];

export default function App() {
  const { data, error } = useGameData();
  const { profile, profiles } = useStore();
  const [text, setText] = useState("");
  const [tab, setTab] = useState<Tab>("Evaluate");
  const prefs = usePrefs();
  const [settings, saveSettings] = useSettings();
  const updates = useUpdates();

  // In the desktop app, items captured with the hotkeys also show up here.
  useEffect(() => {
    if (!("__TAURI_INTERNALS__" in window)) return;
    const unlisten = listen<string>("item-copied", (e) => setText(e.payload));
    return () => void unlisten.then((f) => f());
  }, []);

  const result = useMemo((): { ev?: Evaluation; error?: string } => {
    if (!data || !text.trim()) return {};
    try {
      return { ev: evaluate(parseItem(text), data) };
    } catch (e) {
      return { error: (e as Error).message };
    }
  }, [data, text]);

  const assessments = useMemo(() => (result.ev ? assess(result.ev.item, profile) : []), [result.ev, profile]);

  // Path of Building: the engine's state, your build loaded into it, and this item compared.
  const pobStatus = usePobStatus();
  const pob = usePobBuild(profile, pobStatus);
  const pobResult = usePobCompare(result.ev ? text : undefined, pob.summary);

  return (
    <main className="app">
      <header className="top">
        <h1>Affix Ledger</h1>
        <span className="muted">
          {data ? `Game data from ${new Date(data.generatedAt).toLocaleDateString()}` : "Loading game data…"}
        </span>
        <ProfileBar profile={profile} profiles={profiles} />
      </header>
      {error && <p className="warn">{error}</p>}
      <UpdateBanner u={updates} />
      <ClipboardOffer onImported={() => setTab("Build")} />
      <DangerBanner profile={profile} summary={pob.summary} />

      <nav className="tabs">
        {TABS.map((t) => (
          <button key={t} className={t === tab ? "active" : ""} onClick={() => setTab(t)}>
            {t}
          </button>
        ))}
      </nav>

      {tab === "Evaluate" && (
        <>
          <textarea
            className="paste"
            placeholder="In game, hover an item and press Ctrl+D for a popup. Or copy it with Ctrl+Alt+C and paste it here."
            value={text}
            onChange={(e) => setText(e.target.value)}
            spellCheck={false}
          />
          {result.error && <p className="warn">{result.error}</p>}
          {result.ev && (
            <p>
              <button onClick={() => addToStash(text)}>Add to stash sweep</button>{" "}
              {slotsFor(result.ev.item.itemClass).map((s) => (
                <button key={s} onClick={() => equipItem(text, s)}>
                  {s === "Off Hand" && result.ev?.item.itemClass && slotsFor(result.ev.item.itemClass).length > 1
                    ? "Equip in off hand"
                    : s === "Weapon" && slotsFor(result.ev?.item.itemClass).length > 1
                      ? "Equip in main hand"
                      : "Save as equipped"}
                </button>
              ))}
            </p>
          )}
          {result.ev && <LevellingNotes item={result.ev.item} profile={profile} summary={pob.summary} />}
          {result.ev && pob.summary && <PobImpact result={pobResult} />}
          {result.ev && <ComparisonView item={result.ev.item} assessments={assessments} />}
          {result.ev && <EvaluationView ev={result.ev} />}
          {result.ev && data && <CraftAdvisor ev={result.ev} data={data} weights={profile.weights} />}
        </>
      )}
      {tab === "Gear" && (
        <>
          <EquippedPanel
            equipped={profile.equipped}
            weights={profile.weights}
            candidate={result.ev?.item}
            assessments={assessments}
          />
          {data && <ShoppingList profile={profile} data={data} report={currentPlan(profile)} />}
        </>
      )}
      {tab === "Build" && (
        <BuildPanel
          key={profile.id}
          profile={profile}
          status={pobStatus}
          summary={pob.summary}
          error={pob.error}
          loading={pob.loading}
          modified={pob.modified}
        />
      )}
      {tab === "Build" && <BuildLibrary profile={profile} />}
      {tab === "Tree" && <TreePanel key={profile.id} profile={profile} summary={pob.summary} ready={pobUsable(pobStatus)} />}
      {tab === "Defences" && <ReportCard profile={profile} summary={pob.summary} />}
      {tab === "Craft" && data && <CraftPanel profile={profile} data={data} />}
      {tab === "Settings" && (
        <SettingsPanel
          settings={settings}
          onSave={saveSettings}
          prefs={prefs}
          onRunSetup={() => savePrefs({ setupDone: false })}
        >
          <UpdateSettings u={updates} />
        </SettingsPanel>
      )}
      {tab !== "Build" && tab !== "Settings" && <EngineStatus status={pobStatus} />}
      {!prefs.setupDone && <SetupWizard profile={profile} keys={settings} onGoTo={(t) => setTab(t as Tab)} />}
      <HelpOverlay keys={settings} />
      {tab === "Planner" && <PlannerPanel profile={profile} />}
      {tab === "Loot filter" && data && <LootFilterPanel profile={profile} data={data} />}
      {tab === "Stash" && data && (
        <StashPanel
          profile={profile}
          data={data}
          onOpen={(t) => {
            setText(t);
            setTab("Evaluate");
          }}
        />
      )}

      <footer className="muted small">
        Press F1 for help. Personal tool. Not affiliated with or endorsed by Grinding Gear Games. Build calculations by Path of Building
        Community (MIT licence).
      </footer>
    </main>
  );
}
