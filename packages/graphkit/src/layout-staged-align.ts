/** Vertical gap between two cards in one stage column: the layered layout's default node gap. */
export const STAGE_NODE_GAP = 56;
/** Ordering sweeps (alternately down and up the stages), then coordinate-only sweeps until the cost stops falling. */
const ORDER_SWEEPS = 8; const SETTLE_SWEEPS = 24;
/** Weight that holds a node with no layout neighbour in its cluster near where the layered layout put it. */
const ANCHOR = 1 / 1024;

/** A node's box: its left edge, top edge and size. */
export interface StagedAlignBox { readonly x: number; readonly width: number; readonly height: number }

/**
 * Line up the stage columns of one or more clusters with their layout neighbours, in place. The x of every node is
 * kept; only the order and the y inside each stage column change, and every column keeps `gap` between consecutive
 * nodes. A `fixed` node (a pinned card) never moves: it anchors its neighbours, and a column whose x range it touches
 * (within `gap`) is split around it into segments, so no node comes within `gap` of it.
 *
 * The cost is the sum, over the layout links between different stages, of the squared vertical distance between the
 * two node centres (plus a tiny pull of each unlinked node towards its first position). Each sweep visits the columns
 * in stage order (down, then up): it sorts the column by the barycentre of the neighbours on the side it comes from
 * (crossing reduction on coordinates), then places the column for that order by weighted isotonic regression (pool
 * adjacent violators): with z = y - (heights and gaps above), the constraint is z non-decreasing and each node's cost
 * is its link count times its squared distance to the mean neighbour centre, so every block of pooled nodes sits at
 * its weighted mean. Without fixed nodes in its x range that is the exact minimum for the column's order. With them,
 * each node is first assigned to the segment nearest its target, in column order (once rounding monotone down the
 * column and spilling overflow down, once up the column and spilling up; the cheaper one wins), and each segment is
 * solved the same way, clipped to the segment: for one segment's uniform bounds, clipping the isotonic solution is
 * again optimal. The best order and placement seen is kept, so the result never costs more than the input. Positions
 * are rounded per block (z stays monotone, so spacing holds). Deterministic: every sort breaks ties by the current
 * order. Time O(S · (V log V + E + V · F)) for S sweeps, V nodes, E links and F fixed nodes; O(V + E + F) memory.
 *
 * `top` holds each node's box top and is updated (fixed nodes keep theirs). `links` lists, per node, its distinct
 * neighbours in other stages. Without fixed nodes the result is moved so its top edge stays where it was.
 */
export function alignStagedCluster(ids: readonly string[], stage: ReadonlyMap<string, number>, top: Map<string, number>, box: ReadonlyMap<string, StagedAlignBox>, links: ReadonlyMap<string, readonly string[]>, fixed: ReadonlySet<string> = new Set(), gap = STAGE_NODE_GAP): void {
  if (!ids.some(id => links.get(id)?.length) || ids.every(id => fixed.has(id))) return;
  const height = (id: string) => box.get(id)!.height;
  const byStage = new Map<number, string[]>();
  for (const id of ids) { if (fixed.has(id)) continue; const at = stage.get(id)!; byStage.set(at, [...(byStage.get(at) ?? []), id]); }
  const index = new Map(ids.map((id, at) => [id, at]));
  const layers = [...byStage.keys()].sort((a, b) => a - b).map(at => byStage.get(at)!.sort((a, b) => top.get(a)! - top.get(b)! || index.get(a)! - index.get(b)!));
  const start = Math.min(...ids.map(id => top.get(id)!));
  const anchor = new Map(ids.map(id => [id, top.get(id)! + height(id) / 2]));
  const y = new Map(ids.map(id => [id, top.get(id)!]));
  const centre = (id: string) => y.get(id)! + height(id) / 2;
  const cost = () => {
    let sum = 0;
    for (const id of ids) {
      const near = links.get(id) ?? [];
      if (!near.length) { sum += ANCHOR * (centre(id) - anchor.get(id)!) ** 2; continue; }
      for (const other of near) if (index.get(other)! > index.get(id)!) sum += (centre(id) - centre(other)) ** 2;
    }
    return sum;
  };
  // Per column, the merged vertical spans (grown by the gap) of the fixed nodes within `gap` of its x range.
  const blocked = layers.map(layer => {
    const left = Math.min(...layer.map(id => box.get(id)!.x)); const right = Math.max(...layer.map(id => box.get(id)!.x + box.get(id)!.width));
    const spans = [...fixed].filter(id => index.has(id)).map(id => ({ id, at: box.get(id)! })).filter(({ at }) => at.x < right + gap && at.x + at.width + gap > left)
      .map(({ id, at }) => [top.get(id)! - gap, top.get(id)! + at.height + gap] as [number, number]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const merged: [number, number][] = [];
    for (const span of spans) { const last = merged.at(-1); if (last && span[0] <= last[1]) last[1] = Math.max(last[1], span[1]); else merged.push([...span]); }
    return merged;
  });
  const reorder = (layer: string[], down: boolean) => {
    const own = stage.get(layer[0]!)!; const rank = new Map(layer.map((id, at) => [id, at]));
    const key = new Map(layer.map(id => {
      const near = links.get(id) ?? []; const side = near.filter(other => down ? stage.get(other)! < own : stage.get(other)! > own);
      const from = side.length ? side : near;
      return [id, from.length ? from.reduce((sum, other) => sum + centre(other), 0) / from.length : centre(id)] as const;
    }));
    layer.sort((a, b) => key.get(a)! - key.get(b)! || rank.get(a)! - rank.get(b)!);
  };
  const goal = (id: string) => { const near = links.get(id) ?? []; return near.length ? { weight: near.length, target: near.reduce((sum, other) => sum + centre(other), 0) / near.length } : { weight: ANCHOR, target: anchor.get(id)! }; };
  /** Isotonic placement of `group` (consecutive nodes of a column), its top at least `low`, its bottom at most `high`. */
  const solve = (group: readonly string[], low: number, high: number, into: Map<string, number>) => {
    const blocks: { weight: number; sum: number; first: number; last: number }[] = []; let offset = 0;
    for (const [at, id] of group.entries()) {
      const size = height(id); const { weight, target } = goal(id);
      blocks.push({ weight, sum: weight * (target - size / 2 - offset), first: at, last: at }); offset += size + gap;
      while (blocks.length > 1 && blocks.at(-2)!.sum / blocks.at(-2)!.weight > blocks.at(-1)!.sum / blocks.at(-1)!.weight) {
        const last = blocks.pop()!; const previous = blocks.at(-1)!; previous.weight += last.weight; previous.sum += last.sum; previous.last = last.last;
      }
    }
    const upper = high - (offset - gap); offset = 0;
    for (const block of blocks) {
      const z = Math.min(Math.max(Math.round(block.sum / block.weight), low), upper);
      for (let at = block.first; at <= block.last; at++) { const id = group[at]!; into.set(id, z + offset); offset += height(id) + gap; }
    }
  };
  const place = (layer: readonly string[], spans: readonly [number, number][]) => {
    if (!spans.length) { solve(layer, -Infinity, Infinity, y); return; }
    // Segment k lies between span k - 1 and span k; the first and the last are open-ended.
    const low = (k: number) => k === 0 ? -Infinity : spans[k - 1]![1]; const high = (k: number) => k === spans.length ? Infinity : spans[k]![0];
    const length = (group: readonly string[]) => group.reduce((sum, id) => sum + height(id), 0) + (group.length - 1) * gap;
    const nearest = (id: string) => { const { target } = goal(id); return spans.filter(([a, b]) => (a + b) / 2 <= target).length; };
    const options = [true, false].map(down => {
      const segment = layer.map(nearest);
      if (down) for (let at = 1; at < segment.length; at++) segment[at] = Math.max(segment[at]!, segment[at - 1]!);
      else for (let at = segment.length - 2; at >= 0; at--) segment[at] = Math.min(segment[at]!, segment[at + 1]!);
      const groups = Array.from({ length: spans.length + 1 }, (_, k) => layer.filter((_, at) => segment[at] === k));
      // Spill whole nodes out of a segment that is too short, keeping the column order; the open ends always fit.
      if (down) for (let k = 1; k < spans.length; k++) while (groups[k]!.length && length(groups[k]!) > high(k) - low(k)) groups[k + 1]!.unshift(groups[k]!.pop()!);
      else for (let k = spans.length - 1; k > 0; k--) while (groups[k]!.length && length(groups[k]!) > high(k) - low(k)) groups[k - 1]!.push(groups[k]!.shift()!);
      const at = new Map<string, number>(); for (const [k, group] of groups.entries()) if (group.length) solve(group, low(k), high(k), at);
      const price = layer.reduce((sum, id) => { const { weight, target } = goal(id); return sum + weight * (at.get(id)! + height(id) / 2 - target) ** 2; }, 0);
      return { at, price };
    });
    const chosen = options[1]!.price < options[0]!.price ? options[1]! : options[0]!;
    for (const [id, value] of chosen.at) y.set(id, value);
  };
  const visit = (down: boolean) => down ? layers.map((_, at) => at) : layers.map((_, at) => layers.length - 1 - at);
  let best = { cost: cost(), y: new Map(y), layers: layers.map(layer => [...layer]) };
  for (let sweep = 0; sweep < ORDER_SWEEPS; sweep++) {
    const down = sweep % 2 === 0;
    for (const at of visit(down)) { reorder(layers[at]!, down); place(layers[at]!, blocked[at]!); }
    const value = cost(); if (value < best.cost) best = { cost: value, y: new Map(y), layers: layers.map(layer => [...layer]) };
  }
  for (const [at, layer] of best.layers.entries()) layers[at] = [...layer];
  for (const [id, value] of best.y) y.set(id, value);
  for (let sweep = 0; sweep < SETTLE_SWEEPS; sweep++) {
    for (const at of visit(sweep % 2 === 0)) place(layers[at]!, blocked[at]!);
    const value = cost(); if (value >= best.cost) break;
    best = { cost: value, y: new Map(y), layers: best.layers };
  }
  const shift = fixed.size ? 0 : start - Math.min(...best.y.values());
  for (const [id, value] of best.y) if (!fixed.has(id)) top.set(id, value + shift);
}
