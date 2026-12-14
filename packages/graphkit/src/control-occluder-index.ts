export interface WorkflowOccluderRect { id: string; x: number; y: number; width: number; height: number }
type Bounds = { left: number; top: number; right: number; bottom: number };
type Branch = { bounds: Bounds; item?: WorkflowOccluderRect; left?: Branch; right?: Branch };

/** A snapshot spatial index for finding possible control occluders, not a shape hit test. */
export function createWorkflowControlOccluderIndex(rectangles: readonly WorkflowOccluderRect[]) {
  const ids = new Set<string>();
  const items = rectangles.map(item => {
    if (!item.id || ids.has(item.id) || ![item.x, item.y, item.width, item.height, item.x + item.width, item.y + item.height].every(Number.isFinite) || item.width < 0 || item.height < 0) throw new TypeError('Invalid occluder rectangle.');
    ids.add(item.id); return { ...item };
  });
  const boundsOf = (item: WorkflowOccluderRect): Bounds => ({ left: item.x, top: item.y, right: item.x + item.width, bottom: item.y + item.height });
  const combine = (a: Bounds, b: Bounds): Bounds => ({ left: Math.min(a.left,b.left), top: Math.min(a.top,b.top), right: Math.max(a.right,b.right), bottom: Math.max(a.bottom,b.bottom) });
  const centerX = (item: WorkflowOccluderRect) => item.x + item.width / 2;
  const centerY = (item: WorkflowOccluderRect) => item.y + item.height / 2;
  // Sort each axis once. Each recursive partition retains those orders while
  // rebuilding stable tie groups from the order inherited from its parent.
  // With O(n log n) sort and expected O(1) Map/Set operations, construction is
  // expected O(n log n); ECMAScript does not promise those bounds. Live tree and
  // working storage are O(n), with O(n log n) temporary allocation across all
  // levels; overlapping queries can still visit every item.
  const sortedX = [...items].sort((a, b) => centerX(a) - centerX(b));
  const sortedY = [...items].sort((a, b) => centerY(a) - centerY(b));
  const build = (entries: WorkflowOccluderRect[], xOrder: WorkflowOccluderRect[], yOrder: WorkflowOccluderRect[]): Branch | undefined => {
    if (!entries.length) return undefined;
    if (entries.length === 1) return { bounds: boundsOf(entries[0]!), item: entries[0]! };
    const bounds = entries.map(boundsOf).reduce(combine);
    const horizontal = bounds.right - bounds.left >= bounds.bottom - bounds.top;
    const center = horizontal ? centerX : centerY;
    const groups = new Map<number, WorkflowOccluderRect[]>();
    for (const item of entries) {
      const key = center(item); const group = groups.get(key);
      if (group) group.push(item); else groups.set(key, [item]);
    }
    const ordered: WorkflowOccluderRect[] = [];
    for (const item of horizontal ? xOrder : yOrder) {
      const key = center(item); const group = groups.get(key);
      if (!group) continue;
      for (const member of group) ordered.push(member);
      groups.delete(key);
    }
    const mid = Math.floor(ordered.length / 2);
    const left = ordered.slice(0, mid), right = ordered.slice(mid);
    const leftItems = new Set(left);
    const leftX: WorkflowOccluderRect[] = [], rightX: WorkflowOccluderRect[] = [];
    const leftY: WorkflowOccluderRect[] = [], rightY: WorkflowOccluderRect[] = [];
    for (const item of xOrder) (leftItems.has(item) ? leftX : rightX).push(item);
    for (const item of yOrder) (leftItems.has(item) ? leftY : rightY).push(item);
    return { bounds, left: build(left, leftX, leftY), right: build(right, rightX, rightY) };
  };
  const root = build(items, sortedX, sortedY);
  const overlaps = (a: Bounds, b: Bounds) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
  return {
    query(rect: Omit<WorkflowOccluderRect, 'id'>): string[] {
      if (!rect || ![rect.x, rect.y, rect.width, rect.height, rect.x + rect.width, rect.y + rect.height].every(Number.isFinite) || rect.width < 0 || rect.height < 0) throw new TypeError('Invalid control bounds.');
      if (!rect.width || !rect.height) return [];
      const query = boundsOf({ ...rect, id: '' }); const result: string[] = []; const pending = root ? [root] : [];
      while (pending.length) { const branch = pending.pop()!; if (!overlaps(branch.bounds, query)) continue; if (branch.item) { if (branch.item.width && branch.item.height) result.push(branch.item.id); } else { if (branch.left) pending.push(branch.left); if (branch.right) pending.push(branch.right); } }
      return result;
    },
  };
}
