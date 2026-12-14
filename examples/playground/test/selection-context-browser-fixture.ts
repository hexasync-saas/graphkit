import '@beehexa/design-tokens/css';
import { createWorkflowCanvas } from '@beehexa/graphkit';

function mount(id: string) {
  const host = document.getElementById(id)!;
  const canvas = createWorkflowCanvas(host, { nodes: [
    { id: 'a', label: 'A', position: { x: 20, y: 30 }, width: 80, height: 50, selected: true, data: { date: new Date(1000) } },
    { id: 'b', label: 'B', position: { x: 220, y: 30 }, width: 80, height: 50, selected: true },
    { id: 'c', label: 'C', position: { x: 400, y: 30 }, width: 80, height: 50 },
  ], edges: [] }, { controlled: { nodes: true } });
  canvas.setViewport({ x: 0, y: 0, zoom: 1 });
  const input = document.createElement('input'); input.setAttribute('aria-label', 'Editor'); input.style.cssText = 'position:absolute;right:0;bottom:0;width:12px;height:12px'; host.querySelector('[data-node-id=a]')!.append(input);
  const events: { type: string; ids: string[]; date: number }[] = [];
  const gestures: {phase:string;outcome:string|undefined;nativeType:string|undefined;trusted:boolean|undefined}[]=[];
  canvas.on('selectionGesture',event=>gestures.push({phase:event.phase,outcome:event.outcome,nativeType:event.nativeEvent?.type,trusted:event.nativeEvent?.isTrusted}));
  canvas.on('selectionContextMenu', event => { (event.nodes[0]?.data as {date:Date} | undefined)?.date.setTime(9000); });
  let instance: symbol | undefined;
  canvas.on('selectionContextMenu', event => { instance = event.instance; events.push({ type: event.nativeEvent.type, ids: event.nodes.map(node => node.id), date: (event.nodes[0]?.data as {date:Date} | undefined)?.date.getTime() ?? -1 }); });
  return { canvas, events, gestures, instance: () => instance };
}
const a = mount('first'); const b = mount('second');
function sourceSelection(controlled=false) {
  const host=document.createElement('div');host.id='source-selection-host';host.style.cssText='position:relative;width:600px;height:300px';document.body.append(host);
  const graph=()=>({nodes:[{id:'a',label:'A',position:{x:40,y:40},width:60,height:50},{id:'b',label:'B',position:{x:200,y:40},width:60,height:50}],edges:[{id:'e',source:'a',target:'b',selected:true}]});const changes:string[]=[];const phases:{phase:string;outcome?:string;trusted?:boolean}[]=[];
  const canvas=createWorkflowCanvas(host,graph(),{controlled:{nodes:controlled,edges:controlled},sourceSelection:{onNodesChange:items=>changes.push(`nodes:${items.length}`),onEdgesChange:items=>changes.push(`edges:${items.length}`)}});canvas.setViewport({x:0,y:0,zoom:1});canvas.on('selectionGesture',event=>phases.push({phase:event.phase,outcome:event.outcome,trusted:event.nativeEvent?.isTrusted}));
  return {canvas,changes,phases,reset(){canvas.setGraph(graph());changes.length=0;phases.length=0},dispose(){canvas.destroy();host.remove()}};
}
Object.assign(window, { selectionContextFixture: { a, b, sourceSelection } });
window.addEventListener('pagehide', event => { if (!event.persisted) { a.canvas.destroy(); b.canvas.destroy(); } });
