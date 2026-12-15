import { createWorkflowFind, type WorkflowFind } from '../src/find-control.js';
document.body.innerHTML='';
let find:WorkflowFind<{id:string}>|undefined;let host:HTMLElement|undefined;let updates=0;let picks:string[]=[];let trusted=false;
Object.assign(window,{findPointer:{
 init(custom:boolean){find?.destroy();host?.remove();host=document.createElement('div');host.style.width='300px';document.body.append(host);updates=0;picks=[];trusted=false;
  const options={nodes:[{id:'a'},{id:'b'}],onPick(node:{id:string}){picks.push(node.id)},...(custom?{renderOption(container:HTMLElement,context:{node:{id:string};active:boolean}){container.textContent=context.node.id;return{update(){updates++},dispose(){}}}}:{})};
  find=createWorkflowFind(host,options);find.setOpen(true);const row=host.querySelectorAll<HTMLElement>('[role=option]')[1]!;host.addEventListener('click',event=>{if((event.target as Element).closest('[role=option]'))trusted=event.isTrusted},{capture:true});const rect=row.getBoundingClientRect();return{x:rect.left+rect.width/2,y:rect.top+rect.height/2};
 },state(){return{updates,picks,trusted,open:find!.isOpen()}},destroy(){find?.destroy();host?.remove()}
}});
