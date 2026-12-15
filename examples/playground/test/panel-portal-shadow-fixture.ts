import {createWorkflowResponsivePanelSurface} from '../../../packages/graphkit/src/responsive-panel-surface.js';
Object.defineProperty(HTMLDialogElement.prototype,'showModal',{value:undefined,configurable:true});Object.defineProperty(HTMLElement.prototype,'showPopover',{value:undefined,configurable:true});
const host=document.querySelector<HTMLElement>('#canvas')!;const shadow=host.attachShadow({mode:'closed'});const root=document.createElement('div');root.style.setProperty('--bh-breakpoint-lg','1000px');const portal=document.createElement('div');document.body.append(portal);
const otherHost=document.createElement('div');document.body.append(otherHost);const otherShadow=otherHost.attachShadow({mode:'closed'});
const surface=createWorkflowResponsivePanelSurface(root,{onDismiss(){},fallbackHost:portal});shadow.append(surface.wrapper);
for(const id of ['first','second']){const button=document.createElement('button');button.id=id;button.textContent=id;surface.panelHost.append(button)}
surface.setOpen(true);Object.assign(window,{panelPortalShadow:{surface,shadow,portal,otherShadow}});
