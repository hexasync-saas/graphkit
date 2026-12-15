import { createWorkflowCanvas, installWorkflowEditorInteractions, WORKFLOW_NODE_MIME } from '../../../packages/graphkit/src/index.js';
import '@beehexa/design-tokens/css';
const host = document.querySelector<HTMLElement>('#canvas')!;
const outer = createWorkflowCanvas(host,{nodes:[],edges:[]},{jumps:false});
const outerRoot = host.querySelector<HTMLElement>('.graphkit-canvas')!;
const shell = document.createElement('div'); Object.assign(shell.style,{position:'absolute',left:'60px',top:'60px',width:'300px',height:'220px',zIndex:'30'}); outerRoot.append(shell);
const shadow = shell.attachShadow({mode:'closed'}); const innerHost = document.createElement('div'); Object.assign(innerHost.style,{width:'300px',height:'220px'}); shadow.append(innerHost);
const inner = createWorkflowCanvas(innerHost,{nodes:[],edges:[]},{jumps:false});
const innerRoot = innerHost.querySelector<HTMLElement>('.graphkit-canvas')!;
innerRoot.style.touchAction = 'none';
const events: string[] = []; const trusted: string[] = []; const errors: string[] = []; const drops: string[] = []; const opens: string[] = [];
for (const name of ['dragover','drop','pointerdown','pointercancel']) document.addEventListener(name, event => { events.push(name); if (event.isTrusted) trusted.push(name); });
const dragSource = document.createElement('div'); dragSource.id = 'native-drag-source'; dragSource.draggable = true; dragSource.textContent = 'Drag';
Object.assign(dragSource.style,{position:'fixed',left:'10px',top:'10px',width:'30px',height:'30px',zIndex:'9999'}); document.body.append(dragSource);
dragSource.addEventListener('dragstart', event => { if (event.isTrusted) trusted.push('dragstart'); event.dataTransfer!.setData(WORKFLOW_NODE_MIME,JSON.stringify({version:1,type:'native'})); });
const options = (id: string, root: HTMLElement, canvas: typeof outer) => ({root,canvas,actions:() => {opens.push(id);return [{id:'action',label:'Action',run(){}}]},onDrop:() => {drops.push(id);return 'committed' as const;},onError:(e:unknown)=>errors.push(String(e))});
const a=installWorkflowEditorInteractions(options('outer',outerRoot,outer));const b=installWorkflowEditorInteractions(options('inner',innerRoot,inner));
function drag(type: 'dragover'|'drop', raw = JSON.stringify({version:1,type:'test'})) {const transfer=new DataTransfer();transfer.setData(WORKFLOW_NODE_MIME,raw);const event=new DragEvent(type,{bubbles:true,composed:true,cancelable:true,dataTransfer:transfer});innerRoot.dispatchEvent(event);return event.defaultPrevented;}
Object.assign(window,{nestedEditor:{drag,events,trusted,errors,drops,opens,point(){const r=innerRoot.getBoundingClientRect();for(let y=r.top+20;y<r.bottom-20;y+=20)for(let x=r.left+20;x<r.right-20;x+=20){const hit=shadow.elementFromPoint(x,y);if(hit && innerRoot.contains(hit) && !hit.closest('button,[role=button],[data-no-drag]'))return{x,y};}throw new Error('No usable inner canvas point');},reset(){events.length=0;trusted.length=0;drops.length=0;opens.length=0;errors.length=0;innerRoot.querySelector<HTMLElement>('[data-workflow-editor-menu]')?.remove()},destroy(){b.destroy();a.destroy();inner.destroy();outer.destroy();dragSource.remove()}}});
