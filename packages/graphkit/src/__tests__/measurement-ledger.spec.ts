import { expect, it } from 'vitest'
import { createWorkflowMeasurementLedger } from '../measurement-ledger.js'
import { createWorkflowLifecycle, type WorkflowNodeMeasurement } from '../lifecycle.js'
import { updateWorkflowLifecycleMeasurements } from '../lifecycle-internal.js'

const ready = (id: string): WorkflowNodeMeasurement => ({ id, width: 20, height: 10, handleBoundsResolved: true })

it('matches full lifecycle measurement updates, including hidden and empty graphs', () => {
  const full = createWorkflowLifecycle(); const incremental = createWorkflowLifecycle(); const ledger = createWorkflowMeasurementLedger()
  const fullEvents: string[] = []; const incrementalEvents: string[] = []
  full.subscribe(event => fullEvents.push(event.type)); incremental.subscribe(event => incrementalEvents.push(event.type))
  full.mount(); incremental.mount()
  let values: WorkflowNodeMeasurement[] = []
  const compare = () => { expect(incremental.getSnapshot()).toEqual(full.getSnapshot()); expect(incremental.getNodesInitialized({ includeHiddenNodes: true })).toBe(full.getNodesInitialized({ includeHiddenNodes: true })); expect(incrementalEvents).toEqual(fullEvents) }
  updateWorkflowLifecycleMeasurements(incremental, ledger.replace(values)); full.setNodeMeasurements(values); compare()
  values = [{ id: 'a' }, { id: 'hidden', hidden: true }]
  updateWorkflowLifecycleMeasurements(incremental, ledger.replace(values)); full.setNodeMeasurements(values); compare()
  values = [ready('a'), values[1]!]
  updateWorkflowLifecycleMeasurements(incremental, ledger.update([values[0]!])); full.setNodeMeasurements(values); compare()
  values = [values[0]!, { ...ready('hidden'), hidden: true }]
  updateWorkflowLifecycleMeasurements(incremental, ledger.update([values[1]!])); full.setNodeMeasurements(values); compare()
  values = []
  updateWorkflowLifecycleMeasurements(incremental, ledger.replace(values)); full.setNodeMeasurements(values); compare()
})

it('does not partially commit invalid batches and accounts for visibility changes', () => {
  const ledger = createWorkflowMeasurementLedger()
  const before = ledger.replace([{ id: 'a' }, { ...ready('b'), hidden: true }])
  expect(() => ledger.update([ready('a'), ready('missing')])).toThrow(/unknown/i)
  expect(() => ledger.update([ready('a'), ready('a')])).toThrow(/duplicate/i)
  expect(ledger.getSummary()).toEqual(before)
  expect(ledger.update([{ id: 'a', hidden: true }])).toEqual({ total: 2, visibleUnready: 0, allUnready: 1 })
})

it('allows a listener to synchronously publish a newer measurement without losing it', () => {
  const lifecycle = createWorkflowLifecycle(); const ledger = createWorkflowMeasurementLedger(); lifecycle.mount()
  ledger.replace([{ id: 'a' }]); const events: string[] = []
  lifecycle.subscribe(event => { events.push(event.type); if (event.type === 'nodesMeasured') updateWorkflowLifecycleMeasurements(lifecycle, ledger.update([{ id: 'a' }])) })
  updateWorkflowLifecycleMeasurements(lifecycle, ledger.update([ready('a')]))
  expect(events).toEqual(['nodesMeasured', 'changed']); expect(lifecycle.getSnapshot().nodesMeasured).toBe(false)
  lifecycle.dispose(); expect(() => updateWorkflowLifecycleMeasurements(lifecycle, ledger.getSummary())).toThrow(/disposed/i)
})
