// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { createWorkflowCanvas } from '../canvas.js';

it('exposes node and pane events with isolated canvas identity and cleans up listeners', () => {
  const host=document.createElement('div');document.body.append(host);const graph={nodes:[{id:'a',label:'A',position:{x:0,y:0}}],edges:[]};
  const first=createWorkflowCanvas(host,graph);const second=createWorkflowCanvas(host,graph);const roots=host.querySelectorAll<HTMLElement>('.graphkit-canvas');
  const a=vi.fn();const b=vi.fn();const stop=first.on('nodeClick',a);second.on('nodeClick',b);
  roots[0]!.querySelector<HTMLElement>('[data-node-id=a]')!.click();expect(a).toHaveBeenCalledOnce();expect(b).not.toHaveBeenCalled();
  expect(a.mock.calls[0]![0]).toMatchObject({type:'nodeClick',target:{kind:'node',node:{id:'a'}}});
  stop();roots[0]!.querySelector<HTMLElement>('[data-node-id=a]')!.click();expect(a).toHaveBeenCalledTimes(1);
  first.destroy();second.destroy();host.remove();
});

it('suppresses pane enter and move during selection mode, including hover, but still emits leave', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [], edges: [] }, { gesture: { selectionOnDrag: true, panOnDrag: false } });
  const scene = host.querySelector<HTMLElement>('[data-workflow-scene]')!, dock = host.querySelector<HTMLButtonElement>('button')!;
  const seen: string[] = []; canvas.on('paneMouseEnter', () => seen.push('enter')); canvas.on('paneMouseMove', () => seen.push('move')); canvas.on('paneMouseLeave', () => seen.push('leave'));
  const fire = (type: string, relatedTarget: EventTarget | null = null) => scene.dispatchEvent(new MouseEvent(type, { bubbles: true, relatedTarget }));
  try {
    fire('pointerover', dock); fire('pointermove'); fire('pointerout', dock); expect(seen).toEqual(['leave']);
    seen.length = 0; canvas.setGesturePolicy({ selectionOnDrag: true, panOnDrag: true }); fire('pointerover', dock); fire('pointermove'); expect(seen).toEqual(['enter', 'move']);
    seen.length = 0; canvas.setGesturePolicy({ selectionOnDrag: true, panOnDrag: false }); canvas.interaction.setFlags({ elementsSelectable: false }); fire('pointerover', dock); fire('pointermove'); expect(seen).toEqual(['enter', 'move']);
  } finally { canvas.destroy(); host.remove(); }
});

it('suppresses hover on the wrapper being dragged after drag start, but not on another selected node', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [
    { id: 'a', label: 'A', selected: true, position: { x: 10, y: 10 } },
    { id: 'b', label: 'B', selected: true, position: { x: 350, y: 10 } },
  ], edges: [] });
  const a = host.querySelector<HTMLElement>('[data-node-id="a"]')!, b = host.querySelector<HTMLElement>('[data-node-id="b"]')!;
  const seen: string[] = []; canvas.on('nodeMouseMove', event => { if (event.target.kind === 'node') seen.push(event.target.node.id); }); canvas.on('nodeDragStart', () => seen.push('start'));
  const fire = (target: Element, type: string, x: number) => { const event = new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX: x, clientY: 10 }); Object.defineProperty(event, 'pointerId', { value: 3 }); target.dispatchEvent(event); };
  try {
    fire(a, 'pointerdown', 10); fire(a, 'pointermove', 20); expect(seen).toEqual(['a', 'start']);
    seen.length = 0; fire(a, 'pointermove', 25); fire(b, 'pointermove', 26); expect(seen).toEqual(['b']);
    fire(a, 'pointercancel', 25); seen.length = 0; fire(a, 'pointermove', 26); expect(seen).toEqual(['a']);
  } finally { canvas.destroy(); host.remove(); }
});
