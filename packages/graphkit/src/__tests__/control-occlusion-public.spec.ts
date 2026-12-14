// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { createWorkflowControlOcclusion, createWorkflowStraightEdgeOccluder } from '../index.js';

it('exposes a source-neutral host outline and unresolved advisory through the package entry point', () => {
  const scene=document.createElement('div');document.body.append(scene);const layer=createWorkflowControlOcclusion(scene);
  layer.setNodes([{id:'a',x:0,y:0,width:100,height:50,zIndex:0}]); const button=document.createElement('button');
  layer.mount('control',button,{ownerId:'a',kind:'resize',bounds:{x:0,y:0,width:100,height:50},zIndex:10});
  const line=createWorkflowStraightEdgeOccluder('line',1,{x:0,y:10},{x:100,y:10},16)!;
  layer.setExternalOccluders([line,{id:'curve',kind:'edge',zIndex:2,unresolvedReason:'outline unavailable'}]);
  expect(button.closest('[data-workflow-occluder-kind=edge]')).not.toBeNull();expect(layer.getUnresolvedOccluders()[0]?.id).toBe('curve');
  layer.destroy();scene.remove();
});
