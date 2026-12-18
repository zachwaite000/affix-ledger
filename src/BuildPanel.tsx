import { openUrl } from "@tauri-apps/plugin-opener";
import { useState } from "react";
import { fmt, lowestMaxHit, type PobSummary } from "./core/pobDiff";
import { usePobBuildFiles, type PobStatus } from "./pob";
import { updateProfile, type Profile } from "./store";

const POB_URL = "https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2";

const HEADLINE = ["DPS", "Life", "EnergyShield", "TotalEHP", "FireResist", "ColdResist", "LightningResist", "ChaosResist"];

/** The Build tab: link a Path of Building build (or paste a code), see what the engine makes of it. */
export function BuildPanel({
  profile,
  status,
  summary,
  error,
  loading,
  modified,
}: {
  profile: Profile;
  status?: PobStatus;
  summary?: PobSummary;
  error?: string;
  loading: boolean;
  /** When the linked PoB file was last saved. */
  modified?: number;
}) {
  const [draft, setDraft] = useState(profile.pobCode);
  const changed = draft.trim() !== profile.pobCode.trim();
  const inApp = "__TAURI_INTERNALS__" in window;
  const files = usePobBuildFiles();
  const [pick, setPick] = useState("");
  const [folderDraft, setFolderDraft] = useState<string>();
  const linkedName = files.builds.find((b) => b.path === profile.pobFile)?.name ?? profile.pobFile.split(/[\\/]/).pop();

  return (
    <section className="build">
      <h2>{profile.name}'s build</h2>

      <h3>Linked to Path of Building</h3>
      <p className="muted small">
        Plan your build in Path of Building as usual: tree, ascendancy, gems, configuration. Link the build file here
        and every time you press Save in PoB this app picks up the change within two seconds. Every item comparison
        then shows real DPS, effective HP and the biggest hits you can survive.
      </p>
      {profile.pobFile ? (
        <div className="row">
          <span>
            Linked: <strong>{linkedName}</strong>
            {modified && <span className="muted small"> (saved in PoB {new Date(modified).toLocaleTimeString()})</span>}
          </span>
          <button onClick={() => updateProfile((p) => (p.pobFile = ""))}>Unlink</button>
        </div>
      ) : (
        <div className="row">
          <select value={pick} onChange={(e) => setPick(e.target.value)}>
            <option value="">
              {files.builds.length ? "Choose a build…" : "No builds found in the folder below"}
            </option>
            {files.builds.map((b) => (
              <option key={b.path} value={b.path}>
                {b.name}
              </option>
            ))}
          </select>
          <button disabled={!pick} onClick={() => updateProfile((p) => (p.pobFile = pick))}>
            Link
          </button>
          <button onClick={files.refresh}>Refresh list</button>
        </div>
      )}
      {files.folder && (
        <p className="muted small">
          Builds folder: {files.folder.folder}
          {!files.folder.exists && " (not found: is Path of Building for PoE2 installed and has it saved a build?)"}{" "}
          {folderDraft === undefined ? (
            <button className="link" onClick={() => setFolderDraft(files.custom)}>
              change
            </button>
          ) : (
            <span className="row">
              <input
                className="folder"
                value={folderDraft}
                placeholder="Leave empty to use Path of Building's own setting"
                onChange={(e) => setFolderDraft(e.target.value)}
              />
              <button
                onClick={() => {
                  files.setCustom(folderDraft.trim());
                  setFolderDraft(undefined);
                }}
              >
                Use folder
              </button>
            </span>
          )}
        </p>
      )}

      <details open={!profile.pobFile && !!profile.pobCode}>
        <summary className="small">Or paste a build code instead</summary>
        <p className="muted small">
          In Path of Building: Import/Export Build, then Generate, then Copy (a pobb.in link works too). A linked
          file takes priority over a pasted code.
        </p>
        <textarea
          className="paste code"
          placeholder="Paste a Path of Building code here"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          spellCheck={false}
        />
        <div className="row">
          <button disabled={!changed} onClick={() => updateProfile((p) => (p.pobCode = draft.trim()))}>
            Load code
          </button>
          {profile.pobCode && (
            <button
              onClick={() => {
                setDraft("");
                updateProfile((p) => (p.pobCode = ""));
              }}
            >
              Remove code
            </button>
          )}
        </div>
      </details>

      <p className="small">
        <label>
          <input
            type="checkbox"
            checked={profile.pobUseCaptured}
            onChange={(e) => updateProfile((p) => (p.pobUseCaptured = e.target.checked))}
          />{" "}
          Use the gear I captured in game (Ctrl+Shift+D) instead of the build's gear
        </label>
      </p>

      {!inApp && <p className="muted small">The engine runs in the desktop app only.</p>}
      <EngineStatus status={status} />
      {loading && <p className="muted">Loading the build…</p>}
      {error && <p className="warn">{error}</p>}

      {summary && (
        <div className="build-summary">
          <p className="advice">
            Level {summary.level} {summary.ascendancy ?? summary.className}
            {summary.mainSkill ? `, main skill ${summary.mainSkill}` : ""}
          </p>
          <table className="diffs">
            <tbody>
              {HEADLINE.filter((k) => summary.stats[k] !== undefined).map((k) => (
                <tr key={k}>
                  <td>{fmt(k, summary.stats[k])}</td>
                  <td>{summary.labels.find((l) => l.key === k)?.label ?? k}</td>
                </tr>
              ))}
              {lowestMaxHit(summary.stats) !== undefined && (
                <tr>
                  <td>{fmt("Life", lowestMaxHit(summary.stats)!)}</td>
                  <td>Lowest max hit</td>
                </tr>
              )}
            </tbody>
          </table>
          {summary.replaced.length > 0 && (
            <p className="muted small">Your captured gear is used in: {summary.replaced.join(", ")}.</p>
          )}
          {summary.skipped.length > 0 && (
            <p className="warn small">Path of Building could not read your captured item in: {summary.skipped.join(", ")}.</p>
          )}
          <p className="muted small">
            Resistances here use the penalty set in the build's own Configuration tab in Path of Building, which
            may differ from this app's Planner.
          </p>
        </div>
      )}

      <p className="muted small credit">
        Calculations by{" "}
        <a
          href={POB_URL}
          onClick={(e) => {
            if (!("__TAURI_INTERNALS__" in window)) return;
            e.preventDefault();
            void openUrl(POB_URL);
          }}
        >
          Path of Building Community (PoE2)
        </a>
        , MIT licence{status?.version ? `, version ${status.version}` : ""}. Downloaded from its official GitHub and
        checked for updates each time the app starts.
      </p>
    </section>
  );
}

export function EngineStatus({ status }: { status?: PobStatus }) {
  if (!status) return null;
  if (status.phase === "downloading")
    return (
      <p className="muted small">
        Downloading Path of Building… {status.done} of {status.total} files
      </p>
    );
  if (status.phase === "starting") return <p className="muted small">Checking for Path of Building updates…</p>;
  if (status.phase === "error") return <p className="warn small">{status.message}</p>;
  if (status.phase === "offline") return <p className="muted small">{status.message}</p>;
  return null;
}
