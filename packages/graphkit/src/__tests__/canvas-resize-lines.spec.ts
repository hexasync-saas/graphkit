// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { createWorkflowCanvas } from '../canvas.js';

const pointer = (type: string, x: number, y: number) => { const event = new MouseEvent(type, { bubbles: true, button: 0, clientX: x, clientY: y }); Object.defineProperty(event, 'pointerId', { value: 3 }); return event; };

describe('node resize edge lines', () => {
  it.each([false, true])('resizes from an edge line while respecting controlled state (%s)', controlled => {
    const host = document.createElement('div'); document.body.append(host);
    const canvas = createWorkflowCanvas(host, { nodes: [{ id:'a', label:'A', position:{x:20,y:20}, width:200, height:80, selected:true, resizable:true }], edges:[] }, { controlled: { nodes: controlled } });
    const line = host.querySelector<HTMLElement>('[data-resize-line="e"]'); expect(line).not.toBeNull();
    const proposals: unknown[] = []; canvas.graphState.subscribeProposals(p => proposals.push(p));
    line!.dispatchEvent(pointer('pointerdown', 0, 0)); const root = host.querySelector('.graphkit-canvas')!; root.dispatchEvent(pointer('pointermove', 10, 0)); root.dispatchEvent(pointer('pointerup', 10, 0));
    expect(canvas.getSnapshot().nodes[0]!.width).toBe(controlled ? 200 : 210);
    if (controlled) expect(proposals).toEqual(expect.arrayContaining([expect.objectContaining({collection:'nodes'})]));
    canvas.destroy(); host.remove();
  });
  it('does not export line controls or add keyboard focus stops', async () => {
    const host = document.createElement('div'); document.body.append(host);
    const canvas = createWorkflowCanvas(host, { nodes: [{ id:'a', label:'A', position:{x:20,y:20}, width:200, height:80, selected:true, resizable:true }], edges:[] });
    expect(host.querySelectorAll('[data-resize-line]')).toHaveLength(4);
    for (const line of host.querySelectorAll<HTMLElement>('[data-resize-line]')) { expect(line.tabIndex).toBe(-1); expect(line.getAttribute('aria-hidden')).toBe('true'); }
    const rasterize = vi.fn(async (_svg:string) => new Blob(['png'], {type:'image/png'})); await canvas.exportPng({rasterize});
    expect(rasterize.mock.calls[0]![0]).not.toContain('data-resize-line');
    expect(host.querySelectorAll('[data-resize-line]')).toHaveLength(4); canvas.destroy(); host.remove();
  });

  it('resizes nested nodes using the existing hierarchy and hides lines on deselection', () => {
    const host = document.createElement('div'); document.body.append(host);
    const canvas = createWorkflowCanvas(host, { nodes: [
      { id:'parent', label:'Parent', position:{x:100,y:100}, width:400, height:300, group:{expanded:true} },
      { id:'child', label:'Child', parentId:'parent', position:{x:20,y:20}, width:100, height:80, selected:true, resizable:true },
    ], edges:[] });
    const line = host.querySelector<HTMLElement>('[data-node-id="child"] [data-resize-line="e"]')!;
    line.dispatchEvent(pointer('pointerdown', 0, 0)); const root = host.querySelector('.graphkit-canvas')!; root.dispatchEvent(pointer('pointermove', 10, 0)); root.dispatchEvent(pointer('pointerup', 10, 0));
    expect(canvas.getSnapshot().nodes.find(node => node.id === 'child')).toMatchObject({ position:{x:20,y:20}, width:110 });
    canvas.graphState.updateNode('child', {selected:false}); expect(line.hidden).toBe(true);
    canvas.destroy(); host.remove();
  });

});
