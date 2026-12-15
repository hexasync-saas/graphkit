import '@beehexa/design-tokens/css';
import { createWorkflowCanvas, createWorkflowEdgeToolbar, type WorkflowEdgeToolbarContext, type WorkflowEdgeToolbarPlacement } from '@beehexa/graphkit';
const host = document.querySelector<HTMLElement>('#canvas')!;
const canvas = createWorkflowCanvas(host, { nodes: [
  { id:'a', label:'A', position:{x:30,y:80} }, { id:'b', label:'B', position:{x:360,y:80} },
], edges: [{ id:'e', source:'a', target:'b', label:'Initial' }] }, { jumps:false });
canvas.setViewport({x:0,y:0,zoom:1});
const overlay = canvas.createOverlayRenderer<WorkflowEdgeToolbarContext<string>>();
const toolbar = createWorkflowEdgeToolbar(overlay);
const disposed: string[] = [];
const factory = (container: HTMLElement, value: string) => {
  const button = document.createElement('button'); button.textContent=value; container.append(button);
  return { update(next:string) { button.textContent=next; }, dispose() { disposed.push(value); } };
};
const placement: WorkflowEdgeToolbarPlacement = {x:240,y:100,zoom:1,selected:false,zIndex:1};
toolbar.mount('e','toolbar',factory,'Initial',placement);
const update = (next: Partial<WorkflowEdgeToolbarPlacement>) => { Object.assign(placement,next); toolbar.update('e','toolbar',canvas.graphState.getEdge('e')?.label ?? '',placement); };
Object.assign(window,{edgeToolbarFixture:{canvas,toolbar,overlay,disposed,update, placement}});
