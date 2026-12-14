import type { WorkflowNodeMeasurement } from './lifecycle.js'

export interface WorkflowMeasurementSummary { total: number; visibleUnready: number; allUnready: number }
type Status = { visibleUnready: boolean; allUnready: boolean }
const statusOf = (node: WorkflowNodeMeasurement): Status => {
  const ready = typeof node.width === 'number' && Number.isFinite(node.width) && node.width > 0 &&
    typeof node.height === 'number' && Number.isFinite(node.height) && node.height > 0 && node.handleBoundsResolved === true
  return { visibleUnready: !node.hidden && !ready, allUnready: !ready }
}

/** Internal measurement status; each batch is validated before changing the ledger. */
export function createWorkflowMeasurementLedger() {
  let nodes = new Map<string, Status>(); let visibleUnready = 0; let allUnready = 0
  const summary = (): WorkflowMeasurementSummary => ({ total: nodes.size, visibleUnready, allUnready })
  const collect = (items: readonly WorkflowNodeMeasurement[]) => {
    const next = new Map<string, Status>()
    for (const item of items) {
      if (!item.id || next.has(item.id)) throw new Error(`Duplicate or empty node id: '${item.id}'.`)
      next.set(item.id, statusOf(item))
    }
    return next
  }
  return {
    replace(items: readonly WorkflowNodeMeasurement[]) {
      const next = collect(items); let visible = 0; let all = 0
      for (const status of next.values()) { visible += Number(status.visibleUnready); all += Number(status.allUnready) }
      nodes = next; visibleUnready = visible; allUnready = all; return summary()
    },
    update(items: readonly WorkflowNodeMeasurement[]) {
      const next = collect(items)
      for (const id of next.keys()) if (!nodes.has(id)) throw new Error(`Unknown node id: '${id}'.`)
      for (const [id, value] of next) {
        const old = nodes.get(id)!
        visibleUnready += Number(value.visibleUnready) - Number(old.visibleUnready)
        allUnready += Number(value.allUnready) - Number(old.allUnready)
        nodes.set(id, value)
      }
      return summary()
    },
    getSummary: summary,
    clear() { nodes.clear(); visibleUnready = 0; allUnready = 0 },
  }
}
