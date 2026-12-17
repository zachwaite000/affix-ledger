/**
 * Remembers your equipped items and stat weights in localStorage: a small key/value store
 * every web page has, kept on disk between runs. Both windows read the same store, and the
 * browser's "storage" event tells one window when the other has changed it.
 */
import { useEffect, useState } from "react";
import { DEFAULT_WEIGHTS, slotFor, type Weights } from "./core/compare";
import { parseItem } from "./core/parseItem";

const EQUIPPED_KEY = "affix-ledger.equipped";
const WEIGHTS_KEY = "affix-ledger.weights";

/** Slot name -> raw item texts (two for rings, one for everything else). */
export type Equipped = Record<string, string[]>;

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown) {
  localStorage.setItem(key, JSON.stringify(value));
  // The "storage" event only reaches *other* windows; tell this one too.
  window.dispatchEvent(new Event("affix-ledger-storage"));
}

export const loadEquipped = () => read<Equipped>(EQUIPPED_KEY, {});
export const loadWeights = () => read<Weights>(WEIGHTS_KEY, DEFAULT_WEIGHTS);
export const saveWeights = (w: Weights) => write(WEIGHTS_KEY, w);

/**
 * Saves an item as equipped. Rings keep the two most recent captures, so capturing your
 * left ring then your right ring fills both.
 * Returns the slot name, or undefined for things that aren't gear.
 */
export function equipItem(text: string): string | undefined {
  const slot = slotFor(parseItem(text).itemClass);
  if (!slot) return undefined;
  const all = loadEquipped();
  const keep = slot === "Ring" ? 2 : 1;
  // Re-capturing the same item doesn't push the other ring out.
  const others = (all[slot] ?? []).filter((t) => t !== text);
  all[slot] = [text, ...others].slice(0, keep);
  write(EQUIPPED_KEY, all);
  return slot;
}

/** Forgets one saved item (index picks which ring), or the whole slot when no index is given. */
export function clearSlot(slot: string, index?: number) {
  const all = loadEquipped();
  if (index === undefined) delete all[slot];
  else all[slot] = (all[slot] ?? []).filter((_, i) => i !== index);
  write(EQUIPPED_KEY, all);
}

/** React hook: the current equipped items and weights, refreshed whenever either window changes them. */
export function useStored() {
  const [equipped, setEquipped] = useState(loadEquipped);
  const [weights, setWeights] = useState(loadWeights);
  useEffect(() => {
    const refresh = () => {
      setEquipped(loadEquipped());
      setWeights(loadWeights());
    };
    window.addEventListener("storage", refresh);
    window.addEventListener("affix-ledger-storage", refresh);
    return () => {
      window.removeEventListener("storage", refresh);
      window.removeEventListener("affix-ledger-storage", refresh);
    };
  }, []);
  return { equipped, weights };
}
