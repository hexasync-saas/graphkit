import { createWorkflowCanvas } from '../src/canvas.js';
const host = document.querySelector<HTMLElement>('#host')!;
const canvas = createWorkflowCanvas(host, { nodes: [{ id:'n', label:'Node', position:{x:60,y:60}, width:200, height:120, selected:true, resizable:true, resizeAppearance:{ color:'red', handleClassName:'custom-handle', lineClassName:'custom-line', handleStyle:{backgroundColor:'orange', borderRadius:'50%'}, lineStyle:{borderColor:'blue'} } }], edges:[] }, { controlled: { nodes: location.search.includes('controlled') } });
let proposals = 0; canvas.graphState.subscribeProposals(() => { proposals++; });
Object.assign(window, { fixture: {
  read() {
    const button=host.querySelector<HTMLElement>('[data-resize-handle=e]')!; const visual=button.querySelector<HTMLElement>('[data-resize-decoration=handle]');
    const lines=[...host.querySelectorAll<HTMLElement>('[data-resize-decoration=line]')].map(line=>{const rect=line.getBoundingClientRect(),style=getComputedStyle(line);return {name:line.dataset.resizeVisualLine, width:rect.width,height:rect.height,color:style.borderColor, pointer:style.pointerEvents};});
    const glyph=button.querySelector<HTMLElement>('[data-resize-glyph]')!;
    const rect=button.getBoundingClientRect(); return {width:canvas.getSnapshot().nodes[0]!.width, proposals, visualWidth:visual?.getBoundingClientRect().width, color:visual?getComputedStyle(visual).backgroundColor:null, radius:visual?getComputedStyle(visual).borderRadius:null, baseBackground:getComputedStyle(glyph).backgroundColor, lines, point:{x:rect.left+rect.width/2,y:rect.top+rect.height/2}};
  },
  update() { const graph=canvas.getSnapshot(); canvas.setGraph({ ...graph, nodes: graph.nodes.map(node => ({ ...node, resizeAppearance:{color:'green'} })) }); },
  setClassOnly() { const graph=canvas.getSnapshot(); canvas.setGraph({ ...graph, nodes: graph.nodes.map(node => ({ ...node, resizeAppearance:{handleClassName:'class-only-handle',lineClassName:'class-only-line'} })) }); },
  clear() { const graph=canvas.getSnapshot(); canvas.setGraph({ ...graph, nodes: graph.nodes.map(node => ({ ...node, resizeAppearance:undefined })) }); },
  zoom(value:number) { canvas.setViewport({x:0,y:0,zoom:value}); },
  destroy() {canvas.destroy();},
} });
document.querySelector('#result')!.textContent='ready';
