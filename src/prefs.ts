/**
 * App-wide preferences that aren't per character: whether setup has been done, the theme, and
 * vendor/loot mode. Kept in localStorage like the profiles, and shared between both windows.
 */
import { useEffect, useState } from "react";

export interface Prefs {
  setupDone: boolean;
  theme: "ember" | "slate" | "contrast";
  /** Bigger text for the whole app, as a percentage. */
  textSize: number;
  /** Vendor/loot mode: the popup shows only a quick verdict. */
  quickMode: boolean;
  /** Offer to import a build code or link found on the clipboard. */
  watchClipboard: boolean;
}

const KEY = "affix-ledger.prefs";
const DEFAULTS: Prefs = { setupDone: false, theme: "ember", textSize: 100, quickMode: false, watchClipboard: true };

export function loadPrefs(): Prefs {
  try {
    return { ...DEFAULTS, ...(JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<Prefs>) };
  } catch {
    return DEFAULTS;
  }
}

export function savePrefs(change: Partial<Prefs>) {
  localStorage.setItem(KEY, JSON.stringify({ ...loadPrefs(), ...change }));
  window.dispatchEvent(new Event("affix-ledger-storage"));
}

export function usePrefs(): Prefs {
  const [prefs, setPrefs] = useState(loadPrefs);
  useEffect(() => {
    const refresh = () => setPrefs(loadPrefs());
    window.addEventListener("storage", refresh);
    window.addEventListener("affix-ledger-storage", refresh);
    return () => {
      window.removeEventListener("storage", refresh);
      window.removeEventListener("affix-ledger-storage", refresh);
    };
  }, []);
  // Theme and text size apply to the whole page.
  useEffect(() => {
    document.documentElement.dataset.theme = prefs.theme;
    document.documentElement.style.fontSize = `${(14 * prefs.textSize) / 100}px`;
  }, [prefs.theme, prefs.textSize]);
  return prefs;
}
