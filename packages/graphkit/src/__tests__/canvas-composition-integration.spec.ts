// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { createWorkflowCanvas } from '../canvas.js';

it('applies host visibility, placement, labels and a viewport-aligned background', () => {
  const host=document.createElement('div');document.body.append(host);
  const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',position:{x:0,y:0}}],edges:[]},{composition:{controls:{visible:false},minimap:{visible:false},legend:{visible:false},labels:{canvas:'Sơ đồ',nodes:'Các bước',connections:'Liên kết'},background:{pattern:'dots',spacing:16}}});
  const root=host.querySelector<HTMLElement>('.graphkit-canvas')!; expect(root.getAttribute('aria-label')).toBe('Sơ đồ');
  expect(root.querySelector('[aria-label="Zoom in"]')).toBeNull(); expect(root.querySelector('[data-workflow-background="dots"]')).not.toBeNull();
  canvas.setViewport({x:20,y:30,zoom:2}); expect(root.querySelector('pattern')?.getAttribute('patternTransform')).toContain('translate(20 30) scale(2)');
  canvas.destroy(); expect(host.querySelector('[data-workflow-background]')).toBeNull();host.remove();
});

it('changes the background at runtime while preserving the viewport', () => {
  const host=document.createElement('div');document.body.append(host);const canvas=createWorkflowCanvas(host,{nodes:[],edges:[]});
  canvas.setViewport({x:20,y:30,zoom:2});canvas.setBackground({pattern:'lines',spacing:24});
  expect(host.querySelector('[data-workflow-background=lines]')).not.toBeNull();expect(host.querySelector('pattern')?.getAttribute('patternTransform')).toContain('translate(20 30) scale(2)');
  expect(()=>canvas.setBackground({spacing:-1})).toThrow();expect(host.querySelector('[data-workflow-background=lines]')).not.toBeNull();canvas.destroy();host.remove();
});

it('localizes legend and jump controls on mount and at runtime', () => {
  const host=document.createElement('div');document.body.append(host);
  const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',position:{x:0,y:0}},{id:'b',label:'B',position:{x:1000,y:0}}],edges:[{id:'ab',source:'a',target:'b'},{id:'ab2',source:'a',target:'b'}]},{jumpThreshold:1,texts:{legend:{title:'Chú giải'},jumps:{navigation:'Điều hướng'}}});
  expect(host.querySelector('[aria-label="Chú giải"]')).not.toBeNull();expect(host.querySelector('[aria-label="Điều hướng"]')).not.toBeNull();
  canvas.setTexts({legend:{title:'Legend updated'},jumps:{navigation:'Jump updated'}});
  expect(host.querySelector('[aria-label="Legend updated"]')).not.toBeNull();expect(host.querySelector('[aria-label="Jump updated"]')).not.toBeNull();canvas.destroy();host.remove();
});

it('opens find with the keyboard, previews results and navigates to a selected result', () => {
  const host=document.createElement('div');document.body.append(host);
  const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'Alpha',position:{x:0,y:0}},{id:'b',label:'Beta',position:{x:300,y:0}}],edges:[]});
  const root=host.querySelector<HTMLElement>('.graphkit-canvas')!;Object.defineProperties(root,{clientWidth:{value:800},clientHeight:{value:600}});root.focus();root.dispatchEvent(new KeyboardEvent('keydown',{key:'/',bubbles:true,cancelable:true}));
  const input=host.querySelector<HTMLInputElement>('[data-workflow-find] input')!;expect(document.activeElement).toBe(input);input.value='Beta';input.dispatchEvent(new Event('input',{bubbles:true}));
  input.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true,cancelable:true}));expect(host.querySelector('[data-node-id=b]')?.getAttribute('data-previewed')).toBe('true');
  input.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));expect(canvas.getSelectedNodes().map(n=>n.id)).toEqual(['b']);expect(host.querySelector<HTMLElement>('[data-workflow-find]')!.hidden).toBe(true);canvas.destroy();host.remove();
});

it('disposes the canvas while find preview is active', () => {
  const host=document.createElement('div');document.body.append(host);const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',position:{x:0,y:0}}],edges:[]});
  canvas.setFindOpen(true);const input=host.querySelector<HTMLInputElement>('[data-workflow-find] input')!;input.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true,cancelable:true}));expect(()=>canvas.destroy()).not.toThrow();host.remove();
});

it('shows host-owned loading and layout fallback status without blocking graph changes', async () => {
  const host=document.createElement('div');document.body.append(host);let retry=0;
  const canvas=createWorkflowCanvas(host,{nodes:[],edges:[]},{status:{initial:{loading:true,layoutPending:false,firstLayoutComplete:false,layoutFailure:null},onRetry:()=>{retry++;},onError:()=>{}}});
  expect(host.querySelector('[data-workflow-canvas-status]')?.textContent).toContain('Loading');
  canvas.setStatus({loading:false,layoutPending:false,firstLayoutComplete:true,layoutFailure:null});expect(host.querySelector('[data-workflow-canvas-status]')?.textContent).toContain('Nothing to show');
  canvas.setGraph({nodes:[{id:'a',label:'A',position:{x:0,y:0}}],edges:[]});canvas.setStatus({loading:false,layoutPending:false,firstLayoutComplete:true,layoutFailure:'fallback'});
  const button=host.querySelector<HTMLButtonElement>('[data-workflow-canvas-status] button')!;button.click();await Promise.resolve();expect(retry).toBe(1);expect(canvas.getSnapshot().nodes).toHaveLength(1);canvas.destroy();host.remove();
});

it('updates minimap interaction and style without remounting the canvas', () => {
  const host=document.createElement('div');document.body.append(host);const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',position:{x:0,y:0}}],edges:[]},{minimap:{autoHide:false,nodeColor:'red',zoomable:false}});
  const root=host.querySelector<HTMLElement>('.graphkit-canvas')!;Object.defineProperties(root,{clientWidth:{value:800},clientHeight:{value:600}});canvas.setViewport({x:1,y:0,zoom:1});
  const map=host.querySelector<HTMLElement>('.graphkit-minimap')!;expect(map.querySelector('[data-minimap-node=a] path')?.getAttribute('fill')).toBe('red');canvas.setMinimapOptions({nodeColor:'blue',pannable:false});expect(map.querySelector('[data-minimap-node=a] path')?.getAttribute('fill')).toBe('blue');expect(host.querySelector('.graphkit-minimap')).toBe(map);canvas.destroy();host.remove();
});

it('offers host-owned viewer actions and reports a failed relayout', async () => {
  const host=document.createElement('div');document.body.append(host);const failures:string[]=[];
  const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',position:{x:0,y:0}}],edges:[]},{viewerActions:{relayout:()=>{throw new Error('failed');},onError:(_error,action)=>failures.push(action)}});
  host.querySelector<HTMLButtonElement>('[data-workflow-viewer-action=relayout]')!.click();await Promise.resolve();expect(failures).toEqual(['relayout']);expect(host.querySelector('[role=alert]')?.textContent).toContain('failed');
  canvas.setViewerState({layoutPending:true});expect(host.querySelector<HTMLButtonElement>('[data-workflow-viewer-action=relayout]')!.disabled).toBe(true);canvas.destroy();host.remove();
});

it('validates viewer state atomically before changing pending actions', () => {
  const host=document.createElement('div');document.body.append(host);const canvas=createWorkflowCanvas(host,{nodes:[],edges:[]},{viewerActions:{relayout:()=>{}}});
  const button=host.querySelector<HTMLButtonElement>('[data-workflow-viewer-action=relayout]')!;expect(button.disabled).toBe(false);
  expect(()=>canvas.setViewerState({layoutPending:true,fullscreenActive:'bad' as unknown as boolean})).toThrow(TypeError);expect(button.disabled).toBe(false);canvas.destroy();host.remove();
});
