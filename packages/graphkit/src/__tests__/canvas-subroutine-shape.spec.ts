// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { createWorkflowCanvas } from '../canvas.js';
import { shapeBands } from '../routing/index.js';

it('renders subroutine bands and dividers, updates geometry and removes them on shape change', () => {
  const host=document.createElement('div');document.body.append(host);
  const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',position:{x:0,y:0},width:160,height:80,shape:'subroutine'}],edges:[]});
  try {
    const node=()=>host.querySelector<HTMLElement>('[data-node-id=a]')!;
    const bands=()=>node().querySelector<SVGPathElement>('[data-node-shape-bands]');
    const lines=()=>node().querySelector<SVGPathElement>('[data-node-shape-dividers]');
    expect(bands()?.getAttribute('d')).toBe(shapeBands('subroutine',0,0,160,80,0).bands);
    expect(lines()?.getAttribute('d')).toBe(shapeBands('subroutine',0,0,160,80,0).dividers);
    expect(bands()?.getAttribute('fill')).toBe('var(--bh-diagram-tile-bg)');
    expect(lines()?.getAttribute('stroke')).toBe('var(--graphkit-node-stroke, var(--graphkit-contrast-node-border, var(--bh-color-border)))');
    canvas.graphState.updateNode('a',{width:200,height:90});
    expect(bands()?.getAttribute('d')).toBe(shapeBands('subroutine',0,0,200,90,0).bands);
    expect(lines()?.getAttribute('d')).toBe(shapeBands('subroutine',0,0,200,90,0).dividers);
    canvas.graphState.updateNode('a',{shape:'diamond'});expect(bands()).toBeNull();expect(lines()).toBeNull();
    canvas.graphState.updateNode('a',{shape:'subroutine',cardLook:{tone:'green'}});expect(bands()).not.toBeNull();expect(lines()).not.toBeNull();
    expect(bands()?.getAttribute('fill')).toBe('var(--graphkit-tone-green-bg, var(--bh-color-green-3))');
  } finally {canvas.destroy();host.remove();}
});

it('includes subroutine band geometry in a detached PNG scene', async () => {
  const host=document.createElement('div');document.body.append(host);
  const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',position:{x:0,y:0},width:160,height:80,shape:'subroutine'}],edges:[]});
  const rasterize=vi.fn(async (_svg:string,_width:number,_height:number)=>new Blob(['png'],{type:'image/png'}));
  try {await canvas.exportPng({rasterize});const scene=new DOMParser().parseFromString(rasterize.mock.calls[0]![0],'image/svg+xml');expect(scene.querySelector('[data-node-shape-bands]')).not.toBeNull();expect(scene.querySelector('[data-node-shape-dividers]')).not.toBeNull();}
  finally {canvas.destroy();host.remove();}
});
