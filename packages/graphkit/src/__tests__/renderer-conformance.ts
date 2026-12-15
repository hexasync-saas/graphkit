// The renderer conformance suite (AD-3): one set of cases that every binding's renderer must pass, parameterised by
// binding. Core runs it against its framework-free renderer (renderer-conformance.spec.ts); a framework binding runs
// the same function from its own spec with its own probe.
import { describe, expect, it, vi } from 'vitest';
import { createWorkflowCanvas, type WorkflowCanvasNode, type WorkflowCanvasRendererContext } from '../canvas.js';
import type { WorkflowRendererMount } from '../renderer-contract.js';
import { createWorkflowRendererRegistry } from '../renderer-registry.js';

export interface WorkflowRendererConformanceBinding {
  readonly name: string;
  /**
   * A node renderer built with the binding. It draws one element marked `data-graphkit-probe` whose text is the node
   * label (`context.state.label`), patches that element in place on `update`, and on a click calls
   * `context.commands.selectNode(context.id)` from the newest context.
   */
  probe(): WorkflowRendererMount<WorkflowCanvasRendererContext>;
  /** Resolves once the framework has applied pending renders. Omit when rendering is synchronous. */
  settle?(): Promise<void> | void;
}

const contextOf = (label: string, selectNode: (id: string) => void = () => {}, id = 'probe-node'): WorkflowCanvasRendererContext => ({
  id, type: 'probe', state: { id, label, position: { x: 0, y: 0 } } as WorkflowCanvasNode,
  geometry: { x: 0, y: 0, width: 120, height: 40 }, commands: { selectNode, requestMeasurement() {} },
});
const probeIn = (element: Element) => [...element.querySelectorAll<HTMLElement>('[data-graphkit-probe]')];
const attributesOf = (element: Element) => [...element.attributes].map(attribute => `${attribute.name}=${attribute.value}`);

/** Register the conformance cases for one binding. Needs a DOM environment. */
export function describeWorkflowRendererConformance(binding: WorkflowRendererConformanceBinding): void {
  const settle = async () => { await binding.settle?.(); };
  const host = () => { const parent = document.createElement('section'); const element = document.createElement('div'); element.className = 'owned-by-canvas'; element.setAttribute('data-slot', 'node'); parent.append(element); document.body.append(parent); return { parent, element }; };

  describe(`renderer contract: ${binding.name}`, () => {
    it('mounts its content inside the element it is given, and changes nothing else', async () => {
      const { parent, element } = host(); const before = attributesOf(element);
      const mounted = binding.probe()(element, contextOf('Alpha')); await settle();
      try {
        expect(probeIn(element).map(probe => probe.textContent)).toEqual(['Alpha']);
        expect(attributesOf(element)).toEqual(before);
        expect([...parent.children]).toEqual([element]);
        expect(element.parentElement).toBe(parent);
      } finally { mounted.dispose(); parent.remove(); }
    });

    it('updates in place with each newer context', async () => {
      const { parent, element } = host();
      const mounted = binding.probe()(element, contextOf('Alpha')); await settle();
      try {
        const probe = probeIn(element)[0]!;
        mounted.update(contextOf('Beta')); await settle();
        mounted.update(contextOf('Gamma')); await settle();
        expect(probeIn(element)).toEqual([probe]);
        expect(probe.textContent).toBe('Gamma');
      } finally { mounted.dispose(); parent.remove(); }
    });

    it('calls the commands of the newest context', async () => {
      const { parent, element } = host(); const first = vi.fn(); const newest = vi.fn();
      const mounted = binding.probe()(element, contextOf('Alpha', first)); await settle();
      try {
        mounted.update(contextOf('Alpha', newest)); await settle();
        probeIn(element)[0]!.click(); await settle();
        expect(newest).toHaveBeenCalledTimes(1); expect(newest).toHaveBeenCalledWith('probe-node');
        expect(first).not.toHaveBeenCalled();
      } finally { mounted.dispose(); parent.remove(); }
    });

    it('removes everything it added on dispose, and stops reacting', async () => {
      const { parent, element } = host(); const selectNode = vi.fn();
      const mounted = binding.probe()(element, contextOf('Alpha', selectNode)); await settle();
      const probe = probeIn(element)[0]!;
      mounted.dispose(); await settle();
      try {
        expect(element.childNodes).toHaveLength(0);
        probe.click(); await settle();
        expect(selectNode).not.toHaveBeenCalled();
        expect([...parent.children]).toEqual([element]);
      } finally { parent.remove(); }
    });

    it('keeps two mounts of one renderer independent', async () => {
      const first = host(); const second = host(); const mount = binding.probe();
      const a = mount(first.element, contextOf('Alpha', () => {}, 'a')); const b = mount(second.element, contextOf('Beta', () => {}, 'b')); await settle();
      try {
        a.update(contextOf('Alpha 2', () => {}, 'a')); await settle();
        expect(probeIn(second.element)[0]!.textContent).toBe('Beta');
        a.dispose(); await settle();
        b.update(contextOf('Beta 2', () => {}, 'b')); await settle();
        expect(probeIn(first.element)).toEqual([]);
        expect(probeIn(second.element).map(probe => probe.textContent)).toEqual(['Beta 2']);
      } finally { b.dispose(); first.parent.remove(); second.parent.remove(); }
    });

    it('draws custom nodes on a live canvas: one mount per node, updates with the graph, one dispose on destroy', async () => {
      const container = document.createElement('div'); document.body.append(container);
      const counts = { mount: 0, update: 0, dispose: 0 }; const probe = binding.probe();
      const registry = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(failure => { throw failure.error; });
      registry.register('node', 'probe', (element, context) => {
        counts.mount++; const mounted = probe(element, context);
        return { update(next) { counts.update++; mounted.update(next); }, dispose() { counts.dispose++; mounted.dispose(); } };
      });
      const canvas = createWorkflowCanvas(container, { nodes: [{ id: 'a', label: 'Alpha', type: 'probe', position: { x: 0, y: 0 } }, { id: 'b', label: 'Beta', type: 'probe', position: { x: 240, y: 0 } }], edges: [{ id: 'ab', source: 'a', target: 'b' }] }, { renderers: registry });
      try {
        await settle();
        expect(probeIn(container).map(item => item.textContent).sort()).toEqual(['Alpha', 'Beta']);
        expect(counts.mount).toBe(2);
        const snapshot = canvas.getSnapshot();
        canvas.setGraph({ ...snapshot, nodes: snapshot.nodes.map(node => node.id === 'a' ? { ...node, label: 'Alpha 2' } : node) }); await settle();
        expect(probeIn(container).map(item => item.textContent).sort()).toEqual(['Alpha 2', 'Beta']);
        expect(counts.mount).toBe(2);
        expect(counts.update).toBeGreaterThan(0);
        probeIn(container).find(item => item.textContent === 'Beta')!.click(); await settle();
        expect(canvas.getSelectedNodes().map(node => node.id)).toEqual(['b']);
      } finally {
        canvas.destroy(); await settle(); container.remove();
      }
      expect(counts.dispose).toBe(2);
      expect(probeIn(container)).toEqual([]);
    });
  });
}
