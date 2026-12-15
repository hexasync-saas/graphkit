import '@beehexa/design-tokens/css';
import { createWorkflowCanvas,createWorkflowRendererRegistry,type WorkflowCanvasRendererContext } from '@beehexa/graphkit';
const renderers=createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(failure=>{throw failure.error;});
let rendererObserver:ReturnType<NonNullable<WorkflowCanvasRendererContext['commands']['createConnectionObserver']>> | undefined;
renderers.register('node','custom',(_container,context)=>{rendererObserver=context.commands.createConnectionObserver!();return{update(){},dispose(){}};});
const canvas=createWorkflowCanvas(document.querySelector<HTMLElement>('#canvas')!,{nodes:[{id:'a',label:'A',position:{x:30,y:40},handles:[{id:'out',kind:'source',side:'right'}]},{id:'b',label:'B',position:{x:330,y:40},handles:[{id:'in',kind:'target',side:'left'}]},{id:'custom',label:'Custom',type:'custom',position:{x:30,y:250}}],edges:[]},{renderers,jumps:false,connection:{onCommit:()=> 'proposed'}});
canvas.setViewport({x:0,y:0,zoom:1});const observer=canvas.createConnectionObserver();const events:unknown[]=[];observer.subscribe(event=>events.push({state:{inProgress:event.state.inProgress},nativeType:event.nativeEvent?.type??null,outcome:event.outcome??null}));
Object.assign(window,{canvasConnectionObserverFixture:{canvas,observer,events,get rendererObserver(){return rendererObserver;}}});
