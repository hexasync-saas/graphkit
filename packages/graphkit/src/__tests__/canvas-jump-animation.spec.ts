// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createWorkflowCanvas, type WorkflowCanvas } from '../canvas.js';

const mounted: Array<{ canvas: WorkflowCanvas; host: HTMLElement }> = [];
function fixture(navigation: { jumpAnimation: boolean; controlled?: boolean; request?: () => 'defer' }) {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [
    { id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 100, height: 50 },
    { id: 'b', label: 'B', position: { x: 500, y: 0 }, width: 100, height: 50 },
    { id: 'c', label: 'C', position: { x: 900, y: 0 }, width: 100, height: 50 },
  ], edges: [] }, { navigation });
  mounted.push({ canvas, host });
  const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
  Object.defineProperties(root, { clientWidth: { value: 800 }, clientHeight: { value: 600 } });
  return { canvas, host, root };
}
afterEach(() => { for (const { canvas, host } of mounted.splice(0)) { canvas.destroy(); host.remove(); } vi.restoreAllMocks(); });

describe('jump animation', () => {
  it('keeps a replacement jump started by a viewport start listener', () => {
    const f = fixture({ jumpAnimation: true }); let now = 0; let sequence = 0;
    const frames = new Map<number, FrameRequestCallback>();
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation(callback => { frames.set(++sequence, callback); return sequence; });
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(id => { frames.delete(id); });
    const phases: string[] = []; let replaced = false;
    f.canvas.on('viewport', event => { phases.push(`${event.type}:${event.session}`); if (event.type === 'start' && !replaced) { replaced = true; f.canvas.focusNode('c'); } });
    f.canvas.focusNode('b'); expect(frames.size).toBe(1);
    now = 450; const pending = [...frames.values()]; frames.clear(); pending.forEach(callback => callback(now));
    expect(f.canvas.getViewport().x).toBe(-550); expect(phases).toContain('end:2'); expect(phases).not.toContain('cancel:2'); expect(frames.size).toBe(0);
  });
  it('keeps the interrupted destination in history and cancels pending frames on destroy', async () => {
    const f = fixture({ jumpAnimation: true }); let now = 0; let sequence = 0;
    const frames = new Map<number, FrameRequestCallback>();
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation(callback => { frames.set(++sequence, callback); return sequence; });
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(id => { frames.delete(id); });
    const frame = (time: number) => { now = time; const pending = [...frames.values()]; frames.clear(); for (const callback of pending) callback(time); };
    const initial = f.canvas.getViewport(); f.canvas.focusNode('b');
    expect(f.canvas.getViewport()).toEqual(initial); frame(225); expect(f.canvas.getViewport()).not.toEqual(initial);
    f.canvas.focusNode('c'); frame(675); const c = f.canvas.getViewport();
    f.root.focus(); f.root.dispatchEvent(new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true, cancelable: true }));
    frame(1075); const b = f.canvas.getViewport(); expect(b).not.toEqual(initial); expect(b).not.toEqual(c);
    f.root.dispatchEvent(new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true, cancelable: true })); frame(1475);
    expect(f.canvas.getViewport()).toEqual(initial);
    f.canvas.focusNode('c'); expect(frames.size).toBeGreaterThan(0); f.canvas.destroy(); expect(frames.size).toBe(0);
    await Promise.resolve();
  });
  it('uses an immediate proposal in a deferred controlled host', () => {
    const request = vi.fn(() => 'defer' as const); const f = fixture({ jumpAnimation: true, controlled: true, request });
    const initial = f.canvas.getViewport(); f.canvas.focusNode('b');
    expect(request).toHaveBeenCalled(); expect(f.canvas.getViewport()).toEqual(initial);
  });
  it('uses immediate navigation when reduced motion is requested', () => {
    const f = fixture({ jumpAnimation: true }); f.host.classList.add('bh-motion-reduced'); const before = f.canvas.getViewport();
    f.canvas.focusNode('b'); expect(f.canvas.getViewport()).not.toEqual(before);
  });
});
