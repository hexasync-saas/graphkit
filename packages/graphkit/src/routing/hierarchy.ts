/**
 * The container an edge is declared in (ELK's containment rule): the deepest node that is `source` or one of its
 * ancestors and also `target` or one of its ancestors. So siblings' edge sits in their parent, an edge between a frame
 * and one of its descendants sits in that frame, and `undefined` is the top level. A self-loop sits in its node's
 * parent. `parents` must be acyclic (`drawnGraph` output).
 */
export function containerOf(parents: ReadonlyMap<string, string>, source: string, target: string): string | undefined {
  if (source === target) return parents.get(source)
  const above = new Set<string>()
  for (let id: string | undefined = target; id !== undefined; id = parents.get(id)) above.add(id)
  for (let id: string | undefined = source; id !== undefined; id = parents.get(id)) if (above.has(id)) return id
  return undefined
}

/** The node of `id`'s self-inclusive ancestor chain that sits directly in `container`; undefined when none does. */
export function ancestorIn(parents: ReadonlyMap<string, string>, id: string, container: string | undefined): string | undefined {
  for (let at: string | undefined = id; at !== undefined; at = parents.get(at)) {
    if (at === container) return undefined
    if (parents.get(at) === container) return at
  }
  return undefined
}

