import type {
  WorkflowPath,
  WorkflowRoutingDiagnostic,
  WorkflowRoutingResult,
  WorkflowRoutingRoute,
  WorkflowStep,
} from './workflowDefinition.js';

/** Inputs used to select the routing evidence exposed to one node renderer. */
export interface NodeRenderContextInput<
  TStep extends WorkflowStep = WorkflowStep,
  TDesignState = unknown,
> {
  readonly workflowPath: WorkflowPath;
  readonly sourceStepIdentity: string;
  readonly sourceStep: TStep;
  readonly routing: WorkflowRoutingResult<TStep>;
  readonly designState: TDesignState;
}

/** A readonly, source-preserving view of the information available to one node renderer. */
export interface NodeRenderContext<
  TStep extends WorkflowStep = WorkflowStep,
  TDesignState = unknown,
> {
  readonly workflowPath: WorkflowPath;
  readonly sourceStepIdentity: string;
  readonly sourceStep: TStep;
  readonly designState: TDesignState;
  readonly routes: readonly WorkflowRoutingRoute<TStep>[];
  readonly diagnostics: readonly WorkflowRoutingDiagnostic[];
}

const pathsEqual = (left: WorkflowPath, right: WorkflowPath): boolean => {
  if (left.length !== right.length) return false;
  for (let index = 0; index < left.length; index += 1) {
    if (left[index] !== right[index]) return false;
  }
  return true;
};

const copyPath = (path: WorkflowPath): WorkflowPath => {
  const copy = new Array<string>(path.length);
  for (let index = 0; index < path.length; index += 1) copy[index] = path[index];
  return Object.freeze(copy);
};

/**
 * Creates a detached renderer view without inspecting or taking ownership of
 * caller-owned source steps, design state, routes, or diagnostics.
 */
export function createNodeRenderContext<
  TStep extends WorkflowStep,
  TDesignState,
>(input: NodeRenderContextInput<TStep, TDesignState>): NodeRenderContext<TStep, TDesignState> {
  const workflowPath = copyPath(input.workflowPath);
  const routes: WorkflowRoutingRoute<TStep>[] = [];
  const routeCount = input.routing.routes.length;
  for (let index = 0; index < routeCount; index += 1) {
    const route = input.routing.routes[index];
    if (route !== undefined
      && pathsEqual(route.workflowPath, workflowPath)
      && route.sourceStep === input.sourceStep) {
      routes[routes.length] = route;
    }
  }

  const diagnostics: WorkflowRoutingDiagnostic[] = [];
  const diagnosticCount = input.routing.diagnostics.length;
  for (let index = 0; index < diagnosticCount; index += 1) {
    const diagnostic = input.routing.diagnostics[index];
    if (diagnostic !== undefined
      && pathsEqual(diagnostic.workflowPath, workflowPath)
      && (diagnostic.sourceStepIdentity === undefined
        || diagnostic.sourceStepIdentity === input.sourceStepIdentity)) {
      diagnostics[diagnostics.length] = diagnostic;
    }
  }

  return Object.freeze({
    workflowPath,
    sourceStepIdentity: input.sourceStepIdentity,
    sourceStep: input.sourceStep,
    designState: input.designState,
    routes: Object.freeze(routes),
    diagnostics: Object.freeze(diagnostics),
  });
}
