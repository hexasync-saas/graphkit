/** An LCA index for the router's immutable, acyclic parent snapshot. */
export function createWorkflowContainerIndex(parents: ReadonlyMap<string, string>, endpoints: Iterable<string>) {
  const ids = new Map<string, number>()
  const names: string[] = []
  const add = (id: string) => { if (!ids.has(id)) { ids.set(id, names.length); names.push(id) } }
  for (const [child, parent] of parents) { add(child); add(parent) }
  for (const endpoint of endpoints) add(endpoint)
  const depth = new Array<number>(names.length).fill(-1)
  const root = new Array<number>(names.length).fill(-1)
  const direct = names.map(name => { const parent = parents.get(name); return parent === undefined ? -1 : ids.get(parent)! })
  for (let start = 0; start < names.length; start++) {
    if (depth[start] !== -1) continue
    const path: number[] = []; const onPath = new Set<number>(); let at = start
    while (at !== -1 && depth[at] === -1) {
      if (onPath.has(at)) return undefined
      onPath.add(at); path.push(at); at = direct[at]!
    }
    while (path.length) {
      const current = path.pop()!; const parent = direct[current]!
      depth[current] = parent === -1 ? 0 : depth[parent]! + 1
      root[current] = parent === -1 ? current : root[parent]!
    }
  }
  const levels: number[][] = [direct]
  // Avoid bitwise shifts: JavaScript bitwise operators truncate to 32 bits.
  for (let span = 2; span <= names.length; span *= 2) {
    const before = levels.at(-1)!
    levels.push(before.map(parent => parent < 0 ? -1 : before[parent]!))
  }
  return (source: string, target: string): string | undefined => {
    const sourceIndex = ids.get(source); const targetIndex = ids.get(target)
    if (sourceIndex === undefined || targetIndex === undefined) return undefined
    // A self-loop belongs to its parent, unlike LCA(node, node).
    if (source === target) return parents.get(source)
    if (root[sourceIndex] !== root[targetIndex]) return undefined
    let a = sourceIndex; let b = targetIndex
    if (depth[a]! < depth[b]!) [a, b] = [b, a]
    let difference = depth[a]! - depth[b]!
    for (let bit = 0; difference > 0; bit++) { if (difference % 2 === 1) a = levels[bit]![a]!; difference = Math.floor(difference / 2) }
    if (a === b) return names[a]
    for (let bit = levels.length - 1; bit >= 0; bit--) {
      const nextA = levels[bit]![a]!; const nextB = levels[bit]![b]!
      if (nextA !== nextB) { a = nextA; b = nextB }
    }
    const parent = direct[a]!
    return parent === -1 ? undefined : names[parent]
  }
}
