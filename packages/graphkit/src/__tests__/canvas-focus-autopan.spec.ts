// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { createWorkflowCanvas } from '../canvas.js';

afterEach(() => { vi.restoreAllMocks(); document.body.replaceChildren(); });
function setup(controlled = false) {
  const host = document.createElement('div'); document.body.append(host);
  const proposals: { x: number; y: number; zoom: number }[] = [];
  const canvas = createWorkflowCanvas(host, { nodes: [
    { id: 'inside', label: 'Inside', position: { x: 10, y: 10 }, width: 20, height: 20 },
    { id: 'outside', label: 'Outside', position: { x: 400, y: 10 }, width: 20, height: 20 },
  ], edges: [] }, { navigation: { controlled, request: value => { proposals.push({ ...value }); return controlled ? 'defer' : 'accept'; } } });
  const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
  Object.defineProperties(root, { clientWidth: { value: 200 }, clientHeight: { value: 100 } });
  const node = (id: string) => host.querySelector<HTMLElement>(`[data-node-id="${id}"]`)!;
  for (const item of [node('inside'), node('outside')]) { const matches = item.matches.bind(item); vi.spyOn(item, 'matches').mockImplementation(selector => selector === ':focus-visible' || matches(selector)); }
  return { host, root, canvas, node, proposals };
}
it('centers an offscreen keyboard-focused node, including End navigation', () => {
  const f = setup(); f.node('inside').focus();
  f.node('inside').dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true, cancelable: true }));
  expect(document.activeElement).toBe(f.node('outside'));
  expect(f.canvas.getViewport()).toEqual({ x: -310, y: 30, zoom: 1 }); f.canvas.destroy();
});
it('preserves partially visible nodes and respects the runtime option and a11y policy', () => {
  const f = setup(); f.canvas.setViewport({ x: -205, y: 0, zoom: 1 }); f.node('outside').focus();
  expect(f.canvas.getViewport().x).toBe(-205);
  f.node('outside').blur(); f.canvas.setViewport({ x: 0, y: 0, zoom: 1 }); f.canvas.setAccessibility({ autoPanOnNodeFocus: false }); f.node('outside').focus();
  expect(f.canvas.getViewport().x).toBe(0);
  f.node('outside').blur(); f.canvas.setAccessibility({ autoPanOnNodeFocus: true, disableKeyboardA11y: true }); f.node('outside').focus();
  expect(f.canvas.getViewport().x).toBe(0); f.canvas.destroy();
});
it('proposes once and does not mutate a deferred controlled viewport', () => {
  const f = setup(true); f.node('outside').focus();
  expect(f.proposals).toEqual([{ x: -310, y: 30, zoom: 1 }]);
  expect(f.canvas.getViewport()).toEqual({ x: 0, y: 0, zoom: 1 }); f.canvas.destroy();
});
it('does not pan when a pointer starts dragging or when focus is not focus-visible', () => {
  const f = setup(); const outside = f.node('outside');
  outside.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }));
  expect(f.canvas.getViewport().x).toBe(0); outside.blur();
  vi.mocked(outside.matches).mockReturnValue(false); outside.focus();
  expect(f.canvas.getViewport().x).toBe(0); f.canvas.destroy();
});
