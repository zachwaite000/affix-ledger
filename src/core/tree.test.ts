import { describe, expect, it } from "vitest";
import { adjacency, availableNodes, arcAngles, placeAscendancies, guessPath, isVisible, searchTree, treeBounds, type TreeData, type TreeNode } from "./tree";

const node = (id: number, x: number, y: number, extra: Partial<TreeNode> = {}): TreeNode => ({
  id,
  x,
  y,
  name: `Node ${id}`,
  kind: "Normal",
  ...extra,
});

// A small tree: 1 - 2 - 3 - 4, with 2 - 5 as a side branch and an ascendancy passive 9.
const data: TreeData = {
  nodes: [
    node(1, 0, 0, { kind: "ClassStart" }),
    node(2, 100, 0),
    node(3, 200, 0, { kind: "Notable", name: "Heart of Oak", stats: ["+30 to maximum Life"] }),
    node(4, 300, 0),
    node(5, 100, 100, { stats: ["10% increased maximum Life"] }),
    node(9, 5000, 5000, { asc: "Titan" }),
  ],
  edges: [
    [1, 2],
    [2, 3],
    [3, 4],
    [2, 5],
  ],
  classes: [],
};

describe("passive tree helpers", () => {
  it("guesses the shortest path from allocated passives", () => {
    const adj = adjacency(data);
    expect(guessPath(4, new Set([1]), adj)).toEqual([2, 3, 4]);
    expect(guessPath(4, new Set([1, 2, 3]), adj)).toEqual([4]);
    expect(guessPath(2, new Set([2]), adj)).toEqual([]);
    expect(guessPath(4, new Set([1]), adj, (id) => id === 3)).toEqual([]);
  });

  it("searches names and stats", () => {
    expect([...searchTree(data.nodes, "life")].sort()).toEqual([3, 5]);
    expect([...searchTree(data.nodes, "heart oak")]).toEqual([3]);
    expect(searchTree(data.nodes, "  ").size).toBe(0);
  });

  it("only shows the chosen ascendancy", () => {
    expect(isVisible(data.nodes[5], "Titan")).toBe(true);
    expect(isVisible(data.nodes[5], "Warbringer")).toBe(false);
    expect(isVisible(data.nodes[5], undefined)).toBe(false);
    expect(isVisible(data.nodes[1], undefined)).toBe(true);
  });

  it("draws arcs the short way round", () => {
    // Quarter circle from (100, 0) to (0, 100) around the origin.
    const { start, end } = arcAngles(node(1, 100, 0), node(2, 0, 100), 0, 0);
    expect(end - start).toBeCloseTo(Math.PI / 2);
    // Reversed order gives the same short arc.
    const r = arcAngles(node(2, 0, 100), node(1, 100, 0), 0, 0);
    expect(r.end - r.start).toBeCloseTo(Math.PI / 2);
    // Across the -180/180 seam.
    const seam = arcAngles(node(1, -100, 1), node(2, -100, -1), 0, 0);
    expect(seam.end - seam.start).toBeLessThan(0.1);
  });

  it("frames the main tree without ascendancies", () => {
    expect(treeBounds(data.nodes)).toEqual({ minX: 0, minY: 0, maxX: 300, maxY: 100 });
  });

  it("moves an ascendancy to the centre of the tree", () => {
    const placed = placeAscendancies({
      nodes: [node(1, 0, 0), node(7, 5000, 5000, { asc: "Titan" }), node(8, 5200, 5000, { asc: "Titan" })],
      edges: [[7, 8, 5100, 5100, 141]],
      classes: [],
    });
    expect(placed.nodes.map((n) => [n.x, n.y])).toEqual([[0, 0], [-100, 0], [100, 0]]);
    expect(placed.edges[0]).toEqual([7, 8, 0, 100, 141]);
  });
});

describe("availableNodes", () => {
  it("offers only passives joined to ones already taken", () => {
    // 1 - 2 - 3 - 4, and 5 hangs off 1 but belongs to another ascendancy.
    const adj = adjacency({ nodes: [], edges: [[1, 2], [2, 3], [3, 4], [1, 5]], classes: [] } as never);
    const got = availableNodes(new Set([1, 2]), adj, (id) => id !== 5);
    expect([...got]).toEqual([3]);
  });

  it("can start from a class start even though its links aren't drawn", () => {
    const adj = adjacency({ nodes: [], edges: [[2, 3]], links: [[1, 2], [2, 3], [3, 2]], classes: [] } as never);
    expect([...availableNodes(new Set([1]), adj, () => true)]).toEqual([2]);
    expect(adj.get(2)).toEqual([1, 3]);
  });
});
