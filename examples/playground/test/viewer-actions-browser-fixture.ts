import '@beehexa/design-tokens/css';
import { createWorkflowCanvas } from '@beehexa/graphkit';
const calls:{fullscreen:boolean[],exports:{type:string,size:number}[],errors:{action:string,message:string}[]}={fullscreen:[],exports:[],errors:[]};
let failLayout: (error:Error)=>void=()=>{};
const canvas=createWorkflowCanvas(document.querySelector<HTMLElement>('#canvas')!,{nodes:[{id:'a',label:'A',position:{x:20,y:20}}],edges:[]},{viewerActions:{
  relayout:()=>new Promise<void>((_,reject)=>{failLayout=reject;}),
  fullscreen:enter=>{calls.fullscreen.push(enter);canvas.setViewerState({fullscreenActive:enter});},
  onExport:blob=>{calls.exports.push({type:blob.type,size:blob.size});},
  onError:(error,action)=>{calls.errors.push({action,message:error instanceof Error?error.message:String(error)});},
}});
Object.assign(window,{viewerActionsFixture:{canvas,calls,failLayout:()=>failLayout(new Error('Layout failed'))}});
