import {
  admitInitialLayout, computeParsedInitialLayout,
  type InitialLayoutEndpoint, type InitialLayoutNode, type InitialLayoutPoint,
  type InitialLayoutRequest, type InitialLayoutResult, type InitialLayoutRoute,
  type InitialLayoutSize, type InitialLayoutWorkflow,
} from './initialLayoutKernel.js';

// Receipts describe only these freshly constructed frozen data records. Borrowed
// paths, sizes and positions retain ordinary admission and their original aliases.
const ownedRecords = new WeakMap<object, readonly string[]>();
const keys = (...names: string[]): readonly string[] => Object.freeze(names);
const endpointKeys = keys('workflowPath', 'id');
const nodeKeys = keys('id', 'workflowPath', 'size');
const routeKeys = keys('id', 'workflowPath', 'source', 'target');
const workflowKeys = keys('workflowPath', 'entryStepIdentity');
const parentWorkflowKeys = keys('workflowPath', 'parentWorkflowPath', 'entryStepIdentity');
const designKeys = keys('workflowPath', 'nodeId');
const positionedDesignKeys = keys('workflowPath', 'nodeId', 'position');
const sizedDesignKeys = keys('workflowPath', 'nodeId', 'size');
const positionedSizedDesignKeys = keys('workflowPath', 'nodeId', 'position', 'size');
const retain = <T extends object>(value: T, names: readonly string[]): Readonly<T> => {
  Object.freeze(value);
  ownedRecords.set(value, names);
  return value;
};

export const createCompilerLayoutWorkflow = (
  workflowPath: readonly string[], parentWorkflowPath: readonly string[] | undefined, entryStepIdentity: string,
): InitialLayoutWorkflow => parentWorkflowPath === undefined
  ? retain({ workflowPath, entryStepIdentity }, workflowKeys)
  : retain({ workflowPath, parentWorkflowPath, entryStepIdentity }, parentWorkflowKeys);

export const createCompilerLayoutNode = (
  id: string, workflowPath: readonly string[], size: InitialLayoutSize,
): InitialLayoutNode => retain({ id, workflowPath, size }, nodeKeys);

export const createCompilerLayoutEndpoint = (
  workflowPath: readonly string[], id: string,
): InitialLayoutEndpoint => retain({ workflowPath, id }, endpointKeys);

export const createCompilerLayoutRoute = (
  id: string, workflowPath: readonly string[], source: InitialLayoutEndpoint, target: InitialLayoutEndpoint,
): InitialLayoutRoute => retain({ id, workflowPath, source, target }, routeKeys);

export const createCompilerLayoutDesignNode = (
  workflowPath: readonly string[], nodeId: string, position: InitialLayoutPoint | undefined, size: InitialLayoutSize | undefined,
): Readonly<{ workflowPath: readonly string[]; nodeId: string; position?: InitialLayoutPoint; size?: InitialLayoutSize }> => retain({
  workflowPath, nodeId,
  ...(position === undefined ? {} : { position }),
  ...(size === undefined ? {} : { size }),
}, position === undefined
  ? size === undefined ? designKeys : sizedDesignKeys
  : size === undefined ? positionedDesignKeys : positionedSizedDesignKeys);

export const computeOwnedInitialLayout = (request: InitialLayoutRequest): InitialLayoutResult => {
  const { input, meter } = admitInitialLayout(request, ownedRecords);
  return computeParsedInitialLayout(input, meter);
};
