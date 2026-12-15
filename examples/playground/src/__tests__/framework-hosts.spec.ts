// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { mountJavaScriptHost, mountReactHost, mountVueHost } from '../../demo/framework-hosts';
import { createWorkflowRendererRegistry, type WorkflowCanvasRendererContext } from '@beehexa/graphkit';

const graph = { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }], edges: [] };
const invalid = { ...graph, nodes: [...graph.nodes, ...graph.nodes] };

describe('framework canvas host updates', () => {
  it('rejects Vue disposal if a renderer fails to dispose and still removes the canvas', async () => {
    const container = document.createElement('div'); document.body.append(container);
    const failure = new Error('renderer disposal failed');
    const registry = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(vi.fn());
    registry.register('node', 'custom', () => ({ update() {}, dispose() { throw failure; } }));
    const host = mountVueHost(container, { nodes: [{ ...graph.nodes[0]!, type: 'custom' }], edges: [] }, { renderers: registry });
    await host.ready;
    await expect(host.dispose()).rejects.toBe(failure);
    expect(container.querySelector('.graphkit-canvas')).toBeNull();
    await expect(host.dispose()).rejects.toBe(failure);
    container.remove();
  });
  it.each([['JavaScript', mountJavaScriptHost], ['Vue', mountVueHost], ['React', mountReactHost]] as const)(
    '%s reports invalid updates and remains usable', async (_name, mount) => {
      const container = document.createElement('div'); document.body.append(container);
      const host = mount(container, graph, {});
      try {
        await host.ready;
        await expect(host.update(invalid)).rejects.toThrow(/duplicate/i);
        await expect(host.update({ ...graph, nodes: [{ ...graph.nodes[0]!, label: 'Updated' }] })).resolves.toBeUndefined();
        expect(container.querySelector('[data-node-id="a"]')?.textContent).toContain('Updated');
      } finally { await host.dispose(); container.remove(); }
      await expect(host.update(graph)).rejects.toThrow(/unmounted|destroyed/i);
    },
  );
});

it.each([['JavaScript', mountJavaScriptHost], ['Vue', mountVueHost], ['React', mountReactHost]] as const)(
  '%s keeps controlled selection pending until host graph update', async (_name, mount) => {
    const container = document.createElement('div'); document.body.append(container);
    const proposals: import('@beehexa/graphkit').WorkflowCanvasGraph[] = [];
    const host = mount(container, graph, { controlled: { nodes: true }, onChange: next => { proposals.push(next); } });
    try {
      await host.ready;
      const node = container.querySelector<HTMLElement>('[data-node-id="a"]')!;
      node.click();
      expect(proposals).toHaveLength(1);
      expect(proposals[0]!.nodes[0]!.selected).toBe(true);
      expect(node.getAttribute('aria-selected')).toBe('false');
      await host.update(proposals[0]!);
      expect(container.querySelector('[data-node-id="a"]')?.getAttribute('aria-selected')).toBe('true');
    } finally { await host.dispose(); container.remove(); }
  },
);
