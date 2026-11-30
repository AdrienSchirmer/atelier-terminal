// Pure split-layout tree helpers and drop geometry (no DOM or app state).

export type SplitDirection = 'row' | 'column';
export type SplitEdge = 'left' | 'right' | 'top' | 'bottom';
export type SplitNode =
  | { type: 'pane'; paneKey: string }
  | { type: 'split'; direction: SplitDirection; ratio: number; first: SplitNode; second: SplitNode };
export type SplitBranchNode = Extract<SplitNode, { type: 'split' }>;

export function splitLayoutAt(node: SplitNode | null, targetKey: string, newKey: string, edge: SplitEdge): SplitNode {
  if (!node) return { type: 'pane', paneKey: newKey };
  if (node.type === 'pane') {
    if (node.paneKey !== targetKey) return node;
    const direction: SplitDirection = edge === 'left' || edge === 'right' ? 'row' : 'column';
    const before = edge === 'left' || edge === 'top';
    const leaf: SplitNode = { type: 'pane', paneKey: newKey };
    return { type: 'split', direction, ratio: 0.5, first: before ? leaf : node, second: before ? node : leaf };
  }
  node.first = splitLayoutAt(node.first, targetKey, newKey, edge);
  node.second = splitLayoutAt(node.second, targetKey, newKey, edge);
  return node;
}
// Root-level placement: the moved pane spans the whole edge of the split.
export function wrapLayout(node: SplitNode | null, newKey: string, edge: SplitEdge): SplitNode {
  const leaf: SplitNode = { type: 'pane', paneKey: newKey };
  if (!node) return leaf;
  const before = edge === 'left' || edge === 'top';
  const direction: SplitDirection = edge === 'left' || edge === 'right' ? 'row' : 'column';
  return { type: 'split', direction, ratio: 0.5, first: before ? leaf : node, second: before ? node : leaf };
}
export function sameLayoutShape(a: SplitNode | null, b: SplitNode | null): boolean {
  if (!a || !b) return a === b;
  if (a.type === 'pane') return b.type === 'pane' && a.paneKey === b.paneKey;
  if (b.type === 'pane') return false;
  return a.direction === b.direction && sameLayoutShape(a.first, b.first) && sameLayoutShape(a.second, b.second);
}
export type LayoutRect = { left: number; top: number; width: number; height: number };
export function layoutLeafRect(node: SplitNode, key: string, rect: LayoutRect): LayoutRect | null {
  if (node.type === 'pane') return node.paneKey === key ? rect : null;
  const row = node.direction === 'row';
  const size = (row ? rect.width : rect.height) * node.ratio;
  const first = row ? { ...rect, width: size } : { ...rect, height: size };
  const second = row
    ? { ...rect, left: rect.left + size, width: rect.width - size }
    : { ...rect, top: rect.top + size, height: rect.height - size };
  return layoutLeafRect(node.first, key, first) ?? layoutLeafRect(node.second, key, second);
}
export function removeFromLayout(node: SplitNode | null, paneKey: string): SplitNode | null {
  if (!node) return null;
  if (node.type === 'pane') return node.paneKey === paneKey ? null : node;
  const first = removeFromLayout(node.first, paneKey);
  const second = removeFromLayout(node.second, paneKey);
  if (!first) return second;
  if (!second) return first;
  node.first = first;
  node.second = second;
  return node;
}
export function layoutPaneOrder(node: SplitNode | null): string[] {
  if (!node) return [];
  if (node.type === 'pane') return [node.paneKey];
  return [...layoutPaneOrder(node.first), ...layoutPaneOrder(node.second)];
}
export function findParentSplit(node: SplitNode | null, paneKey: string): SplitBranchNode | null {
  if (!node || node.type === 'pane') return null;
  if ((node.first.type === 'pane' && node.first.paneKey === paneKey) || (node.second.type === 'pane' && node.second.paneKey === paneKey)) {
    return node;
  }
  return findParentSplit(node.first, paneKey) ?? findParentSplit(node.second, paneKey);
}

export function splitDropEdge(rect: LayoutRect, x: number, y: number): SplitEdge {
  const nx = (x - (rect.left + rect.width / 2)) / (rect.width / 2 || 1);
  const ny = (y - (rect.top + rect.height / 2)) / (rect.height / 2 || 1);
  if (Math.abs(nx) >= Math.abs(ny)) return nx < 0 ? 'left' : 'right';
  return ny < 0 ? 'top' : 'bottom';
}
// Pointer within this band of a split's outer edge places the pane along that whole edge.
export function outerDropEdge(rect: LayoutRect, x: number, y: number): SplitEdge | null {
  const bandX = Math.min(36, rect.width * 0.12), bandY = Math.min(36, rect.height * 0.12);
  const distances: [SplitEdge, number, number][] = [
    ['left', x - rect.left, bandX], ['right', rect.left + rect.width - x, bandX],
    ['top', y - rect.top, bandY], ['bottom', rect.top + rect.height - y, bandY],
  ];
  const hits = distances.filter(([, distance, band]) => distance >= 0 && distance <= band);
  if (!hits.length) return null;
  return hits.sort((a, b) => a[1] / a[2] - b[1] / b[2])[0][0];
}

export const FULL_RECT: LayoutRect = { left: 0, top: 0, width: 100, height: 100 };
