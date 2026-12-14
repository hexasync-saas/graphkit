import { createWorkflowCanvas } from '../src/canvas.js';
const host=document.querySelector<HTMLElement>('#host')!;const result=document.querySelector<HTMLElement>('#result')!;
try {
  const canvas=createWorkflowCanvas(host,{nodes:[],edges:[]},{navigation:{vueFlowGestures:true,panOnScroll:true,zoomOnScroll:false},gesture:{zoomActivationKey:'Alt'}});
  const root=host.querySelector<HTMLElement>('.graphkit-canvas')!;const target=document.createElement('div');target.className='nopan';Object.assign(target.style,{position:'absolute',left:'50px',top:'50px',width:'180px',height:'120px',zIndex:'100'});root.append(target);
  const seen:boolean[]=[];document.addEventListener('wheel',event=>{seen.push(event.defaultPrevented);});
  (window as unknown as { wheelFixture: unknown }).wheelFixture={canvas,target,seen,cleanup:()=>{canvas.destroy();host.remove();}};
  requestAnimationFrame(()=>requestAnimationFrame(()=>{canvas.setViewport({x:0,y:0,zoom:1});result.textContent='ready';}));
} catch(error) {result.textContent=`error ${String(error)}`;}
