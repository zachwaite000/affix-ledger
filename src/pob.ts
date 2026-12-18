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
  const file = profile.pobFile;
  const modified = useFileModified(file);
  const gearKey = JSON.stringify(profile.pobUseCaptured ? profile.equipped : {});

  useEffect(() => {
    if (!inApp() || !usable || (!code && !file)) {
      setSummary(undefined);
      setError(undefined);
      return;
    }
    let current = true;
    setLoading(true);
    const gear = gearForPob(JSON.parse(gearKey));
    invoke<PobSummary>("pob_load", { code, file: file || null, gear })
      .then((s) => {
        if (!current) return;
        setSummary(s);
        setError(undefined);
      })
      .catch((e) => {
        if (!current) return;
        setSummary(undefined);
        setError(String(e));
      })
      .finally(() => current && setLoading(false));
    return () => {
      current = false;
    };
  }, [code, file, modified, gearKey, usable, status?.generation]);

  return { summary, error, loading, modified };
}

/**
 * When a linked build file was last saved. Checked every two seconds: a cheap look at the
 * file's date, which is how a save in Path of Building reaches this app within moments.
 */
export function useFileModified(path: string): number | undefined {
  const [modified, setModified] = useState<number>();
  useEffect(() => {
    setModified(undefined);
    if (!inApp() || !path) return;
    let current = true;
    const check = () =>
      void invoke<number | null>("pob_file_modified", { path }).then((m) => current && setModified(m ?? undefined));
    check();
    const timer = setInterval(check, 2000);
    return () => {
      current = false;
      clearInterval(timer);
    };
  }, [path]);
  return modified;
}

export interface BuildFile {
  path: string;
  name: string;
  modified: number;
}

const FOLDER_KEY = "affix-ledger.pobFolder";

/** PoB's builds folder (yours if you set one) and the builds in it. */
export function usePobBuildFiles() {
  const [custom, setCustomState] = useState(() => localStorage.getItem(FOLDER_KEY) ?? "");
  const [folder, setFolder] = useState<{ folder: string; exists: boolean }>();
  const [builds, setBuilds] = useState<BuildFile[]>([]);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!inApp()) return;
    let current = true;
    invoke<{ folder: string; exists: boolean }>("pob_builds_folder", { custom: custom || null }).then((f) => {
      if (!current) return;
      setFolder(f);
      if (f.exists) void invoke<BuildFile[]>("pob_list_builds", { folder: f.folder }).then((b) => current && setBuilds(b));
      else setBuilds([]);
    });
    return () => {
      current = false;
    };
  }, [custom, tick]);

  const setCustom = (c: string) => {
    localStorage.setItem(FOLDER_KEY, c);
    setCustomState(c);
  };
  return { folder, builds, custom, setCustom, refresh: () => setTick((t) => t + 1) };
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
