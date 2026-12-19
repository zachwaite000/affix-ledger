/**
 * The build library: builds you imported from codes or links (pobb.in, pastebin), kept with a
 * name and your notes. Stored in localStorage under "affix-ledger.library", so the Settings
 * backup includes it. A build is kept as a PoB code, so a link is only fetched once.
 */

export interface LibraryBuild {
  id: string;
  name: string;
  notes: string;
  code: string;
  /** Where it came from: the link, or "pasted code". */
  source: string;
  className: string;
  ascendancy?: string;
  level: number;
  mainSkill?: string;
  addedAt: number;
}

/** What the engine reads from a code or link (see pob_build_info in Rust). */
export interface BuildInfo {
  code: string;
  className: string;
  ascendancy?: string | null;
  level: number;
  mainSkill?: string | null;
}

export const LIBRARY_KEY = "affix-ledger.library";

/** Sites with builds to browse. They open in your web browser. */
export const BUILD_SITES = [
  {
    name: "poe.ninja builds",
    url: "https://poe.ninja/poe2/builds",
    tip: "What players on the ladder actually run. Pick a Hardcore SSF league at the top, open a character, then use Path of Building export to copy its code.",
  },
  {
    name: "Maxroll build guides",
    url: "https://maxroll.gg/poe2/build-guides",
    tip: "Written guides with levelling steps. Each has a Path of Building link or code.",
  },
  {
    name: "Mobalytics builds",
    url: "https://mobalytics.gg/poe-2/builds",
    tip: "Guides and tier lists. Look for the Path of Building export on a guide.",
  },
  {
    name: "pobb.in",
    url: "https://pobb.in",
    tip: "Where most people share Path of Building builds. Copy the page address.",
  },
] as const;

/** A short title for a build, e.g. "Deadeye 92, Lightning Arrow". */
export function describeBuild(b: Pick<LibraryBuild, "className" | "ascendancy" | "level" | "mainSkill">): string {
  return `${b.ascendancy || b.className} ${b.level}${b.mainSkill ? `, ${b.mainSkill}` : ""}`;
}

export function makeEntry(info: BuildInfo, source: string, now = Date.now()): LibraryBuild {
  const base = {
    className: info.className,
    ascendancy: info.ascendancy ?? undefined,
    level: info.level,
    mainSkill: info.mainSkill ?? undefined,
  };
  return {
    id: Math.random().toString(36).slice(2, 10),
    name: describeBuild(base),
    notes: "",
    code: info.code,
    source: /^(https?:\/\/)?(pobb\.in|pastebin\.com)\//.test(source.trim()) ? source.trim() : "pasted code",
    ...base,
    addedAt: now,
  };
}

/** True when this exact build (or link) is already in the library. */
export function inLibrary(list: LibraryBuild[], text: string): boolean {
  const t = text.trim();
  return list.some((b) => b.code === t || b.source === t);
}

export function loadLibrary(): LibraryBuild[] {
  try {
    const list = JSON.parse(localStorage.getItem(LIBRARY_KEY) ?? "[]");
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export function saveLibrary(list: LibraryBuild[]) {
  localStorage.setItem(LIBRARY_KEY, JSON.stringify(list));
  window.dispatchEvent(new Event("affix-ledger-storage"));
}

export function updateLibrary(change: (list: LibraryBuild[]) => LibraryBuild[] | void) {
  const list = loadLibrary();
  saveLibrary(change(list) ?? list);
}
