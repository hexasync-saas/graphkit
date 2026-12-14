import { createWorkflowCanvas } from '../src/canvas.js';
// Story 6.3 F27: keyboard-only jump, overflow list and trace, end to end in one integrated canvas.
// traceOnSelect defaults to true (decision 7, source lifecycle.ts:754). The default run omits the option, so it asserts
// the default; `?trace=true` sets it explicitly (TRACE=true in the runner).
const host = document.querySelector<HTMLElement>('#host')!; host.style.cssText = 'width:800px;height:600px;position:relative';
const nodes = [{ id: 'a', label: 'A', position: { x: 50, y: 30 }, width: 100, height: 50 }, { id: 'target', label: 'Target', position: { x: 1600, y: 30 }, width: 80, height: 50 }, { id: 'near', label: 'Near', position: { x: 300, y: 300 }, width: 80, height: 50 }];
const edges = [...Array.from({ length: 12 }, (_, i) => ({ id: `e${i}`, source: 'a', target: 'target', label: `L${i}` })), { id: 'n', source: 'a', target: 'near' }];
const traceParam = new URLSearchParams(location.search).get('trace');
const canvas = createWorkflowCanvas(host, { nodes, edges }, { jumpThreshold: 100, ...(traceParam === null ? {} : { traceOnSelect: traceParam === 'true' }) });
const q = (s: string) => host.querySelector<HTMLElement>(s);
const frames = () => new Promise<void>(r => requestAnimationFrame(() => requestAnimationFrame(() => r())));
Object.assign(window, { fixture: {
  frames,
  ready: () => !!q('[data-jump-overflow]'),
  focus: (selector: string) => { const el = q(selector); el?.focus(); return document.activeElement === el; },
  focusNode: (id: string) => { const el = q(`[data-id="${id}"]`) ?? q(`[data-node-id="${id}"]`); el?.focus(); return !!el && document.activeElement === el; },
  read: () => { const trigger = q('[data-jump-overflow]'); const list = q('[data-jump-list=outgoing]'); const active = document.activeElement as HTMLElement | null; const trace = q('[data-workflow-trace]');
    return { expanded: trigger?.getAttribute('aria-expanded') ?? null, listHidden: list?.hidden ?? null, listCount: list?.children.length ?? 0, overflowText: trigger?.textContent ?? null,
      active: active ? { jump: active.dataset.jump ?? null, overflow: active.hasAttribute('data-jump-overflow'), back: active.hasAttribute('data-jump-back'), trace: active.closest('[data-workflow-trace]') !== null, direction: active.dataset.traceDirection ?? null, tag: active.tagName, id: active.dataset.id ?? active.dataset.nodeId ?? null } : null,
      viewport: canvas.getViewport(), selected: canvas.getSelectedNodes().map(n => n.id), traceVisible: !!trace && !trace.hidden && trace.getClientRects().length > 0, traceId: q('[data-trace-id]')?.textContent ?? null,
      traceOut: q('[data-trace-direction=out]')?.getAttribute('aria-pressed') ?? null, traceIn: q('[data-trace-direction=in]')?.getAttribute('aria-pressed') ?? null, back: !!q('[data-jump-back]'), traced: [...host.querySelectorAll('[data-traced=true]')].map(e => (e as HTMLElement).dataset.nodeId ?? (e as HTMLElement).dataset.id).filter(Boolean).sort() } },
  destroy: () => canvas.destroy() } });
document.querySelector('#result')!.textContent = 'ready';
