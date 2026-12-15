// Frozen on 2026-12-11: the lane-span-index module before story 9.5. Test support for exact comparison only; never edit it to match new behavior.
interface SpanNode {
  y0: number; y1: number; ordinal: number; height: number; maxY1: number
  left?: SpanNode; right?: SpanNode
}

/**
 * Pass-local index for already-placed, plain lane spans. Sorted by start and
 * insertion ordinal; augmented maximum ends permit conservative pruning.
 * Insertion costs O(log P), memory O(P); a query can still visit O(P) nodes.
 * Invalid spans and dense results return undefined so callers use their
 * original scan. Index construction may cost more than scanning small inputs.
 */
export function createLaneSpanIndex() {
  let root: SpanNode | undefined; let valid = true
  const height = (node?: SpanNode) => node?.height ?? 0
  const update = (node: SpanNode) => {
    node.height = Math.max(height(node.left), height(node.right)) + 1
    node.maxY1 = Math.max(node.y1, node.left?.maxY1 ?? -Infinity, node.right?.maxY1 ?? -Infinity)
  }
  const rotateRight = (node: SpanNode) => {
    const next = node.left!; node.left = next.right; next.right = node
    update(node); update(next); return next
  }
  const rotateLeft = (node: SpanNode) => {
    const next = node.right!; node.right = next.left; next.left = node
    update(node); update(next); return next
  }
  const insertNode = (node: SpanNode | undefined, value: SpanNode): SpanNode => {
    if (!node) return value
    if (value.y0 < node.y0 || (value.y0 === node.y0 && value.ordinal < node.ordinal)) node.left = insertNode(node.left, value)
    else node.right = insertNode(node.right, value)
    update(node)
    const balance = height(node.left) - height(node.right)
    if (balance > 1) { if (height(node.left!.left) < height(node.left!.right)) node.left = rotateLeft(node.left!); return rotateRight(node) }
    if (balance < -1) { if (height(node.right!.right) < height(node.right!.left)) node.right = rotateRight(node.right!); return rotateLeft(node) }
    return node
  }
  const rebalance = (node: SpanNode): SpanNode => {
    update(node)
    const balance = height(node.left) - height(node.right)
    if (balance > 1) { if (height(node.left!.left) < height(node.left!.right)) node.left = rotateLeft(node.left!); return rotateRight(node) }
    if (balance < -1) { if (height(node.right!.right) < height(node.right!.left)) node.right = rotateRight(node.right!); return rotateLeft(node) }
    return node
  }
  const removeNode = (node: SpanNode | undefined, y0: number, ordinal: number): SpanNode | undefined => {
    if (!node) return undefined
    if (y0 < node.y0 || (y0 === node.y0 && ordinal < node.ordinal)) node.left = removeNode(node.left, y0, ordinal)
    else if (y0 > node.y0 || ordinal > node.ordinal) node.right = removeNode(node.right, y0, ordinal)
    else {
      if (!node.left) return node.right
      if (!node.right) return node.left
      let successor = node.right
      while (successor.left) successor = successor.left
      node.y0 = successor.y0; node.y1 = successor.y1; node.ordinal = successor.ordinal
      node.right = removeNode(node.right, successor.y0, successor.ordinal)
    }
    return rebalance(node)
  }
  return {
    remove(y0: number, ordinal: number): void {
      if (valid && Number.isFinite(y0) && Number.isSafeInteger(ordinal)) root = removeNode(root, y0, ordinal)
    },
    /** Unordered inclusive overlaps; undefined requests an exact scan. */
    overlapInclusive(y0: number, y1: number): number[] | undefined {
      if (!valid || !Number.isFinite(y0) || !Number.isFinite(y1) || y1 < y0) return undefined
      const found: number[] = []; const stack = root ? [root] : []
      while (stack.length) {
        const node = stack.pop()!
        if (node.maxY1 < y0) continue
        if (node.left && node.left.maxY1 >= y0) stack.push(node.left)
        if (node.y0 <= y1 && node.y1 >= y0) found.push(node.ordinal)
        if (node.right && node.y0 <= y1 && node.right.maxY1 >= y0) stack.push(node.right)
      }
      return found
    },
    insert(y0: number, y1: number, ordinal: number): void {
      if (!valid) return
      if (![y0, y1].every(Number.isFinite) || y1 < y0 || !Number.isSafeInteger(ordinal) || ordinal < 0) { valid = false; return }
      root = insertNode(root, { y0, y1, ordinal, height: 1, maxY1: y1 })
    },
    /** Returns insertion ordinals, or undefined to request the original scan. */
    overlap(y0: number, y1: number, totalPlaced: number): number[] | undefined {
      if (!valid || !Number.isFinite(y0) || !Number.isFinite(y1) || y1 < y0) return undefined
      const found: number[] = []; const stack = root ? [root] : []
      while (stack.length) {
        const node = stack.pop()!
        if (node.maxY1 <= y0) continue
        if (node.left && node.left.maxY1 > y0) stack.push(node.left)
        if (node.y0 < y1 && node.y1 > y0) found.push(node.ordinal)
        if (node.right && node.y0 < y1 && node.right.maxY1 > y0) stack.push(node.right)
      }
      if (found.length * Math.log2(Math.max(1, found.length)) >= totalPlaced) return undefined
      found.sort((a, b) => a - b)
      return found
    },
  }
}
