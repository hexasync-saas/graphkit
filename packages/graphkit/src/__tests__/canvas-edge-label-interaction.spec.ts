// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest';
import { createWorkflowCanvas, type WorkflowCanvasOptions } from '../canvas.js';

afterEach(() => document.body.replaceChildren());
function fixture(options: WorkflowCanvasOptions = {}) {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [
    { id: 'a', label: 'A', position: { x: 0, y: 0 } }, { id: 'b', label: 'B', position: { x: 300, y: 0 } },
  ], edges: [
    { id: 'first', source: 'a', target: 'b', label: 'First', labelShowBg: true },
    { id: 'second', source: 'a', target: 'b', label: 'Second', labelShowBg: true },
    { id: 'locked', source: 'a', target: 'b', label: 'Locked', labelShowBg: true, selectable: false },
  ] }, { jumps: false, ...options });
  return { host, canvas };
}
const click = (element: Element, ctrlKey = false) => element.dispatchEvent(new MouseEvent('click', { bubbles: true, ctrlKey }));

it('selects from text and background, emits edge events, and honors additive and nonselectable policy', () => {
  const { host, canvas } = fixture();
  const events: string[] = []; canvas.on('edgeClick', event => { if (event.target.kind === 'edge') events.push(event.target.edge.id); });
  const text = (id: string) => host.querySelector(`[data-edge-label="${id}"]`)!;
  const bg = (id: string) => host.querySelector(`[data-edge-label-background="${id}"]`)!;
  try {
    click(text('first')); expect(canvas.getSelectedEdges().map(edge => edge.id)).toEqual(['first']);
    click(bg('second'), true); expect(canvas.getSelectedEdges().map(edge => edge.id)).toEqual(['first', 'second']);
    click(bg('locked')); expect(canvas.getSelectedEdges().map(edge => edge.id)).toEqual(['first', 'second']);
    expect(events).toEqual(['first', 'second', 'locked']);
  } finally { canvas.destroy(); }
});

it('proposes rather than commits label selection in controlled mode', () => {
  const { host, canvas } = fixture({ controlled: { edges: true } });
  const proposals: string[] = []; canvas.graphState.subscribeProposals(proposal => proposals.push(proposal.collection));
  try {
    click(host.querySelector('[data-edge-label-background="first"]')!);
    expect(canvas.getSelectedEdges()).toEqual([]); expect(proposals).toContain('edges');
  } finally { canvas.destroy(); }
});

it('restores label hit behavior after a host removes a pointer-events style override', () => {
  const { host, canvas } = fixture();
  try {
    canvas.graphState.updateEdge('first', { labelStyle: { pointerEvents: 'none' }, labelBgStyle: { pointerEvents: 'none' } });
    const text = host.querySelector<SVGElement>('[data-edge-label="first"]')!;
    const bg = host.querySelector<SVGElement>('[data-edge-label-background="first"]')!;
    expect(text.style.pointerEvents).toBe('none'); expect(bg.style.pointerEvents).toBe('none');
    canvas.graphState.updateEdge('first', { labelStyle: {}, labelBgStyle: {} });
    expect(text.style.pointerEvents.toLowerCase()).toBe('visiblepainted'); expect(bg.style.pointerEvents.toLowerCase()).toBe('visiblepainted');
  } finally { canvas.destroy(); }
});
