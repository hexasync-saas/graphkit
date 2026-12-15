import {createWorkflowFind} from '../src/find-control.js';
const host=document.querySelector<HTMLElement>('#host')!;
host.style.cssText='--graphkit-focus-outline:3px solid rgb(9,8,7);--graphkit-focus-outline-offset:4px;--graphkit-focus-ring:rgb(6,7,8) 0 0 4px;--graphkit-focus-border:rgb(3,4,5);--graphkit-find-border-width:1px';
const outside=document.createElement('button');outside.textContent='Outside';document.body.append(outside);
const find=createWorkflowFind(host,{nodes:[{id:'a'}],onPick(){}});find.setOpen(true);
Object.assign(window,{fixture:{read(){const root=host.querySelector<HTMLElement>('[data-workflow-find]')!, style=getComputedStyle(root);return {within:root.matches(':focus-within'),outline:style.outlineWidth,offset:style.outlineOffset,shadow:style.boxShadow,border:style.borderTopColor}},input(){host.querySelector<HTMLInputElement>('input')!.focus()},close(){host.querySelector<HTMLButtonElement>('[data-find-close]')!.focus()},outside(){outside.focus()},destroy(){find.destroy();outside.remove()}}});
document.querySelector('#result')!.textContent='ready';
