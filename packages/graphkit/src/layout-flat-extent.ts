interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
  extent: readonly [readonly [number, number], readonly [number, number]];
}

/** Prove a shared translation fits every box and preserves absence of overlap. */
export function translateFlatBoxes(boxes: readonly Box[]): { x: number; y: number }[] | undefined {
  let left = -Infinity; let right = Infinity; let top = -Infinity; let bottom = Infinity;
  for (const box of boxes) {
    left = Math.max(left, box.extent[0][0] - box.x);
    right = Math.min(right, box.extent[1][0] - (box.x + box.width));
    top = Math.max(top, box.extent[0][1] - box.y);
    bottom = Math.min(bottom, box.extent[1][1] - (box.y + box.height));
  }
  if (left > right || top > bottom) return;
  const dx = Math.max(left, Math.min(0, right)); const dy = Math.max(top, Math.min(0, bottom));
  const moved = boxes.map(box => ({ ...box, x: box.x + dx, y: box.y + dy }));
  if (moved.some(box => ![box.x, box.y, box.x + box.width, box.y + box.height].every(Number.isFinite) || box.x < box.extent[0][0] || box.y < box.extent[0][1] || box.x + box.width > box.extent[1][0] || box.y + box.height > box.extent[1][1])) return;
  if ([...boxes, ...moved].some(box => box.width < 0 || box.height < 0 || (box.width > 0 && box.x + box.width === box.x) || (box.height > 0 && box.y + box.height === box.y))) return;
  if (overlaps(boxes) || overlaps(moved)) return;
  return moved.map(({ x, y }) => ({ x, y }));
}

function overlaps(boxes: readonly Box[]): boolean {
  const ys = [...new Set(boxes.flatMap(box => [box.y, box.y + box.height]))].sort((a, b) => a - b);
  if (ys.length < 2) return false;
  const yIndex = new Map(ys.map((y, index) => [y, index])); const count = ys.length - 1;
  const tree = new Float64Array(4 * count + 4); const lazy = new Float64Array(4 * count + 4);
  function add(index: number, left: number, right: number, start: number, end: number, value: number): void {
    if (start <= left && right <= end) { tree[index]! += value; lazy[index]! += value; return; }
    const middle = Math.floor((left + right) / 2);
    if (start <= middle) add(index * 2, left, middle, start, end, value);
    if (end > middle) add(index * 2 + 1, middle + 1, right, start, end, value);
    tree[index] = lazy[index]! + Math.max(tree[index * 2]!, tree[index * 2 + 1]!);
  }
  function max(index: number, left: number, right: number, start: number, end: number, carry = 0): number {
    if (start <= left && right <= end) return tree[index]! + carry;
    carry += lazy[index]!; const middle = Math.floor((left + right) / 2); let value = 0;
    if (start <= middle) value = Math.max(value, max(index * 2, left, middle, start, end, carry));
    if (end > middle) value = Math.max(value, max(index * 2 + 1, middle + 1, right, start, end, carry));
    return value;
  }
  const events: { x: number; add: number; low: number; high: number }[] = [];
  for (const box of boxes) {
    if (box.width <= 0 || box.height <= 0) continue;
    const low = yIndex.get(box.y)!; const high = yIndex.get(box.y + box.height)! - 1;
    if (low > high) return true;
    events.push({ x: box.x, add: 1, low, high }, { x: box.x + box.width, add: -1, low, high });
  }
  events.sort((a, b) => a.x - b.x || a.add - b.add);
  for (const event of events) {
    if (event.add > 0 && max(1, 0, count - 1, event.low, event.high) > 0) return true;
    add(1, 0, count - 1, event.low, event.high, event.add);
  }
  return false;
}

/** Place one row in per-node extents, retaining order and gaps when possible. */
function placeSingleFlatRowInExtents(boxes: readonly Box[]): { x: number; y: number }[] | undefined {
  if (!boxes.length) return [];
  const ordered = boxes.map((box, index) => ({ ...box, index })).sort((a, b) => a.x - b.x || a.index - b.index);
  if (ordered.some((box, index) => box.y !== ordered[0]!.y || box.width <= 0 || box.height <= 0 || box.x + box.width === box.x || box.y + box.height === box.y || (index > 0 && box.x < ordered[index - 1]!.x + ordered[index - 1]!.width))) return;
  let minY = -Infinity; let maxY = Infinity;
  for (const box of ordered) { minY = Math.max(minY, box.extent[0][1] - box.y); maxY = Math.min(maxY, box.extent[1][1] - box.y - box.height); }
  if (minY > maxY) return;
  const dy = Math.max(minY, Math.min(0, maxY));
  const gaps = ordered.map((box, index) => index ? Math.max(0, box.x - (ordered[index - 1]!.x + ordered[index - 1]!.width)) : 0);
  const solve = (preserveGaps: boolean): number[] | undefined => {
    const earliest: number[] = []; const latest: number[] = [];
    for (let index = 0; index < ordered.length; index++) {
      const box = ordered[index]!; const previous = index ? earliest[index - 1]! + ordered[index - 1]!.width + (preserveGaps ? gaps[index]! : 0) : -Infinity;
      earliest[index] = Math.max(box.extent[0][0], previous);
      if (earliest[index]! > box.extent[1][0] - box.width) return;
    }
    for (let index = ordered.length - 1; index >= 0; index--) {
      const box = ordered[index]!; const next = index + 1 < ordered.length ? latest[index + 1]! - box.width - (preserveGaps ? gaps[index + 1]! : 0) : Infinity;
      latest[index] = Math.min(box.extent[1][0] - box.width, next);
      if (earliest[index]! > latest[index]!) return;
    }
    let right = -Infinity; const positions: number[] = [];
    for (let index = 0; index < ordered.length; index++) {
      const box = ordered[index]!; const lower = Math.max(earliest[index]!, right + (preserveGaps ? gaps[index]! : 0));
      const x = Math.max(lower, Math.min(latest[index]!, box.x));
      if (!Number.isFinite(x) || x + box.width === x || x < box.extent[0][0] || x + box.width > box.extent[1][0] || x < lower) return;
      right = x + box.width; positions[box.index] = x;
    }
    for (let index = 1; index < ordered.length; index++) {
      const previous = ordered[index - 1]!; const current = ordered[index]!;
      if (positions[current.index]! < positions[previous.index]! + previous.width + (preserveGaps ? gaps[index]! : 0)) return;
    }
    return positions;
  };
  const positions = solve(true) ?? solve(false); if (!positions) return;
  const result = boxes.map((box, index) => ({ x: positions[index]!, y: box.y + dy }));
  if (result.some((point, index) => !Number.isFinite(point.y) || point.y + boxes[index]!.height === point.y || point.y < boxes[index]!.extent[0][1] || point.y + boxes[index]!.height > boxes[index]!.extent[1][1])) return;
  return result;
}

/** Place separated rows in per-node extents, preserving order and gaps when possible. */
export function placeFlatRowInExtents(boxes: readonly Box[]): { x: number; y: number }[] | undefined {
  if (!boxes.length) return [];
  const ordered = boxes.map((box, index) => ({ box, index })).sort((a, b) => a.box.y - b.box.y || a.index - b.index);
  const rows: { box: Box; index: number }[][] = []; let lastBottom = -Infinity;
  for (const entry of ordered) {
    const box = entry.box;
    if (box.height <= 0 || box.y + box.height === box.y) return;
    if (box.y >= lastBottom) { rows.push([entry]); lastBottom = box.y + box.height; continue; }
    const row = rows[rows.length - 1]!;
    if (box.y !== row[0]!.box.y) return;
    row.push(entry); lastBottom = Math.max(lastBottom, box.y + box.height);
  }
  const heights = rows.map(row => row.reduce((height, entry) => Math.max(height, entry.box.height), 0));
  const gaps = rows.map((row, index) => index ? Math.max(0, row[0]!.box.y - (rows[index - 1]![0]!.box.y + heights[index - 1]!)) : 0);
  const limits = rows.map((row, index) => {
    let minimum = -Infinity; let maximum = Infinity;
    for (const entry of row) { minimum = Math.max(minimum, entry.box.extent[0][1]); maximum = Math.min(maximum, entry.box.extent[1][1] - entry.box.height); }
    return { minimum, maximum, height: heights[index]!, original: row[0]!.box.y };
  });
  const solve = (preserveGaps: boolean): number[] | undefined => {
    const earliest: number[] = []; const latest: number[] = [];
    for (let index = 0; index < rows.length; index++) {
      const previous = index ? earliest[index - 1]! + limits[index - 1]!.height + (preserveGaps ? gaps[index]! : 0) : -Infinity;
      earliest[index] = Math.max(limits[index]!.minimum, previous);
      if (earliest[index]! > limits[index]!.maximum) return;
    }
    for (let index = rows.length - 1; index >= 0; index--) {
      const next = index + 1 < rows.length ? latest[index + 1]! - limits[index]!.height - (preserveGaps ? gaps[index + 1]! : 0) : Infinity;
      latest[index] = Math.min(limits[index]!.maximum, next);
      if (earliest[index]! > latest[index]!) return;
    }
    const positions: number[] = []; let bottom = -Infinity;
    for (let index = 0; index < rows.length; index++) {
      const limit = limits[index]!; const lower = Math.max(earliest[index]!, bottom + (preserveGaps ? gaps[index]! : 0));
      const y = Math.max(lower, Math.min(latest[index]!, limit.original));
      if (!Number.isFinite(y) || y + limit.height === y || y < lower || y < limit.minimum || y > limit.maximum) return;
      positions[index] = y; bottom = y + limit.height;
    }
    for (let index = 1; index < rows.length; index++) {
      if (positions[index]! < positions[index - 1]! + limits[index - 1]!.height + (preserveGaps ? gaps[index]! : 0)) return;
    }
    return positions;
  };
  const positions = solve(true) ?? solve(false); if (!positions) return;
  const result: { x: number; y: number }[] = [];
  for (let rowIndex = 0; rowIndex < rows.length; rowIndex++) {
    const row = rows[rowIndex]!; const placed = placeSingleFlatRowInExtents(row.map(entry => entry.box)); if (!placed) return;
    for (let index = 0; index < row.length; index++) {
      const { box, index: original } = row[index]!; const y = positions[rowIndex]!;
      if (y < box.extent[0][1] || y + box.height > box.extent[1][1]) return;
      result[original] = { x: placed[index]!.x, y };
    }
  }
  return result;
}

/** Fit boxes in an ordered vertical column when a row cannot fit. */
export function placeFlatColumnInExtents(boxes: readonly Box[]): { x: number; y: number }[] | undefined {
  const earliest: number[] = []; const latest: number[] = [];
  for (let index = 0; index < boxes.length; index++) {
    const box = boxes[index]!;
    if (![box.x, box.y, box.width, box.height].every(Number.isFinite) || box.width <= 0 || box.height <= 0) return;
    const previous = index ? earliest[index - 1]! + boxes[index - 1]!.height : -Infinity;
    earliest[index] = Math.max(box.extent[0][1], previous);
    if (earliest[index]! > box.extent[1][1] - box.height) return;
  }
  for (let index = boxes.length - 1; index >= 0; index--) {
    const box = boxes[index]!;
    latest[index] = Math.min(box.extent[1][1] - box.height, index + 1 < boxes.length ? latest[index + 1]! - box.height : Infinity);
    if (earliest[index]! > latest[index]!) return;
  }
  const points: { x: number; y: number }[] = []; let bottom = -Infinity;
  for (let index = 0; index < boxes.length; index++) {
    const box = boxes[index]!;
    const right = box.extent[1][0] - box.width;
    if (box.extent[0][0] > right) return;
    const x = Math.max(box.extent[0][0], Math.min(box.x, right));
    const y = Math.max(earliest[index]!, bottom, Math.min(box.y, latest[index]!));
    if (![x, y, x + box.width, y + box.height].every(Number.isFinite) || x < box.extent[0][0] || x + box.width > box.extent[1][0] || y < box.extent[0][1] || y + box.height > box.extent[1][1] || y < bottom || y > latest[index]! || x + box.width === x || y + box.height === y) return;
    points.push({ x, y }); bottom = y + box.height;
  }
  // Reuse the independent overlap verifier to reject floating-point anomalies.
  const checked = translateFlatBoxes(boxes.map((box, index) => ({ ...box, ...points[index]! })));
  return checked && checked.every((point, index) => point.x === points[index]!.x && point.y === points[index]!.y) ? points : undefined;
}
