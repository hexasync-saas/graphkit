/** Vertical gap between two cards in one stage column: the layered layout's default node gap. */
export const STAGE_NODE_GAP = 56;
/** Ordering sweeps (alternately down and up the stages), then coordinate-only sweeps until the cost stops falling. */
const ORDER_SWEEPS = 8; const SETTLE_SWEEPS = 24;
/** Weight that holds a node with no layout neighbour in its cluster near where the layered layout put it. */
const ANCHOR = 1 / 1024;

/**
 * Line up one cluster's stage columns with their layout neighbours, in place. The x of every node is kept; only the
 * order and the y inside each stage column change, and every column keeps `gap` between consecutive nodes.
 *
 * The cost is the sum, over the layout links between different stages, of the squared vertical distance between the
 * two node centres (plus a tiny pull of each unlinked node towards its first position). Each sweep visits the columns
 * in stage order (down, then up): it sorts the column by the barycentre of the neighbours on the side it comes from
 * (crossing reduction on coordinates), then places the column optimally for that order by weighted isotonic
 * regression (pool adjacent violators): with z = y - (heights and gaps above), the constraint is z non-decreasing and
 * each node's cost is its link count times its squared distance to the mean neighbour centre, so every block of
 * pooled nodes sits at its weighted mean. With the order fixed, that is an exact minimisation of the global cost over
 * one column, so the coordinate sweeps never raise it; the best order and placement seen is kept, so the result
 * never costs more than the input. Positions are rounded per block (z stays monotone, so spacing holds). Deterministic:
 * every sort breaks ties by the current order. Time O(S · (V log V + E)) for S sweeps, V nodes and E links; O(V + E)
 * memory.
 *
 * `top` holds each node's box top and is updated; `links` lists, per node, its distinct neighbours in other stages.
 */
export function alignStagedCluster(ids: readonly string[], stage: ReadonlyMap<string, number>, top: Map<string, number>, height: ReadonlyMap<string, number>, links: ReadonlyMap<string, readonly string[]>, gap = STAGE_NODE_GAP): void {
  if (!ids.some(id => links.get(id)?.length)) return;
  const byStage = new Map<number, string[]>();
  for (const id of ids) { const at = stage.get(id)!; byStage.set(at, [...(byStage.get(at) ?? []), id]); }
  const index = new Map(ids.map((id, at) => [id, at]));
  const layers = [...byStage.keys()].sort((a, b) => a - b).map(at => byStage.get(at)!.sort((a, b) => top.get(a)! - top.get(b)! || index.get(a)! - index.get(b)!));
  const start = Math.min(...ids.map(id => top.get(id)!));
  const anchor = new Map(ids.map(id => [id, top.get(id)! + height.get(id)! / 2]));
  const y = new Map(ids.map(id => [id, top.get(id)!]));
  const centre = (id: string) => y.get(id)! + height.get(id)! / 2;
  const cost = () => {
    let sum = 0;
    for (const id of ids) {
      const near = links.get(id) ?? [];
      if (!near.length) { sum += ANCHOR * (centre(id) - anchor.get(id)!) ** 2; continue; }
      for (const other of near) if (index.get(other)! > index.get(id)!) sum += (centre(id) - centre(other)) ** 2;
    }
    return sum;
  };
  const reorder = (layer: string[], down: boolean) => {
    const own = stage.get(layer[0]!)!; const rank = new Map(layer.map((id, at) => [id, at]));
    const key = new Map(layer.map(id => {
      const near = links.get(id) ?? []; const side = near.filter(other => down ? stage.get(other)! < own : stage.get(other)! > own);
      const from = side.length ? side : near;
      return [id, from.length ? from.reduce((sum, other) => sum + centre(other), 0) / from.length : centre(id)] as const;
    }));
    layer.sort((a, b) => key.get(a)! - key.get(b)! || rank.get(a)! - rank.get(b)!);
  };
  const place = (layer: readonly string[]) => {
    const blocks: { weight: number; sum: number; first: number; last: number }[] = []; let offset = 0;
    for (const [at, id] of layer.entries()) {
      const near = links.get(id) ?? []; const size = height.get(id)!;
      const weight = near.length || ANCHOR; const target = near.length ? near.reduce((sum, other) => sum + centre(other), 0) / near.length : anchor.get(id)!;
      blocks.push({ weight, sum: weight * (target - size / 2 - offset), first: at, last: at }); offset += size + gap;
      while (blocks.length > 1 && blocks.at(-2)!.sum / blocks.at(-2)!.weight > blocks.at(-1)!.sum / blocks.at(-1)!.weight) {
        const last = blocks.pop()!; const previous = blocks.at(-1)!; previous.weight += last.weight; previous.sum += last.sum; previous.last = last.last;
      }
    }
    offset = 0;
    for (const block of blocks) {
      const z = Math.round(block.sum / block.weight);
      for (let at = block.first; at <= block.last; at++) { const id = layer[at]!; y.set(id, z + offset); offset += height.get(id)! + gap; }
    }
  };
  const visit = (down: boolean) => down ? layers.map((_, at) => at) : layers.map((_, at) => layers.length - 1 - at);
  let best = { cost: cost(), y: new Map(y), layers: layers.map(layer => [...layer]) };
  for (let sweep = 0; sweep < ORDER_SWEEPS; sweep++) {
    const down = sweep % 2 === 0;
    for (const at of visit(down)) { reorder(layers[at]!, down); place(layers[at]!); }
    const value = cost(); if (value < best.cost) best = { cost: value, y: new Map(y), layers: layers.map(layer => [...layer]) };
  }
  for (const [at, layer] of best.layers.entries()) layers[at] = [...layer];
  for (const [id, value] of best.y) y.set(id, value);
  for (let sweep = 0; sweep < SETTLE_SWEEPS; sweep++) {
    for (const at of visit(sweep % 2 === 0)) place(layers[at]!);
    const value = cost(); if (value >= best.cost) break;
    best = { cost: value, y: new Map(y), layers: best.layers };
  }
  const shift = start - Math.min(...best.y.values());
  for (const [id, value] of best.y) top.set(id, value + shift);
}
