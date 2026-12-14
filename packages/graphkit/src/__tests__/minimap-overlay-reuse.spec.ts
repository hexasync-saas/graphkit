// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { createWorkflowMinimap, type MinimapState } from '../minimap.js';

const initial: MinimapState = { nodes: [{ id: 'a', position: { x: 0, y: 0 }, width: 20, height: 20 }], viewport: { x: 0, y: 0, zoom: 1 }, pane: { width: 100, height: 100 } };

it('updates the decorative viewport overlays in place and restores host mutations', () => {
  const host = document.createElement('div'); document.body.append(host);
  const map = createWorkflowMinimap(host, initial, { autoHide: false, onViewportChange() {} });
  const svg = host.querySelector('svg')!; const mask = svg.querySelector('[data-minimap-mask]')!; const viewport = svg.querySelector('[data-minimap-viewport]')!;
  const observer = new MutationObserver(() => {}); observer.observe(svg, { attributes: true, childList: true, subtree: true });
  try {
    map.update({ ...initial, viewport: { x: -10, y: 0, zoom: 2 } });
    expect(svg.querySelector('[data-minimap-mask]')).toBe(mask); expect(svg.querySelector('[data-minimap-viewport]')).toBe(viewport);
    expect(viewport.getAttribute('x')).toBe('5'); expect(viewport.getAttribute('width')).toBe('50');
    expect([...svg.children].slice(-2)).toEqual([mask, viewport]);
    observer.takeRecords(); map.update({ ...initial, viewport: { x: -10, y: 0, zoom: 2 } });
    expect(observer.takeRecords().filter(record => record.target === mask || record.target === viewport)).toEqual([]);
    mask.setAttribute('data-host', 'x'); mask.setAttribute('constructor', 'x'); mask.append(document.createElementNS('http://www.w3.org/2000/svg', 'title'));
    viewport.setAttribute('rx', '99'); viewport.setAttribute('data-host', 'x');
    map.update(initial);
    expect(mask.hasAttribute('data-host')).toBe(false); expect(mask.hasAttribute('constructor')).toBe(false); expect(mask.childNodes).toHaveLength(0);
    expect(viewport.hasAttribute('data-host')).toBe(false); expect(viewport.hasAttribute('rx')).toBe(false);
    mask.remove(); map.update(initial); expect(svg.querySelector('[data-minimap-mask]')).not.toBe(mask);
  } finally { observer.disconnect(); map.destroy(); host.remove(); }
});

it('preserves overlay order when switching renderer modes and recreates them after an empty graph', () => {
  const host = document.createElement('div'); document.body.append(host);
  const map = createWorkflowMinimap(host, initial, { autoHide: false, onViewportChange() {} });
  try {
    const svg = host.querySelector('svg')!; const mask = svg.querySelector('[data-minimap-mask]')!; const viewport = svg.querySelector('[data-minimap-viewport]')!;
    map.setOptions({ nodeRenderer: () => ({ update() {}, dispose() {} }) });
    expect([...svg.children].slice(-2)).toEqual([mask, viewport]);
    map.setOptions({ nodeRenderer: null }); expect([...svg.children].slice(-2)).toEqual([mask, viewport]);
    map.update({ ...initial, nodes: [] }); expect(svg.children).toHaveLength(0);
    map.update(initial); expect(svg.querySelector('[data-minimap-mask]')).not.toBe(mask); expect(svg.querySelector('[data-minimap-viewport]')).not.toBe(viewport);
  } finally { map.destroy(); host.remove(); }
});

it('uses the latest viewport when a custom node renderer updates reentrantly', () => {
  const host = document.createElement('div'); document.body.append(host);
  let reenter = false; let map: ReturnType<typeof createWorkflowMinimap>;
  map = createWorkflowMinimap(host, initial, { autoHide: false, onViewportChange() {}, nodeRenderer: () => ({ update() {
    if (reenter) { reenter = false; map.update({ ...initial, viewport: { x: -30, y: 0, zoom: 2 } }); }
  }, dispose() {} }) });
  try {
    const viewport = host.querySelector('[data-minimap-viewport]')!; reenter = true;
    map.update({ ...initial, viewport: { x: -10, y: 0, zoom: 2 } });
    expect(host.querySelector('[data-minimap-viewport]')).toBe(viewport); expect(viewport.getAttribute('x')).toBe('15');
  } finally { map.destroy(); host.remove(); }
});
