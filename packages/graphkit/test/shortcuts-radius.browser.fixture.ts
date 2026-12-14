import { createWorkflowShortcutsDialog, type WorkflowShortcutsOptions } from '../src/shortcuts-dialog.js';
const host=document.querySelector<HTMLElement>('#host')!;
const control=createWorkflowShortcutsDialog(host, {keys:{help:[]} as unknown as WorkflowShortcutsOptions['keys'], groups:[]});
control.setOpen(true);
Object.assign(window,{fixture:{read(){const dialog=host.querySelector<HTMLElement>('[role=dialog]')!;const close=dialog.querySelector('button')!;return {dialog:getComputedStyle(dialog).borderRadius,close:getComputedStyle(close).borderRadius,focus:document.activeElement===dialog,open:control.isOpen()}},theme(value:string){document.documentElement.dataset.theme=value},close(){host.querySelector<HTMLButtonElement>('[role=dialog] button')!.click()},destroy(){control.destroy()}}});
