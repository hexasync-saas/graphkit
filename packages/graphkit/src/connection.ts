import { connectionValidationAccepted } from './connection-validation.js';
import type { WorkflowHandleType } from './handles.js';

export interface WorkflowConnectionHandle {
  nodeId: string;
  id: string | null;
  kind: WorkflowHandleType;
  canStart?: boolean;
  canEnd?: boolean;
  /** Host-supplied handle validator; pointer uses the start handle, click uses the end handle. */
  validate?: (connection: Readonly<WorkflowConnection>) => boolean;
}
export interface WorkflowConnection { source: string; sourceHandle: string | null; target: string; targetHandle: string | null }
export interface WorkflowConnectionValidation {
  mode?: 'strict' | 'loose';
  validate?: (connection: Readonly<WorkflowConnection>) => boolean;
}

/** Validate and normalize a proposed connection without mutating graph state. */
export function resolveWorkflowConnection(start: WorkflowConnectionHandle, end: WorkflowConnectionHandle, options: WorkflowConnectionValidation = {}): WorkflowConnection | null {
  if (!['source', 'target'].includes(start.kind) || !['source', 'target'].includes(end.kind) || (options.mode !== undefined && options.mode !== 'strict' && options.mode !== 'loose')) throw new TypeError('Invalid connection mode or handle kind.');
  if (!start.nodeId || !end.nodeId || start.canStart === false || end.canEnd === false) return null;
  if (start.nodeId === end.nodeId && start.id === end.id && start.kind === end.kind) return null;
  if ((options.mode ?? 'strict') === 'strict' && start.kind === end.kind) return null;
  const reverse = start.kind === 'target' && end.kind === 'source';
  const source = reverse ? end : start;
  const target = reverse ? start : end;
  const connection = { source: source.nodeId, sourceHandle: source.id, target: target.nodeId, targetHandle: target.id };
  return connectionValidationAccepted(options.validate?.(Object.freeze({ ...connection }))) ? connection : null;
}
