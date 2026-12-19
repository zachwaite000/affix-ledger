/**
 * The passive tree as the app draws it. The layout comes from Path of Building's tree data
 * (positions, names, stats and connections); allocating and refunding always goes back through
 * PoB's own rules in the engine. The helpers here are only for drawing: which passives to show,
 * how to draw a curved line, and a quick path guess for highlighting while you hover.
 */

export interface TreeNode {
  id: number;
  x: number;
  y: number;
  name: string;
  /** PoB's node type: Normal, Notable, Keystone, Socket, ClassStart, AscendClassStart, Mastery… */
  kind: string;
  stats?: string[];
  /** Set for ascendancy passives: which ascendancy. */
  asc?: string;
  /** For attribute passives: the choices (Strength, Dexterity, Intelligence). */
  options?: string[];
  /** For class start points: the classes that start here. */
  classStart?: string[];
}

/** [from, to] for a straight line; [from, to, cx, cy, r] for an arc around (cx, cy). */
export type TreeEdge = [number, number] | [number, number, number, number, number];

export interface TreeClass {
  id: number;
  name: string;
  start: number;
  ascendancies: { id: number; name: string }[];
}

export interface TreeData {
  nodes: TreeNode[];
  edges: TreeEdge[];
  /** Every pair of joined passives, from PoB, including the links out of class starts that
   *  aren't drawn. Older engine versions didn't send it; then the drawn lines are used. */
  links?: Array<[number, number]>;
  classes: TreeClass[];
}

export interface TreeSpec {
  classId: number;
  ascendClassId: number;
  alloc: number[];
  /** Passive id -> weapon set (1 or 2) for weapon-set points. */
  weaponSet: Record<string, number>;
  /** Attribute passive id -> the attribute chosen. */
  attributes: Record<string, string>;
  points: {
    used: number;
    max: number;
    ascendancy: number;
    ascendancyMax: number;
    weaponSet1: number;
    weaponSet2: number;
  };
}

/** Ascendancy passives are only shown for the ascendancy you picked, as in game. */
export function isVisible(node: TreeNode, ascendancy: string | undefined): boolean {
  return !node.asc || node.asc === ascendancy;
}

/** Radius in tree units: keystones biggest, then class starts, notables, sockets, small passives. */
export function nodeRadius(node: TreeNode): number {
  switch (node.kind) {
    case "Keystone":
      return 40;
    case "ClassStart":
      return 60;
    case "AscendClassStart":
      return 28;
    case "Notable":
      return 30;
    case "Socket":
      return 26;
    default:
      return node.options ? 20 : 18;
  }
}

/**
 * The arc for a curved connection: both passives sit on a circle of radius r around (cx, cy).
 * Returns the start and end angles going the short way round, for canvas `arc()`.
 */
export function arcAngles(a: TreeNode, b: TreeNode, cx: number, cy: number): { start: number; end: number } {
  let start = Math.atan2(a.y - cy, a.x - cx);
  let end = Math.atan2(b.y - cy, b.x - cx);
  let sweep = end - start;
  while (sweep <= -Math.PI) sweep += 2 * Math.PI;
  while (sweep > Math.PI) sweep -= 2 * Math.PI;
  if (sweep < 0) {
    [start, end] = [end, start];
    sweep = -sweep;
  }
  return { start, end: start + sweep };
}

/** Passives whose name or stats contain all the words searched for. */
export function searchTree(nodes: TreeNode[], query: string): Set<number> {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const found = new Set<number>();
  if (!words.length) return found;
  for (const n of nodes) {
    const text = `${n.name} ${(n.stats ?? []).join(" ")}`.toLowerCase();
    if (words.every((w) => text.includes(w))) found.add(n.id);
  }
  return found;
}

export function adjacency(data: TreeData): Map<number, number[]> {
  const adj = new Map<number, number[]>();
  const add = (a: number, b: number) => {
    const list = adj.get(a);
    if (list) list.push(b);
    else adj.set(a, [b]);
  };
  const pairs = data.links?.length ? data.links : data.edges;
  const seen = new Set<string>();
  for (const [a, b] of pairs) {
    const key = a < b ? `${a}:${b}` : `${b}:${a}`;
    if (seen.has(key)) continue;
    seen.add(key);
    add(a, b);
    add(b, a);
  }
  return adj;
}

/**
 * The passives you can take right now, as in the game: not yet taken, and joined by a line to
 * one you already have (your class start counts). `canTake` filters out the ones that don't
 * apply, such as another ascendancy's passives or other classes' starts.
 */
export function availableNodes(allocated: Set<number>, adj: Map<number, number[]>, canTake: (id: number) => boolean): Set<number> {
  const out = new Set<number>();
  for (const id of allocated)
    for (const next of adj.get(id) ?? []) if (!allocated.has(next) && canTake(next)) out.add(next);
  return out;
}

/**
 * The shortest way from what you have allocated to `target`, for highlighting while you hover
 * (PoB works out the real path when you click). Returns the passives you would add, target
 * included, nearest-to-your-tree first (the order you would take them), or an empty list when
 * it can't be reached.
 */
export function guessPath(target: number, allocated: Set<number>, adj: Map<number, number[]>, blocked?: (id: number) => boolean): number[] {
  if (allocated.has(target)) return [];
  const previous = new Map<number, number>([[target, target]]);
  const queue = [target];
  for (let i = 0; i < queue.length; i++) {
    const id = queue[i];
    for (const next of adj.get(id) ?? []) {
      if (previous.has(next) || blocked?.(next)) continue;
      previous.set(next, id);
      if (allocated.has(next)) {
        const path: number[] = [];
        for (let step = id; ; step = previous.get(step)!) {
          path.push(step);
          if (step === target) break;
        }
        return path;
      }
      queue.push(next);
    }
  }
  return [];
}

/** The box around the main tree (ascendancies left out), for the first view. */
export function treeBounds(nodes: TreeNode[]) {
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  for (const n of nodes) {
    if (n.asc) continue;
    minX = Math.min(minX, n.x);
    minY = Math.min(minY, n.y);
    maxX = Math.max(maxX, n.x);
    maxY = Math.max(maxY, n.y);
  }
  return { minX, minY, maxX, maxY };
}

/**
 * The tree data keeps each ascendancy's passives far outside the main tree. In game the chosen
 * ascendancy sits in the open circle at the tree's centre, so we move each ascendancy there:
 * its middle goes to (0, 0), the centre of the main tree.
 */
export function placeAscendancies(data: TreeData): TreeData {
  const boxes = new Map<string, { minX: number; minY: number; maxX: number; maxY: number }>();
  for (const n of data.nodes) {
    if (!n.asc) continue;
    const b = boxes.get(n.asc) ?? { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
    b.minX = Math.min(b.minX, n.x);
    b.minY = Math.min(b.minY, n.y);
    b.maxX = Math.max(b.maxX, n.x);
    b.maxY = Math.max(b.maxY, n.y);
    boxes.set(n.asc, b);
  }
  const shift = new Map<string, { dx: number; dy: number }>();
  for (const [asc, b] of boxes) shift.set(asc, { dx: -(b.minX + b.maxX) / 2, dy: -(b.minY + b.maxY) / 2 });
  const ascOf = new Map<number, string>();
  const nodes = data.nodes.map((n) => {
    if (!n.asc) return n;
    ascOf.set(n.id, n.asc);
    const { dx, dy } = shift.get(n.asc)!;
    return { ...n, x: n.x + dx, y: n.y + dy };
  });
  const edges = data.edges.map((e): TreeEdge => {
    const asc = ascOf.get(e[0]);
    if (!asc || e.length !== 5) return e;
    const { dx, dy } = shift.get(asc)!;
    return [e[0], e[1], e[2] + dx, e[3] + dy, e[4]];
  });
  return { ...data, nodes, edges };
}
