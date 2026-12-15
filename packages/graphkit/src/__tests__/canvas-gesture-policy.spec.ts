// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { createWorkflowCanvas } from '../canvas.js';

function pointer(type: string, x: number, y: number, options: MouseEventInit = {}) { const event = new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX: x, clientY: y, ...options }); Object.defineProperty(event, 'pointerId', { value: 1 }); return event; }
function mount(gesture = {}) {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 10, y: 10 }, width: 20, height: 20 }], edges: [] }, { gesture });
  const root = host.querySelector<HTMLElement>('.graphkit-canvas')!; Object.defineProperties(root, { clientWidth: { value: 400 }, clientHeight: { value: 300 } });
  return { host, root, scene: root.querySelector<HTMLElement>('[data-workflow-scene]')!, canvas };
}

it('leaves embedded drag and wheel gestures to descendants, including runtime class changes', () => {
  const { host, root, scene, canvas } = mount(); canvas.setViewport({ x: 0, y: 0, zoom: 1 });
  const node = root.querySelector<HTMLElement>('[data-node-id="a"]')!;
  const embedded = document.createElement('div'); embedded.className = 'nodrag nowheel'; const child = document.createElement('span'); embedded.append(child); node.append(embedded);
  child.dispatchEvent(pointer('pointerdown', 10, 10)); root.dispatchEvent(pointer('pointermove', 50, 50)); root.dispatchEvent(pointer('pointerup', 50, 50));
  expect(canvas.getSnapshot().nodes[0]!.position).toEqual({ x: 10, y: 10 });
  const wheel = new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: 30 }); child.dispatchEvent(wheel);
  expect(wheel.defaultPrevented).toBe(false); expect(canvas.getViewport().zoom).toBe(1);
  canvas.setGesturePolicy({ noWheelClassName: 'host-scroll', noPanClassName: 'host-pan' });
  embedded.classList.add('host-scroll'); const customWheel = new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: 30 }); child.dispatchEvent(customWheel);
  expect(customWheel.defaultPrevented).toBe(false);
  scene.classList.add('host-pan'); scene.dispatchEvent(pointer('pointerdown', 0, 0)); root.dispatchEvent(pointer('pointermove', 40, 0)); root.dispatchEvent(pointer('pointerup', 40, 0));
  expect(canvas.getViewport().x).toBe(0);
  canvas.destroy(); host.remove();
});

it('respects gesture exclusion inside open shadow roots', () => {
  const { host, root, canvas } = mount(); canvas.setViewport({ x: 0, y: 0, zoom: 1 });
  const node = root.querySelector<HTMLElement>('[data-node-id="a"]')!; const custom = document.createElement('div'); node.append(custom);
  const shadow = custom.attachShadow({ mode: 'open' }); const excluded = document.createElement('div'); excluded.className = 'nodrag nowheel';
  const inner = document.createElement('span'); excluded.append(inner); shadow.append(excluded);
  inner.dispatchEvent(pointer('pointerdown', 10, 10, { composed: true })); root.dispatchEvent(pointer('pointermove', 50, 50)); root.dispatchEvent(pointer('pointerup', 50, 50));
  expect(canvas.getSnapshot().nodes[0]!.position).toEqual({ x: 10, y: 10 });
  const wheel = new WheelEvent('wheel', { bubbles: true, composed: true, cancelable: true, deltaY: 30 }); inner.dispatchEvent(wheel);
  expect(wheel.defaultPrevented).toBe(false); expect(canvas.getViewport().zoom).toBe(1);
  const closedHost = document.createElement('div'); closedHost.className = 'nodrag nowheel'; node.append(closedHost);
  const closed = closedHost.attachShadow({ mode: 'closed' }); const closedInner = document.createElement('span'); closed.append(closedInner);
  closedInner.dispatchEvent(pointer('pointerdown', 10, 10, { composed: true })); root.dispatchEvent(pointer('pointermove', 50, 50)); root.dispatchEvent(pointer('pointerup', 50, 50));
  const closedWheel = new WheelEvent('wheel', { bubbles: true, composed: true, cancelable: true, deltaY: 30 }); closedInner.dispatchEvent(closedWheel);
  expect(closedWheel.defaultPrevented).toBe(false); expect(canvas.getSnapshot().nodes[0]!.position).toEqual({ x: 10, y: 10 });
  const paneShadow = root.attachShadow({ mode: 'open' }); const noPan = document.createElement('div'); noPan.className = 'nopan'; const paneChild = document.createElement('span'); noPan.append(paneChild); paneShadow.append(noPan);
  paneChild.dispatchEvent(pointer('pointerdown', 0, 0, { composed: true })); root.dispatchEvent(pointer('pointermove', 40, 0)); root.dispatchEvent(pointer('pointerup', 40, 0));
  expect(canvas.getViewport().x).toBe(0); canvas.destroy(); host.remove();
});

it('applies custom selection modifier, full enclosure and threshold without selection on ordinary pan', () => {
  const { host, root, scene, canvas } = mount({ selectionKey: 'Alt', selectionMode: 'full', paneDragThreshold: 15 });
  canvas.setViewport({ x: 0, y: 0, zoom: 1 });
  scene.dispatchEvent(pointer('pointerdown', 0, 0, { altKey: true })); root.dispatchEvent(pointer('pointermove', 12, 12, { altKey: true })); root.dispatchEvent(pointer('pointerup', 12, 12, { altKey: true }));
  expect(canvas.getSelectedNodes()).toEqual([]);
  scene.dispatchEvent(pointer('pointerdown', 0, 0, { altKey: true })); root.dispatchEvent(pointer('pointermove', 35, 35, { altKey: true })); root.dispatchEvent(pointer('pointerup', 35, 35, { altKey: true }));
  expect(canvas.getSelectedNodes().map(node => node.id)).toEqual(['a']); canvas.destroy(); host.remove();
});

it('honors pan buttons and held activation keys, and cancels live pan on policy changes', () => {
  const { host, root, scene, canvas } = mount({ panOnDrag: false, panActivationKey: 'Space' });
  canvas.setViewport({ x: 0, y: 0, zoom: 1 }); root.focus();
  scene.dispatchEvent(pointer('pointerdown', 100, 100)); root.dispatchEvent(pointer('pointermove', 120, 100)); expect(canvas.getViewport().x).toBe(0);
  root.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', code: 'Space', bubbles: true }));
  scene.dispatchEvent(pointer('pointerdown', 100, 100)); root.dispatchEvent(pointer('pointermove', 120, 100)); expect(canvas.getViewport().x).toBe(20);
  canvas.setGesturePolicy({ panOnDrag: [2] }); root.dispatchEvent(pointer('pointermove', 140, 100)); expect(canvas.getViewport().x).toBe(20);
  root.dispatchEvent(new KeyboardEvent('keyup', { key: ' ', code: 'Space', bubbles: true }));
  scene.dispatchEvent(pointer('pointerdown', 100, 100, { button: 2 })); root.dispatchEvent(pointer('pointermove', 110, 100, { button: 2 })); expect(canvas.getViewport().x).toBe(30);
  expect(() => canvas.setGesturePolicy({ paneDragThreshold: -1 })).toThrow(); canvas.destroy(); host.remove();
});

it('localizes the minimap unless the host explicitly selected its label', () => {
  const { host, canvas } = mount(); canvas.setTexts({ minimap: 'Bản đồ' }); expect(host.querySelector('.graphkit-minimap')?.getAttribute('aria-label')).toBe('Bản đồ');
  canvas.setMinimapOptions({ label: 'Host label' }); canvas.setTexts({ minimap: 'Khác' }); expect(host.querySelector('.graphkit-minimap')?.getAttribute('aria-label')).toBe('Host label'); canvas.destroy(); host.remove();
});

it('retains accessibility label precedence across text and minimap option updates', () => {
  const { host, canvas } = mount();
  const label = () => host.querySelector('.graphkit-minimap')?.getAttribute('aria-label');
  canvas.setTexts({ minimap: 'Bản đồ' });
  canvas.setAccessibility({ ariaLabelConfig: { 'minimap.ariaLabel': 'Accessible map' } });
  canvas.setTexts({ minimap: 'Carte' });
  expect(label()).toBe('Accessible map');
  canvas.setMinimapOptions({ label: 'Host map' });
  expect(label()).toBe('Accessible map');
  canvas.setAccessibility({ ariaLabelConfig: { 'minimap.ariaLabel': undefined } });
  expect(label()).toBe('Host map');
  canvas.destroy(); host.remove();
});

it('restores the minimap default when localized text is removed', () => {
  const { host, canvas } = mount();
  const label = () => host.querySelector('.graphkit-minimap')?.getAttribute('aria-label');
  const initial = label();
  canvas.setTexts({ minimap: 'Bản đồ' }); expect(label()).toBe('Bản đồ');
  canvas.setTexts({}); expect(label()).toBe(initial);
  canvas.destroy(); host.remove();
});

it('keeps the initially configured accessibility label when texts change', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [], edges: [] }, {
    minimap: { label: 'Host map' }, texts: { minimap: 'Bản đồ' },
    accessibility: { ariaLabelConfig: { 'minimap.ariaLabel': 'Accessible map' } },
  });
  const label = () => host.querySelector('.graphkit-minimap')?.getAttribute('aria-label');
  expect(label()).toBe('Accessible map'); canvas.setTexts({ minimap: 'Carte' }); expect(label()).toBe('Accessible map');
  canvas.setAccessibility({ ariaLabelConfig: { 'minimap.ariaLabel': undefined } }); expect(label()).toBe('Host map');
  canvas.destroy(); host.remove();
});

it('keeps a newer minimap label set by a renderer during an option update', () => {
  const host = document.createElement('div'); document.body.append(host); let nested = false; let armed = false;
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 20, height: 20 }], edges: [] }, {
    minimap: { autoHide: false, nodeRenderer: () => ({ update() { if (armed && !nested) { nested = true; canvas.setMinimapOptions({ label: 'New map' }); } }, dispose() {} }) },
  });
  try {
    const root = host.querySelector<HTMLElement>('.graphkit-canvas')!; Object.defineProperties(root, { clientWidth: { value: 400 }, clientHeight: { value: 300 } }); canvas.setViewport({ x: 1, y: 0, zoom: 1 });
    expect(host.querySelector('[data-minimap-node="a"]')).not.toBeNull();
    armed = true; canvas.setMinimapOptions({ label: 'Old map' }); expect(nested).toBe(true);
    expect(host.querySelector('.graphkit-minimap')?.getAttribute('aria-label')).toBe('New map');
    canvas.setTexts({ minimap: 'Localized map' }); expect(host.querySelector('.graphkit-minimap')?.getAttribute('aria-label')).toBe('New map');
  } finally { canvas.destroy(); host.remove(); }
});

it('retains the outer minimap label after a nested update without a label or an invalid update', () => {
  const host = document.createElement('div'); document.body.append(host); let nested = false; let armed = false;
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 20, height: 20 }], edges: [] }, {
    minimap: { autoHide: false, nodeRenderer: () => ({ update() { if (armed && !nested) { nested = true; canvas.setMinimapOptions({ width: 240 }); } }, dispose() {} }) },
  });
  try {
    const root = host.querySelector<HTMLElement>('.graphkit-canvas')!; Object.defineProperties(root, { clientWidth: { value: 400 }, clientHeight: { value: 300 } }); canvas.setViewport({ x: 1, y: 0, zoom: 1 });
    expect(host.querySelector('[data-minimap-node="a"]')).not.toBeNull();
    armed = true; canvas.setMinimapOptions({ label: 'Outer map' });
    expect(host.querySelector('.graphkit-minimap')?.getAttribute('aria-label')).toBe('Outer map');
    expect(() => canvas.setMinimapOptions({ label: 'Invalid map', width: -1 })).toThrow();
    canvas.setTexts({ minimap: 'Localized map' }); expect(host.querySelector('.graphkit-minimap')?.getAttribute('aria-label')).toBe('Outer map');
  } finally { canvas.destroy(); host.remove(); }
});

it('keeps the nested minimap label if the outer renderer subsequently throws', () => {
  const host = document.createElement('div'); document.body.append(host); let nested = false; let armed = false;
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 20, height: 20 }], edges: [] }, {
    minimap: { autoHide: false, nodeRenderer: () => ({ update() { if (armed && !nested) { nested = true; canvas.setMinimapOptions({ label: 'New map' }); throw new Error('outer failed'); } }, dispose() {} }) },
  });
  try {
    const root = host.querySelector<HTMLElement>('.graphkit-canvas')!; Object.defineProperties(root, { clientWidth: { value: 400 }, clientHeight: { value: 300 } }); canvas.setViewport({ x: 1, y: 0, zoom: 1 });
    armed = true; expect(() => canvas.setMinimapOptions({ label: 'Old map' })).toThrow('outer failed'); expect(nested).toBe(true);
    expect(host.querySelector('.graphkit-minimap')?.getAttribute('aria-label')).toBe('New map');
    canvas.setTexts({ minimap: 'Localized map' }); expect(host.querySelector('.graphkit-minimap')?.getAttribute('aria-label')).toBe('New map');
  } finally { canvas.destroy(); host.remove(); }
});

it.each([[false, 'light'], [true, 'light'], [false, 'open'], [false, 'closed']] as const)('lets minimap custom control events bubble to the host without navigating the canvas (controlled=%s, tree=%s)', (controlled, tree) => {
  const host = document.createElement('div'); document.body.append(host); let control!: HTMLTextAreaElement;
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 20, height: 20 }], edges: [] }, {
    navigation: { controlled }, minimap: { autoHide: false, nodeRenderer: group => { const foreign = document.createElementNS('http://www.w3.org/2000/svg', 'foreignObject'); control = document.createElement('textarea'); if (tree === 'light') foreign.append(control); else { const boundary = document.createElement('div'); if (tree === 'closed') boundary.className = 'nopan nowheel'; boundary.attachShadow({ mode: tree }).append(control); foreign.append(boundary); } group.append(foreign); return { update() {}, dispose() {} }; } },
  });
  try {
    const root = host.querySelector<HTMLElement>('.graphkit-canvas')!; Object.defineProperties(root, { clientWidth: { value: 400 }, clientHeight: { value: 300 } }); canvas.setViewport({ x: 1, y: 0, zoom: 1 });
    expect(control).toBeDefined(); const down = vi.fn(); const wheel = vi.fn(); host.addEventListener('pointerdown', down); host.addEventListener('wheel', wheel); const before = canvas.getViewport();
    control.dispatchEvent(pointer('pointerdown', 10, 10, { composed: true })); control.dispatchEvent(new WheelEvent('wheel', { bubbles: true, composed: true, cancelable: true, deltaY: 30 }));
    expect(down).toHaveBeenCalledOnce(); expect(wheel).toHaveBeenCalledOnce(); expect(canvas.getViewport()).toEqual(before);
  } finally { canvas.destroy(); host.remove(); }
});

it('starts selection-on-drag only after its configured pane threshold', () => {
  const { host, root, scene, canvas } = mount({ selectionOnDrag: true, paneDragThreshold: 20 }); const phases: string[] = [];
  canvas.on('selectionGesture', event => phases.push(event.phase));
  scene.dispatchEvent(pointer('pointerdown', 0, 0)); root.dispatchEvent(pointer('pointermove', 10, 0)); expect(phases).toEqual([]);
  root.dispatchEvent(pointer('pointermove', 21, 0)); expect(phases).toEqual(['start', 'progress']); root.dispatchEvent(pointer('pointerup', 21, 0)); expect(phases.at(-1)).toBe('end');
  canvas.destroy(); host.remove();
});

it('in Vue Flow mode pans from node and edge on an allowed middle button without selecting them', () => {
  const host=document.createElement('div');document.body.append(host);
  const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',position:{x:0,y:0},width:80,height:50},{id:'b',label:'B',position:{x:250,y:0},width:80,height:50}],edges:[{id:'ab',source:'a',target:'b'}]},{gesture:{panOnDrag:true},navigation:{vueFlowGestures:true}});
  const root=host.querySelector<HTMLElement>('.graphkit-canvas')!;Object.defineProperties(root,{clientWidth:{value:400},clientHeight:{value:300}});canvas.setViewport({x:0,y:0,zoom:1});
  const node=host.querySelector<HTMLElement>('[data-node-id="a"]')!;const edge=host.querySelector<SVGElement>('[data-edge-hit="ab"]')!;
  const embedded=document.createElement('button');embedded.className='nopan';embedded.type='button';node.append(embedded);
  const drag=(target:Element)=>{target.dispatchEvent(pointer('pointerdown',100,100,{button:1}));root.dispatchEvent(pointer('pointermove',120,110,{button:1}));root.dispatchEvent(pointer('pointerup',120,110,{button:1}));};
  try {drag(embedded);expect(canvas.getViewport()).toMatchObject({x:20,y:10});expect(canvas.getSelectedNodes()).toEqual([]);drag(edge);expect(canvas.getViewport()).toMatchObject({x:40,y:20});expect(canvas.getSelectedEdges()).toEqual([]);
    canvas.setGesturePolicy({panOnDrag:false});drag(node);expect(canvas.getViewport()).toMatchObject({x:40,y:20});
    canvas.setGesturePolicy({panOnDrag:[1]});drag(node);expect(canvas.getViewport()).toMatchObject({x:60,y:30});
    const scene=root.querySelector<HTMLElement>('[data-workflow-scene]')!;drag(scene);expect(canvas.getViewport()).toMatchObject({x:80,y:40});scene.classList.add('nopan');drag(scene);expect(canvas.getViewport()).toMatchObject({x:80,y:40});
  } finally {canvas.destroy();host.remove();}
});

it('keeps middle-button pan within nested shadow canvases and respects controlled viewport decisions', () => {
  const outerHost=document.createElement('div');document.body.append(outerHost);const outer=createWorkflowCanvas(outerHost,{nodes:[{id:'outer',label:'Outer',position:{x:0,y:0}}],edges:[]},{navigation:{vueFlowGestures:true}});
  const outerRoot=outerHost.querySelector<HTMLElement>('.graphkit-canvas')!;Object.defineProperties(outerRoot,{clientWidth:{value:400},clientHeight:{value:300}});outer.setViewport({x:0,y:0,zoom:1});
  const shadowHost=document.createElement('div');outerHost.querySelector('[data-node-id="outer"]')!.append(shadowHost);const shadow=shadowHost.attachShadow({mode:'closed'});const innerHost=document.createElement('div');shadow.append(innerHost);const requests: unknown[]=[];
  const inner=createWorkflowCanvas(innerHost,{nodes:[{id:'inner',label:'Inner',position:{x:0,y:0}}],edges:[]},{navigation:{vueFlowGestures:true,controlled:true,request(view){requests.push(view);return 'defer';}}});const innerRoot=innerHost.querySelector<HTMLElement>('.graphkit-canvas')!;Object.defineProperties(innerRoot,{clientWidth:{value:200},clientHeight:{value:150}});
  const down=new MouseEvent('pointerdown',{bubbles:true,cancelable:true,composed:true,button:1,clientX:100,clientY:100});Object.defineProperty(down,'pointerId',{value:1});
  try {innerHost.querySelector('[data-node-id="inner"]')!.dispatchEvent(down);innerRoot.dispatchEvent(pointer('pointermove',130,110,{button:1}));innerRoot.dispatchEvent(pointer('pointercancel',130,110,{button:1}));expect(down.defaultPrevented).toBe(true);expect(requests).toContainEqual({x:30,y:10,zoom:1});expect(inner.getViewport()).toEqual({x:0,y:0,zoom:1});expect(outer.getViewport()).toEqual({x:0,y:0,zoom:1});}
  finally {inner.destroy();outer.destroy();outerHost.remove();}
});

it('keeps legacy node gesture behavior when source navigation is not enabled', () => {
  const {host,root,canvas}=mount({panOnDrag:[1]});canvas.setViewport({x:0,y:0,zoom:1});const node=host.querySelector<HTMLElement>('[data-node-id="a"]')!;
  try {node.dispatchEvent(pointer('pointerdown',100,100,{button:1}));root.dispatchEvent(pointer('pointermove',130,110,{button:1}));root.dispatchEvent(pointer('pointerup',130,110,{button:1}));expect(canvas.getViewport()).toEqual({x:0,y:0,zoom:1});}
  finally {canvas.destroy();host.remove();}
});
it('suppresses a pan-generated click after its threshold without swallowing keyboard or host clicks', () => {
  const host=document.createElement('div');document.body.append(host);const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',selected:true,position:{x:10,y:10},width:40,height:40}],edges:[]},{gesture:{paneDragThreshold:10},traceOnSelect:true});canvas.setViewport({x:0,y:0,zoom:1});canvas.trace('a',{direction:'both',depth:'all'});const root=host.querySelector<HTMLElement>('.graphkit-canvas')!;let clicks=0;canvas.on('paneClick',()=>clicks++);
  root.dispatchEvent(pointer('pointerdown',100,100));root.dispatchEvent(pointer('pointermove',120,100));root.dispatchEvent(pointer('pointerup',120,100));
  root.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true,detail:1}));expect(canvas.getSelectedNodes()).toHaveLength(1);expect(host.querySelector('[data-node-id=a]')?.getAttribute('data-traced')).toBe('true');expect(clicks).toBe(0);
  root.click();expect(canvas.getSelectedNodes()).toHaveLength(0);expect(clicks).toBe(1);canvas.destroy();host.remove();
});
it('lets a pane click through after movement below its threshold', () => {
  const host=document.createElement('div');document.body.append(host);const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',selected:true,position:{x:10,y:10},width:40,height:40}],edges:[]},{gesture:{paneDragThreshold:10}});const root=host.querySelector<HTMLElement>('.graphkit-canvas')!;let clicks=0;canvas.on('paneClick',()=>clicks++);
  root.dispatchEvent(pointer('pointerdown',100,100));root.dispatchEvent(pointer('pointermove',105,100));root.dispatchEvent(pointer('pointerup',105,100));root.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true,detail:1}));expect(clicks).toBe(1);expect(canvas.getSelectedNodes()).toHaveLength(0);canvas.destroy();host.remove();
});
