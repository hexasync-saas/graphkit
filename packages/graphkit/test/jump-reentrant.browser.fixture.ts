import { createJumpControls, type JumpControls } from '../src/jump-controls.js';
import { groupJumpLinks } from '../src/jump-links.js';
let controls:JumpControls|undefined;let host:HTMLElement|undefined;let calls:string[][]=[];let trusted=false;
Object.assign(window,{jumpReentrant:{
 init(direction:'incoming'|'outgoing',change:'remove'|'retarget'|'metadata'){
  controls?.destroy();host?.remove();host=document.createElement('div');document.body.append(host);calls=[];trusted=false;
  const nodeId=direction==='incoming'?'b':'a';const edge={id:'e',source:'a',target:'b'};const jumps=new Set(['e']);const onJump=(...args:string[])=>calls.push(args);
  controls=createJumpControls(host,{nodeId,edges:[edge],jumps,onJump,maxChips:0});
  const trigger=host.querySelector<HTMLButtonElement>(direction==='incoming'?'[data-jump-counter]':'[data-jump-overflow]')!;trigger.click();
  const item=host.querySelector<HTMLButtonElement>('[data-jump="e"]')!;item.focus();item.addEventListener('click',event=>{trusted=event.isTrusted},{capture:true});
  trigger.addEventListener('focus',()=>{const edges=change==='remove'?[]:change==='retarget'?[{...edge,...(direction==='incoming'?{source:'c'}:{target:'c'})}]:[{...edge,label:'Updated'}];controls!.update({nodeId,edges,jumps,onJump,maxChips:0,groups:groupJumpLinks(edges,jumps)})},{once:true});
  const rect=item.getBoundingClientRect();return {x:rect.left+rect.width/2,y:rect.top+rect.height/2};
 },state(){return{calls,trusted}},destroy(){controls?.destroy();host?.remove()}
}});
