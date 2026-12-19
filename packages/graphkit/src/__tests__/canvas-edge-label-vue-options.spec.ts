// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { createWorkflowCanvas, type WorkflowCanvasEdge } from '../canvas.js';

const originalBBox = Object.getOwnPropertyDescriptor(SVGElement.prototype, 'getBBox');
const originalFonts = Object.getOwnPropertyDescriptor(document, 'fonts');
afterEach(() => {
  if (originalBBox) Object.defineProperty(SVGElement.prototype, 'getBBox', originalBBox); else Reflect.deleteProperty(SVGElement.prototype, 'getBBox');
  if (originalFonts) Object.defineProperty(document, 'fonts', originalFonts); else Reflect.deleteProperty(document, 'fonts');
  vi.restoreAllMocks(); vi.unstubAllGlobals(); document.body.replaceChildren();
});
const mount = (extra: Record<string, unknown>) => {
  const host = document.createElement('div'); document.body.append(host);
  const edge = { id: 'e', source: 'a', target: 'b', label: 'Hello', ...extra } as WorkflowCanvasEdge;
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }, { id: 'b', label: 'B', position: { x: 300, y: 0 } }], edges: [edge] });
  return { host, canvas };
};

it('configures interaction width and disables only the edge hit target at zero', () => {
  const { host, canvas } = mount({ interactionWidth: 30 });
  expect(host.querySelector('[data-edge-hit="e"]')?.getAttribute('stroke-width')).toBe('30');
  canvas.graphState.updateEdge('e', { interactionWidth: 0 } as never);
  const hit = host.querySelector<SVGElement>('[data-edge-hit="e"]');
  expect(!hit || hit.style.pointerEvents === 'none' || hit.getAttribute('stroke-width') === '0').toBe(true);
  expect(canvas.graphState.getSnapshot().edges).toHaveLength(1); canvas.destroy();
});

it('renders measured label background and explicit style, then hides it on update', () => {
  Object.defineProperty(SVGElement.prototype, 'getBBox', { configurable: true, value: () => ({ x: 0, y: 0, width: 40, height: 10 }) });
  const { host, canvas } = mount({ labelShowBg: true, labelBgPadding: [3, 5], labelBgBorderRadius: 6, labelStyle: { fill: 'red' }, labelBgStyle: { fill: 'blue' } });
  const text = host.querySelector<SVGTextElement>('[data-edge-label="e"]')!; const bg = text.parentElement?.querySelector('rect');
  expect(bg?.getAttribute('width')).toBe('46'); expect(bg?.getAttribute('height')).toBe('20'); expect(bg?.getAttribute('rx')).toBe('6');
  expect(text.style.fill).toBe('red'); expect((bg as SVGElement).style.fill).toBe('blue');
  canvas.graphState.updateEdge('e', { labelShowBg: false } as never); expect(text.parentElement?.querySelector('rect')).toBeNull(); canvas.destroy();
});

it('retains label geometry in graph coordinates and embeds background in PNG across zoom', async () => {
  Object.defineProperty(SVGElement.prototype, 'getBBox', { configurable: true, value: () => ({ x: 0, y: 0, width: 40, height: 10 }) });
  const { host, canvas } = mount({ labelShowBg: true }); const text = host.querySelector('[data-edge-label="e"]')!;
  const position = [text.getAttribute('x'), text.getAttribute('y')]; canvas.setViewport({ x: 50, y: 20, zoom: 2 });
  expect([text.getAttribute('x'), text.getAttribute('y')]).toEqual(position);
  const rasterize = vi.fn(async (_svg: string) => new Blob(['png'], { type: 'image/png' })); await canvas.exportPng({ rasterize });
  const exported = new DOMParser().parseFromString(rasterize.mock.calls[0]![0], 'image/svg+xml');
  expect(exported.querySelector('[data-edge-label="e"]')?.parentElement?.querySelector('rect')).not.toBeNull(); canvas.destroy();
});

it('remeasures the label background when document fonts finish loading', async () => {
  let width = 40; let finish!: () => void; const ready = new Promise<void>(resolve => { finish = resolve; });
  Object.defineProperty(document, 'fonts', { configurable: true, value: { ready, addEventListener: () => {}, removeEventListener: () => {} } });
  Object.defineProperty(SVGElement.prototype, 'getBBox', { configurable: true, value: () => ({ x: 0, y: 0, width, height: 10 }) });
  const { host, canvas } = mount({ labelShowBg: true, labelBgPadding: [2, 4] });
  const rect = () => host.querySelector('[data-edge-label="e"]')?.parentElement?.querySelector('rect');
  expect(rect()?.getAttribute('width')).toBe('44'); width = 70; finish();
  await vi.waitFor(() => expect(rect()?.getAttribute('width')).toBe('74')); canvas.destroy();
});

it('keeps explicit label style through selection and reduced-motion mode', () => {
  Object.defineProperty(SVGElement.prototype, 'getBBox', { configurable: true, value: () => ({ x: 0, y: 0, width: 40, height: 10 }) });
  const { host, canvas } = mount({ labelShowBg: true, labelStyle: { fill: 'red' }, labelBgStyle: { fill: 'blue' }, animated: true });
  host.classList.add('bh-motion-reduced'); canvas.graphState.updateEdge('e', { selected: true });
  const text = host.querySelector<SVGTextElement>('[data-edge-label="e"]')!;
  expect(text.style.fill).toBe('red'); expect((text.parentElement?.querySelector('rect') as SVGElement)?.style.fill).toBe('blue'); canvas.destroy();
});

it('routes explicit Vue Flow geometry using per-edge options and preserves keyboard edge selection', () => {
  const { host, canvas } = mount({ type: 'smoothstep', pathOptions: { offset: 30, borderRadius: 10, stepPosition: .25 }, interactionWidth: 0 });
  canvas.graphState.updateNode('b', { position: { x: 300, y: 160 } });
  const route = canvas.getEdgeRoute('e')!; expect(route.geometry.segments.some(segment => segment.type === 'Q')).toBe(true);
  const hit = host.querySelector<SVGElement>('[data-edge-hit="e"]')!;
  hit.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  expect(canvas.graphState.getSnapshot().edges[0]?.selected).toBe(true); canvas.destroy();
});
it('remeasures after later font loading and explicit host invalidation', async () => {
  vi.stubGlobal('ResizeObserver', undefined);
  let width = 40;
  const fonts = Object.assign(new EventTarget(), { ready: Promise.resolve() });
  const add = vi.spyOn(fonts, 'addEventListener');
  const remove = vi.spyOn(fonts, 'removeEventListener');
  Object.defineProperty(document, 'fonts', { configurable: true, value: fonts });
  Object.defineProperty(SVGElement.prototype, 'getBBox', { configurable: true, value: () => ({ x: 0, y: 0, width, height: 10 }) });
  const { host, canvas } = mount({ labelShowBg: true });
  try {
    await Promise.resolve();
    const background = () => host.querySelector('[data-edge-label-background=e]')!;
    expect(background().getAttribute('width')).toBe('56');
    const loadingListeners = add.mock.calls.filter(([type]) => type === 'loadingdone').map(([, listener]) => listener);
    expect(loadingListeners.length).toBeGreaterThanOrEqual(2);
    width = 70;
    fonts.dispatchEvent(new Event('loadingdone'));
    expect(background().getAttribute('width')).toBe('86');
    width = 90;
    canvas.refreshEdgeLabelMeasurements(['e']);
    expect(background().getAttribute('width')).toBe('106');
    canvas.destroy();
    for (const listener of loadingListeners) expect(remove).toHaveBeenCalledWith('loadingdone', listener);
  } finally { canvas.destroy(); }
});
it('remeasures only the dirty SVG label and disconnects its observer',()=>{
 const instances: FakeObserver[]=[];class FakeObserver{targets=new Set<Element>();disconnected=false;constructor(readonly callback:ResizeObserverCallback){instances.push(this);}observe(target:Element){this.targets.add(target);}unobserve(target:Element){this.targets.delete(target);}disconnect(){this.disconnected=true;this.targets.clear();}fire(target:Element){this.callback([{target} as ResizeObserverEntry],this as unknown as ResizeObserver);}}vi.stubGlobal('ResizeObserver',FakeObserver);const sizes=new Map([['e1',40],['e2',50]]);const measured:string[]=[];Object.defineProperty(SVGElement.prototype,'getBBox',{configurable:true,value:function(this:SVGElement){const id=this.dataset.edgeLabel??'';measured.push(id);return{x:0,y:0,width:sizes.get(id)??40,height:10};}});const host=document.createElement('div');document.body.append(host);const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',position:{x:0,y:0}},{id:'b',label:'B',position:{x:300,y:0}}],edges:[{id:'e1',source:'a',target:'b',label:'One',labelShowBg:true},{id:'e2',source:'a',target:'b',label:'Two',labelShowBg:true}]});const one=host.querySelector<SVGElement>('[data-edge-label=e1]')!,two=host.querySelector<SVGElement>('[data-edge-label=e2]')!;const observer=instances.find(item=>item.targets.has(one)&&item.targets.has(two))!;try{expect(observer).toBeDefined();measured.length=0;sizes.set('e1',70);observer.fire(one);expect(host.querySelector('[data-edge-label-background=e1]')?.getAttribute('width')).toBe('86');expect(measured).toEqual(['e1']);}finally{canvas.destroy();}expect(observer.disconnected).toBe(true);
});
it('falls back to ancestor attribute observation without ResizeObserver',async()=>{
 vi.stubGlobal('ResizeObserver',undefined);let width=40;Object.defineProperty(SVGElement.prototype,'getBBox',{configurable:true,value:()=>({x:0,y:0,width,height:10})});const {host,canvas}=mount({labelShowBg:true});const html=document.documentElement;try{await Promise.resolve();width=75;html.setAttribute('data-workflow-test-theme','large');await vi.waitFor(()=>expect(host.querySelector('[data-edge-label-background=e]')?.getAttribute('width')).toBe('91'));}finally{canvas.destroy();html.removeAttribute('data-workflow-test-theme');}
});
it('stops a label refresh if host measurement destroys the canvas',()=>{
 let armed=false;let canvas:ReturnType<typeof createWorkflowCanvas>;Object.defineProperty(SVGElement.prototype,'getBBox',{configurable:true,value:()=>{if(armed){armed=false;canvas.destroy();}return{x:0,y:0,width:40,height:10};}});const fixture=mount({labelShowBg:true});canvas=fixture.canvas;try{armed=true;expect(()=>canvas.refreshEdgeLabelMeasurements(['e'])).not.toThrow();}finally{canvas.destroy();}
});

it('uses workflow label aliases in canvas and exported SVG while retaining host styles', async () => {
  Object.defineProperty(SVGElement.prototype, 'getBBox', { configurable: true, value: () => ({ x: 0, y: 0, width: 40, height: 10 }) });
  const { host, canvas } = mount({ labelShowBg: true });
  try {
    const text = host.querySelector<SVGElement>('[data-edge-label="e"]')!; const bg = host.querySelector<SVGElement>('[data-edge-label-background="e"]')!;
    expect(text.getAttribute('fill')).toBe('var(--graphkit-contrast-label, var(--graphkit-label-fg, var(--bh-diagram-edge-label-text)))');
    expect(text.getAttribute('stroke')).toBe('var(--graphkit-label-bg, var(--bh-diagram-edge-label-bg))');
    expect(bg.getAttribute('fill')).toBe('var(--graphkit-label-bg, var(--bh-diagram-edge-label-bg))');
    expect(bg.getAttribute('stroke')).toBe('var(--graphkit-contrast-label, var(--graphkit-label-border, var(--bh-color-border)))');
    canvas.graphState.updateEdge('e', { labelStyle: { fill: 'red' }, labelBgStyle: { stroke: 'blue' } });
    expect(text.style.fill).toBe('red'); expect(bg.style.stroke).toBe('blue');
    let svg = ''; await canvas.exportPng({ rasterize: async value => { svg = value; return new Blob(['png'], { type: 'image/png' }); } });
    const exported = new DOMParser().parseFromString(svg, 'image/svg+xml');
    // The export copies computed styles, so the host colour arrives in its computed form.
    expect(exported.querySelector<SVGElement>('[data-edge-label="e"]')?.style.fill).toBe('rgb(255, 0, 0)');
    expect(exported.querySelector<SVGElement>('[data-edge-label-background="e"]')?.style.stroke).toBe('rgb(0, 0, 255)');
  } finally { canvas.destroy(); }
});

it('shows a measured background by default and honors edge and runtime defaults', async () => {
  Object.defineProperty(SVGElement.prototype, 'getBBox', { configurable: true, value: () => ({x:0,y:0,width:40,height:10}) });
  const host=document.createElement('div'); document.body.append(host);
  const canvas=createWorkflowCanvas(host, {nodes:[{id:'a',label:'A',position:{x:0,y:0}},{id:'b',label:'B',position:{x:300,y:0}}],edges:[
    {id:'default',source:'a',target:'b',label:'Default'},
    {id:'undefined',source:'a',target:'b',label:'Undefined',labelShowBg:undefined},
    {id:'hidden',source:'a',target:'b',label:'Hidden',labelShowBg:false},
    {id:'shown',source:'a',target:'b',label:'Shown',labelShowBg:true},
    {id:'empty',source:'a',target:'b',label:''},
  ]});
  const bg=(id:string)=>host.querySelector<SVGRectElement>(`[data-edge-label-background="${id}"]`);
  try {
    expect(bg('default')?.getAttribute('width')).toBe('56'); expect(bg('default')?.getAttribute('height')).toBe('14');
    expect(bg('undefined')).not.toBeNull(); expect(bg('hidden')).toBeNull(); expect(bg('shown')).not.toBeNull(); expect(bg('empty')).toBeNull();
    canvas.setDefaultEdgeOptions({labelShowBg:false});
    expect(bg('default')).toBeNull(); expect(bg('undefined')).toBeNull(); expect(bg('hidden')).toBeNull(); expect(bg('shown')).not.toBeNull();
    canvas.setDefaultEdgeOptions({labelShowBg:true}); expect(bg('default')).not.toBeNull(); expect(bg('undefined')).not.toBeNull(); expect(bg('hidden')).toBeNull();
    canvas.graphState.updateEdge('default',{labelShowBg:false}); expect(bg('default')).toBeNull();
    canvas.graphState.updateEdge('default',{labelShowBg:undefined}); expect(bg('default')).not.toBeNull();
    canvas.graphState.updateEdge('default',{label:''}); expect(bg('default')).toBeNull();
    canvas.graphState.updateEdge('default',{label:'Again'}); expect(bg('default')).not.toBeNull();
    let exported=''; await canvas.exportPng({rasterize:async value=>{exported=value;return new Blob(['png'],{type:'image/png'});}});
    expect(new DOMParser().parseFromString(exported,'image/svg+xml').querySelector('[data-edge-label-background="default"]')).not.toBeNull();
  } finally {canvas.destroy(); host.remove();}
});

it.each([0,40])('does not mutate unchanged label geometry on asynchronous font completion (width %i)', async initialWidth => {
  let width=initialWidth; let finish!:()=>void; const ready=new Promise<void>(resolve=>{finish=resolve;});
  Object.defineProperty(document,'fonts',{configurable:true,value:{ready,addEventListener:()=>{},removeEventListener:()=>{}}});
  Object.defineProperty(SVGElement.prototype,'getBBox',{configurable:true,value:()=>({x:0,y:0,width,height:10})});
  const {host,canvas}=mount({variant:'failure'});
  const bg=host.querySelector<SVGRectElement>('[data-edge-label-background="e"]')!;
  const scene=host.querySelector('[data-workflow-scene]')!;
  const records:MutationRecord[]=[]; const observer=new MutationObserver(entries=>records.push(...entries)); observer.observe(scene,{subtree:true,attributes:true,childList:true,characterData:true});
  try {
    finish(); await Promise.resolve(); await Promise.resolve();
    expect([...records,...observer.takeRecords()]).toHaveLength(0);
    width=75; canvas.refreshEdgeLabelMeasurements(['e']);
    expect(bg.getAttribute('width')).toBe('91'); expect(bg.getAttribute('visibility')).toBeNull();
  } finally {observer.disconnect();canvas.destroy();}
});
