/**
 * Everything the app remembers, kept in localStorage: a small key/value store every web page
 * has, saved on disk between runs. Both windows read the same store, and the browser's
 * "storage" event tells one window when the other has changed it.
 *
 * Data is grouped into build profiles, so each character keeps its own gear, weights,
 * planner numbers and campaign progress.
 */
import { useEffect, useState } from "react";
import type { CampaignProgress, StageId } from "./core/campaign";
import { HARDCORE_WEIGHTS, pickSlot, slotsFor, type Weights } from "./core/compare";
import { parseItem } from "./core/parseItem";
import { DEFAULT_PLANNER, type PlannerSettings } from "./core/planner";

/** Slot name -> raw item texts (two for rings, one for everything else). */
export type Equipped = Record<string, string[]>;

export interface Profile {
  id: string;
  name: string;
  equipped: Equipped;
  weights: Weights;
  planner: PlannerSettings;
  campaign: CampaignProgress;
  stage: StageId;
  /** Items captured from your stash for the sweeper. */
  stash: string[];
  /** Path of Building export code (or pobb.in link) for this character; "" for none. */
  pobCode: string;
  /** Path of Building build file linked to this profile (reloaded whenever PoB saves it); "" for none. */
  pobFile: string;
  /** The build type picked in the setup wizard (sets the starter weights). */
  buildType?: string;
  /** Currency you hold, for "craft with what I have". */
  wallet: Record<string, number>;
  /** The area the danger check is for. */
  area: string;
  /** Put the gear you captured with Ctrl+Shift+D over the gear saved in the PoB build. */
  pobUseCaptured: boolean;
}

interface Store {
  activeId: string;
  profiles: Profile[];
}

const KEY = "affix-ledger.store.v2";

export function newProfile(name: string): Profile {
  return {
    id: Math.random().toString(36).slice(2, 10),
    name,
    equipped: {},
    weights: { ...HARDCORE_WEIGHTS },
    planner: structuredClone(DEFAULT_PLANNER),
    campaign: {},
    stage: "act1",
    stash: [],
    pobCode: "",
    pobFile: "",
    wallet: {},
    area: "act1",
    pobUseCaptured: true,
  };
}

function load(): Store {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const store = JSON.parse(raw) as Store;
      // Fill in fields added in later versions.
      store.profiles = store.profiles.map((p) => ({ ...newProfile(p.name), ...p }));
      return store;
    }
  } catch {
    /* fall through to a fresh store */
  }
  // First run, or upgrading from the single-profile version: carry the old data over.
  const first = newProfile("My character");
  try {
    const oldGear = localStorage.getItem("affix-ledger.equipped");
    const oldWeights = localStorage.getItem("affix-ledger.weights");
    if (oldGear) first.equipped = JSON.parse(oldGear);
    if (oldWeights) first.weights = JSON.parse(oldWeights);
  } catch {
    /* ignore */
  }
  return { activeId: first.id, profiles: [first] };
}

function save(store: Store) {
  localStorage.setItem(KEY, JSON.stringify(store));
  // The "storage" event only reaches *other* windows; tell this one too.
  window.dispatchEvent(new Event("affix-ledger-storage"));
}

const active = (s: Store) => s.profiles.find((p) => p.id === s.activeId) ?? s.profiles[0];

/** Changes the active profile with a function, then saves. */
export function updateProfile(change: (p: Profile) => void) {
  const store = load();
  change(active(store));
  save(store);
}

/**
 * Saves an item as equipped. Rings keep the two most recent captures, so capturing your
 * left ring then your right ring fills both. Returns the slot, or undefined if it isn't gear.
 */
export function equipItem(text: string, where?: string, ringIndex?: number): string | undefined {
  const itemClass = parseItem(text).itemClass;
  const slots = slotsFor(itemClass);
  if (!slots.length) return undefined;
  let slot = where && slots.includes(where) ? where : undefined;
  updateProfile((p) => {
    if (!slot) {
      const main = p.equipped.Weapon?.[0];
      slot = pickSlot(p.equipped, text, itemClass, main ? parseItem(main).itemClass : undefined)!;
    }
    // Moving a one-hander between hands: take it out of the other one.
    for (const other of slots) {
      if (other === slot || !p.equipped[other]) continue;
      p.equipped[other] = p.equipped[other].filter((t) => t !== text);
      if (!p.equipped[other].length) delete p.equipped[other];
    }
    if (slot === "Ring" && ringIndex !== undefined) {
      // Replace a particular ring (the other stays where it is).
      const rings = (p.equipped.Ring ?? []).filter((t) => t !== text);
      rings.splice(Math.min(ringIndex, rings.length), ringIndex < rings.length ? 1 : 0, text);
      p.equipped.Ring = rings.slice(0, 2);
      return;
    }
    const keep = slot === "Ring" ? 2 : 1;
    const others = (p.equipped[slot] ?? []).filter((t) => t !== text);
    p.equipped[slot] = [text, ...others].slice(0, keep);
  });
  return slot;
}

/** Forgets one saved item (index picks which ring), or the whole slot when no index is given. */
export function clearSlot(slot: string, index?: number) {
  updateProfile((p) => {
    if (index === undefined) delete p.equipped[slot];
    else p.equipped[slot] = (p.equipped[slot] ?? []).filter((_, i) => i !== index);
  });
}

/** Adds an item to the stash sweep list (ignoring an exact duplicate). Returns the new count. */
export function addToStash(text: string): number {
  let n = 0;
  updateProfile((p) => {
    if (!p.stash.includes(text)) p.stash.push(text);
    n = p.stash.length;
  });
  return n;
}

/** Everything the app keeps, as one JSON text, for backups. */
export function exportAll(): string {
  const data: Record<string, string> = {};
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i)!;
    if (k.startsWith("affix-ledger")) data[k] = localStorage.getItem(k)!;
  }
  return JSON.stringify({ app: "affix-ledger", version: 1, savedAt: new Date().toISOString(), data }, null, 2);
}

/** Restores a backup made by exportAll. Returns how many profiles it held. */
export function importAll(text: string): number {
  const parsed = JSON.parse(text) as { app?: string; data?: Record<string, string> };
  if (parsed.app !== "affix-ledger" || !parsed.data) throw new Error("That file isn't an Affix Ledger backup.");
  const store = parsed.data[KEY];
  if (!store) throw new Error("That backup has no profiles in it.");
  const profiles = (JSON.parse(store) as Store).profiles.length;
  for (const [k, v] of Object.entries(parsed.data)) if (k.startsWith("affix-ledger")) localStorage.setItem(k, v);
  window.dispatchEvent(new Event("affix-ledger-storage"));
  return profiles;
}

export const saveWeights = (w: Weights) => updateProfile((p) => (p.weights = w));

export function switchProfile(id: string) {
  const s = load();
  s.activeId = id;
  save(s);
}

export function createProfile(name: string) {
  const s = load();
  const p = newProfile(name);
  s.profiles.push(p);
  s.activeId = p.id;
  save(s);
}

export function deleteProfile(id: string) {
  const s = load();
  if (s.profiles.length <= 1) return;
  s.profiles = s.profiles.filter((p) => p.id !== id);
  if (s.activeId === id) s.activeId = s.profiles[0].id;
  save(s);
}

/** React hook: the active profile and the list of profiles, refreshed on every change. */
export function useStore() {
  const [store, setStore] = useState(load);
  useEffect(() => {
    const refresh = () => setStore(load());
    window.addEventListener("storage", refresh);
    window.addEventListener("affix-ledger-storage", refresh);
    return () => {
      window.removeEventListener("storage", refresh);
      window.removeEventListener("affix-ledger-storage", refresh);
    };
  }, []);
  return { profile: active(store), profiles: store.profiles };
}
