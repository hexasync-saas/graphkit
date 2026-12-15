import type { WorkflowStacking } from './stacking.js'

/** A projection is valid only for the stacking snapshot and overlay levels used to create it. */
export function createWorkflowStackingProjection(stack: WorkflowStacking, overlayLevels: readonly number[]) {
  const levels = [...new Set([...stack.nodes.values(), ...stack.edges.values(), ...overlayLevels])].sort((a, b) => a - b)
  const ranks = new Map(levels.map((level, index) => [level, index]))
  return {
    ranks,
    nodeRank(id: string): number | undefined {
      const level = stack.nodes.get(id)
      return level === undefined ? undefined : ranks.get(level)! * 2 + 2
    },
    edgeRank(id: string): number | undefined {
      const level = stack.edges.get(id)
      return level === undefined ? undefined : ranks.get(level)! * 2 + 1
    },
  }
}
