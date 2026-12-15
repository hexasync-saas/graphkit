import '@beehexa/design-tokens/css';
import { createWorkflowCanvas, createWorkflowRendererRegistry, type WorkflowCanvasRendererContext } from '@beehexa/graphkit';
const renderers=createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(failure=>{throw failure.error;});
renderers.register('node','custom',(container)=>{
  const box=document.createElement('div'); box.className='nodrag nowheel'; box.style.cssText='width:190px;height:72px;background:#ddd';
  const nested=document.createElement('span'); nested.id='nested'; nested.tabIndex=0; nested.textContent='Custom content'; box.append(nested); container.append(box);
  return {update(){},dispose(){box.remove();}};
});
const canvas=createWorkflowCanvas(document.querySelector<HTMLElement>('#canvas')!,{nodes:[{id:'a',type:'custom',label:'A',position:{x:80,y:80},width:220,height:110}],edges:[]},{renderers,jumps:false});
canvas.setViewport({x:0,y:0,zoom:1});
const keys:string[]=[]; document.querySelector('#nested')!.addEventListener('keydown',event=>keys.push((event as KeyboardEvent).key));
Object.assign(window,{gestureExclusionFixture:{canvas,keys}});
