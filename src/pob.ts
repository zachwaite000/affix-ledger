/**
 * The windows' side of the Path of Building engine. The engine itself runs in Rust (see
 * src-tauri/src/pob); these hooks ask it for numbers with Tauri's `invoke`, which calls a Rust
 * function and returns a Promise of its result.
 */
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useEffect, useState } from "react";
import { gearForPob, type PobComparison, type PobSummary } from "./core/pobDiff";
import type { Profile } from "./store";

export interface PobStatus {
  phase: "starting" | "downloading" | "ready" | "offline" | "error";
  version?: string;
  done: number;
  total: number;
  message?: string;
  generation: number;
}

const inApp = () => "__TAURI_INTERNALS__" in window;
export const pobUsable = (s?: PobStatus) => s?.phase === "ready" || s?.phase === "offline";

/** The engine's download/update state, kept current. */
export function usePobStatus(): PobStatus | undefined {
  const [status, setStatus] = useState<PobStatus>();
  useEffect(() => {
    if (!inApp()) return;
    void invoke<PobStatus>("pob_status").then(setStatus);
    const unlisten = listen<PobStatus>("pob-status", (e) => setStatus(e.payload));
    return () => void unlisten.then((f) => f());
  }, []);
  return status;
}

/**
 * Loads the active profile's build into the engine whenever the build code, captured gear or
 * engine version changes. Both windows call this; the engine notices when it is asked for the
 * build it already has and answers at once.
 */
export function usePobBuild(profile: Profile, status?: PobStatus) {
  const [summary, setSummary] = useState<PobSummary>();
  const [error, setError] = useState<string>();
  const [loading, setLoading] = useState(false);
  const usable = pobUsable(status);
  const code = profile.pobCode.trim();
  const gearKey = JSON.stringify(profile.pobUseCaptured ? profile.equipped : {});

  useEffect(() => {
    setSummary(undefined);
    setError(undefined);
    if (!inApp() || !usable || !code) return;
    let current = true;
    setLoading(true);
    const gear = gearForPob(JSON.parse(gearKey));
    invoke<PobSummary>("pob_load", { code, gear })
      .then((s) => current && setSummary(s))
      .catch((e) => current && setError(String(e)))
      .finally(() => current && setLoading(false));
    return () => {
      current = false;
    };
  }, [code, gearKey, usable, status?.generation]);

  return { summary, error, loading };
}

/** What wearing `item` would do, according to PoB. Undefined until a build is loaded. */
export function usePobCompare(item: string | undefined, summary: PobSummary | undefined) {
  const [result, setResult] = useState<PobComparison>();
  useEffect(() => {
    setResult(undefined);
    if (!inApp() || !item || !summary) return;
    let current = true;
    invoke<PobComparison>("pob_compare", { item })
      .then((r) => current && setResult(r))
      .catch((e) => current && setResult({ before: {}, slots: [], labels: [], error: String(e) }));
    return () => {
      current = false;
    };
  }, [item, summary]);
  return result;
}
