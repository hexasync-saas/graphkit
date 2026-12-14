import '@beehexa/design-tokens/css';
import { createWorkflowCanvas, createWorkflowRendererRegistry, type WorkflowCanvasRendererContext } from '@beehexa/graphkit';
const registry = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(({ error }) => { throw error; });
registry.register('node', 'custom', container => { const input = document.createElement('input'); input.setAttribute('aria-label','Custom input'); container.append(input); return { update() {}, dispose() { input.remove(); } }; });
const canvas = createWorkflowCanvas(document.querySelector<HTMLElement>('#canvas-a')!, { nodes: [
 { id: 'a', label:'A', focusable:false, position:{x:30,y:40} },
 { id: 'b', label:'B', type:'custom', focusable:true, selected:true, position:{x:330,y:40} },
 { id: 'c', label:'C', position:{x:630,y:40} },
], edges:[{id:'ab',source:'a',target:'b',focusable:false},{id:'bc',source:'b',target:'c',focusable:true}] }, { renderers:registry, accessibility:{nodesFocusable:false,edgesFocusable:false,keyboardMode:'vue-flow'}, jumps:false });
Object.assign(window,{ a11yFixture:{canvas} });
