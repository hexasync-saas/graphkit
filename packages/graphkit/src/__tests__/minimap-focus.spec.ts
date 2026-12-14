// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createWorkflowMinimap, type MinimapState } from '../minimap.js';

const outside: MinimapState = { nodes: [{ id: 'a', position: { x: 500, y: 0 }, width: 50, height: 50 }], viewport: { x: 0, y: 0, zoom: 1 }, pane: { width: 100, height: 100 } };
const inside: MinimapState = { ...outside, nodes: [{ ...outside.nodes[0]!, position: { x: 10, y: 10 } }] };
function setup() {
  const canvas = document.createElement('div'); canvas.className = 'graphkit-canvas'; canvas.tabIndex = 0;
  const host = document.createElement('div'); canvas.append(host); document.body.append(canvas);
  const minimap = createWorkflowMinimap(host, outside, { onViewportChange() {} });
  return { canvas, root: host.firstElementChild as HTMLElement, minimap };
}
afterEach(() => { document.body.replaceChildren(); vi.restoreAllMocks(); });

describe('minimap focus when hidden or destroyed', () => {
  it('ignores a keydown without key when minimap pan is disabled', () => {
    const f = setup(); f.minimap.setOptions({ pannable: false });
    const error = vi.fn((event: ErrorEvent) => event.preventDefault()); window.addEventListener('error', error);
    const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'key', { value: undefined });
    try { f.root.dispatchEvent(event); expect(error).not.toHaveBeenCalled(); expect(event.defaultPrevented).toBe(false); }
    finally { window.removeEventListener('error', error); f.minimap.destroy(); }
  });
  it('returns focus to the canvas when automatic hiding follows a viewport update', () => {
    const f = setup(); f.root.focus(); f.minimap.update(inside);
    expect(f.root.hidden).toBe(true); expect(document.activeElement).toBe(f.canvas); f.minimap.destroy();
  });
  it('handles an invalid pane and destroy, without stealing focus from another element', () => {
    const f = setup(); const other = document.createElement('button'); document.body.append(other); other.focus();
    f.minimap.update({ ...outside, pane: { width: 0, height: 0 } }); expect(document.activeElement).toBe(other);
    f.minimap.update(outside); f.root.focus(); f.minimap.destroy(); expect(document.activeElement).toBe(f.canvas);
  });
  it('preserves a newer visible update triggered while returning focus', () => {
    const f = setup(); f.root.focus(); f.canvas.addEventListener('focus', () => f.minimap.update(outside), { once: true });
    f.minimap.update(inside); expect(f.root.hidden).toBe(false); expect(document.activeElement).toBe(f.canvas); f.minimap.destroy();
  });
  it('does not focus a disconnected or non-focusable fallback', () => {
    const f = setup(); f.root.focus(); f.canvas.tabIndex = -1; const focus = vi.spyOn(f.canvas, 'focus');
    f.minimap.update(inside); expect(focus).not.toHaveBeenCalled(); f.minimap.destroy();
  });
});
it.each(['open', 'closed'] as const)('restores canvas focus from a minimap inside a %s shadow root', mode => {
  const host = document.createElement('div'); document.body.append(host); const shadow = host.attachShadow({ mode }); const canvas = document.createElement('div'); canvas.className = 'graphkit-canvas'; canvas.tabIndex = 0; const mapHost = document.createElement('div'); canvas.append(mapHost); shadow.append(canvas);
  const minimap = createWorkflowMinimap(mapHost, outside, { onViewportChange() {} }); const root = mapHost.firstElementChild as HTMLElement; root.focus(); expect(shadow.activeElement).toBe(root); expect(document.activeElement).toBe(host);
  minimap.update(inside); expect(root.hidden).toBe(true); expect(shadow.activeElement).toBe(canvas); minimap.update(outside); root.focus(); minimap.destroy(); expect(shadow.activeElement).toBe(canvas);
});
