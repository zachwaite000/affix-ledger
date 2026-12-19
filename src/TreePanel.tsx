/**
 * The Tree tab: the whole passive tree, drawn by the app in its own style.
 *
 * It is drawn on a <canvas>: a blank picture the code paints with lines and circles, which is
 * far quicker than making ~5,000 page elements. Panning and zooming change a "view" (a scale
 * and an offset) and repaint. Clicks go to Path of Building's engine, which applies its own
 * rules and sends back the new allocation; the result is saved to the profile as a build code.
 */
import { invoke } from "@tauri-apps/api/core";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { changes, fmt, type PobLabel, type PobStats, type PobSummary } from "./core/pobDiff";
import {
  adjacency,
  arcAngles,
  availableNodes,
  isVisible,
  nodeRadius,
  placeAscendancies,
  searchTree,
  treeBounds,
  type TreeData,
  type TreeNode,
  type TreeSpec,
} from "./core/tree";
import { gearForPob } from "./core/pobDiff";
import { attributeLetter, ICON_COLOURS, ICONS, passiveIcon, type IconName } from "./core/icons";

/** Canvas shapes for the icons, made once. */
const PATHS = new Map<IconName, Path2D>();
function iconPath(name: IconName): Path2D {
  let p = PATHS.get(name);
  if (!p) {
    p = new Path2D(ICONS[name].d);
    PATHS.set(name, p);
  }
  return p;
}
const ATTRIBUTE_STAT = /to (Strength|Dexterity|Intelligence)$/;
import { updateProfile, type Profile } from "./store";

interface Preview {
  before: PobStats;
  after: PobStats;
  labels: PobLabel[];
  count: number;
  refund: boolean;
}

interface ActionResult {
  spec: TreeSpec;
  summary: PobSummary;
  code: string;
}

const COLOURS = {
  background: "#14120e",
  edge: "#3a352b",
  edgeAlloc: "#d9b36c",
  edgePath: "#8fc46a",
  nodeFill: "#26231c",
  nodeStroke: "#6b6455",
  alloc: "#d9b36c",
  weaponSet1: "#6fa8dc",
  weaponSet2: "#e06666",
  path: "#8fc46a",
  refund: "#ff7a5c",
  found: "#ffe066",
  available: "#8fc46a",
  text: "#e8e2d4",
};

const HEIGHT = 640;

export function TreePanel({ profile, summary, ready }: { profile: Profile; summary?: PobSummary; ready: boolean }) {
  const [tree, setTree] = useState<TreeData>();
  const [spec, setSpec] = useState<TreeSpec>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState("");
  const [spend, setSpend] = useState(0); // 0 = passive points, 1/2 = weapon set points
  const [hover, setHover] = useState<{ id: number; x: number; y: number }>();
  const [preview, setPreview] = useState<Preview>();
  const [chooser, setChooser] = useState<{ node: TreeNode; x: number; y: number }>();
  const [confirmClass, setConfirmClass] = useState<number>();
  const [unlocked, setUnlocked] = useState(false);
  const linked = !!profile.pobFile && !unlocked;

  // ---- Data from the engine ----------------------------------------------------------------
  useEffect(() => {
    if (!summary || tree) return;
    invoke<TreeData>("pob_tree").then((t) => setTree(placeAscendancies(t)), (e) => setError(String(e)));
  }, [summary, tree]);

  useEffect(() => {
    if (!summary) return;
    invoke<TreeSpec>("pob_spec").then(setSpec, (e) => setError(String(e)));
  }, [summary]);

  const byId = useMemo(() => new Map((tree?.nodes ?? []).map((n) => [n.id, n])), [tree]);
  const adj = useMemo(() => (tree ? adjacency(tree) : new Map<number, number[]>()), [tree]);
  const allocated = useMemo(() => new Set(spec?.alloc ?? []), [spec]);
  // Each passive's icon, worked out once from its stats.
  const icons = useMemo(() => {
    const m = new Map<number, IconName | { letter: string; colour: string }>();
    for (const n of tree?.nodes ?? []) {
      if (n.kind === "Socket") m.set(n.id, "socket");
      else if (n.options) continue; // attribute passive: letter of the chosen attribute, drawn live
      else {
        const icon = passiveIcon(n.stats);
        const attr = n.stats?.length === 1 && n.stats[0].match(ATTRIBUTE_STAT);
        if (icon) m.set(n.id, icon);
        else if (attr) m.set(n.id, attributeLetter(attr[1]));
      }
    }
    return m;
  }, [tree]);
  const cls = tree?.classes.find((c) => c.id === spec?.classId);
  const ascendancy = cls?.ascendancies.find((a) => a.id === spec?.ascendClassId)?.name;
  const found = useMemo(() => (tree ? searchTree(tree.nodes, query) : new Set<number>()), [tree, query]);

  // Only passives joined to ones you already have can be taken, as in the game.
  const available = useMemo(() => {
    if (!spec) return new Set<number>();
    return availableNodes(allocated, adj, (id) => {
      const n = byId.get(id);
      return !!n && isVisible(n, ascendancy) && n.kind !== "ClassStart" && n.kind !== "AscendClassStart";
    });
  }, [spec, allocated, adj, byId, ascendancy]);

  // The hovered passive, when it can be taken, for the green highlight.
  const hoverPath = useMemo(
    () => (hover && available.has(hover.id) ? new Set([hover.id]) : new Set<number>()),
    [hover, available],
  );

  // ---- The view: scale and offset, kept in a ref so panning doesn't re-render React ---------
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const view = useRef({ scale: 0.05, x: 0, y: 0, fitted: false });
  const [width, setWidth] = useState(900);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const observer = new ResizeObserver(() => setWidth(el.clientWidth));
    observer.observe(el);
    setWidth(el.clientWidth);
    return () => observer.disconnect();
  }, [tree]);

  const fit = useCallback(() => {
    if (!tree) return;
    const b = treeBounds(tree.nodes);
    const scale = Math.min(width / (b.maxX - b.minX), HEIGHT / (b.maxY - b.minY)) * 0.95;
    view.current = {
      scale,
      x: width / 2 - ((b.minX + b.maxX) / 2) * scale,
      y: HEIGHT / 2 - ((b.minY + b.maxY) / 2) * scale,
      fitted: true,
    };
  }, [tree, width]);

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || !tree) return;
    if (!view.current.fitted) fit();
    const dpr = window.devicePixelRatio || 1;
    canvas.width = width * dpr;
    canvas.height = HEIGHT * dpr;
    const ctx = canvas.getContext("2d")!;
    const { scale, x: ox, y: oy } = view.current;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = COLOURS.background;
    ctx.fillRect(0, 0, width, HEIGHT);
    // From here on, draw in tree units: x * scale + offset.
    ctx.setTransform(dpr * scale, 0, 0, dpr * scale, dpr * ox, dpr * oy);
    const px = 1 / scale; // one screen pixel, in tree units

    // Lines first, so the circles sit on top.
    ctx.lineCap = "round";
    for (const edge of tree.edges) {
      const a = byId.get(edge[0]);
      const b = byId.get(edge[1]);
      if (!a || !b || !isVisible(a, ascendancy) || !isVisible(b, ascendancy)) continue;
      const bothAlloc = allocated.has(a.id) && allocated.has(b.id);
      const onPath = (hoverPath.has(a.id) || allocated.has(a.id)) && (hoverPath.has(b.id) || allocated.has(b.id)) && !bothAlloc;
      ctx.strokeStyle = bothAlloc ? COLOURS.edgeAlloc : onPath ? COLOURS.edgePath : COLOURS.edge;
      ctx.lineWidth = Math.max(bothAlloc || onPath ? 3 * px : 1.5 * px, bothAlloc ? 10 : 6);
      ctx.beginPath();
      if (edge.length === 5) {
        const [, , cx, cy, r] = edge;
        const { start, end } = arcAngles(a, b, cx, cy);
        ctx.arc(cx, cy, r, start, end);
      } else {
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
      }
      ctx.stroke();
    }

    // Passives.
    const showNames = scale > 0.25;
    for (const n of tree.nodes) {
      if (!isVisible(n, ascendancy)) continue;
      const r = Math.max(nodeRadius(n), 1.8 * px);
      // Zoomed far out, small passives are just dots: an outline would swamp them.
      const outlined = nodeRadius(n) / px > 3.5;
      const isAlloc = allocated.has(n.id);
      const set = spec?.weaponSet[String(n.id)];
      ctx.beginPath();
      if (n.kind === "Socket") {
        ctx.moveTo(n.x, n.y - r);
        ctx.lineTo(n.x + r, n.y);
        ctx.lineTo(n.x, n.y + r);
        ctx.lineTo(n.x - r, n.y);
        ctx.closePath();
      } else {
        ctx.arc(n.x, n.y, r, 0, Math.PI * 2);
      }
      const icon = n.options
        ? attributeLetter(spec?.attributes[String(n.id)])
        : icons.get(n.id);
      const iconColour = typeof icon === "string" ? ICON_COLOURS[icon] : icon?.colour;
      ctx.fillStyle = isAlloc
        ? set === 1
          ? COLOURS.weaponSet1
          : set === 2
            ? COLOURS.weaponSet2
            : COLOURS.alloc
        : outlined
          ? COLOURS.nodeFill
          : (iconColour ?? COLOURS.nodeStroke);
      const canTake = available.has(n.id);
      // Passives you can't reach yet are dimmed, as in the game.
      ctx.globalAlpha = isAlloc || canTake ? 1 : outlined ? 0.45 : 0.35;
      ctx.fill();
      // A ring round each passive you can take next. Drawn last, on a path of its own, so the
      // passive's outline (which strokes the shape path above) can't paint over it.
      const ring = () => {
        if (!canTake) return;
        ctx.save();
        ctx.globalAlpha = 1;
        ctx.beginPath();
        ctx.arc(n.x, n.y, r + Math.max(3.5 * px, 6), 0, Math.PI * 2);
        ctx.lineWidth = Math.max(2 * px, 4);
        ctx.strokeStyle = COLOURS.available;
        ctx.stroke();
        ctx.restore();
      };
      if (!outlined && !hoverPath.has(n.id) && !found.has(n.id)) {
        ctx.globalAlpha = 1;
        ring();
        continue;
      }
      // The icon, once the passive is big enough on screen to read it.
      if (icon && r / px >= 7) {
        const ink = isAlloc ? "#1a160f" : (iconColour ?? COLOURS.text);
        if (typeof icon === "string") {
          const size = r * 1.25;
          ctx.save();
          ctx.translate(n.x - size / 2, n.y - size / 2);
          ctx.scale(size / 24, size / 24);
          ctx.fillStyle = ink;
          ctx.fill(iconPath(icon), ICONS[icon].evenOdd ? "evenodd" : "nonzero");
          ctx.restore();
        } else {
          ctx.fillStyle = isAlloc ? ink : icon.colour;
          ctx.font = `600 ${r * 1.1}px system-ui, sans-serif`;
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(icon.letter, n.x, n.y + r * 0.05);
          ctx.textBaseline = "alphabetic";
        }
      }
      ctx.lineWidth = Math.max(1.5 * px, n.kind === "Keystone" || n.kind === "Notable" ? 8 : 5);
      ctx.strokeStyle =
        hover?.id === n.id && isAlloc
          ? COLOURS.refund
          : hoverPath.has(n.id)
            ? COLOURS.path
            : n.kind === "ClassStart" && n.classStart?.includes(cls?.name ?? "")
              ? COLOURS.alloc
              : COLOURS.nodeStroke;
      ctx.stroke();
      ctx.globalAlpha = 1;
      ring();
      if (found.has(n.id)) {
        ctx.beginPath();
        ctx.arc(n.x, n.y, r + 6 * px, 0, Math.PI * 2);
        ctx.lineWidth = 2.5 * px;
        ctx.strokeStyle = COLOURS.found;
        ctx.stroke();
      }
      if (showNames && (n.kind === "Notable" || n.kind === "Keystone" || n.kind === "ClassStart")) {
        ctx.fillStyle = COLOURS.text;
        ctx.font = `${11 * px}px system-ui, sans-serif`;
        ctx.textAlign = "center";
        const label = n.kind === "ClassStart" ? (n.classStart ?? []).join(" / ") : n.name;
        ctx.fillText(label, n.x, n.y + r + 13 * px);
      }
    }
  }, [tree, byId, allocated, available, icons, spec, hoverPath, hover, found, ascendancy, cls, width, fit]);

  useEffect(draw, [draw]);

  // ---- Mouse: drag to pan, wheel to zoom, click to allocate ---------------------------------
  const drag = useRef<{ x: number; y: number; moved: boolean } | null>(null);

  const nodeAt = (sx: number, sy: number): TreeNode | undefined => {
    if (!tree) return undefined;
    const { scale, x, y } = view.current;
    const tx = (sx - x) / scale;
    const ty = (sy - y) / scale;
    let best: TreeNode | undefined;
    let bestD = Infinity;
    for (const n of tree.nodes) {
      if (!isVisible(n, ascendancy) || n.kind === "ClassStart" || n.kind === "AscendClassStart") continue;
      const d = Math.hypot(n.x - tx, n.y - ty);
      const reach = Math.max(nodeRadius(n), 7 / scale);
      if (d < reach && d < bestD) {
        best = n;
        bestD = d;
      }
    }
    return best;
  };

  const local = (e: React.MouseEvent | React.WheelEvent) => {
    const rect = canvasRef.current!.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  const onWheel = (e: React.WheelEvent) => {
    const { x, y } = local(e);
    const v = view.current;
    const factor = Math.exp(-e.deltaY * 0.0015);
    const scale = Math.min(Math.max(v.scale * factor, 0.02), 1.5);
    // Zoom around the mouse: keep the tree point under it in place.
    v.x = x - ((x - v.x) * scale) / v.scale;
    v.y = y - ((y - v.y) * scale) / v.scale;
    v.scale = scale;
    draw();
  };

  // The browser scrolls the page on wheel unless told not to; React's onWheel can't do that.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const stop = (e: WheelEvent) => e.preventDefault();
    canvas.addEventListener("wheel", stop, { passive: false });
    return () => canvas.removeEventListener("wheel", stop);
  }, [tree]);

  const onMouseMove = (e: React.MouseEvent) => {
    const p = local(e);
    if (drag.current) {
      const dx = p.x - drag.current.x;
      const dy = p.y - drag.current.y;
      if (Math.abs(dx) + Math.abs(dy) > 3) drag.current.moved = true;
      if (drag.current.moved) {
        view.current.x += dx;
        view.current.y += dy;
        drag.current.x = p.x;
        drag.current.y = p.y;
        setHover(undefined);
        draw();
        return;
      }
    }
    const n = nodeAt(p.x, p.y);
    if (n?.id !== hover?.id) setHover(n ? { id: n.id, x: p.x, y: p.y } : undefined);
    else if (n) setHover({ id: n.id, x: p.x, y: p.y });
  };

  // ---- Changing the tree --------------------------------------------------------------------
  const act = async (action: string, id?: number, attribute?: number) => {
    if (linked || busy) return;
    setBusy(true);
    setError(undefined);
    try {
      const r = await invoke<ActionResult>("pob_tree_action", { action, id, attribute, weaponSet: spend });
      setSpec(r.spec);
      setPreview(undefined);
      // Save the edited build to the profile (this also ends any link to a PoB file: your PoB
      // file itself is never changed).
      updateProfile((p) => {
        p.pobCode = r.code;
        p.pobFile = "";
      });
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  };

  const onMouseUp = (e: React.MouseEvent) => {
    const wasDrag = drag.current?.moved;
    drag.current = null;
    if (wasDrag) return;
    const p = local(e);
    const n = nodeAt(p.x, p.y);
    setChooser(undefined);
    if (!n) return;
    if (allocated.has(n.id)) void act("dealloc", n.id);
    else if (!available.has(n.id)) return; // not joined to your tree yet
    else if (n.options?.length) setChooser({ node: n, x: p.x, y: p.y });
    else void act("alloc", n.id);
  };

  // The hover box asks the engine what this passive (and its path) would change.
  useEffect(() => {
    setPreview(undefined);
    if (!hover || linked || !(allocated.has(hover.id) || available.has(hover.id))) return;
    let current = true;
    const timer = setTimeout(() => {
      invoke<Preview>("pob_preview", { id: hover.id }).then((p) => current && setPreview(p), () => {});
    }, 120);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [hover?.id, spec, linked, allocated, available]);

  // ---- Starting a build from nothing ------------------------------------------------------
  const startNew = async (classId: number) => {
    setBusy(true);
    setError(undefined);
    try {
      const gear = gearForPob(profile.pobUseCaptured ? profile.equipped : {});
      await invoke("pob_load", { code: "", file: null, gear });
      const r = await invoke<ActionResult>("pob_tree_action", { action: "class", id: classId, weaponSet: 0 });
      setSpec(r.spec);
      updateProfile((p) => {
        p.pobCode = r.code;
        p.pobFile = "";
      });
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  };

  if (!("__TAURI_INTERNALS__" in window)) return <p className="muted">The passive tree needs the desktop app.</p>;
  if (!ready) return <p className="muted">Waiting for Path of Building to finish downloading…</p>;

  if (!summary) {
    return (
      <section className="tree-panel">
        <h2>Passive tree</h2>
        <p>
          No build yet for {profile.name}. Link one from Path of Building on the Build tab, or start a new one here by
          picking a class:
        </p>
        <div className="row">
          {START_CLASSES.map(([id, name]) => (
            <button key={id} disabled={busy} onClick={() => void startNew(id)}>
              {name}
            </button>
          ))}
        </div>
        {error && <p className="warn">{error}</p>}
      </section>
    );
  }

  const hovered = hover && byId.get(hover.id);
  const previewRows = preview ? changes(preview.before, preview.after, preview.labels).slice(0, 9) : [];

  return (
    <section className="tree-panel">
      <div className="row tree-bar">
        <label>
          Class{" "}
          <select
            value={spec?.classId ?? ""}
            disabled={linked || busy}
            onChange={(e) => {
              const id = Number(e.target.value);
              if ((spec?.points.used ?? 0) > 0) setConfirmClass(id);
              else void act("class", id);
            }}
          >
            {tree?.classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Ascendancy{" "}
          <select
            value={spec?.ascendClassId ?? 0}
            disabled={linked || busy}
            onChange={(e) => void act("ascendancy", Number(e.target.value))}
          >
            <option value={0}>None</option>
            {cls?.ascendancies.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Spend{" "}
          <select value={spend} onChange={(e) => setSpend(Number(e.target.value))}>
            <option value={0}>Passive points</option>
            <option value={1}>Weapon set 1 points</option>
            <option value={2}>Weapon set 2 points</option>
          </select>
        </label>
        <input
          className="tree-search"
          placeholder="Search passives (e.g. life regen)"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {query && <span className="muted small">{found.size} found</span>}
      </div>

      {spec && (
        <p className="small tree-points">
          Passives {spec.points.used} / {spec.points.max}
          {" · "}Ascendancy {spec.points.ascendancy} / {spec.points.ascendancyMax}
          {(spec.points.weaponSet1 > 0 || spec.points.weaponSet2 > 0) &&
            ` · Weapon sets ${spec.points.weaponSet1} / ${spec.points.weaponSet2}`}
          {summary.level ? ` · Level ${summary.level}` : ""}
          <span className="muted">
            {"  "}Click a passive with a green ring to take it (only ones joined to your tree can be taken, as in the game), click a taken one to refund it. Drag to move, wheel
            to zoom.
          </span>
          <button className="link" onClick={() => (fit(), draw())}>
            Fit
          </button>
        </p>
      )}

      {linked && (
        <p className="warn small">
          This build is linked to a Path of Building file, so plan it there and press Save. To plan here instead,{" "}
          <button className="link" onClick={() => setUnlocked(true)}>
            edit here
          </button>
          : your first change will be kept in this app and the link ended (your PoB file is not changed).
        </p>
      )}
      {confirmClass !== undefined && (
        <p className="warn small">
          Changing class resets passives that don't connect to the new class's start.{" "}
          <button
            onClick={() => {
              void act("class", confirmClass);
              setConfirmClass(undefined);
            }}
          >
            Change class
          </button>{" "}
          <button onClick={() => setConfirmClass(undefined)}>Cancel</button>
        </p>
      )}
      {error && <p className="warn">{error}</p>}

      <div className="tree-wrap" ref={wrapRef}>
        {!tree && <p className="muted">Loading the tree…</p>}
        <canvas
          ref={canvasRef}
          style={{ width, height: HEIGHT, cursor: hover ? "pointer" : drag.current ? "grabbing" : "grab" }}
          onWheel={onWheel}
          onMouseDown={(e) => {
            const p = local(e);
            drag.current = { ...p, moved: false };
          }}
          onMouseMove={onMouseMove}
          onMouseUp={onMouseUp}
          onMouseLeave={() => {
            drag.current = null;
            setHover(undefined);
          }}
        />
        {hovered && hover && !chooser && (
          <div
            className="tree-tip"
            style={{ left: Math.min(hover.x + 16, width - 300), top: Math.min(hover.y + 16, HEIGHT - 40) }}
          >
            <p className="tip-name">
              {spec?.attributes[String(hovered.id)] ?? hovered.name}
              <span className="muted small"> {hovered.kind !== "Normal" ? hovered.kind : ""}</span>
            </p>
            {(hovered.stats ?? []).map((s) => (
              <p key={s} className="tip-stat">
                {s}
              </p>
            ))}
            {spec && !linked && !allocated.has(hovered.id) && !available.has(hovered.id) && hovered.kind !== "ClassStart" && (
              <p className="muted small tip-head">Not reachable yet: take a passive next to your tree first.</p>
            )}
            {preview && (
              <>
                <p className="muted small tip-head">
                  {preview.refund
                    ? `Refunding this${preview.count > 1 ? ` and ${preview.count - 1} passives that depend on it` : ""}:`
                    : `Taking this${preview.count > 1 ? ` (${preview.count} points with the path)` : ""}:`}
                </p>
                {previewRows.length === 0 && <p className="muted small">No change to the main numbers.</p>}
                {previewRows.map((c) => (
                  <p key={c.key} className="small">
                    <span className={c.delta > 0 ? "up" : "down"}>
                      {c.delta > 0 ? "+" : ""}
                      {fmt(c.key, c.delta)}
                    </span>{" "}
                    {c.label}
                  </p>
                ))}
              </>
            )}
          </div>
        )}
        {chooser && (
          <div className="tree-tip chooser" style={{ left: Math.min(chooser.x + 12, width - 200), top: chooser.y + 12 }}>
            <p className="tip-name">Choose an attribute</p>
            {chooser.node.options!.map((o, i) => (
              <button
                key={o}
                onClick={() => {
                  setChooser(undefined);
                  void act("alloc", chooser.node.id, i + 1);
                }}
              >
                {o}
              </button>
            ))}
            <button className="link" onClick={() => setChooser(undefined)}>
              cancel
            </button>
          </div>
        )}
      </div>
      <p className="muted small">
        Layout and rules from Path of Building (MIT). Drawn by this app in its own style. Change gems, items and
        configuration in Path of Building, or paste the build code below into it.
      </p>
      <CopyCode code={profile.pobCode} />
    </section>
  );
}

/** The classes, for starting a new build before the tree data has been loaded. */
const START_CLASSES: [number, string][] = [
  [6, "Warrior"],
  [3, "Duelist"],
  [2, "Ranger"],
  [8, "Huntress"],
  [4, "Shadow"],
  [10, "Monk"],
  [9, "Mercenary"],
  [1, "Witch"],
  [7, "Sorceress"],
  [11, "Druid"],
];

function CopyCode({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  if (!code) return null;
  return (
    <p className="row small">
      <button
        onClick={() => {
          void navigator.clipboard.writeText(code).then(() => {
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
          });
        }}
      >
        Copy build code for Path of Building
      </button>
      {copied && <span className="saved">Copied. In PoB: Import/Export Build, paste, Import.</span>}
    </p>
  );
}
