/**
 * Auto-update. On start-up the app asks GitHub for `latest.json` (written by the release
 * workflow in .github/workflows/release.yml). If a newer version is there, a banner offers it.
 * Nothing downloads until you press "Install". The installer is signed with the project's
 * private key, and the app refuses any download whose signature doesn't match the public key
 * in tauri.conf.json, so a tampered file can't be slipped in.
 *
 * Your profiles, settings and the Path of Building data live outside the install folder,
 * so they survive the update.
 */
import { getVersion } from "@tauri-apps/api/app";
import { relaunch } from "@tauri-apps/plugin-process";
import { check, type Update } from "@tauri-apps/plugin-updater";
import { useCallback, useEffect, useState } from "react";

const SKIP_KEY = "affix-ledger.skipVersion";

export type UpdateState =
  | { phase: "idle" | "checking" | "none" }
  | { phase: "available"; update: Update }
  | { phase: "downloading"; done: number; total: number }
  | { phase: "error"; message: string };

export function useUpdates() {
  const [state, setState] = useState<UpdateState>({ phase: "idle" });
  const [version, setVersion] = useState("");

  const run = useCallback(async (manual: boolean) => {
    setState({ phase: "checking" });
    try {
      const update = await check();
      if (!update) return setState({ phase: "none" });
      if (!manual && localStorage.getItem(SKIP_KEY) === update.version) return setState({ phase: "none" });
      setState({ phase: "available", update });
    } catch (e) {
      // A quiet start-up check shouldn't nag (no internet, or no release published yet).
      setState(manual ? { phase: "error", message: String(e) } : { phase: "none" });
    }
  }, []);

  useEffect(() => {
    getVersion().then(setVersion, () => {});
    if (!import.meta.env.DEV) run(false);
  }, [run]);

  const install = useCallback(async (update: Update) => {
    let done = 0;
    let total = 0;
    try {
      await update.downloadAndInstall((ev) => {
        if (ev.event === "Started") total = ev.data.contentLength ?? 0;
        if (ev.event === "Progress") done += ev.data.chunkLength;
        setState({ phase: "downloading", done, total });
      });
      await relaunch();
    } catch (e) {
      setState({ phase: "error", message: String(e) });
    }
  }, []);

  const skip = useCallback((update: Update) => {
    localStorage.setItem(SKIP_KEY, update.version);
    setState({ phase: "none" });
  }, []);

  return { state, version, check: () => run(true), install, skip, dismiss: () => setState({ phase: "none" }) };
}

const mb = (n: number) => (n / 1048576).toFixed(1);

export function UpdateBanner({ u }: { u: ReturnType<typeof useUpdates> }) {
  const s = u.state;
  if (s.phase === "available")
    return (
      <div className="update-banner">
        <strong>Version {s.update.version} is ready</strong> (you have {u.version}).
        {s.update.body && <span className="muted"> {s.update.body.split("\n")[0]}</span>}
        <span className="update-buttons">
          <button onClick={() => u.install(s.update)}>Install and restart</button>
          <button onClick={u.dismiss}>Later</button>
          <button onClick={() => u.skip(s.update)}>Skip this version</button>
        </span>
        <div className="small muted">Best done in town or your hideout: the app closes for a few seconds.</div>
      </div>
    );
  if (s.phase === "downloading")
    return (
      <div className="update-banner">
        Downloading update{s.total ? `: ${mb(s.done)} of ${mb(s.total)} MB` : "…"}
      </div>
    );
  return null;
}

export function UpdateSettings({ u }: { u: ReturnType<typeof useUpdates> }) {
  const s = u.state;
  return (
    <>
      <h2>Updates</h2>
      <p className="small muted">
        You have version {u.version || "?"}. The app checks for a new version each time it starts, and only installs when
        you say so.
      </p>
      <p>
        <button onClick={u.check} disabled={s.phase === "checking" || s.phase === "downloading"}>
          Check for updates now
        </button>{" "}
        {s.phase === "checking" && <span className="muted">Checking…</span>}
        {s.phase === "none" && <span className="muted">You have the latest version.</span>}
        {s.phase === "error" && <span className="bad">Couldn't check: {s.message}</span>}
        {s.phase === "available" && <span className="good">Version {s.update.version} is available (see the banner at the top).</span>}
      </p>
    </>
  );
}
