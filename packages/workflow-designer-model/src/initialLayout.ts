import {
  admitInitialLayout, computeParsedInitialLayout,
  type InitialLayoutRequest, type InitialLayoutResult,
} from './initialLayoutKernel.js';
export { InitialLayoutError } from './initialLayoutKernel.js';
export type {
  InitialLayoutDirection, InitialLayoutPoint, InitialLayoutSize, InitialLayoutBounds,
  InitialLayoutEndpoint, InitialLayoutWorkflow, InitialLayoutGroup, InitialLayoutNode,
  InitialLayoutRoute, InitialLayoutScene, InitialLayoutOptions, InitialLayoutRequest,
  InitialLayoutDiagnostic, InitialLayoutItem, InitialLayoutWorkflowItem, InitialLayoutResult,
} from './initialLayoutKernel.js';

export const computeInitialLayout = (request: InitialLayoutRequest): InitialLayoutResult => {
  const { input, meter } = admitInitialLayout(request);
  return computeParsedInitialLayout(input, meter);
};
