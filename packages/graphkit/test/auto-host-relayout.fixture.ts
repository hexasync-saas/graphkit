import { createWorkflowCanvas } from '../src/canvas.js';
const host=document.querySelector<HTMLElement>('#host')!;let calls=0;const pending:Array<()=>void>=[];const signals:AbortSignal[]=[];
const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',position:{x:0,y:0},width:100,height:50}],edges:[]},{autoRelayout:true,jumps:true,viewerActions:{relayout:(context?:{signal:AbortSignal})=>{calls++;if(context)signals.push(context.signal);return new Promise<void>(resolve=>pending.push(resolve))}}} as any);
Object.assign(window,{fixture:{calls:()=>calls,signals:()=>signals.map(signal=>signal.aborted),toggle:()=>canvas.setJumpsEnabled(false),finish:()=>pending.forEach(resolve=>resolve()),destroy:()=>canvas.destroy()}});
