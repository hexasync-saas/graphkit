import { createWorkflowCanvas } from '../src/canvas.js';
const host = document.querySelector<HTMLElement>('#host')!; const mode = document.documentElement.dataset.mode ?? 'error';
let nested = false; let failed = false; const outcomes: string[] = []; const errors: string[] = [];
const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 40, height: 40 }], edges: [] }, {
  viewerActions: {
    dockRenderer: () => ({ update(context) {
      if (mode === 'error' && context.layoutPending && !failed) { failed = true; throw new Error('dock update failed'); }
      if (mode === 'reentry' && context.layoutPending && !nested) { nested = true; [...host.querySelectorAll('button')].find(button => button.textContent === 'Retry layout')?.click(); }
    }, dispose() {} }),
    onError: error => errors.push(String(error)), onLayoutOutcome: outcome => outcomes.push(outcome),
  },
});
if (mode === 'reentry') canvas.setStatus({ loading: false, layoutPending: false, firstLayoutComplete: true, layoutFailure: 'error' });
const button = host.querySelector<HTMLButtonElement>('button[title="Auto layout"]')!;
Object.assign(window, { probe: { point() { const r = button.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, read() { return { nested, outcomes, errors, disabled: button.disabled }; }, destroy() { canvas.destroy(); } } });
