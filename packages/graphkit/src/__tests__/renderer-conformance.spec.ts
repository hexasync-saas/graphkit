// @vitest-environment jsdom
// The renderer contract (AD-3) against core's framework-free renderer. Framework bindings run the same suite,
// `describeWorkflowRendererConformance`, with their own probe.
import { describe, expect, it } from 'vitest';
import { createWorkflowDomRenderer } from '../renderer-contract.js';
import { createWorkflowRendererRegistry } from '../renderer-registry.js';
import type { WorkflowCanvasRendererContext } from '../canvas.js';
import { describeWorkflowRendererConformance, type WorkflowRendererConformanceBinding } from './renderer-conformance.js';

const labelOf = (context: WorkflowCanvasRendererContext) => (context.state as { label?: string }).label ?? '';

const vanilla: WorkflowRendererConformanceBinding = {
  name: 'vanilla (createWorkflowDomRenderer)',
  probe: () => createWorkflowDomRenderer<WorkflowCanvasRendererContext>((context, document) => {
    const probe = document.createElement('button'); probe.type = 'button'; probe.dataset.graphkitProbe = ''; probe.textContent = labelOf(context);
    let current = context;
    const click = (event: MouseEvent) => { event.stopPropagation(); current.commands.selectNode(current.id); };
    probe.addEventListener('click', click);
    return {
      node: probe,
      update(next) { current = next; probe.textContent = labelOf(next); },
      dispose() { probe.removeEventListener('click', click); },
    };
  }),
};

/** The vue and react bindings (G6) run the same suite from their own packages, or join this list. */
const bindings: readonly WorkflowRendererConformanceBinding[] = [vanilla];

for (const binding of bindings) describeWorkflowRendererConformance(binding);

describe('createWorkflowDomRenderer without an update', () => {
  it('draws again on update, replacing its node in place, and disposes once', () => {
    const element = document.createElement('div'); const sibling = document.createElement('i'); element.append(sibling);
    let draws = 0; let releases = 0;
    const mount = createWorkflowDomRenderer<WorkflowCanvasRendererContext>((context, document) => { draws++; const span = document.createElement('span'); span.textContent = labelOf(context); return { node: span, dispose: () => { releases++; } }; });
    const context = (label: string) => ({ id: 'n', type: 't', state: { id: 'n', label, position: { x: 0, y: 0 } }, geometry: { x: 0, y: 0, width: 1, height: 1 }, commands: { selectNode() {}, requestMeasurement() {} } }) as WorkflowCanvasRendererContext;
    const mounted = mount(element, context('A'));
    expect(element.innerHTML).toBe('<i></i><span>A</span>');
    mounted.update(context('B'));
    expect(element.innerHTML).toBe('<i></i><span>B</span>');
    expect([draws, releases]).toEqual([2, 1]);
    mounted.dispose(); mounted.dispose(); mounted.update(context('C'));
    expect(element.innerHTML).toBe('<i></i>');
    expect([draws, releases]).toEqual([2, 2]);
  });

  it('accepts a bare node and registers like any renderer factory', () => {
    const registry = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(() => {});
    const mount = createWorkflowDomRenderer<WorkflowCanvasRendererContext>((context, document) => document.createTextNode(labelOf(context)));
    registry.register('node', 'text', mount);
    const element = document.createElement('div');
    const handle = registry.mount('node', 'text', element, { id: 'n', type: 'text', state: { id: 'n', label: 'Plain', position: { x: 0, y: 0 } }, geometry: { x: 0, y: 0, width: 1, height: 1 }, commands: { selectNode() {}, requestMeasurement() {} } } as WorkflowCanvasRendererContext);
    expect(element.textContent).toBe('Plain');
    handle.dispose();
    expect(element.textContent).toBe('');
  });
});
