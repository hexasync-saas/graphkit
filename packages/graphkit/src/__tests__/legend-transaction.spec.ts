// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { createWorkflowLegend } from '../legend.js';

it('retains the previous state, DOM, focus and locale when a new icon throws', () => {
  const host = document.createElement('div'); document.body.append(host);
  const legend = createWorkflowLegend(host, { nodes: [], edges: [], kinds: [{ kind: 'a', label: 'Original' }] }, { open: true });
  const close = host.querySelector('button')!; close.focus();
  expect(() => legend.update({ nodes: [], edges: [], kinds: [{ kind: 'b', label: 'Broken', icon: () => { throw new Error('icon failed'); } }] })).toThrow('icon failed');
  expect(host.textContent).toContain('Original'); expect(document.activeElement).toBe(close);
  legend.setTexts({ title: 'Chú giải' }); expect(host.textContent).toContain('Original'); expect(host.textContent).toContain('Chú giải');
  legend.destroy(); host.remove();
});

it('does not move a node owned by another DOM parent or leak the initial section on error', () => {
  const host = document.createElement('div'); const owner = document.createElement('div'); const icon = document.createElement('span'); owner.append(icon); document.body.append(host, owner);
  expect(() => createWorkflowLegend(host, { nodes: [], edges: [], kinds: [{ kind: 'a', label: 'A', icon: () => icon }] })).toThrow();
  expect(icon.parentNode).toBe(owner); expect(host.childElementCount).toBe(0); host.remove(); owner.remove();
});

it('keeps the newest reentrant update and cleans up the replaced icon', () => {
  const host = document.createElement('div'); document.body.append(host); let update = false;
  const icon = document.createElement('span');
  const legend = createWorkflowLegend(host, { nodes: [], edges: [], kinds: [{ kind: 'old', label: 'Old' }] }, { open: true });
  legend.update({ nodes: [], edges: [], kinds: [{ kind: 'old', label: 'Old', icon: () => { if (update) { update = false; legend.update({ nodes: [], edges: [], kinds: [{ kind: 'new', label: 'New' }] }); } return icon.cloneNode(); } }] });
  update = true; legend.setTexts({ title: 'Localized' });
  expect(host.textContent).toContain('New'); expect(host.textContent).not.toContain('Old'); expect(host.textContent).toContain('Localized');
  legend.destroy(); expect(host.childElementCount).toBe(0); host.remove();
});

it('retains a committed nested update and its locale if the outer factory then fails', () => {
  const host = document.createElement('div'); document.body.append(host); let mutate = false;
  const legend = createWorkflowLegend(host, { nodes: [], edges: [], kinds: [{ kind: 'old', label: 'Old', icon: () => {
    if (mutate) { mutate = false; legend.update({ nodes: [], edges: [], kinds: [{ kind: 'new', label: 'New' }] }); throw new Error('outer failure'); }
    return document.createElement('span');
  } }] }, { open: true });
  mutate = true; expect(() => legend.setTexts({ title: 'Localized' })).toThrow('outer failure');
  expect(host.textContent).toContain('New'); expect(host.textContent).toContain('Localized');
  legend.update({ nodes: [], edges: [], kinds: [{ kind: 'new', label: 'New' }] }); expect(host.textContent).toContain('Localized');
  legend.destroy(); host.remove();
});

it('layers a kind icon over its shape and disposes framework mounts on update and destroy', () => {
  const host=document.createElement('div');document.body.append(host);const disposed:string[]=[];
  const kind=(id:string)=>({kind:id,label:id,shape:'diamond' as const,renderIcon:(container:HTMLElement)=>{container.textContent=id;return {dispose(){disposed.push(id);}};}});
  const legend=createWorkflowLegend(host,{nodes:[],edges:[],kinds:[kind('first')]},{open:true});
  const icon=host.querySelector<HTMLElement>('[data-legend-icon]')!; const sample=icon.parentElement!;
  expect(sample.style.display).toBe('inline-grid'); expect(sample.style.width).toBe('34px'); expect(sample.querySelector<SVGElement>('svg')!.style.position).toBe('absolute'); expect(icon.style.position).toBe('relative'); expect(icon.closest('[aria-hidden=true]')).not.toBeNull();
  legend.update({nodes:[],edges:[],kinds:[kind('second')]});expect(disposed).toEqual(['first']);expect(host.textContent).toContain('second');
  legend.destroy();expect(disposed).toEqual(['first','second']);host.remove();
});

it('disposes an abandoned outer icon after a reentrant legend update', () => {
  const host=document.createElement('div');document.body.append(host);const disposed:string[]=[]; let once=true;
  const legend=createWorkflowLegend(host,{nodes:[],edges:[]},{open:true});
  legend.update({nodes:[],edges:[],kinds:[{kind:'old',label:'Old',renderIcon:container=>{
    if(once){once=false;legend.update({nodes:[],edges:[],kinds:[{kind:'new',label:'New',renderIcon:child=>{child.textContent='new';return {dispose(){disposed.push('new');}};}}]});}
    container.textContent='old';return {dispose(){disposed.push('old');}};
  }}]});
  expect(host.textContent).toContain('New');expect(host.textContent).not.toContain('Old');expect(disposed).toEqual(['old']);
  legend.destroy();expect(disposed).toEqual(['old','new']);host.remove();
});

it('cleans partially staged icons and preserves the prior legend when an icon mount fails', () => {
  const host=document.createElement('div');document.body.append(host);let disposed=0;
  const legend=createWorkflowLegend(host,{nodes:[],edges:[],kinds:[{kind:'original',label:'Original'}]},{open:true});
  expect(()=>legend.update({nodes:[],edges:[],kinds:[{kind:'a',label:'A',renderIcon:()=>({dispose(){disposed++;}})},{kind:'b',label:'B',renderIcon:()=>{throw new Error('mount failed');}}]})).toThrow('mount failed');
  expect(disposed).toBe(1);expect(host.textContent).toContain('Original');legend.destroy();host.remove();
});

it('preserves legacy icon and swatch fallback, and rejects invalid renderer input', () => {
  const host=document.createElement('div');document.body.append(host);
  const legend=createWorkflowLegend(host,{nodes:[],edges:[],kinds:[{kind:'legacy',label:'Legacy',shape:'rect',icon:()=>{const node=document.createElement('b');node.textContent='L';return node;}},{kind:'plain',label:'Plain'}]},{open:true});
  expect(host.querySelector('.graphkit-legend-kind--legacy svg')).not.toBeNull();expect(host.querySelector('.graphkit-legend-kind--legacy b')?.textContent).toBe('L');expect(host.querySelector('.graphkit-legend-kind--plain')?.textContent).toBe('■');
  expect(()=>legend.update({nodes:[],edges:[],kinds:[{kind:'bad',label:'Bad',renderIcon:42 as never}]})).toThrow(/icon renderer/i);expect(host.textContent).toContain('Legacy');legend.destroy();host.remove();
});

it('renders a toned failure sample with default Beehexa stroke and dash', () => {
  const host=document.createElement('div');const legend=createWorkflowLegend(host,{nodes:[{id:'a'},{id:'b'}],edges:[{id:'e',source:'a',target:'b',tone:'red',variant:'failure'}]},{open:true});
  try {const row=[...host.querySelectorAll('li')].find(item=>item.textContent?.includes('Failure'))!;const path=row.querySelector('svg path')!;expect(path.getAttribute('stroke')).toBe('var(--graphkit-edge-tone-red, var(--bh-color-red-9))');expect(path.getAttribute('stroke-dasharray')).toBe('var(--graphkit-edge-tone-red-dash, 2 4)');}
  finally {legend.destroy();}
});
