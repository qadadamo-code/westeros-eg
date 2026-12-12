/**
 * شجرة الفروع والمخازن (Saqr 2026-12-12): every node has one parent, up to 5 levels. Groups of branches
 * (جمهورية مصر ← القاهرة) and the parent of each branch / warehouse are kept in the settings lists, so no table changes.
 */
export const MAX_DEPTH = 5;

export interface TreeNode { id: string; parentId: string | null }
export interface TreeRow<T> { item: T; depth: number; path: string[] }

/** the parent of a node, ignoring a parent that is missing (deleted) */
const parentMap = (nodes: TreeNode[]) => {
  const ids = new Set(nodes.map((n) => n.id));
  return new Map(nodes.map((n) => [n.id, n.parentId && ids.has(n.parentId) && n.parentId !== n.id ? n.parentId : null]));
};

/** the nodes in tree order (each parent then its children), with depth from 1. A cycle is broken where it closes. */
export function flatten<T>(items: T[], node: (t: T) => TreeNode): TreeRow<T>[] {
  const nodes = items.map(node);
  const parent = parentMap(nodes);
  const byId = new Map(items.map((t, i) => [nodes[i].id, t]));
  const kids = new Map<string | null, string[]>();
  for (const n of nodes) {
    const p = parent.get(n.id) ?? null;
    kids.set(p, [...(kids.get(p) ?? []), n.id]);
  }
  const out: TreeRow<T>[] = [];
  const seen = new Set<string>();
  const walk = (id: string, depth: number, path: string[]) => {
    if (seen.has(id)) return;
    seen.add(id);
    out.push({ item: byId.get(id)!, depth, path });
    for (const k of kids.get(id) ?? []) walk(k, depth + 1, [...path, id]);
  };
  for (const id of kids.get(null) ?? []) walk(id, 1, []);
  // nodes only reachable through a cycle: shown as roots
  for (const n of nodes) if (!seen.has(n.id)) walk(n.id, 1, []);
  return out;
}

/** the node and everything under it */
export function subtree(nodes: TreeNode[], id: string): Set<string> {
  const parent = parentMap(nodes);
  const out = new Set([id]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const n of nodes) if (!out.has(n.id) && out.has(parent.get(n.id) ?? "")) { out.add(n.id); grew = true; }
  }
  return out;
}

/** 1 for a root */
export function depthOf(nodes: TreeNode[], id: string): number {
  const parent = parentMap(nodes);
  let d = 1;
  const seen = new Set([id]);
  for (let p = parent.get(id); p && !seen.has(p); p = parent.get(p)) { seen.add(p); d++; }
  return d;
}

/** levels from the node down to its deepest child (1 = no children) */
export function heightOf(nodes: TreeNode[], id: string): number {
  const sub = subtree(nodes, id);
  const base = depthOf(nodes, id);
  return Math.max(...[...sub].map((x) => depthOf(nodes, x) - base + 1));
}

/** where a node may move: not under itself, and the whole branch still within MAX_DEPTH levels */
export function canMoveUnder(nodes: TreeNode[], id: string | null, parentId: string | null, height = 1): boolean {
  if (!parentId) return true;
  if (id && subtree(nodes, id).has(parentId)) return false;
  const h = id && nodes.some((n) => n.id === id) ? heightOf(nodes, id) : height;
  return depthOf(nodes, parentId) + h <= MAX_DEPTH;
}

/** "جمهورية مصر › القاهرة" */
export const pathText = (path: string[], name: (id: string) => string) => path.map(name).join(" › ");
