// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { createWorkflowCanvas, type WorkflowCanvasRendererContext } from '../canvas.js';
import { createWorkflowRendererRegistry } from '../renderer-registry.js';

it('updates the built-in card with zoom and graph changes while preserving custom renderer precedence', () => {
  const host = document.createElement('div'); document.body.append(host);
  const registry = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(vi.fn());
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', type: 'task', label: 'A', position: { x: 0, y: 0 }, cardLook: { title: 'Đơn hàng', subtitle: 'Nguồn', execution: { state: 'unfinished', label: 'Đang xử lý' } } }], edges: [] }, { renderers: registry });
  try {
    const node = host.querySelector<HTMLElement>('[data-node-id=a]')!; const card = node.querySelector<HTMLElement>('[data-workflow-node-card]')!;
    expect(node.getAttribute('aria-label')).toContain('Đang xử lý'); canvas.setViewport({ x: 0, y: 0, zoom: 0.5 }); expect(card.dataset.detail).toBe('overview');
    canvas.graphState.updateNode('a', { cardLook: { title: 'Updated', caption: 'New detail' } }); expect(node.getAttribute('aria-label')).toContain('New detail'); expect(node.querySelector('[data-workflow-node-card]')?.textContent).toContain('Updated');
    const unregister = registry.register('node', 'task', container => { container.textContent = 'Custom'; return { update() {}, dispose() { container.textContent = ''; } }; });
    expect(node.querySelector('[data-workflow-node-card]')).toBeNull(); expect(node.textContent).toContain('Custom');
    unregister(); expect(node.querySelector<HTMLElement>('[data-workflow-node-card]')?.dataset.detail).toBe('overview');
    canvas.graphState.updateNode('a', { cardLook: undefined }); expect(node.querySelector('[data-workflow-node-card]')).toBeNull(); expect(node.textContent).toContain('A');
  } finally { canvas.destroy(); host.remove(); }
});

it('exports the full card in a detached clone while the live card remains overview', async () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 }, cardLook: { subtitle: 'Full detail', execution: { state: 'ranFailed', label: 'Failed' } } }], edges: [] });
  try {
    canvas.setViewport({ x: 0, y: 0, zoom: 0.5 }); const live = host.querySelector<HTMLElement>('[data-workflow-node-card]')!;
    const rasterize = vi.fn(async (_svg: string, _width: number, _height: number) => new Blob(['png'], { type: 'image/png' }));
    await canvas.exportPng({ rasterize });
    const exported = new DOMParser().parseFromString(rasterize.mock.calls[0]![0], 'image/svg+xml');
    expect(exported.querySelector('[data-workflow-node-card]')?.getAttribute('data-detail')).toBe('full');
    expect(exported.querySelector('[data-card-rows]')?.getAttribute('style')).toContain('visibility: visible');
    expect(exported.querySelector('[data-card-overview]')?.getAttribute('style')).toContain('visibility: hidden');
    expect(exported.querySelector('[data-card-rows]')?.textContent).toContain('Full detail');
    expect(live.dataset.detail).toBe('overview'); expect(live.querySelector<HTMLElement>('[data-card-rows]')!.style.visibility).toBe('hidden');
  } finally { canvas.destroy(); host.remove(); }
});

it('wires host card icons through updates and disposes them when custom renderer takes precedence', () => {
  const host = document.createElement('div'); document.body.append(host); const disposed = vi.fn();
  const registry = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(vi.fn());
  const canvas = createWorkflowCanvas(host, {nodes:[{id:'a',type:'task',label:'A',position:{x:0,y:0},cardLook:{icon:'task',execution:{state:'ranOk',label:'Done'},indicators:[{label:'Repeat'}]}}],edges:[]}, {
    renderers:registry, cardIconRenderer(container, info) { container.textContent = `${info.role}:${info.node.label}`; return {update(next){container.textContent = `${next.role}:${next.node.label}`;},dispose:disposed}; },
  });
  try {
    expect(host.querySelectorAll('[data-card-icon]')).toHaveLength(5); canvas.graphState.updateNode('a',{label:'B'});
    expect(host.querySelector('[data-card-icon=main]')?.textContent).toBe('main:B');
    const unregister = registry.register('node','task', container => {container.textContent='Custom';return {update(){},dispose(){}};});
    expect(host.querySelector('[data-card-icon]')).toBeNull(); expect(disposed).toHaveBeenCalledTimes(5); unregister();
    expect(host.querySelectorAll('[data-card-icon]')).toHaveLength(5);
  } finally {canvas.destroy();host.remove();}
});

it('forwards host card tones to built-in node cards', () => {
  const host=document.createElement('div');document.body.append(host);
  const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',position:{x:0,y:0},cardLook:{icon:'◇',tone:'blue'}}],edges:[]},{cardTones:{blue:{background:'rgb(1, 2, 3)',color:'rgb(4, 5, 6)'}}});
  try {const icon=host.querySelector<HTMLElement>('[data-card-field=icon]')!;expect(icon.style.background).toBe('rgb(1, 2, 3)');expect(icon.style.color).toBe('rgb(4, 5, 6)');}
  finally {canvas.destroy();host.remove();}
});

it('applies content and stadium sizing only when the host has not fixed width', () => {
  const host=document.createElement('div');document.body.append(host);
  const canvas=createWorkflowCanvas(host,{nodes:[
    {id:'auto',label:'Auto',position:{x:0,y:0},cardLook:{sizing:'content'}},
    {id:'fixed',label:'Fixed',position:{x:0,y:0},width:160,cardLook:{sizing:'content'}},
    {id:'diamond',label:'Diamond',position:{x:0,y:0},shape:'diamond',cardLook:{sizing:'content'}},
    {id:'ellipse',label:'Ellipse',position:{x:0,y:0},shape:'ellipse',cardLook:{sizing:'content'}},
    {id:'stadium',label:'Stadium',position:{x:0,y:0},shape:'stadium',cardLook:{}},
  ],edges:[]});
  try {
    const style=(id:string)=>host.querySelector<HTMLElement>(`[data-node-id=${id}]`)!.style;
    expect(style('auto').width).toBe('max-content');expect(style('auto').minWidth).toContain('--bh-diagram-card-width');expect(style('auto').maxWidth).toContain('--bh-diagram-card-width');
    expect(style('fixed').width).toBe('160px');expect(style('fixed').minWidth).toBe('');
    expect(style('diamond').width).not.toBe('max-content');expect(style('ellipse').width).not.toBe('max-content');
    expect(style('stadium').width).toBe('max-content');expect(style('stadium').minWidth).toBe('112px');
    canvas.graphState.updateNode('auto',{width:180});expect(style('auto').width).toBe('180px');expect(style('auto').maxWidth).toBe('');
  } finally {canvas.destroy();host.remove();}
});
it('uses shape insets without duplicating wrapper padding and preserves host overrides', () => {
  const host=document.createElement('div');document.body.append(host);
  const nodes=[{id:'a',label:'Long title',position:{x:0,y:0},width:150,height:90,shape:'diamond' as const,cardLook:{title:'A long title',subtitle:'Kept'}},{id:'b',label:'B',position:{x:200,y:0},width:150,height:90,shape:'ellipse' as const,cardLook:{title:'B'},style:{padding:'20px'}},{id:'c',label:'C',position:{x:400,y:0},width:150,shape:'rect' as const,cardLook:{title:'C'}}];
  const canvas=createWorkflowCanvas(host,{nodes,edges:[]});
  try {const node=(id:string)=>host.querySelector<HTMLElement>(`[data-node-id=${id}]`)!;expect(node('a').style.padding).toBe('var(--bh-diagram-padding) 0px');expect(node('a').querySelector('[data-card-field=subtitle]')?.textContent).toBe('Kept');expect(node('b').style.padding).toBe('20px');expect(node('c').style.padding).toBe('var(--bh-diagram-padding)');
    canvas.graphState.updateNode('a',{shape:'rect'});expect(node('a').style.padding).toBe('var(--bh-diagram-padding)');canvas.graphState.updateNode('a',{shape:'ellipse'});expect(node('a').style.padding).toBe('var(--bh-diagram-padding) 0px');
  } finally {canvas.destroy();host.remove();}
});
