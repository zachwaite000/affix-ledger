/**
 * "Find and keep builds", on the Build tab: buttons to browse build sites in your browser, an
 * import box for codes and links, and your library of saved builds. Plus the clipboard offer:
 * copy a build anywhere, come back to the app, and it asks whether to import it.
 */
import { invoke } from "@tauri-apps/api/core";
import { openUrl } from "@tauri-apps/plugin-opener";
import { useEffect, useState } from "react";
import {
  BUILD_SITES,
  describeBuild,
  inLibrary,
  loadLibrary,
  makeEntry,
  updateLibrary,
  type BuildInfo,
  type LibraryBuild,
} from "./core/library";
import { loadPrefs } from "./prefs";
import { createProfile, updateProfile, type Profile } from "./store";

const inApp = () => "__TAURI_INTERNALS__" in window;

export function useLibrary(): LibraryBuild[] {
  const [list, setList] = useState(loadLibrary);
  useEffect(() => {
    const refresh = () => setList(loadLibrary());
    window.addEventListener("storage", refresh);
    window.addEventListener("affix-ledger-storage", refresh);
    return () => {
      window.removeEventListener("storage", refresh);
      window.removeEventListener("affix-ledger-storage", refresh);
    };
  }, []);
  return list;
}

/** Reads a code or link (fetching links in Rust) and saves it to the library. */
export async function importBuild(text: string): Promise<LibraryBuild> {
  const existing = loadLibrary().find((b) => b.code === text.trim() || b.source === text.trim());
  if (existing) return existing;
  const info = await invoke<BuildInfo>("pob_build_info", { input: text });
  const entry = makeEntry(info, text);
  updateLibrary((list) => [entry, ...list.filter((b) => b.code !== entry.code)]);
  return entry;
}

function open(url: string) {
  if (inApp()) void openUrl(url);
  else window.open(url, "_blank");
}

export function BuildLibrary({ profile }: { profile: Profile }) {
  const list = useLibrary();
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; bad?: boolean }>();

  const doImport = async (text: string) => {
    if (!text.trim()) return;
    setBusy(true);
    setMessage(undefined);
    try {
      const b = await importBuild(text);
      setDraft("");
      setMessage({ text: `Saved "${b.name}" to your library.` });
    } catch (e) {
      setMessage({ text: String(e), bad: true });
    } finally {
      setBusy(false);
    }
  };

  const fromClipboard = async () => {
    const text = await invoke<string | null>("clipboard_build").catch(() => null);
    if (text) await doImport(text);
    else setMessage({ text: "There's no build code or pobb.in / pastebin link on the clipboard.", bad: true });
  };

  return (
    <section className="library">
      <h3>Find and keep builds</h3>
      <p className="muted small">
        Browse builds on these sites (they open in your web browser). When you copy a build code or a pobb.in or
        pastebin link and come back here, the app offers to import it. Searching the sites from inside the app
        isn't possible: they don't allow other programs to use their build data.
      </p>
      <div className="site-buttons">
        {BUILD_SITES.map((s) => (
          <button key={s.url} title={s.tip} onClick={() => open(s.url)}>
            {s.name} ↗
          </button>
        ))}
      </div>

      <div className="row import-row">
        <input
          className="folder"
          placeholder="Paste a Path of Building code, or a pobb.in or pastebin link"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && void doImport(draft)}
          spellCheck={false}
        />
        <button disabled={busy || !draft.trim()} onClick={() => void doImport(draft)}>
          {busy ? "Importing…" : "Import"}
        </button>
        {inApp() && (
          <button disabled={busy} onClick={() => void fromClipboard()}>
            From clipboard
          </button>
        )}
      </div>
      {message && <p className={`small ${message.bad ? "warn" : "good"}`}>{message.text}</p>}

      {list.length === 0 ? (
        <p className="muted small">Your library is empty.</p>
      ) : (
        <ul className="library-list">
          {list.map((b) => (
            <LibraryRow key={b.id} build={b} profile={profile} />
          ))}
        </ul>
      )}
    </section>
  );
}

function LibraryRow({ build: b, profile }: { build: LibraryBuild; profile: Profile }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(b.name);
  const [notes, setNotes] = useState(b.notes);
  const [confirm, setConfirm] = useState<"use" | "delete">();
  const [copied, setCopied] = useState(false);
  const inUse = profile.pobCode === b.code && !profile.pobFile;

  const change = (c: Partial<LibraryBuild>) => updateLibrary((list) => list.map((x) => (x.id === b.id ? { ...x, ...c } : x)));
  const use = () => {
    updateProfile((p) => {
      p.pobCode = b.code;
      p.pobFile = "";
    });
    setConfirm(undefined);
  };

  return (
    <li className={`library-item ${inUse ? "in-use" : ""}`}>
      {editing ? (
        <div className="library-edit">
          <input value={name} onChange={(e) => setName(e.target.value)} />
          <textarea value={notes} placeholder="Notes: gear to look for, levelling tips…" onChange={(e) => setNotes(e.target.value)} />
          <div className="row">
            <button
              onClick={() => {
                change({ name: name.trim() || b.name, notes });
                setEditing(false);
              }}
            >
              Save
            </button>
            <button onClick={() => setEditing(false)}>Cancel</button>
          </div>
        </div>
      ) : (
        <>
          <p>
            <strong>{b.name}</strong>
            {inUse && <span className="good small"> · in use by {profile.name}</span>}
            <span className="muted small">
              {" "}
              {describeBuild(b) !== b.name && <> · {describeBuild(b)}</>} · {b.source === "pasted code" ? "pasted code" : b.source.replace(/^https?:\/\//, "")} · added{" "}
              {new Date(b.addedAt).toLocaleDateString()}
            </span>
          </p>
          {b.notes && <p className="small library-notes">{b.notes}</p>}
        </>
      )}
      {!editing && (
        <div className="row">
          {confirm === "use" ? (
            <>
              <span className="small warn">This unlinks {profile.name}'s Path of Building file. Go ahead?</span>
              <button onClick={use}>Yes, use this build</button>
              <button onClick={() => setConfirm(undefined)}>Cancel</button>
            </>
          ) : confirm === "delete" ? (
            <>
              <span className="small warn">Remove "{b.name}" from the library?</span>
              <button onClick={() => updateLibrary((list) => list.filter((x) => x.id !== b.id))}>Remove</button>
              <button onClick={() => setConfirm(undefined)}>Cancel</button>
            </>
          ) : (
            <>
              <button disabled={inUse} onClick={() => (profile.pobFile ? setConfirm("use") : use())}>
                Use for {profile.name}
              </button>
              <button
                onClick={() => {
                  createProfile(b.name);
                  updateProfile((p) => (p.pobCode = b.code));
                }}
              >
                New profile with it
              </button>
              <button
                onClick={() =>
                  void navigator.clipboard.writeText(b.code).then(() => {
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1500);
                  })
                }
              >
                {copied ? "Copied" : "Copy code"}
              </button>
              {b.source !== "pasted code" && <button onClick={() => open(b.source.startsWith("http") ? b.source : `https://${b.source}`)}>Open link ↗</button>}
              <button className="link" onClick={() => setEditing(true)}>
                Rename / notes
              </button>
              <button className="link" onClick={() => setConfirm("delete")}>
                Remove
              </button>
            </>
          )}
        </div>
      )}
    </li>
  );
}

/**
 * When the main window gets focus, asks Rust whether the clipboard holds a shared build (Rust
 * only answers for build codes and pobb.in / pastebin links, so nothing else you copy is read
 * here) and offers to import it. Turn it off in Settings.
 */
export function ClipboardOffer({ onImported }: { onImported: () => void }) {
  const [offer, setOffer] = useState<string>();
  const [state, setState] = useState<{ busy?: boolean; error?: string; done?: string }>({});

  useEffect(() => {
    if (!inApp()) return;
    let alive = true;
    const check = () => {
      if (!loadPrefs().watchClipboard) return;
      invoke<string | null>("clipboard_build").then(
        (text) => {
          if (!alive || !text) return;
          const dismissed = sessionStorage.getItem("affix-ledger.clipboardDismissed");
          if (text === dismissed || inLibrary(loadLibrary(), text)) return;
          setOffer(text);
          setState({});
        },
        () => {},
      );
    };
    check();
    window.addEventListener("focus", check);
    return () => {
      alive = false;
      window.removeEventListener("focus", check);
    };
  }, []);

  if (!offer) return null;
  const short = offer.length > 60 ? `${offer.slice(0, 28)}…${offer.slice(-12)}` : offer;
  const dismiss = () => {
    sessionStorage.setItem("affix-ledger.clipboardDismissed", offer);
    setOffer(undefined);
  };
  return (
    <div className="update-banner clipboard-offer">
      {state.done ? (
        <>
          Saved <strong>{state.done}</strong> to your build library (Build tab).{" "}
          <button className="link" onClick={() => setOffer(undefined)}>
            Close
          </button>
        </>
      ) : (
        <>
          <strong>A build is on your clipboard</strong> <span className="muted small">({short})</span>
          <span className="update-buttons">
            <button
              disabled={state.busy}
              onClick={async () => {
                setState({ busy: true });
                try {
                  const b = await importBuild(offer);
                  setState({ done: b.name });
                  onImported();
                } catch (e) {
                  setState({ error: String(e) });
                }
              }}
            >
              {state.busy ? "Importing…" : "Import to library"}
            </button>
            <button onClick={dismiss}>Not now</button>
          </span>
          {state.error && <div className="small warn">{state.error}</div>}
        </>
      )}
    </div>
  );
}
