import {createWorkflowResponsivePanelSurface} from '../../../packages/graphkit/src/responsive-panel-surface.js';
Object.defineProperty(HTMLDialogElement.prototype,'showModal',{value:undefined,configurable:true});Object.defineProperty(HTMLElement.prototype,'showPopover',{value:undefined,configurable:true});
const outside=document.createElement('button');outside.id='outside';outside.textContent='outside';document.body.append(outside);
const root=document.createElement('main');root.style.setProperty('--bh-breakpoint-lg','1000px');root.style.setProperty('--bh-breakpoint-xl','1400px');root.style.width='800px';root.style.height='500px';let dismissed=0,unsupported=0;let surface:any;
surface=createWorkflowResponsivePanelSurface(root,{onDismiss(){dismissed++;surface.setOpen(false)},onUnsupported(){unsupported++}});document.body.append(surface.wrapper);
for(const id of ['first','last']){const button=document.createElement('button');button.id=id;button.textContent=id;surface.panelHost.append(button)}
outside.focus();surface.setOpen(true);Object.assign(window,{probe:{surface,outside,root,state(){return {active:(document.activeElement as HTMLElement)?.id, outsideInert:outside.inert,rootInert:root.inert,aria:surface.panelHost.getAttribute('aria-modal'),open:surface.panelHost.open,dismissed,unsupported}}}});

Object.assign(window, { verifyFailureCleanup() {
  const other = document.createElement('div'); other.style.setProperty('--bh-breakpoint-lg', '2000px');
  const failed = createWorkflowResponsivePanelSurface(other, { onDismiss() {}, onUnsupported() { throw new Error('diagnostic failed'); } });
  document.body.append(failed.wrapper); let message = ''; try { failed.setOpen(true); } catch (error) { message = (error as Error).message; }
  const result = { message, inert: outside.inert, rootInert: other.inert, aria: failed.panelHost.getAttribute('aria-modal') }; failed.destroy(); return result;
} });
