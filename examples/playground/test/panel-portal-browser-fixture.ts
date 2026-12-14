import '@beehexa/design-tokens/css';
import { createWorkflowCanvas } from '../../../packages/graphkit/src/index.js';
Object.defineProperty(HTMLDialogElement.prototype, 'showModal', { value: undefined, configurable: true });
Object.defineProperty(HTMLElement.prototype, 'showPopover', { value: undefined, configurable: true });
const clip = document.querySelector<HTMLElement>('#canvas')!;
Object.assign(clip.style, {width:'160px',height:'100px',overflow:'hidden',transform:'translateZ(0)'});
const portal = document.createElement('div'); portal.id='panel-portal'; document.body.append(portal);
let dispose = () => {};
function setup(controlled: boolean) {
  dispose(); clip.replaceChildren(); const changes: (string|null)[] = [];
  const canvas = createWorkflowCanvas(clip, {nodes:[{id:'a',label:'A',position:{x:0,y:0},width:80,height:50}],edges:[]}, {
    panel: {controlled, initialNodeId:'a', fallbackHost:portal, onNodeChange: node => changes.push(node?.id ?? null), mount(container) {const button=document.createElement('button');button.id='panel-button';button.textContent='Action';container.append(button);return {update(){},destroy(){button.remove();}};}},
  });
  dispose = () => canvas.destroy();
  Object.assign(window,{panelPortalProbe:{canvas,portal,changes}});
}
Object.assign(window,{setupPanelPortal:setup}); setup(false);
