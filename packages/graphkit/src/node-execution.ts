import type { WorkflowNodeCardLook } from './node-card.js';

type State = NonNullable<WorkflowNodeCardLook['execution']>['state'];
interface Presentation { stroke?: string; fill?: string; title?: string; description?: string; ink?: string; dash?: string; focusedWidth?: boolean }
/** Beehexa workflow execution roles; undefined properties retain the node's normal theme. */
const presentations: Partial<Record<State, Presentation>> = {
  ranOk: { stroke: 'var(--bh-diagram-state-ran-ok)', fill: 'var(--bh-diagram-ran-ok-fill)', ink: 'var(--bh-diagram-state-ran-ok)', focusedWidth: true },
  ranFailed: { stroke: 'var(--bh-diagram-fail-stroke)', fill: 'var(--bh-diagram-fail-fill)', title: 'var(--bh-diagram-fail-title)', description: 'var(--bh-diagram-fail-desc)', focusedWidth: true },
  neverReached: { stroke: 'var(--bh-diagram-unreached-stroke)', fill: 'var(--bh-diagram-unreached-fill)', title: 'var(--bh-diagram-unreached-title)', description: 'var(--bh-diagram-unreached-desc)' },
  branchNotTaken: { stroke: 'var(--bh-diagram-nottaken-stroke)', fill: 'var(--bh-diagram-nottaken-fill)', title: 'var(--bh-diagram-nottaken-title)', description: 'var(--bh-diagram-nottaken-desc)', dash: '6 3' },
  reached: { stroke: 'var(--bh-diagram-log-reached)', ink: 'var(--bh-diagram-log-reached)', focusedWidth: true },
  unfinished: { stroke: 'var(--bh-diagram-log-unfinished)', ink: 'var(--bh-diagram-log-unfinished)', dash: '4 3', focusedWidth: true },
};
export function workflowNodeExecutionPresentation(state: State | undefined): Presentation {
  return state && Object.hasOwn(presentations, state) ? presentations[state]! : {};
}
