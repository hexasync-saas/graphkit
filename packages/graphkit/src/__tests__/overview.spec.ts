// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createWorkflowCanvas } from '../canvas.js';
import { createWorkflowMinimap, type MinimapNode, type MinimapState } from '../minimap.js';
import { createWorkflowLegend, type LegendState } from '../legend.js';

const hosts: HTMLElement[] = [];
function host() { const value = document.createElement('div'); document.body.append(value); hosts.push(value); return value; }
afterEach(() => hosts.splice(0).forEach((value) => value.remove()));
const initial: MinimapState = {
  nodes: [
    { id: 'a', position: { x: 0, y: 0 }, width: 80, height: 40, shape: 'diamond', selected: true },
    { id: 'b', position: { x: 400, y: 0 }, width: 80, height: 40, kind: 'task' },
    { id: 'hidden', position: { x: 1000, y: 0 }, width: 80, height: 40, hidden: true },
  ],
  viewport: { x: 0, y: 0, zoom: 1 }, pane: { width: 200, height: 100 }, trace: new Set(['a']),
};

describe('workflow minimap', () => {
  it('handles legacy wheel zoom once without bubbling to the canvas', () => {
    const target = host(); const changed = vi.fn(); const canvasWheel = vi.fn();
    target.addEventListener('wheel', canvasWheel);
    const minimap = createWorkflowMinimap(target, initial, { autoHide: false, onViewportChange: changed });
    const root = target.querySelector<HTMLElement>('.graphkit-minimap')!;
    vi.spyOn(root.querySelector('svg')!, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, width: 200, height: 120 } as DOMRect);
    const event = new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: -20, clientX: 50, clientY: 30 });
    root.dispatchEvent(event);
    expect(changed).toHaveBeenCalledTimes(1); expect(event.defaultPrevented).toBe(true); expect(canvasWheel).not.toHaveBeenCalled();
    minimap.setOptions({ zoomable: false });
    const disabled = new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: -20 });
    root.dispatchEvent(disabled);
    expect(changed).toHaveBeenCalledTimes(1); expect(disabled.defaultPrevented).toBe(false); expect(canvasWheel).toHaveBeenCalledTimes(1);
    minimap.destroy();
  });
  it('keeps drag deltas continuous when the active touch ends or is cancelled', () => {
    const target = host(); const changed = vi.fn();
    const minimap = createWorkflowMinimap(target, initial, { interactionMode: 'vue-flow', pannable: true, autoHide: false, onViewportChange: changed });
    const root = target.querySelector<HTMLElement>('.graphkit-minimap')!;
    vi.spyOn(root.querySelector('svg')!, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, width: 200, height: 120 } as DOMRect);
    const captured = new Set<number>();
    root.setPointerCapture = id => { captured.add(id); }; root.hasPointerCapture = id => captured.has(id); root.releasePointerCapture = id => { captured.delete(id); };
    const pointer = (type: string, id: number, x: number) => {
      const event = new MouseEvent(type, { bubbles: true, button: 0, clientX: x, clientY: 20 });
      Object.defineProperties(event, { pointerId: { value: id }, pointerType: { value: 'touch' } }); return event;
    };
    root.dispatchEvent(pointer('pointerdown', 1, 20)); root.dispatchEvent(pointer('pointerdown', 2, 60)); root.dispatchEvent(pointer('pointerdown', 3, 100));
    root.dispatchEvent(pointer('pointermove', 2, 65));
    root.dispatchEvent(pointer('pointerup', 3, 100)); // Releasing a secondary touch retains the primary baseline.
    root.dispatchEvent(pointer('pointermove', 1, 23)); expect(changed.mock.lastCall![0].x).toBeCloseTo(-3 * 2.4);
    root.dispatchEvent(pointer('pointerdown', 3, 100));
    root.dispatchEvent(pointer('pointercancel', 1, 23));
    root.dispatchEvent(pointer('pointermove', 2, 68)); expect(changed.mock.lastCall![0].x).toBeCloseTo(-3 * 2.4);
    root.dispatchEvent(pointer('pointerup', 2, 68));
    root.dispatchEvent(pointer('pointermove', 3, 104)); expect(changed.mock.lastCall![0].x).toBeCloseTo(-4 * 2.4);
    expect([...captured]).toEqual([3]); minimap.destroy(); expect(captured.size).toBe(0);
  });
  it('tracks three touches in order across cancellation, mode change and destruction', () => {
    const target=host();const changed=vi.fn();const minimap=createWorkflowMinimap(target,initial,{interactionMode:'vue-flow',pannable:true,autoHide:false,onViewportChange:changed});const root=target.querySelector<HTMLElement>('.graphkit-minimap')!;
    vi.spyOn(root.querySelector('svg')!,'getBoundingClientRect').mockReturnValue({left:0,top:0,width:200,height:120} as DOMRect);
    const captured=new Set<number>();root.setPointerCapture=id=>{captured.add(id)};root.hasPointerCapture=id=>captured.has(id);root.releasePointerCapture=id=>{captured.delete(id)};
    const pointer=(type:string,id:number,x:number)=>{const event=new MouseEvent(type,{bubbles:true,button:0,clientX:x,clientY:20});Object.defineProperties(event,{pointerId:{value:id},pointerType:{value:'touch'}});return event};
    root.dispatchEvent(pointer('pointerdown',1,20));root.dispatchEvent(pointer('pointerdown',2,40));root.dispatchEvent(pointer('pointerdown',3,60));expect([...captured]).toEqual([1,2,3]);
    root.dispatchEvent(pointer('pointermove',3,70));expect(changed.mock.lastCall![0]).toEqual(initial.viewport);
    root.dispatchEvent(pointer('pointercancel',1,20));root.dispatchEvent(pointer('pointermove',2,50));expect(changed.mock.lastCall![0].x).toBeLessThan(0);
    root.dispatchEvent(pointer('pointercancel',2,50));root.dispatchEvent(pointer('pointermove',3,80));expect(changed.mock.lastCall![0].x).toBeLessThan(0);expect(changed.mock.calls.every(([value])=>value.zoom===1)).toBe(true);
    minimap.setOptions({interactionMode:'legacy'});expect(captured.size).toBe(0);minimap.setOptions({interactionMode:'vue-flow',pannable:true});
    root.dispatchEvent(pointer('pointerdown',4,20));root.dispatchEvent(pointer('pointerdown',5,40));root.dispatchEvent(pointer('pointerdown',6,60));minimap.destroy();expect(captured.size).toBe(0);
  });
  it('tracks the first source-mode touch through a two-touch gesture using committed viewport state', () => {
    const target=host();const changed=vi.fn();const minimap=createWorkflowMinimap(target,initial,{interactionMode:'vue-flow',pannable:true,autoHide:false,onViewportChange:changed});const root=target.querySelector<HTMLElement>('.graphkit-minimap')!;
    vi.spyOn(root.querySelector('svg')!,'getBoundingClientRect').mockReturnValue({left:0,top:0,width:200,height:120} as DOMRect);
    const pointer=(type:string,id:number,x:number)=>{const event=new MouseEvent(type,{bubbles:true,button:0,clientX:x,clientY:20});Object.defineProperties(event,{pointerId:{value:id},pointerType:{value:'touch'}});return event};
    root.dispatchEvent(pointer('pointerdown',1,20));root.dispatchEvent(pointer('pointerdown',2,60));root.dispatchEvent(pointer('pointermove',2,70));expect(changed.mock.lastCall![0]).toEqual(initial.viewport);
    root.dispatchEvent(pointer('pointermove',1,30));expect(changed.mock.lastCall![0].x).toBeLessThan(0);expect(changed.mock.lastCall![0].zoom).toBe(1);
    root.dispatchEvent(pointer('pointerup',1,30));root.dispatchEvent(pointer('pointermove',2,80));expect(changed.mock.lastCall![0].x).toBeLessThan(-10);
    root.dispatchEvent(pointer('pointercancel',2,80));const calls=changed.mock.calls.length;root.dispatchEvent(pointer('pointermove',2,90));expect(changed).toHaveBeenCalledTimes(calls);
    root.dispatchEvent(pointer('pointerdown',3,30));minimap.setOptions({pannable:false});root.dispatchEvent(pointer('pointermove',3,40));expect(changed).toHaveBeenCalledTimes(calls);minimap.destroy();
  });
  it('releases both source touch captures on destroy and preserves legacy single-pointer behavior', () => {
    const target=host();const changed=vi.fn();const minimap=createWorkflowMinimap(target,initial,{interactionMode:'vue-flow',pannable:true,autoHide:false,onViewportChange:changed});const root=target.querySelector<HTMLElement>('.graphkit-minimap')!;
    vi.spyOn(root.querySelector('svg')!,'getBoundingClientRect').mockReturnValue({left:0,top:0,width:200,height:120} as DOMRect);
    const captured=new Set<number>();root.setPointerCapture=id=>{captured.add(id)};root.hasPointerCapture=id=>captured.has(id);root.releasePointerCapture=id=>{captured.delete(id)};
    const pointer=(type:string,id:number,x:number)=>{const event=new MouseEvent(type,{bubbles:true,button:0,clientX:x,clientY:20});Object.defineProperties(event,{pointerId:{value:id},pointerType:{value:'touch'}});return event};
    root.dispatchEvent(pointer('pointerdown',1,20));root.dispatchEvent(pointer('pointerdown',2,60));expect([...captured]).toEqual([1,2]);
    minimap.setOptions({interactionMode:'legacy'});expect(captured.size).toBe(0);root.dispatchEvent(pointer('pointerdown',3,20));root.dispatchEvent(pointer('pointerdown',4,60));expect([...captured]).toEqual([3]);
    minimap.setOptions({interactionMode:'vue-flow',pannable:true});root.dispatchEvent(pointer('pointerdown',5,20));root.dispatchEvent(pointer('pointerdown',6,60));expect(captured.size).toBe(2);minimap.destroy();expect(captured.size).toBe(0);
  });
  it('ends only the captured pointer on lost capture and releases capture on destroy', () => {
    const target = host(); const change = vi.fn();
    const minimap = createWorkflowMinimap(target, initial, { interactionMode: 'vue-flow', pannable: true, autoHide: false, onViewportChange: change });
    const root = target.querySelector<HTMLElement>('.graphkit-minimap')!;
    vi.spyOn(root.querySelector('svg')!, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, width: 200, height: 120 } as DOMRect);
    let captured: number | undefined;
    root.setPointerCapture = id => { captured = id; }; root.hasPointerCapture = id => captured === id; root.releasePointerCapture = id => { if (captured === id) captured = undefined; };
    const pointer = (type: string, id: number, x: number) => { const event = new MouseEvent(type, { button: 0, clientX: x, clientY: 20, bubbles: true }); Object.defineProperty(event, 'pointerId', { value: id }); return event; };
    root.dispatchEvent(pointer('pointerdown', 1, 20)); root.dispatchEvent(pointer('lostpointercapture', 2, 20)); root.dispatchEvent(pointer('pointermove', 1, 30)); expect(change).toHaveBeenCalledTimes(1);
    captured = undefined; root.dispatchEvent(pointer('lostpointercapture', 1, 30)); root.dispatchEvent(pointer('pointermove', 1, 40)); expect(change).toHaveBeenCalledTimes(1);
    root.dispatchEvent(pointer('pointerdown', 2, 50)); root.dispatchEvent(pointer('pointermove', 2, 60)); expect(change).toHaveBeenCalledTimes(2); expect(captured).toBe(2);
    minimap.destroy(); expect(captured).toBeUndefined(); root.dispatchEvent(pointer('pointermove', 2, 70)); expect(change).toHaveBeenCalledTimes(2);
  });
  it('offers source rectangle nodes without changing legacy shapes or focus', () => {
    const target = host(); const state: MinimapState = { ...initial, nodes: [{ id: 'shape', position: { x: 10, y: 15 }, width: 40, height: 30, shape: 'diamond', selected: true }] };
    const minimap = createWorkflowMinimap(target, state, { autoHide: false, onViewportChange: vi.fn() });
    const root = target.querySelector<HTMLElement>('.graphkit-minimap')!; root.focus();
    expect(target.querySelector('[data-minimap-node="shape"] path')).not.toBeNull();
    minimap.setOptions({ nodeShapeMode: 'vue-flow' });
    const rect = target.querySelector('[data-minimap-node="shape"] rect')!;
    expect([rect.getAttribute('x'), rect.getAttribute('y'), rect.getAttribute('width'), rect.getAttribute('height'), rect.getAttribute('rx')]).toEqual(['10','15','40','30','5']);
    expect(target.querySelector('[data-minimap-node="shape"]')?.classList.contains('graphkit-minimap-selected')).toBe(true); expect(document.activeElement).toBe(root);
    minimap.setOptions({ nodeBorderRadius: 3 }); expect(target.querySelector('[data-minimap-node="shape"] rect')?.getAttribute('rx')).toBe('3');
    expect(() => minimap.setOptions({ nodeShapeMode: 'bad' } as never)).toThrow(TypeError); expect(target.querySelector('[data-minimap-node="shape"] rect')).not.toBeNull();
    minimap.setOptions({ nodeShapeMode: 'legacy' }); expect(target.querySelector('[data-minimap-node="shape"] path')).not.toBeNull(); minimap.destroy();
  });
  it('uses source node backgrounds when no node color is supplied, without exposing mutable node style', () => {
    const target = host();
    const node = { id: 'styled', position: { x: 0, y: 0 }, width: 20, height: 20, style: { background: 'red', backgroundColor: 'blue' } };
    const state: MinimapState = { ...initial, nodes: [node] };
    const color = vi.fn((value: Readonly<MinimapNode>) => { if (value.style) value.style.background = 'mutated'; return undefined; });
    const minimap = createWorkflowMinimap(target, state, { geometryMode: 'vue-flow', autoHide: false, nodeColor: color, onViewportChange: vi.fn() });
    const fill = () => target.querySelector('[data-minimap-node="styled"] path')!.getAttribute('fill');
    expect(fill()).toBe('red'); expect(node.style.background).toBe('red');
    minimap.update({ ...state, nodes: [{ ...node, style: { background: '', backgroundColor: 'blue' } }] }); expect(fill()).toBe('blue');
    minimap.setOptions({ nodeColor: 'green' }); expect(fill()).toBe('green');
    minimap.setOptions({ geometryMode: 'legacy', nodeColor: () => undefined }); expect(fill()).toBe('var(--graphkit-minimap-node, var(--bh-diagram-node-fill))');
    minimap.destroy();
  });
  it('uses node callback fallbacks and hides zero-size nodes in source geometry mode', () => {
    const target=host();const state:MinimapState={...initial,nodes:[{id:'ready',position:{x:0,y:0},width:20,height:20},{id:'pending',position:{x:50,y:0},width:0,height:20}]};const color=vi.fn((node:Readonly<typeof state.nodes[number]>)=>node.id==='ready'?undefined:'red');
    const minimap=createWorkflowMinimap(target,state,{geometryMode:'vue-flow',autoHide:false,nodeColor:color,nodeStrokeColor:()=>undefined,nodeClassName:()=>undefined,onViewportChange:vi.fn()});
    const path=target.querySelector('[data-minimap-node="ready"] path')!;expect(path.getAttribute('fill')).toBe('var(--graphkit-minimap-node, var(--bh-diagram-node-fill))');expect(path.getAttribute('stroke')).toBe('none');expect(target.querySelector('[data-minimap-node="pending"]')).toBeNull();expect(color).toHaveBeenCalledTimes(1);
    minimap.update({...state,nodes:state.nodes.map(node=>node.id==='pending'?{...node,width:10}:node)});expect(target.querySelector('[data-minimap-node="pending"] path')?.getAttribute('fill')).toBe('red');
    minimap.setOptions({geometryMode:'legacy'});minimap.update(state);expect(target.querySelector('[data-minimap-node="pending"]')).not.toBeNull();minimap.destroy();
  });
  it('uses source drag delta and centered wheel zoom with runtime input settings', () => {
    const target=host();let state:MinimapState={...initial,viewport:{x:20,y:30,zoom:2}};const proposals:{x:number;y:number;zoom:number}[]=[];
    const minimap=createWorkflowMinimap(target,state,{geometryMode:'vue-flow',interactionMode:'vue-flow',autoHide:false,onViewportChange:viewport=>{proposals.push(viewport);state={...state,viewport};minimap.update(state)}});const root=target.querySelector<HTMLElement>('.graphkit-minimap')!;const svg=root.querySelector('svg')!;vi.spyOn(svg,'getBoundingClientRect').mockReturnValue({left:0,top:0,width:200,height:150} as DOMRect);
    const pointer=(type:string,x:number,y:number)=>{const event=new MouseEvent(type,{bubbles:true,button:0,clientX:x,clientY:y});Object.defineProperty(event,'pointerId',{value:4});return event};
    root.dispatchEvent(pointer('pointerdown',20,20));root.dispatchEvent(pointer('pointermove',30,25));expect(proposals).toHaveLength(0);
    minimap.setOptions({pannable:true,zoomable:true,inversePan:true,zoomStep:2});root.dispatchEvent(pointer('pointerdown',20,20));expect(proposals).toHaveLength(0);
    const scale=Math.max(490/200,55/150);root.dispatchEvent(pointer('pointermove',30,25));expect(proposals.at(-1)?.x).toBeCloseTo(20+10*scale*2);expect(proposals.at(-1)?.y).toBeCloseTo(30+5*scale*2);root.dispatchEvent(pointer('pointerup',30,25));
    const before=state.viewport;root.dispatchEvent(new WheelEvent('wheel',{bubbles:true,cancelable:true,deltaY:-2,deltaMode:1,clientX:20,clientY:20}));const after=proposals.at(-1)!;expect(after.zoom).toBeCloseTo(before.zoom*2**.2);expect((100-after.x)/after.zoom).toBeCloseTo((100-before.x)/before.zoom);expect((50-after.y)/after.zoom).toBeCloseTo((50-before.y)/before.zoom);
    minimap.destroy();
  });
  it('cancels an active minimap drag when interaction mode changes', () => {
    const target=host();const changed=vi.fn();const minimap=createWorkflowMinimap(target,initial,{onViewportChange:changed,autoHide:false});const root=target.querySelector<HTMLElement>('.graphkit-minimap')!;vi.spyOn(root.querySelector('svg')!,'getBoundingClientRect').mockReturnValue({left:0,top:0,width:200,height:120} as DOMRect);
    const pointer=(type:string,x:number)=>{const event=new MouseEvent(type,{bubbles:true,button:0,clientX:x,clientY:20});Object.defineProperty(event,'pointerId',{value:4});return event};
    root.dispatchEvent(pointer('pointerdown',20));expect(changed).toHaveBeenCalledTimes(1);minimap.setOptions({interactionMode:'vue-flow',pannable:true});root.dispatchEvent(pointer('pointermove',40));expect(changed).toHaveBeenCalledTimes(1);minimap.destroy();
  });
  it('uses source viewport margins, empty state and runtime geometry changes when opted in', () => {
    const target=host();const minimap=createWorkflowMinimap(target,initial,{onViewportChange:vi.fn(),geometryMode:'vue-flow'});const root=target.querySelector<HTMLElement>('.graphkit-minimap')!;const svg=root.querySelector('svg')!;
    expect(root.style.width).toBe('200px');expect(root.style.height).toBe('150px');expect(svg.getAttribute('viewBox')!.split(' ').map(Number)).toEqual([-12,-142,504,384]);
    minimap.update({...initial,viewport:{x:-20,y:-40,zoom:2}});expect(svg.getAttribute('viewBox')!.split(' ').map(Number)).toEqual([-12,-157,504,384]);
    minimap.update({...initial,nodes:[],viewport:{x:-20,y:-40,zoom:2}});expect(root.hidden).toBe(false);expect(svg.getAttribute('viewBox')!.split(' ').map(Number)).toEqual([7.5,5,105,80]);
    minimap.setOptions({width:100,height:100,offsetScale:0});expect(svg.getAttribute('viewBox')!.split(' ').map(Number)).toEqual([10,-5,100,100]);
    minimap.setOptions({geometryMode:'legacy'});expect(root.hidden).toBe(true);minimap.destroy();
  });
  it('maps source-mode pointer coordinates through SVG letterboxing', () => {
    const target=host();const onViewportChange=vi.fn();const minimap=createWorkflowMinimap(target,initial,{onViewportChange,geometryMode:'vue-flow'});const root=target.querySelector<HTMLElement>('.graphkit-minimap')!;const svg=root.querySelector('svg')!;
    vi.spyOn(svg,'getBoundingClientRect').mockReturnValue({left:0,top:0,width:200,height:150} as DOMRect);
    root.dispatchEvent(new MouseEvent('pointerdown',{button:0,clientX:0,clientY:75,bubbles:true}));
    const scale=Math.min(200/504,150/384);const flowX=-12-(200-504*scale)/2/scale;expect(onViewportChange.mock.calls[0]![0].x).toBeCloseTo(100-flowX);expect(onViewportChange.mock.calls[0]![0].y).toBeCloseTo(0);minimap.destroy();
  });
  it('resizes its viewport and recalculates the map aspect ratio without losing focus', () => {
    const target=host();const minimap=createWorkflowMinimap(target,initial,{onViewportChange:vi.fn(),autoHide:false,width:240,height:120});
    const root=target.querySelector<HTMLElement>('.graphkit-minimap')!;const svg=root.querySelector('svg')!;const aspect=()=>{const value=svg.getAttribute('viewBox')!.split(' ').map(Number);return value[2]!/value[3]!};
    expect(root.style.width).toBe('240px');expect(aspect()).toBeCloseTo(2);root.focus();minimap.setOptions({width:120,height:240});expect(aspect()).toBeCloseTo(.5);expect(document.activeElement).toBe(root);
    expect(()=>minimap.setOptions({width:0,height:80})).toThrow(TypeError);expect(root.style.width).toBe('120px');expect(root.style.height).toBe('240px');minimap.destroy();
  });
  it('updates background and rectangular corner radius independently, rejecting invalid updates atomically', () => {
    const target=host();const minimap=createWorkflowMinimap(target,initial,{onViewportChange:vi.fn(),bgColor:'red',nodeBorderRadius:0});
    const root=target.querySelector<HTMLElement>('.graphkit-minimap')!; const path=()=>target.querySelector('[data-minimap-node="b"] path')!.getAttribute('d');
    const square=path();expect(root.style.background).toBe('red');minimap.setOptions({bgColor:'blue',nodeBorderRadius:12});expect(root.style.background).toBe('blue');expect(path()).not.toBe(square);
    const rounded=path();expect(()=>minimap.setOptions({bgColor:'green',nodeBorderRadius:-1})).toThrow(TypeError);expect(root.style.background).toBe('blue');expect(path()).toBe(rounded);minimap.destroy();
  });
  it('renders the actual node shape, selection and trace, and follows visibility and size changes', () => {
    const target = host();
    const minimap = createWorkflowMinimap(target, initial, { onViewportChange: vi.fn() });
    const root = target.querySelector<HTMLElement>('.graphkit-minimap')!;
    expect(root.hidden).toBe(false);
    expect(target.querySelectorAll('[data-minimap-node]')).toHaveLength(2);
    expect(target.querySelector('[data-minimap-node="a"] path')?.getAttribute('d')).toContain('40');
    expect(target.querySelector('[data-minimap-node="a"] path')?.getAttribute('stroke')).toContain('selected');
    expect(target.querySelector('[data-minimap-node="b"]')?.getAttribute('opacity')).toBe('0.3');
    expect(target.querySelector('[data-minimap-viewport]')?.getAttribute('width')).toBe('200');
    minimap.setLabel('Bản đồ'); expect(root.getAttribute('aria-label')).toBe('Bản đồ');
    minimap.update({ ...initial, pane: { width: 800, height: 200 }, trace: null });
    expect(root.hidden).toBe(true);
    minimap.update({ ...initial, pane: { width: 0, height: 0 } });
    expect(root.hidden).toBe(true);
    minimap.destroy(); minimap.destroy();
    expect(target.childElementCount).toBe(0);
  });

  it('pans via pointer and keyboard, zooms by wheel, and cleans up listeners', () => {
    const target = host(); const change = vi.fn();
    const minimap = createWorkflowMinimap(target, initial, { onViewportChange: change, autoHide: false });
    const root = target.querySelector<HTMLElement>('.graphkit-minimap')!;
    const svg = root.querySelector('svg')!;
    vi.spyOn(svg, 'getBoundingClientRect').mockReturnValue({ x: 0, y: 0, left: 0, top: 0, right: 200, bottom: 120, width: 200, height: 120, toJSON() {} });
    root.dispatchEvent(new MouseEvent('pointerdown', { button: 0, clientX: 100, clientY: 60, bubbles: true, cancelable: true }));
    expect(change).toHaveBeenCalledTimes(1);
    const pan = change.mock.calls[0]![0];
    expect(pan.zoom).toBe(1); expect(Number.isFinite(pan.x)).toBe(true);
    root.dispatchEvent(new WheelEvent('wheel', { deltaY: -100, clientX: 100, clientY: 60, bubbles: true, cancelable: true }));
    expect(change.mock.calls[1]![0].zoom).toBeGreaterThan(1);
    root.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
    expect(change.mock.calls[2]![0].x).toBeLessThan(initial.viewport.x);
    minimap.destroy(); root.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    expect(change).toHaveBeenCalledTimes(3);
  });
});

describe('workflow legend', () => {
  it('uses legacy data for semantic rows while respecting explicit top-level values', () => {
    const target = host();
    const legend = createWorkflowLegend(target, { nodes: [{ id: 'a' }, { id: 'b' }], edges: [{ id: 'e', source: 'a', target: 'b', variant: 'default', possible: false, context: false, data: { variant: 'failure', certainty: 'possible', context: true, label: 'yes' } }] }, { open: true });
    expect(target.textContent).not.toContain('Failure'); expect(target.textContent).not.toContain('Possible'); expect(target.textContent).not.toContain('Context'); expect(target.textContent).toContain('Branch label'); legend.destroy();
  });
  it('uses the edge presentation policy for stroke, markers, execution dashes and failures', () => {
    const target = host();
    const legend = createWorkflowLegend(target, { nodes: [{ id: 'a' }, { id: 'b' }], edges: [
      { id: 'a', source: 'a', target: 'b', variant: 'failure', tone: 'sync', possible: true, context: true, execution: 'unfinished' },
      { id: 'b', source: 'a', target: 'b', execution: 'notTaken' },
    ] }, { open: true, presentation: { tones: { sync: { stroke: 'purple', dash: '2 2' } }, executionColors: { unfinished: 'orange' } } });
    const row = (label: string) => [...target.querySelectorAll('li')].find(item => item.lastElementChild?.textContent === label)!;
    const failure = row('Failure'); const path = failure.querySelector('svg path')!;
    expect(path.getAttribute('stroke')).toBe('orange'); expect(path.getAttribute('stroke-dasharray')).toBe('var(--graphkit-edge-execution-unfinished-dash, 4 3)');
    expect(path.getAttribute('stroke-width')).toBe('var(--graphkit-edge-execution-width, var(--bh-border-width-focused, 2px))');
    expect(failure.querySelectorAll('svg path')).toHaveLength(4); expect(failure.querySelectorAll('svg path')[1]!.getAttribute('fill')).toBe('none');
    expect(failure.querySelector('[data-legend-failure-mark] circle')).not.toBeNull(); expect(failure.querySelector('[data-legend-failure-mark] path')?.getAttribute('d')).toBe('M15 9 9 15 M9 9 15 15'); expect(failure.querySelector('[data-legend-failure-mark]')?.getAttribute('stroke')).toBe('var(--graphkit-edge-failure-icon, var(--bh-color-icon-danger))');
    expect(row('Run not taken').querySelector('svg path')?.getAttribute('stroke-dasharray')).toBe('var(--graphkit-edge-execution-notTaken-dash, 6 3)');
    expect(row('Run not taken').querySelector('svg path')?.getAttribute('stroke')).toBe('var(--graphkit-edge-execution-notTaken, var(--bh-diagram-nottaken-stroke))');
    legend.destroy();
  });
  it('lists only graph semantics present, supports localized labels and updates without stale rows', () => {
    const target = host(); const changed = vi.fn();
    const graph: LegendState = {
      nodes: [{ id: 'a' }, { id: 'b' }],
      edges: [{ id: 'ab', source: 'a', target: 'b', variant: 'failure', data: { possible: true, execution: 'failed' }, label: 'yes' }, { id: 'ba', source: 'b', target: 'a', variant: 'failure', tone: 'sync' }],
      kinds: [{ kind: 'worker', label: 'Worker', shape: 'hexagon' }], jumpsVisible: true, traceActive: true,
    };
    const legend = createWorkflowLegend(target, graph, { open: true, texts: { title: 'Chú giải', close: 'Đóng' }, onOpenChange: changed });
    expect(target.textContent).toContain('Chú giải');
    expect([...target.querySelectorAll('li')].filter((item) => item.lastElementChild?.textContent === 'Failure')).toHaveLength(2); expect(target.textContent).toContain('Possible'); expect(target.textContent).toContain('Run failed');
    expect(target.textContent).toContain('Loops back'); expect(target.textContent).toContain('Branch label'); expect(target.textContent).toContain('Jump links'); expect(target.textContent).toContain('Off the trace');
    expect(target.querySelector('.graphkit-legend-kind--worker svg')).not.toBeNull();
    target.querySelector<HTMLButtonElement>('button')!.focus();
    legend.setTexts({ title: 'Sơ đồ', close: 'Đóng', exampleNode: 'BƯỚC' });
    expect(target.querySelector('section')?.getAttribute('aria-label')).toBe('Sơ đồ');
    expect(target.textContent).toContain('↳ BƯỚC'); expect(target.querySelector('button')?.title).toBe('Đóng');
    const chip = target.querySelector<HTMLElement>('[data-legend-jump="chip"]')!; const counter = target.querySelector<HTMLElement>('[data-legend-jump="counter"]')!;
    expect(chip.textContent).toBe('↳ BƯỚC'); expect(chip.style.background).toContain('--graphkit-chip-bg'); expect(chip.style.color).toContain('--graphkit-chip-fg');
    expect(counter.textContent).toBe('↲ 2'); expect(counter.style.background).toContain('--graphkit-counter-bg'); expect(counter.style.color).toContain('--graphkit-counter-fg');
    expect(document.activeElement).toBe(target.querySelector('button'));
    legend.update({ nodes: [{ id: 'a' }], edges: [] });
    expect(target.textContent).not.toContain('Failure'); expect(target.textContent).not.toContain('Loops back'); expect(target.textContent).not.toContain('Jump links');
    target.querySelector<HTMLButtonElement>('button[aria-label="Đóng"]')!.click();
    expect(target.querySelector('section')?.hidden).toBe(true); expect(changed).toHaveBeenCalledWith(false);
    legend.destroy(); legend.destroy(); expect(target.childElementCount).toBe(0);
  });
});

describe('canvas overview integration', () => {
  it('updates the minimap and legend with graph, viewport and trace changes and removes them on destroy', async () => {
    const target = host();
    const canvas = createWorkflowCanvas(target, {
      nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 80, height: 40 }, { id: 'b', label: 'B', position: { x: 400, y: 0 }, width: 80, height: 40 }],
      edges: [{ id: 'ab', source: 'a', target: 'b', variant: 'failure' }],
    });
    const root = target.querySelector<HTMLElement>('.graphkit-canvas')!;
    Object.defineProperty(root, 'clientWidth', { value: 200 });
    Object.defineProperty(root, 'clientHeight', { value: 100 });
    canvas.setViewport({ x: 0, y: 0, zoom: 1 });
    expect(target.querySelectorAll('[data-minimap-node]')).toHaveLength(2);
    target.querySelector<HTMLButtonElement>('button[aria-label="Legend"]')!.click();
    expect(target.querySelector<HTMLElement>('.graphkit-legend')!.hidden).toBe(false);
    expect(target.querySelector('.graphkit-legend')!.textContent).toContain('Failure');
    canvas.trace('a', { direction: 'in', depth: 1 });
    expect(target.querySelector('[data-minimap-node="b"]')?.getAttribute('opacity')).toBe('0.3');
    canvas.setGraph({ nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }], edges: [] });
    expect(target.querySelectorAll('[data-minimap-node]')).toHaveLength(1);
    expect(target.querySelector('.graphkit-legend')!.textContent).not.toContain('Failure');
    canvas.destroy(); expect(target.childElementCount).toBe(0);
  });
});

it('applies host minimap styles per node and updates the mask without changing selected graph values', () => {
  const target = host();
  const minimap = createWorkflowMinimap(target, initial, { autoHide: false, onViewportChange: vi.fn(), maskColor: 'rgba(1, 2, 3, 0.5)', maskStrokeColor: 'purple', maskStrokeWidth: 3, maskBorderRadius: 8, nodeColor: node => node.id === 'a' ? 'red' : 'blue', nodeStrokeColor: node => node.selected ? 'green' : 'black', nodeStrokeWidth: 4, nodeClassName: node => `custom-${node.id}` });
  const a = target.querySelector('[data-minimap-node=a]')!; const b = target.querySelector('[data-minimap-node=b]')!;
  expect(a.getAttribute('class')).toContain('custom-a'); expect(a.querySelector('path')?.getAttribute('fill')).toBe('red'); expect(a.querySelector('path')?.getAttribute('stroke')).toBe('green'); expect(b.querySelector('path')?.getAttribute('fill')).toBe('blue');
  expect(a.querySelector('path')?.getAttribute('stroke-width')).toBe('4'); expect(target.querySelector('[data-minimap-mask]')?.getAttribute('fill')).toBe('rgba(1, 2, 3, 0.5)');
  expect(target.querySelector('[data-minimap-mask]')?.getAttribute('d')).toContain('Q'); expect(target.querySelector('[data-minimap-viewport]')?.getAttribute('rx')).toBe('8'); expect(target.querySelector('[data-minimap-viewport]')?.getAttribute('stroke')).toBe('purple');
  minimap.setOptions({ nodeColor: 'orange', maskBorderRadius: 0 }); expect(target.querySelector('[data-minimap-node=a] path')?.getAttribute('fill')).toBe('orange'); expect(target.querySelector('[data-minimap-viewport]')?.hasAttribute('rx')).toBe(false);
  expect(initial.nodes[0]?.selected).toBe(true); minimap.destroy();
});

it('independently disables pan and zoom including keyboard and cancels an active pointer on update', () => {
  const target = host(); const change = vi.fn(); const minimap = createWorkflowMinimap(target, initial, { autoHide: false, onViewportChange: change });
  const root = target.querySelector<HTMLElement>('.graphkit-minimap')!; const svg = root.querySelector('svg')!;
  vi.spyOn(svg, 'getBoundingClientRect').mockReturnValue({ x: 0, y: 0, left: 0, top: 0, right: 200, bottom: 120, width: 200, height: 120, toJSON() {} });
  const pointer = (type: string, x: number) => { const event = new MouseEvent(type, { button: 0, clientX: x, clientY: 60, bubbles: true, cancelable: true }); Object.defineProperty(event, 'pointerId', { value: 1 }); return event; };
  root.dispatchEvent(pointer('pointerdown', 100)); expect(change).toHaveBeenCalledTimes(1);
  expect(root.hasAttribute('data-workflow-no-keys')).toBe(true); expect(root.style.touchAction).toBe('none');
  minimap.setOptions({ pannable: false }); expect(root.style.touchAction).toBe('auto'); expect(root.getAttribute('aria-label')).not.toContain('arrow keys'); root.dispatchEvent(pointer('pointermove', 120)); root.dispatchEvent(pointer('pointerdown', 120));
  const panKey = new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }); root.dispatchEvent(panKey); expect(panKey.defaultPrevented).toBe(false); expect(change).toHaveBeenCalledTimes(1);
  const wheel = new WheelEvent('wheel', { deltaY: -100, clientX: 100, clientY: 60, bubbles: true, cancelable: true }); root.dispatchEvent(wheel); expect(wheel.defaultPrevented).toBe(true); expect(change).toHaveBeenCalledTimes(2);
  minimap.setOptions({ pannable: true, zoomable: false }); expect(root.style.touchAction).toBe('none'); expect(root.getAttribute('aria-label')).not.toContain('plus or minus'); const disabledWheel = new WheelEvent('wheel', { deltaY: -100, clientX: 100, clientY: 60, bubbles: true, cancelable: true }); root.dispatchEvent(disabledWheel);
  const zoomKey = new KeyboardEvent('keydown', { key: '+', bubbles: true, cancelable: true }); root.dispatchEvent(zoomKey); expect(disabledWheel.defaultPrevented).toBe(false); expect(zoomKey.defaultPrevented).toBe(false); expect(change).toHaveBeenCalledTimes(2);
  root.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true })); expect(change).toHaveBeenCalledTimes(3);
  expect(() => minimap.setOptions({ maskStrokeWidth: -1 })).toThrow(/maskStrokeWidth/); expect(() => minimap.setOptions({ zoomable: 'false' } as never)).toThrow(/zoomable/);
  minimap.destroy(); expect(() => minimap.setOptions({ pannable: true })).toThrow(/destroyed/);
});

it('keeps custom minimap node renderers across updates and disposes them on removal or replacement', () => {
  const target = host(); const mounted = vi.fn(); const updated = vi.fn(); const disposed = vi.fn();
  const minimap = createWorkflowMinimap(target, initial, { autoHide: false, onViewportChange() {}, nodeRenderer(group, context) {
    mounted(context.node.id); const marker = document.createElementNS('http://www.w3.org/2000/svg', 'circle'); marker.setAttribute('data-custom', context.node.id); group.append(marker);
    return { update(next) { updated(next.node.id); marker.setAttribute('data-selected', String(!!next.node.selected)); }, dispose() { disposed(context.node.id); } };
  } });
  const original = target.querySelector('[data-minimap-node="a"]')!; expect(mounted.mock.calls.map(call => call[0])).toEqual(['a', 'b']);
  minimap.update({ ...initial, nodes: [{ ...initial.nodes[0]!, selected: false }] });
  expect(target.querySelector('[data-minimap-node="a"]')).toBe(original); expect(updated).toHaveBeenCalledWith('a'); expect(disposed).toHaveBeenCalledWith('b');
  minimap.setOptions({ nodeRenderer: null }); expect(disposed).toHaveBeenCalledWith('a'); expect(target.querySelector('[data-minimap-node="a"] path')).not.toBeNull(); minimap.destroy();
});

it('queues a reentrant minimap update from custom renderer and cleans up a superseded mount', () => {
  const target = host(); const dispose = vi.fn(); let minimap: ReturnType<typeof createWorkflowMinimap>; let nested = false;
  minimap = createWorkflowMinimap(target, initial, { autoHide: false, onViewportChange() {} });
  minimap.setOptions({ nodeRenderer(group) {
    if (!nested) { nested = true; minimap.update({ ...initial, nodes: [initial.nodes[1]!] }); }
    group.append(document.createElementNS('http://www.w3.org/2000/svg', 'circle')); return { update() {}, dispose };
  } });
  expect(target.querySelector('[data-minimap-node="a"]')).toBeNull(); expect(target.querySelector('[data-minimap-node="b"] circle')).not.toBeNull(); expect(dispose).toHaveBeenCalledTimes(1); minimap.destroy(); expect(dispose).toHaveBeenCalledTimes(2);
});

it('renders custom minimap node types and built-in shapes together', () => {
  const target = host(); const dispose = vi.fn(); const factory = vi.fn((group: SVGGElement) => { group.append(document.createElementNS('http://www.w3.org/2000/svg', 'circle')); return { update() {}, dispose }; });
  const nodes = [{ ...initial.nodes[0]!, type: 'custom' }, { ...initial.nodes[1]!, type: 'standard' }];
  const minimap = createWorkflowMinimap(target, { ...initial, nodes }, { autoHide: false, onViewportChange() {}, nodeRenderers: { custom: factory } });
  expect(target.querySelector('[data-minimap-node="a"] circle')).not.toBeNull(); expect(target.querySelector('[data-minimap-node="b"] path')).not.toBeNull();
  minimap.update({ ...initial, nodes: [{ ...nodes[0]!, type: 'standard' }, nodes[1]!] }); expect(dispose).toHaveBeenCalledOnce(); expect(target.querySelector('[data-minimap-node="a"] path')).not.toBeNull(); minimap.destroy();
});

it('leaves browser chords and custom descendant keyboard input alone', () => {
  const target = host(); const changed = vi.fn(); const minimap = createWorkflowMinimap(target, initial, {autoHide:false, onViewportChange:changed});
  const root = target.querySelector<HTMLElement>('.graphkit-minimap')!;
  for (const init of [{ctrlKey:true}, {metaKey:true}, {altKey:true}, {isComposing:true}]) {
    const event = new KeyboardEvent('keydown', {key:'+', bubbles:true, cancelable:true, ...init}); root.dispatchEvent(event); expect(event.defaultPrevented).toBe(false);
  }
  const consumed = new KeyboardEvent('keydown', {key:'ArrowRight', bubbles:true, cancelable:true}); consumed.preventDefault(); root.dispatchEvent(consumed); expect(changed).not.toHaveBeenCalled();
  for (const mode of ['open', 'closed'] as const) {
    const nested = document.createElement('span'); if (mode === 'closed') nested.dataset.workflowNoKeys = ''; root.append(nested);
    const editor = document.createElement('input'); nested.attachShadow({mode}).append(editor);
    const event = new KeyboardEvent('keydown', {key:'ArrowRight', bubbles:true, composed:true, cancelable:true}); editor.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false); expect(changed).not.toHaveBeenCalled(); nested.remove();
  }
  const pan = new KeyboardEvent('keydown', {key:'ArrowRight', bubbles:true, cancelable:true}); root.dispatchEvent(pan);
  expect(pan.defaultPrevented).toBe(true); expect(changed).toHaveBeenCalledTimes(1); minimap.destroy();
});

it('cleans a failed minimap pointer start and permits a later gesture', () => {
  const target=host();const failure=new Error('viewport failed');let fail=true;const errors:unknown[]=[];
  const onError=(event:ErrorEvent)=>{errors.push(event.error);event.preventDefault();};window.addEventListener('error',onError);
  const changed=vi.fn(()=>{if(fail)throw failure;});const minimap=createWorkflowMinimap(target,initial,{autoHide:false,onViewportChange:changed});
  const root=target.querySelector<HTMLElement>('.graphkit-minimap')!;vi.spyOn(root.querySelector('svg')!,'getBoundingClientRect').mockReturnValue({left:0,top:0,width:200,height:120} as DOMRect);
  const captured=new Set<number>();root.setPointerCapture=id=>{captured.add(id);};root.hasPointerCapture=id=>captured.has(id);root.releasePointerCapture=id=>{captured.delete(id);};
  const pointer=(type:string,id:number)=>{const event=new MouseEvent(type,{bubbles:true,button:0,clientX:20,clientY:20});Object.defineProperty(event,'pointerId',{value:id});return event;};
  try {root.dispatchEvent(pointer('pointerdown',1));expect(captured.size).toBe(0);expect(errors).toContain(failure);fail=false;root.dispatchEvent(pointer('pointerdown',2));expect(captured.has(2)).toBe(true);expect(changed).toHaveBeenCalledTimes(2);root.dispatchEvent(pointer('pointerup',2));}
  finally {minimap.destroy();window.removeEventListener('error',onError);}
});
it('does not cancel a newer minimap gesture started reentrantly before an old callback throws', () => {
  const target=host();const failure=new Error('old callback');const errors:unknown[]=[];const onError=(event:ErrorEvent)=>{errors.push(event.error);event.preventDefault();};window.addEventListener('error',onError);
  let root:HTMLElement;let first=true;let calls=0;
  const pointer=(type:string,id:number)=>{const event=new MouseEvent(type,{bubbles:true,button:0,clientX:20,clientY:20});Object.defineProperty(event,'pointerId',{value:id});return event;};
  const minimap=createWorkflowMinimap(target,initial,{autoHide:false,onViewportChange(){calls++;if(first){first=false;root.dispatchEvent(pointer('pointerup',1));root.dispatchEvent(pointer('pointerdown',2));throw failure;}}});
  root=target.querySelector<HTMLElement>('.graphkit-minimap')!;vi.spyOn(root.querySelector('svg')!,'getBoundingClientRect').mockReturnValue({left:0,top:0,width:200,height:120} as DOMRect);
  const captured=new Set<number>();root.setPointerCapture=id=>{captured.add(id);};root.hasPointerCapture=id=>captured.has(id);root.releasePointerCapture=id=>{captured.delete(id);};
  try {root.dispatchEvent(pointer('pointerdown',1));expect(errors).toContain(failure);expect(captured.has(2)).toBe(true);root.dispatchEvent(pointer('pointermove',2));expect(calls).toBe(3);root.dispatchEvent(pointer('pointerup',2));}
  finally {minimap.destroy();window.removeEventListener('error',onError);}
});

it('clears minimap drag state when pointer capture fails', () => {
  const target=host();const failure=new Error('capture failed');const errors:unknown[]=[];const onError=(event:ErrorEvent)=>{errors.push(event.error);event.preventDefault();};window.addEventListener('error',onError);
  const changed=vi.fn();const minimap=createWorkflowMinimap(target,initial,{autoHide:false,onViewportChange:changed});const root=target.querySelector<HTMLElement>('.graphkit-minimap')!;
  vi.spyOn(root.querySelector('svg')!,'getBoundingClientRect').mockReturnValue({left:0,top:0,width:200,height:120} as DOMRect);let fail=true;root.setPointerCapture=()=>{if(fail)throw failure;};
  const pointer=(id:number)=>{const event=new MouseEvent('pointerdown',{bubbles:true,button:0,clientX:20,clientY:20});Object.defineProperty(event,'pointerId',{value:id});return event;};
  try {root.dispatchEvent(pointer(1));expect(errors).toContain(failure);fail=false;root.dispatchEvent(pointer(2));expect(changed).toHaveBeenCalledOnce();}
  finally {minimap.destroy();window.removeEventListener('error',onError);}
});

it('fits a small canvas without changing the configured minimap aspect ratio', () => {
  const canvas=document.createElement('div');canvas.className='graphkit-canvas';Object.defineProperties(canvas,{clientWidth:{value:180},clientHeight:{value:80}});document.body.append(canvas);
  const target=document.createElement('div');Object.assign(target.style,{position:'absolute',right:'8px',bottom:'44px'});canvas.append(target);
  const minimap=createWorkflowMinimap(target,initial,{autoHide:false,onViewportChange() {}});
  try {const root=target.querySelector<HTMLElement>('.graphkit-minimap')!;const width=parseFloat(root.style.width),height=parseFloat(root.style.height);expect(width).toBeLessThan(200);expect(height).toBeLessThanOrEqual(28);expect(width/height).toBeCloseTo(200/120);}
  finally {minimap.destroy();canvas.remove();}
});
it('adjusts source-mode drag mapping to the displayed minimap scale', () => {
  const distance=(width:number,height:number) => {
    const target=host();const changed=vi.fn();const minimap=createWorkflowMinimap(target,initial,{autoHide:false,interactionMode:'vue-flow',pannable:true,onViewportChange:changed});const root=target.querySelector<HTMLElement>('.graphkit-minimap')!;
    vi.spyOn(root.querySelector('svg')!,'getBoundingClientRect').mockReturnValue({left:0,top:0,width,height} as DOMRect);
    const event=(type:string,x:number)=>{const value=new MouseEvent(type,{bubbles:true,button:0,clientX:x,clientY:20});Object.defineProperty(value,'pointerId',{value:1});return value;};
    try {root.dispatchEvent(event('pointerdown',20));root.dispatchEvent(event('pointermove',30));return changed.mock.lastCall![0].x as number;} finally {minimap.destroy();target.remove();}
  };
  expect(distance(100,60)).toBeCloseTo(2*distance(200,120));
});

it('keeps minimap zoom viewport finite across intermediate numeric overflow', () => {
  const target = host(); const change = vi.fn();
  const minimap = createWorkflowMinimap(target, { nodes: [], viewport: { x: -8e307, y: 0, zoom: 1 }, pane: { width: 1.6e308, height: 100 } }, { onViewportChange: change, autoHide: false });
  try {
    const root = target.querySelector<HTMLElement>('.graphkit-minimap')!;
    root.dispatchEvent(new KeyboardEvent('keydown', { key: '+', bubbles: true, cancelable: true }));
    expect(change).toHaveBeenCalledOnce(); const viewport = change.mock.calls[0]![0]; expect(Number.isFinite(viewport.x)).toBe(true); expect(viewport.x / 1e308).toBeCloseTo(-1.12);
    change.mockClear(); minimap.update({ nodes: [], viewport: { x: -1.7e308, y: 0, zoom: 1 }, pane: { width: 200, height: 100 } });
    root.dispatchEvent(new KeyboardEvent('keydown', { key: '+', bubbles: true, cancelable: true })); expect(change).not.toHaveBeenCalled();
  } finally { minimap.destroy(); }
});


it('keeps toned failure legend marks opaque while fading the edge sample', () => {
  const target = host(); const legend = createWorkflowLegend(target, { nodes: [{ id: 'a' }, { id: 'b' }], edges: [{ id: 'e', source: 'a', target: 'b', tone: 'red', variant: 'failure' }] }, { open: true });
  try { const row = [...target.querySelectorAll('li')].find(item => item.lastElementChild?.textContent === 'Failure')!; const svg = row.querySelector('svg')!;
    expect(svg.getAttribute('opacity')).toBeNull(); expect(svg.querySelector('path')?.getAttribute('opacity')).toBe('0.55'); expect(svg.querySelector('[data-legend-failure-mark]')?.getAttribute('opacity')).toBeNull();
  } finally { legend.destroy(); }
});

it('reuses built-in minimap nodes on pan while rerunning appearance callbacks in order', () => {
  const target = host(); const calls: string[] = [];
  const minimap = createWorkflowMinimap(target, initial, { autoHide: false, onViewportChange() {}, nodeClassName: n => { calls.push(`class:${n.id}`); return `host-${n.id}`; }, nodeColor: n => { calls.push(`color:${n.id}`); return n.selected ? 'red' : 'blue'; }, nodeStrokeColor: n => { calls.push(`stroke:${n.id}`); return 'black'; } });
  try {
    const a = target.querySelector('[data-minimap-node="a"]')!; const outline = a.firstElementChild!; a.setAttribute('data-extra', 'host'); outline.setAttribute('data-extra', 'host'); a.append(document.createElementNS('http://www.w3.org/2000/svg', 'circle')); calls.length = 0;
    minimap.update({ ...initial, viewport: { x: 20, y: 10, zoom: 1 } });
    expect(target.querySelector('[data-minimap-node="a"]')).toBe(a); expect(a.firstElementChild).toBe(outline); expect(a.hasAttribute('data-extra')).toBe(false); expect(outline.hasAttribute('data-extra')).toBe(false); expect(a.querySelector('circle')).toBeNull();
    expect(calls).toEqual(['class:a', 'color:a', 'stroke:a', 'class:b', 'color:b', 'stroke:b']);
    minimap.update({ ...initial, nodes: [initial.nodes[1]!, { ...initial.nodes[0]!, selected: false }] });
    expect([...target.querySelectorAll('[data-minimap-node]')].map(item => item.getAttribute('data-minimap-node'))).toEqual(['b', 'a']);
    expect(target.querySelector('[data-minimap-node="a"]')).toBe(a); expect(a.querySelector('path')?.getAttribute('fill')).toBe('blue');
  } finally { minimap.destroy(); }
});

it('replays a reentrant built-in appearance update without exposing partial keyed changes', () => {
  const target = host(); let change = false; let minimap: ReturnType<typeof createWorkflowMinimap>; const seen: string[] = [];
  minimap = createWorkflowMinimap(target, initial, { autoHide: false, onViewportChange() {}, nodeColor: node => {
    if (change && node.id === 'a') { change = false; seen.push(target.querySelector('[data-minimap-node="a"] path')!.getAttribute('fill')!); minimap.update({ ...initial, nodes: [initial.nodes[1]!] }); }
    return node.id === 'a' ? 'red' : 'blue';
  } });
  try { change = true; minimap.update({ ...initial, viewport: { x: 5, y: 0, zoom: 1 } }); expect(seen).toEqual(['red']); expect([...target.querySelectorAll('[data-minimap-node]')].map(node => node.getAttribute('data-minimap-node'))).toEqual(['b']); }
  finally { minimap.destroy(); }
});

it('preserves custom renderer transitions requested by a built-in appearance callback', () => {
  const target = host(); let trigger = false; let minimap: ReturnType<typeof createWorkflowMinimap>; const mounts: string[] = [];
  const factory = (_group: SVGGElement, context: { node: Readonly<MinimapNode> }) => { mounts.push(context.node.id); return { update() {}, dispose() {} }; };
  minimap = createWorkflowMinimap(target, initial, { autoHide: false, onViewportChange() {}, nodeColor: node => { if (trigger && node.id === 'a') { trigger = false; minimap.setOptions({ nodeRenderer: factory }); } return 'red'; } });
  try { trigger = true; minimap.update(initial); expect(mounts).toEqual(['b', 'a', 'b']); expect(target.querySelectorAll('[data-minimap-node]')).toHaveLength(2); }
  finally { minimap.destroy(); }
});

it('restores built-in outline and band after host DOM edits and avoids redundant node attribute mutations', async () => {
  const target = host(); const state: MinimapState = { ...initial, nodes: [{ id: 'n', position: { x: 0, y: 0 }, width: 120, height: 60, shape: 'subroutine' }] };
  const minimap = createWorkflowMinimap(target, state, { autoHide: false, onViewportChange() {} });
  try {
    const group = target.querySelector('[data-minimap-node="n"]')!; const [outline, band] = [...group.children]; expect(band).toBeDefined();
    band!.setAttribute('stroke', 'red'); band!.append(document.createElementNS('http://www.w3.org/2000/svg', 'circle')); outline!.append(document.createElementNS('http://www.w3.org/2000/svg', 'circle')); outline!.remove();
    minimap.update({ ...state, viewport: { x: 1, y: 0, zoom: 1 } });
    expect(group.firstElementChild).toBe(outline); expect(outline!.childNodes).toHaveLength(0); expect(band!.hasAttribute('stroke')).toBe(false); expect(band!.childNodes).toHaveLength(0);
    expect(band!.getAttribute('fill')).toBe('var(--graphkit-chrome-bg, var(--bh-color-surface-subtle))'); expect(band!.getAttribute('opacity')).toBe('0.55'); expect(band!.getAttribute('pointer-events')).toBe('none');
    const records: MutationRecord[] = []; const observer = new MutationObserver(entries => records.push(...entries)); observer.observe(group, { attributes: true, subtree: true });
    minimap.update({ ...state, viewport: { x: 2, y: 0, zoom: 1 } }); await Promise.resolve(); observer.disconnect();
    expect(records).toHaveLength(0);
  } finally { minimap.destroy(); }
});

it.each(['nodeClassName', 'nodeColor', 'nodeStrokeColor'] as const)('stops appearance callbacks after reentrant destruction in %s', key => {
  const target = host(); const calls: string[] = []; let destroy = false; let minimap: ReturnType<typeof createWorkflowMinimap>;
  const callback = (name: string) => (node: Readonly<MinimapNode>) => { calls.push(`${name}:${node.id}`); if (destroy && name === key && node.id === 'a') minimap.destroy(); return name; };
  minimap = createWorkflowMinimap(target, initial, { autoHide: false, onViewportChange() {}, nodeClassName: callback('nodeClassName'), nodeColor: callback('nodeColor'), nodeStrokeColor: callback('nodeStrokeColor') });
  calls.length = 0; destroy = true; minimap.update(initial);
  expect(calls.at(-1)).toBe(`${key}:a`); expect(calls.some(call => call.endsWith(':b'))).toBe(false); expect(target.querySelector('.graphkit-minimap')).toBeNull();
});
