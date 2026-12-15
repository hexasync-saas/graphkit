// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { createWorkflowMinimap, type MinimapState, type WorkflowMinimapNodeContext } from '../minimap.js';

const state: MinimapState = {
  nodes: [
    { id: 'group', position: { x: 0, y: 0 }, width: 80, height: 80 },
    { id: 'child', parentId: 'group', position: { x: 10, y: 10 }, width: 20, height: 20, hidden: true },
    { id: 'other', position: { x: 100, y: 0 }, width: 20, height: 20 },
  ],
  viewport: { x: 0, y: 0, zoom: 1 }, pane: { width: 100, height: 100 },
};

it('uses source theme variables for frames, nodes, selection and mask', () => {
  const host = document.createElement('div'); document.body.append(host);
  const map = createWorkflowMinimap(host, state, { autoHide: false, onViewportChange() {} });
  const outline = (id: string) => host.querySelector(`[data-minimap-node="${id}"] path`)!;
  try {
    expect(outline('group').getAttribute('fill')).toBe('var(--graphkit-group-bg, var(--bh-diagram-node-fill))');
    expect(outline('group').getAttribute('stroke')).toBe('var(--graphkit-group-border, var(--bh-diagram-node-border))');
    expect(outline('group').getAttribute('stroke-width')).toBe('2');
    expect(outline('group').hasAttribute('vector-effect')).toBe(false);
    expect(outline('other').getAttribute('fill')).toBe('var(--graphkit-minimap-node, var(--bh-diagram-node-fill))');
    expect(host.querySelector('[data-minimap-mask]')!.getAttribute('fill')).toBe('var(--graphkit-minimap-mask, var(--bh-color-surface-scrim))');
    map.update({ ...state, nodes: state.nodes.map(node => node.id === 'group' ? { ...node, selected: true } : node) });
    expect(outline('group').getAttribute('stroke')).toBe('var(--graphkit-minimap-selected, var(--graphkit-accent, var(--bh-color-border-selected)))');
    expect(outline('group').getAttribute('stroke-width')).toBe('6');
    expect(outline('group').hasAttribute('vector-effect')).toBe(false);
    map.update({ ...state, nodes: state.nodes.filter(node => node.id !== 'child') });
    expect(outline('group').getAttribute('fill')).toBe('var(--graphkit-minimap-node, var(--bh-diagram-node-fill))');
    map.update(state);
    map.setOptions({ nodeColor: 'red', nodeStrokeColor: 'green', nodeStrokeWidth: 4, maskColor: 'blue' });
    expect(outline('group').getAttribute('fill')).toBe('red');
    expect(outline('group').getAttribute('stroke')).toBe('green');
    expect(outline('group').getAttribute('stroke-width')).toBe('4');
    expect(outline('group').getAttribute('vector-effect')).toBe('non-scaling-stroke');
    expect(host.querySelector('[data-minimap-mask]')!.getAttribute('fill')).toBe('blue');
    map.update({ ...state, nodes: state.nodes.filter(node => node.id !== 'child') });
    expect(outline('group').getAttribute('fill')).toBe('red');
  } finally { map.destroy(); host.remove(); }
});

it('provides frame defaults to a custom renderer and honours host overrides', () => {
  const host = document.createElement('div'); document.body.append(host);
  let context: WorkflowMinimapNodeContext | undefined;
  const map = createWorkflowMinimap(host, state, { autoHide: false, onViewportChange() {}, nodeRenderer(_group, value) {
    if (value.node.id === 'group') context = value;
    return { update(next) { if (next.node.id === 'group') context = next; }, dispose() {} };
  } });
  try {
    expect(context).toMatchObject({ isParent: true, color: 'var(--graphkit-group-bg, var(--bh-diagram-node-fill))', strokeColor: 'var(--graphkit-group-border, var(--bh-diagram-node-border))', strokeWidth: 2 });
    map.update({ ...state, nodes: state.nodes.map(node => node.id === 'group' ? { ...node, selected: true } : node) });
    expect(context).toMatchObject({ strokeWidth: 6 });
    map.setOptions({ nodeColor: 'red', nodeStrokeColor: 'green', nodeStrokeWidth: 3 });
    expect(context).toMatchObject({ color: 'red', strokeColor: 'green', strokeWidth: 3 });
  } finally { map.destroy(); host.remove(); }
});
