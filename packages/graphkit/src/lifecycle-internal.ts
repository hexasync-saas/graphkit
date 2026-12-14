import type { WorkflowLifecycle } from './lifecycle.js'
import type { WorkflowMeasurementSummary } from './measurement-ledger.js'

const measurementUpdates = new WeakMap<WorkflowLifecycle, (summary: WorkflowMeasurementSummary) => void>()
export function registerWorkflowLifecycleMeasurementUpdates(lifecycle: WorkflowLifecycle, update: (summary: WorkflowMeasurementSummary) => void): void {
  measurementUpdates.set(lifecycle, update)
}
export function updateWorkflowLifecycleMeasurements(lifecycle: WorkflowLifecycle, summary: WorkflowMeasurementSummary): void {
  const update = measurementUpdates.get(lifecycle)
  if (!update) throw new Error('Workflow lifecycle does not support internal measurement updates.')
  update(summary)
}
