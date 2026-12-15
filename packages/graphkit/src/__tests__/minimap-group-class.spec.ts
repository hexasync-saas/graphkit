// @vitest-environment jsdom
// Source parity (workflow-canvas/src/vue/minimap.ts nodeClassName): a node that is some node's
// parent carries a group class hook (source `wf-mm--group`; vanilla `graphkit-minimap-group`).
import { expect, it } from 'vitest';
import { createWorkflowMinimap, type MinimapState } from '../minimap.js';

const state: MinimapState = {
  nodes: [
    { id: 'group', position: { x: 0, y: 0 }, width: 80, height: 80 },
    { id: 'child', parentId: 'group', position: { x: 10, y: 10 }, width: 20, height: 20 },
    { id: 'other', position: { x: 100, y: 0 }, width: 20, height: 20 },
  ],
  viewport: { x: 0, y: 0, zoom: 1 }, pane: { width: 100, height: 100 },
};
const classes = (host: HTMLElement, id: string) => host.querySelector(`[data-minimap-node="${id}"]`)!.getAttribute('class')!.split(/\s+/);

it.each([
  ['built-in nodes', {}],
  ['custom renderer nodes', { nodeRenderer: () => ({ update() {}, dispose() {} }) }],
])('marks parent nodes with the group class for %s', (_name, extra) => {
  const host = document.createElement('div'); document.body.append(host);
  const map = createWorkflowMinimap(host, state, { autoHide: false, onViewportChange() {}, ...extra });
  try {
    expect(classes(host, 'group')).toContain('graphkit-minimap-group');
    expect(classes(host, 'child')).not.toContain('graphkit-minimap-group');
    expect(classes(host, 'other')).not.toContain('graphkit-minimap-group');
    map.update({ ...state, nodes: state.nodes.filter(n => n.id !== 'child') });
    expect(classes(host, 'group')).not.toContain('graphkit-minimap-group');
  } finally { map.destroy(); host.remove(); }
});
