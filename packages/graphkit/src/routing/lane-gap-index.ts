import { routingWork } from './routing-work.js'

/** Beyond this magnitude, adding a spacing can lose the precision the proof below needs. */
const LIMIT = 2 ** 26

interface GapNode {
  x: number; y0: number; y1: number
  height: number
  first: number; last: number
  minY0: number; maxY0: number; minY1: number; maxY1: number
  /** Whether a lane that conflicts with the first position here is pushed past the last one without a gap. */
  chained: boolean
  left?: GapNode; right?: GapNode
}

/**
 * Placed lanes of one side, in the order of their outward positions, for finding the least clear position.
 *
 * A lane at `x` conflicts with an overlapping lane at `p` when `|x - p| < spacing - tolerance`, and then moves to
 * `p + spacing`. Repeating that until nothing conflicts ends at the least clear value of `{start} and {p + spacing}`,
 * whatever the scan order, unless another candidate lies within the tolerance above it. `pushingLane` therefore walks the
 * positions once in ascending order, and returns undefined for such near ties and for extreme coordinates, so that the
 * caller repeats its scan in placement order.
 *
 * Insertion costs O(log P). A walk skips a subtree none of whose lanes overlap the span, and crosses in one step a
 * subtree whose lanes all overlap it and leave no gap. It reads at most every placed lane.
 */
export function createLaneGapIndex(spacing: number, tolerance: number) {
  const threshold = spacing - tolerance; const near = 2 * tolerance
  let root: GapNode | undefined; let valid = true
  const height = (node?: GapNode) => node?.height ?? 0
  /** Being pushed past `from` also pushes past `to`, the next position. */
  const linked = (from: number, to: number) => to === from || (to - from > near && Math.abs(from + spacing - to) < threshold)
  const update = (node: GapNode): GapNode => {
    const { left, right } = node
    node.height = Math.max(height(left), height(right)) + 1
    node.first = left ? left.first : node.x; node.last = right ? right.last : node.x
    node.minY0 = Math.min(node.y0, left?.minY0 ?? Infinity, right?.minY0 ?? Infinity); node.maxY0 = Math.max(node.y0, left?.maxY0 ?? -Infinity, right?.maxY0 ?? -Infinity)
    node.minY1 = Math.min(node.y1, left?.minY1 ?? Infinity, right?.minY1 ?? Infinity); node.maxY1 = Math.max(node.y1, left?.maxY1 ?? -Infinity, right?.maxY1 ?? -Infinity)
    node.chained = (!left || (left.chained && linked(left.last, node.x))) && (!right || (right.chained && linked(node.x, right.first)))
    return node
  }
  const rotateRight = (node: GapNode) => { const next = node.left!; node.left = next.right; next.right = update(node); return update(next) }
  const rotateLeft = (node: GapNode) => { const next = node.right!; node.right = next.left; next.left = update(node); return update(next) }
  const add = (node: GapNode | undefined, value: GapNode): GapNode => {
    if (!node) return value
    if (value.x < node.x) node.left = add(node.left, value)
    else node.right = add(node.right, value)
    const balance = height(node.left) - height(node.right)
    if (balance > 1) { if (height(node.left!.left) < height(node.left!.right)) node.left = rotateLeft(node.left!); return rotateRight(node) }
    if (balance < -1) { if (height(node.right!.right) < height(node.right!.left)) node.right = rotateRight(node.right!); return rotateLeft(node) }
    return update(node)
  }
  return {
    insert(x: number, y0: number, y1: number): void {
      if (!valid) return
      if (!(Math.abs(x) <= LIMIT) || !Number.isFinite(y0) || !Number.isFinite(y1)) { valid = false; return }
      root = add(root, { x, y0, y1, height: 1, first: x, last: x, minY0: y0, maxY0: y0, minY1: y1, maxY1: y1, chained: true })
    },
    /**
     * The position of the lane that pushes `start` to its least clear position among lanes whose open spans overlap:
     * that position is one spacing beyond it. Null when `start` is clear; undefined to request the scan.
     */
    pushingLane(start: number, y0: number, y1: number): number | null | undefined {
      if (!valid || !(Math.abs(start) <= LIMIT) || !Number.isFinite(y0) || !Number.isFinite(y1)) return undefined
      let x = start; let pushedBy = Infinity; let tied = false; let visited = 0
      // Positions ascend. Returns false once every later position is clear of x.
      const walk = (node: GapNode | undefined): boolean => {
        if (!node) return true
        visited++
        if (node.maxY1 <= y0 || node.minY0 >= y1) return true
        if (node.last <= x && x - node.last >= threshold && node.last <= pushedBy) return true
        if (node.first > x && node.first - x >= threshold) return false
        if (node.chained && node.maxY0 < y1 && node.minY1 > y0 && Math.abs(x - node.first) < threshold) {
          x = node.last + spacing; pushedBy = node.last
          return true
        }
        if (!walk(node.left)) return false
        if (node.y0 < y1 && node.y1 > y0) {
          if (Math.abs(x - node.x) < threshold) { x = node.x + spacing; pushedBy = node.x }
          else if (node.x > x) return false
          // Another scan order could have stopped here instead. A later push does not settle which, so this stays set.
          else if (node.x > pushedBy) tied = true
        }
        return walk(node.right)
      }
      walk(root)
      if (routingWork.current) routingWork.current.lanesVisited += visited
      return tied || Math.abs(x) > LIMIT ? undefined : pushedBy === Infinity ? null : pushedBy
    },
  }
}
