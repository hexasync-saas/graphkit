import '@beehexa/graphkit/theme.css';
import { createWorkflowCanvas, type WorkflowNodeCardIconContext } from '@beehexa/graphkit';
import './style.css';

const get = <T extends HTMLElement>(selector: string): T => { const item = document.querySelector<T>(selector); if (!item) throw new Error(`Missing ${selector}.`); return item; };
const status = get<HTMLElement>('#status');
const iconPaths: Record<WorkflowNodeCardIconContext['role'], string> = {main:'M3 3h10v10H3z',execution:'M3 8l3 3 7-7',indicator:'M3 8a5 5 0 1 1 2 4'};
const canvas = createWorkflowCanvas(get('#canvas'), { nodes: [
  { id:'source', label:'Orders', position:{x:40,y:100}, width:220, height:105, cardLook:{ tone:'blue', kindLabel:'Source', subtitle:'Fetch updated orders', caption:'Every 15 minutes', execution:{state:'ranOk',label:'Completed'} } },
  { id:'check', label:'Validate', shape:'subroutine', position:{x:420,y:45}, cardLook:{sizing:'content',tone:'green',kindLabel:'Process',subtitle:'Check required fields',indicators:[{label:'Validation enabled'}]} },
  { id:'save', label:'Save', position:{x:420,y:245}, width:220, height:105, cardLook:{tone:'green',kindLabel:'Destination',subtitle:'Write approved orders',execution:{state:'unfinished',label:'In progress'}} },
], edges: [
  {id:'source-check',source:'source',target:'check',type:'smoothstep',label:'Possible',tone:'green',possible:true},
  {id:'source-save',source:'source',target:'save',type:'bezier',label:'Context',tone:'red',context:true,variant:'failure',execution:'unfinished'},
 ] }, { jumps:false, panel: {
  headerLook: node => ({title: node.cardLook?.title || node.label, kindLabel: node.cardLook?.kindLabel, tone: node.cardLook?.tone}),
  headerIcon(container) { const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 16 16');svg.setAttribute('width','16');svg.setAttribute('height','16');const path=document.createElementNS(svg.namespaceURI,'path');path.setAttribute('d',iconPaths.main);path.setAttribute('fill','none');path.setAttribute('stroke','currentColor');svg.append(path);container.append(svg);return {dispose(){svg.remove();}}; },
  mount(container,node,form) {const text=document.createElement('p');const close=document.createElement('button');close.type='button';close.textContent='Close details';close.style.minHeight='var(--bh-size-target-touch)';close.addEventListener('click',form.close);container.append(text,close);const update=(next:typeof node)=>{text.textContent=next.cardLook?.subtitle || next.label;};update(node);return {update,destroy(){close.removeEventListener('click',form.close);text.remove();close.remove();}};},
}, legendKinds:[{kind:'source',label:'Source',shape:'stadium',renderIcon(container) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg','svg'); svg.setAttribute('viewBox','0 0 16 16'); svg.setAttribute('width','12'); svg.setAttribute('height','12');
  const path=document.createElementNS(svg.namespaceURI,'path');path.setAttribute('d',iconPaths.main);path.setAttribute('fill','none');path.setAttribute('stroke','currentColor');svg.append(path);container.append(svg);
  return {dispose(){svg.remove();}};
}}], cardIconRenderer(container, context) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.setAttribute('viewBox', '0 0 16 16'); svg.setAttribute('width', '16'); svg.setAttribute('height', '16');
  const path = document.createElementNS(svg.namespaceURI, 'path'); path.setAttribute('fill', 'none'); path.setAttribute('stroke', 'currentColor'); path.setAttribute('stroke-width', '1.5'); svg.append(path); container.append(svg);
  const update = (next: WorkflowNodeCardIconContext) => path.setAttribute('d', iconPaths[next.role]); update(context);
  return {update, dispose() {svg.remove();}};
} });
const listeners = [canvas.on('nodeClick', event => { if (event.target.kind === 'node') status.textContent = `Selected ${event.target.node.label}.`; }), canvas.on('edgeClick', event => { if (event.target.kind === 'edge') status.textContent = `Selected connection ${event.target.edge.label ?? event.target.edge.id}.`; }), canvas.on('miniMapNodeClick', event => { if (event.target.kind === 'miniMapNode') status.textContent = `Minimap selected ${event.target.node.label}.`; })];
get<HTMLButtonElement>('#overview').addEventListener('click', () => canvas.zoomTo(0.5));
get<HTMLButtonElement>('#detail').addEventListener('click', () => canvas.zoomTo(1));
get<HTMLButtonElement>('#pan').addEventListener('click', () => canvas.panBy({ x: 1200, y: 0 }));
get<HTMLButtonElement>('#fit').addEventListener('click', () => { if (!canvas.fitView()) status.textContent = 'Canvas is not measurable yet.'; });
get<HTMLButtonElement>('#trace').addEventListener('click', () => { canvas.trace('source', { direction: 'out', depth: 1 }); });
get<HTMLButtonElement>('#export').addEventListener('click', () => { void canvas.exportPng().then(blob => { const url=URL.createObjectURL(blob); const link=document.createElement('a');link.href=url;link.download='workflow-presentation.png';link.click();setTimeout(() => URL.revokeObjectURL(url), 0);status.textContent='PNG exported.'; }, error => { status.textContent = `Export failed: ${error instanceof Error ? error.message : String(error)}`; }); });
window.addEventListener('pagehide', event => { if (!event.persisted) { listeners.forEach(unsubscribe => unsubscribe()); canvas.destroy(); } });
