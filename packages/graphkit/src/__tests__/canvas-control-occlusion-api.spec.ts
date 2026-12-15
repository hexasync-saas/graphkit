// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { createWorkflowCanvas } from '../canvas.js';

it('applies host-supplied outlines and reports unresolved occluders without blocking', () => {
  const host=document.createElement('div'); document.body.append(host);
  const canvas=createWorkflowCanvas(host,{nodes:[{id:'group',label:'Group',position:{x:10,y:10},width:100,height:80,group:{expanded:true,collapsible:true}}],edges:[]});
  const toggle=host.querySelector<HTMLElement>('[data-group-toggle]')!; expect(toggle).toBeTruthy();
  const unresolved={id:'unknown',kind:'edge' as const,zIndex:100,unresolvedReason:'outline unavailable'};
  canvas.setControlOccluders([unresolved]); expect(canvas.getUnresolvedControlOccluders()).toEqual([unresolved]); expect(toggle.closest('[data-workflow-occluder-kind=edge]')).toBeNull();
  const external={id:'cover',kind:'edge' as const,zIndex:100,polygon:[{x:0,y:0},{x:100,y:0},{x:100,y:100},{x:0,y:100}]};
  canvas.setControlOccluders([external,unresolved]); expect(toggle.closest('[data-workflow-occluder-kind=edge]')).not.toBeNull();
  const copy=canvas.getUnresolvedControlOccluders();copy[0]!.unresolvedReason='changed';expect(canvas.getUnresolvedControlOccluders()).toEqual([unresolved]);
  expect(()=>canvas.setControlOccluders([external,external])).toThrow(/duplicate/i);expect(toggle.closest('[data-workflow-occluder-kind=edge]')).not.toBeNull();
  canvas.setControlOccluders([]); expect(toggle.closest('[data-workflow-occluder-kind=edge]')).toBeNull(); canvas.destroy(); expect(()=>canvas.getUnresolvedControlOccluders()).toThrow(/destroyed/);host.remove();
});
