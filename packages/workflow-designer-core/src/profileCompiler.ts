import { qaPipelineObserver, endQaPipelinePhase } from './qaPipelineObservation.js';
import { qaClassificationBudgetObserver } from './qaClassificationBudgetObservation.js';
import {
  EdgeReadabilityError,
  EdgeRoutingError,
  InitialLayoutError,
  deriveWorkflowRouting,
  resolveWorkflowEntries,
  resolveWorkflowIdentities,
  WorkflowInputError,
  type EdgeReadabilityDiagnostic,
  type EdgeRoutingDiagnostic,
  type EntryResolvedWorkflow,
  type IdentityDiagnostic,
  type IdentityResolutionResult,
  type InitialLayoutDiagnostic,
  type RoutedEdge,
  type NodeDesign,
  type WorkflowDefinition,
  type WorkflowDesign,
  type WorkflowRoutingDiagnostic,
  type WorkflowRoutingResult,
  type WorkflowStep,
} from '@beehexa/workflow-designer-model';
import {
  computeOwnedScopedEdgeRouting,
  createScopedRoutingRoute,
  type ScopedEdgeRoutingWorkflow,
} from '@beehexa/workflow-designer-model/internal/scoped-routing';
import { computeOwnedEdgeReadability } from '@beehexa/workflow-designer-model/internal/edge-readability';
import {
  computeOwnedInitialLayout, createCompilerLayoutDesignNode, createCompilerLayoutEndpoint,
  createCompilerLayoutNode, createCompilerLayoutRoute, createCompilerLayoutWorkflow,
} from '@beehexa/workflow-designer-model/internal/initial-layout';
import { createOwnedRendererPoint } from '@beehexa/workflow-designer-model/internal/renderer-point';
import { defineInternalWorkflowDesign } from '@beehexa/workflow-designer-model/internal/workflow-design';
import {
  DESIGNER_COMPILER_PROTOCOL_VERSION,
  DESIGNER_CONNECTIVITY_RULE_PRECEDENCE,
  DESIGNER_NODE_RULE_MATCH_FIELDS,
  DESIGNER_NODE_RULE_PRECEDENCE,
  DESIGNER_DIAGNOSTIC_SCHEMA_VERSION,
  DESIGNER_PROFILE_LIMITS,
  DESIGNER_PROFILE_SCHEMA_VERSION,
  DESIGNER_SHAPE_DIMENSION_MAX,
  DESIGNER_SHAPE_DIMENSION_MIN,
  compareDesignerDiagnostics,
  compileDesignerProfile,
  createDesignerProfileVersionUnsupportedDiagnostic,
  createDesignerProtocolVersionUnsupportedDiagnostic,
  designerThemeStyleDiagnostics,
  resolveDesignerTheme,
  isDesignerShapeDimension,
  validateDesignerShapeDeclarations,
  type DesignerNodeClassification,
  type CompiledDesignerConnectivityRuleDeclarations,
  type DesignerConnectionAppearance,
  type DesignerConnectivityRuleProvenance,
  type CompiledDesignerNodeRuleDeclaration,
  type CompiledDesignerNodeRuleDeclarations,
  type DesignerNodeRuleMatchField,
  type DesignerNodeRuleProvenance,
  type DesignerProfileJsonPrimitive,
  type DesignerProfileJsonValue,
  type DesignerDiagnostic,
  type DesignerDiagnosticPhase,
  type ResolvedDesignerTheme,
  type DesignerProfileJsonObject,
  type DesignerRegistration,
  type DesignerShapeDeclaration,
  type DesignerShapeDeclarations,
} from '@beehexa/workflow-designer-profile';
import {
  createJsonataEvaluator,
  type JsonataEvaluationFailure,
  type JsonataEvaluationInput,
  type JsonataEvaluationSuccess,
} from './jsonataEvaluator.js';
import { jsonataEvaluationTier } from './jsonataEvaluationTier.js';

import {
  CONTENT_CONTEXT_SCHEMA_VERSION,
  CONTENT_RESOLUTION_PRECEDENCE,
  CONTENT_RESOLUTION_SCHEMA_VERSION,
} from './rendererScene.js';
import type {
  ContentContext,
  ContentPresentation,
  ContentResolution,
  ContentResolutionSource,
  DesignerNodeRuleTrace,
  DesignerNodeRuleFallbackReason,
  DesignerConnectionTrace,
  ResolvedConnectionAppearance,
  WorkflowRendererDiagnosticMarker,
  WorkflowRendererPort,
  WorkflowRendererScene,
  WorkflowRendererRoute,
  WorkflowRendererShape,
  WorkflowRendererShapeGeometry,
} from './rendererScene.js';

export interface DesignerCompileInput<TStep extends WorkflowStep = WorkflowStep> {
  readonly profile: unknown;
  readonly workflow: WorkflowDefinition<TStep>;
  readonly design: WorkflowDesign;
  readonly registrations: readonly DesignerRegistration[];
}

export interface DesignerCompileSuccess<TStep extends WorkflowStep = WorkflowStep> {
  readonly ok: true;
  readonly scene: WorkflowRendererScene<TStep>;
  readonly diagnostics: readonly DesignerDiagnostic[];
}

export interface DesignerCompileFailure {
  readonly ok: false;
  readonly scene?: undefined;
  readonly diagnostics: readonly DesignerDiagnostic[];
}

export type DesignerCompileResult<TStep extends WorkflowStep = WorkflowStep> =
  | DesignerCompileSuccess<TStep>
  | DesignerCompileFailure;

type DataRead = Readonly<{ readonly present: boolean; readonly value?: unknown }>;
type CompileInputFields = Readonly<{
  readonly profile: unknown;
  readonly workflow: unknown;
  readonly design: unknown;
  readonly registrations: unknown;
}>;
type GenericModelDiagnostic =
  | WorkflowRoutingDiagnostic
  | InitialLayoutDiagnostic
  | EdgeRoutingDiagnostic
  | EdgeReadabilityDiagnostic;

const dataValue = (candidate: unknown, key: PropertyKey): DataRead => {
  if (candidate === null || (typeof candidate !== 'object' && typeof candidate !== 'function')) {
    return { present: false };
  }
  try {
    const descriptor = Object.getOwnPropertyDescriptor(candidate, key);
    if (descriptor === undefined || !('value' in descriptor)) return { present: false };
    return { present: true, value: descriptor.value };
  } catch {
    return { present: false };
  }
};

const compileInputFields = (input: unknown): CompileInputFields => {
  const profile = dataValue(input, 'profile');
  const workflow = dataValue(input, 'workflow');
  const design = dataValue(input, 'design');
  const registrations = dataValue(input, 'registrations');
  if (!profile.present || !workflow.present || !design.present || !registrations.present) {
    throw new TypeError('Compiler input fields must be own data properties.');
  }
  return {
    profile: profile.value,
    workflow: workflow.value,
    design: design.value,
    registrations: registrations.value,
  };
};

const COMPATIBILITY_TEXT_LIMIT = 4_096;
const stableText = (value: unknown): string => {
  if (typeof value !== 'string') return '';
  return value.length <= COMPATIBILITY_TEXT_LIMIT
    ? value
    : value.slice(0, COMPATIBILITY_TEXT_LIMIT);
};

const boundedPath = (value: unknown): readonly string[] => {
  if (!Array.isArray(value)) return [];
  const result: string[] = [];
  const length = Math.min(value.length, DESIGNER_PROFILE_LIMITS.maxDepth);
  for (let index = 0; index < length; index += 1) {
    const segment = dataValue(value, String(index));
    if (segment.present && typeof segment.value === 'string') {
      result.push(stableText(segment.value));
    }
  }
  return result;
};

const compilerDiagnostic = (
  code: string,
  phase: DesignerDiagnosticPhase,
  sourcePath: string,
  safeMessage: string,
  index = 0,
  workflowPath: readonly string[] = [],
): DesignerDiagnostic => ({
  schemaVersion: DESIGNER_DIAGNOSTIC_SCHEMA_VERSION,
  id: stableText(`designer:${phase}:${JSON.stringify([workflowPath, code, index])}`),
  code: stableText(code),
  severity: 'error',
  phase,
  workflowPath: boundedPath(workflowPath),
  sourcePath: [stableText(sourcePath)],
  safeMessage: stableText(safeMessage),
  safeDetails: {},
});

type WorkflowAdmissionFrame = Readonly<{
  readonly source: unknown;
  readonly sourcePath: string;
  readonly parentPath: readonly string[];
  readonly depth: number;
  readonly identity?: string;
  readonly identityFailure?: 'WORKFLOW_IDENTITY_MISSING' | 'WORKFLOW_IDENTITY_DUPLICATE';
}>;

const workflowLocalIdentity = (source: unknown): string | undefined => {
  const id = dataValue(source, 'id').value;
  if (typeof id === 'string' && id.trim().length > 0) return id;
  const key = dataValue(source, 'key').value;
  return typeof key === 'string' && key.trim().length > 0 ? key : undefined;
};

const overlongWorkflowText = (
  source: unknown,
  fields: readonly string[],
  sourcePath: string,
): DesignerDiagnostic | undefined => {
  for (const field of fields) {
    const value = dataValue(source, field);
    if (value.present
      && typeof value.value === 'string'
      && value.value.length > DESIGNER_PROFILE_LIMITS.maxStringLength) {
      return compilerDiagnostic(
        'DESIGNER_WORKFLOW_STRING_LIMIT_EXCEEDED',
        'workflow',
        `${sourcePath}[${JSON.stringify(field)}]`,
        'Workflow input contains text above the fixed string limit.',
      );
    }
  }
  return undefined;
};

const boundedCollection = (
  source: unknown,
  field: 'steps' | 'subWorkflows',
): Readonly<{ readonly value: readonly unknown[]; readonly length: number }> | undefined => {
  const candidate = dataValue(source, field);
  if (!candidate.present || !Array.isArray(candidate.value)) return undefined;
  const length = dataValue(candidate.value, 'length').value;
  if (typeof length !== 'number' || !Number.isSafeInteger(length) || length < 0) return undefined;
  return { value: candidate.value, length };
};

type RoutingAdmissionKind =
  | 'conditional'
  | 'expression'
  | 'frontend-if'
  | 'frontend-switch'
  | 'inline-next'
  | 'legacy-switch'
  | 'legacy-switch-case'
  | 'target'
  | 'target-map';

type RoutingAdmissionRole =
  | 'frontend-cancel'
  | 'frontend-if'
  | 'frontend-switch'
  | 'legacy-if'
  | 'legacy-switch'
  | 'next'
  | 'workflows-failure'
  | 'workflows-if'
  | 'workflows-switch';

type RoutingAdmissionTask = Readonly<{
  readonly kind: RoutingAdmissionKind;
  readonly role: RoutingAdmissionRole;
  readonly value: unknown;
  readonly sourcePath: string;
  readonly depth: number;
  readonly aliases?: boolean;
}>;

type WorkflowAdmissionState = {
  items: number;
};

const routingPayloadDiagnostic = (
  code: string,
  sourcePath: string,
  message: string,
): DesignerDiagnostic => compilerDiagnostic(code, 'workflow', sourcePath, message);

const admitStepRouting = (
  step: unknown,
  stepPath: string,
  workflowDepth: number,
  state: WorkflowAdmissionState,
): DesignerDiagnostic | undefined => {
  const pending: RoutingAdmissionTask[] = [];
  const seenByRole = new WeakMap<object, Set<RoutingAdmissionRole>>();
  let failure: DesignerDiagnostic | undefined;

  const charge = (value: unknown, sourcePath: string): boolean => {
    if (typeof value === 'string' && value.length > DESIGNER_PROFILE_LIMITS.maxStringLength) {
      failure = routingPayloadDiagnostic(
        'DESIGNER_WORKFLOW_STRING_LIMIT_EXCEEDED',
        sourcePath,
        'Workflow routing input contains text above the fixed string limit.',
      );
      return false;
    }
    state.items += 1;
    if (state.items > DESIGNER_PROFILE_LIMITS.maxItems) {
      failure = routingPayloadDiagnostic(
        'DESIGNER_WORKFLOW_ITEM_LIMIT_EXCEEDED',
        sourcePath,
        'Workflow routing input exceeds its fixed decoded-item limit.',
      );
      return false;
    }
    return true;
  };


  const field = (
    source: unknown,
    key: string,
    sourcePath: string,
  ): DataRead => {
    if (source === null || typeof source !== 'object') return { present: false };
    const childPath = `${sourcePath}[${JSON.stringify(key)}]`;
    let descriptor: PropertyDescriptor | undefined;
    try {
      descriptor = Object.getOwnPropertyDescriptor(source, key);
    } catch {
      failure = routingPayloadDiagnostic(
        'DESIGNER_WORKFLOW_ROUTING_REFLECTION_FAILED',
        childPath,
        'Workflow routing input could not be inspected.',
      );
      return { present: false };
    }
    if (descriptor === undefined) {
      let inherited = false;
      try {
        inherited = Reflect.has(source, key);
      } catch {
        failure = routingPayloadDiagnostic(
          'DESIGNER_WORKFLOW_ROUTING_REFLECTION_FAILED',
          childPath,
          'Workflow routing input could not be inspected.',
        );
        return { present: false };
      }
      if (inherited) {
        failure = routingPayloadDiagnostic(
          'DESIGNER_WORKFLOW_ROUTING_INHERITED_VALUE',
          childPath,
          'Inherited workflow routing fields are not supported.',
        );
      }
      return { present: false };
    }
    if (!('value' in descriptor)) {
      failure = routingPayloadDiagnostic(
        'DESIGNER_WORKFLOW_ROUTING_ACCESSOR_VALUE',
        childPath,
        'Workflow routing accessors are not supported.',
      );
      return { present: false };
    }
    return { present: true, value: descriptor.value };
  };

  const enqueueField = (
    source: object,
    sourcePath: string,
    key: string,
    kind: RoutingAdmissionKind,
    role: RoutingAdmissionRole,
    depth: number,
    aliases?: boolean,
  ): DataRead => {
    const value = field(source, key, sourcePath);
    if (failure !== undefined || !value.present) return value;
    const childPath = `${sourcePath}[${JSON.stringify(key)}]`;
    if (!charge(key, childPath)) return value;
    pending.push({
      kind,
      value: value.value,
      role,
      sourcePath: childPath,
      depth,
      ...(aliases === undefined ? {} : { aliases }),
    });
    return value;
  };

  const enumerableEntries = (
    source: object,
    sourcePath: string,
  ): readonly Readonly<{ readonly key: string; readonly value: unknown; readonly sourcePath: string }>[] => {
    let keys: readonly PropertyKey[];
    try {
      keys = Reflect.ownKeys(source);
    } catch {
      failure = routingPayloadDiagnostic(
        'DESIGNER_WORKFLOW_ROUTING_REFLECTION_FAILED',
        sourcePath,
        'Workflow routing input could not be inspected.',
      );
      return [];
    }
    if (keys.length > DESIGNER_PROFILE_LIMITS.maxItems - state.items) {
      failure = routingPayloadDiagnostic(
        'DESIGNER_WORKFLOW_ITEM_LIMIT_EXCEEDED',
        sourcePath,
        'Workflow routing input exceeds its fixed decoded-item limit.',
      );
      return [];
    }
    const entries: Array<Readonly<{
      readonly key: string;
      readonly value: unknown;
      readonly sourcePath: string;
    }>> = [];
    for (const key of keys) {
      if (typeof key !== 'string') continue;
      const childPath = `${sourcePath}[${JSON.stringify(key)}]`;
      let descriptor: PropertyDescriptor | undefined;
      try {
        descriptor = Object.getOwnPropertyDescriptor(source, key);
      } catch {
        failure = routingPayloadDiagnostic(
          'DESIGNER_WORKFLOW_ROUTING_REFLECTION_FAILED',
          childPath,
          'Workflow routing input could not be inspected.',
        );
        return [];
      }
      if (descriptor === undefined) {
        failure = routingPayloadDiagnostic(
          'DESIGNER_WORKFLOW_ROUTING_REFLECTION_FAILED',
          childPath,
          'Workflow routing input could not be inspected.',
        );
        return [];
      }
      if (descriptor.enumerable !== true) continue;
      if (!('value' in descriptor)) {
        failure = routingPayloadDiagnostic(
          'DESIGNER_WORKFLOW_ROUTING_ACCESSOR_VALUE',
          childPath,
          'Workflow routing accessors are not supported.',
        );
        return [];
      }
      if (!charge(key, childPath)) return [];
      entries.push({ key, value: descriptor.value, sourcePath: childPath });
    }
    return entries;
  };

  const processObject = (
    task: RoutingAdmissionTask,
    source: object,
  ): void => {
    if (task.kind === 'target') return;
    if (task.kind === 'expression'
      || task.kind === 'target-map'
      || task.kind === 'legacy-switch') {
      const kind = task.kind === 'expression'
        ? 'expression'
        : task.kind === 'target-map' ? 'target' : 'legacy-switch-case';
      for (const entry of enumerableEntries(source, task.sourcePath)) {
        pending.push({
          kind,
          value: entry.value,
          role: task.role,
          sourcePath: entry.sourcePath,
          depth: task.depth + 1,
        });
      }
      return;
    }
    if (task.kind === 'legacy-switch-case') {
      enqueueField(source, task.sourcePath, 'if', 'expression', task.role, task.depth + 1);
      enqueueField(
        source,
        task.sourcePath,
        'description',
        'expression',
        task.role,
        task.depth + 1,
      );
      return;
    }
    if (task.kind === 'inline-next') {
      enqueueField(source, task.sourcePath, 'routeKey', 'expression', task.role, task.depth + 1);
      const routes = enqueueField(
        source,
        task.sourcePath,
        'routes',
        'target-map',
        task.role,
        task.depth + 1,
      );
      if (routes.present && routes.value === source) {
        failure = routingPayloadDiagnostic(
          'DESIGNER_WORKFLOW_DEPTH_LIMIT_EXCEEDED',
          `${task.sourcePath}["routes"]`,
          'Workflow routing input contains an unsupported recursive payload.',
        );
      }
      return;
    }
    if (task.kind === 'frontend-if') {
      enqueueField(source, task.sourcePath, 'condition', 'expression', task.role, task.depth + 1);
      enqueueField(source, task.sourcePath, 'then', 'target', task.role, task.depth + 1);
      enqueueField(source, task.sourcePath, 'else', 'target', task.role, task.depth + 1);
      return;
    }
    if (task.kind === 'frontend-switch') {
      enqueueField(source, task.sourcePath, 'expression', 'expression', task.role, task.depth + 1);
      enqueueField(source, task.sourcePath, 'cases', 'target-map', task.role, task.depth + 1);
      enqueueField(source, task.sourcePath, 'default', 'target', task.role, task.depth + 1);
      return;
    }

    enqueueField(source, task.sourcePath, 'if', 'expression', task.role, task.depth + 1);
    for (const [canonical, alias] of [
      ['then', 'success'],
      ['else', 'failed'],
    ] as const) {
      const canonicalValue = field(source, canonical, task.sourcePath);
      if (failure !== undefined) return;
      const selected = task.aliases === true
        && (!canonicalValue.present
          || canonicalValue.value === null
          || canonicalValue.value === undefined)
        ? field(source, alias, task.sourcePath)
        : canonicalValue;
      if (failure !== undefined || !selected.present) continue;
      const selectedKey = selected === canonicalValue ? canonical : alias;
      const childPath = `${task.sourcePath}[${JSON.stringify(selectedKey)}]`;
      if (!charge(selectedKey, childPath)) return;
      pending.push({
        kind: 'conditional',
        role: task.role,
        value: selected.value,
        sourcePath: childPath,
        depth: task.depth + 1,
        aliases: task.aliases,
      });
    }
  };

  const next = field(step, 'next', stepPath);
  if (failure !== undefined) return failure;
  if (next.present) {
    const nextPath = `${stepPath}["next"]`;
    if (!charge('next', nextPath)) return failure;
    let nextIsArray: boolean;
    try {
      nextIsArray = Array.isArray(next.value);
    } catch {
      return routingPayloadDiagnostic(
        'DESIGNER_WORKFLOW_ROUTING_REFLECTION_FAILED',
        nextPath,
        'Workflow routing input could not be inspected.',
      );
    }
    let kind: RoutingAdmissionKind = 'conditional';
    if (next.value !== null && typeof next.value === 'object' && !nextIsArray) {
      const routeKey = field(next.value, 'routeKey', nextPath);
      const routes = field(next.value, 'routes', nextPath);
      if (failure !== undefined) return failure;
      if (routeKey.present || routes.present) kind = 'inline-next';
    }
    pending.push({
      kind,
      role: 'next',
      value: next.value,
      sourcePath: nextPath,
      depth: workflowDepth + 1,
      aliases: true,
    });
  }

  enqueueField(step as object, stepPath, 'onCancelled', 'conditional', 'frontend-cancel', workflowDepth + 1, true);
  if (failure !== undefined) return failure;
  enqueueField(step as object, stepPath, 'onFailure', 'target', 'workflows-failure', workflowDepth + 1);
  if (failure !== undefined) return failure;

  const provider = field(step, 'provider', stepPath).value;
  const displayType = field(step, 'displayType', stepPath).value;
  const type = field(step, 'type', stepPath).value;
  if (failure !== undefined) return failure;
  const legacyDiscriminator = provider ?? displayType;
  if (legacyDiscriminator === 'IF' || legacyDiscriminator === 'SWITCH') {
    const data = field(step, 'data', stepPath);
    const selected = data.present ? data : field(step, 'input', stepPath);
    if (failure !== undefined) return failure;
    if (selected.present) {
      const selectedKey = data.present ? 'data' : 'input';
      const sourcePath = `${stepPath}[${JSON.stringify(selectedKey)}]`;
      if (!charge(selectedKey, sourcePath)) return failure;
      pending.push({
        kind: legacyDiscriminator === 'IF' ? 'conditional' : 'legacy-switch',
        role: legacyDiscriminator === 'IF' ? 'legacy-if' : 'legacy-switch',
        value: selected.value,
        sourcePath,
        depth: workflowDepth + 1,
        aliases: false,
      });
    }
  }

  if (type === 'IF' || type === 'SWITCH') {
    enqueueField(
      step as object,
      stepPath,
      'metadata',
      type === 'IF' ? 'frontend-if' : 'frontend-switch',
      type === 'IF' ? 'frontend-if' : 'frontend-switch',
      workflowDepth + 1,
    );
    if (failure !== undefined) return failure;
  }

  if (provider === 'hexasync.flow.if.v1') {
    enqueueField(
      step as object,
      stepPath,
      'true',
      'target',
      'workflows-if',
      workflowDepth + 1,
    );
    enqueueField(
      step as object,
      stepPath,
      'false',
      'target',
      'workflows-if',
      workflowDepth + 1,
    );
  } else if (provider === 'hexasync.flow.switch.v1') {
    enqueueField(step as object, stepPath, 'cases', 'target-map', 'workflows-switch', workflowDepth + 1);
    if (failure !== undefined) return failure;
  }
  if (failure !== undefined) return failure;

  while (pending.length > 0 && failure === undefined) {
    const task = pending.pop()!;
    if (task.depth > DESIGNER_PROFILE_LIMITS.maxDepth) {
      failure = routingPayloadDiagnostic(
        'DESIGNER_WORKFLOW_DEPTH_LIMIT_EXCEEDED',
        task.sourcePath,
        'Workflow routing input exceeds its fixed nesting-depth limit.',
      );
      break;
    }
    if (!charge(task.value, task.sourcePath)) break;
    if (task.value === null || typeof task.value !== 'object') continue;
    let taskIsArray: boolean;
    try {
      taskIsArray = Array.isArray(task.value);
    } catch {
      failure = routingPayloadDiagnostic(
        'DESIGNER_WORKFLOW_ROUTING_REFLECTION_FAILED',
        task.sourcePath,
        'Workflow routing input could not be inspected.',
      );
      break;
    }
    if (taskIsArray && task.kind !== 'expression') continue;
    const roles = seenByRole.get(task.value);
    if (roles?.has(task.role) === true) {
      failure = routingPayloadDiagnostic(
        'DESIGNER_WORKFLOW_ROUTING_REPEATED_OBJECT',
        task.sourcePath,
        'Workflow routing input must be a tree without repeated same-role objects.',
      );
      break;
    }
    if (roles === undefined) seenByRole.set(task.value, new Set([task.role]));
    else roles.add(task.role);
    processObject(task, task.value);
  }

  return failure;
};

const admitWorkflow = (workflow: unknown): readonly DesignerDiagnostic[] => {
  const rootIdentity = workflowLocalIdentity(workflow);
  const pending: WorkflowAdmissionFrame[] = [{
    source: workflow,
    sourcePath: '$',
    parentPath: [],
    depth: 1,
    ...(rootIdentity === undefined
      ? { identityFailure: 'WORKFLOW_IDENTITY_MISSING' as const }
      : { identity: rootIdentity }),
  }];
  const diagnostics: DesignerDiagnostic[] = [];
  const state: WorkflowAdmissionState = { items: 1 };
  let diagnosticIndex = 0;

  while (pending.length > 0) {
    const frame = pending.pop()!;
    if (frame.depth > DESIGNER_PROFILE_LIMITS.maxDepth) {
      return [compilerDiagnostic(
        'DESIGNER_WORKFLOW_DEPTH_LIMIT_EXCEEDED',
        'workflow',
        frame.sourcePath,
        'Workflow input exceeds its fixed nesting-depth limit.',
      )];
    }
    const workflowTextFailure = overlongWorkflowText(
      frame.source,
      ['id', 'key', 'name', 'routingFamily', 'entryStepIdentity'],
      frame.sourcePath,
    );
    if (workflowTextFailure !== undefined) return [workflowTextFailure];

    if (frame.identityFailure !== undefined
      && diagnostics.length < DESIGNER_PROFILE_LIMITS.maxDiagnostics) {
      diagnostics.push(compilerDiagnostic(
        frame.identityFailure,
        'workflow',
        frame.sourcePath,
        frame.identityFailure,
        diagnosticIndex,
        frame.parentPath,
      ));
      diagnosticIndex += 1;
    }
    const workflowPath = frame.identity === undefined
      ? frame.parentPath
      : [...frame.parentPath, frame.identity];
    const steps = boundedCollection(frame.source, 'steps');
    if (steps !== undefined) {
      if (steps.length > DESIGNER_PROFILE_LIMITS.maxItems - state.items - 1) {
        return [compilerDiagnostic(
          'DESIGNER_WORKFLOW_ITEM_LIMIT_EXCEEDED',
          'workflow',
          `${frame.sourcePath}.steps`,
          'Workflow input exceeds its fixed decoded-item limit.',
        )];
      }
      state.items += steps.length + 1;
      const seenStepIdentities = new Set<string>();
      for (let index = 0; index < steps.length; index += 1) {
        const step = dataValue(steps.value, String(index)).value;
        const stepPath = `${frame.sourcePath}.steps[${index}]`;
        const stepTextFailure = overlongWorkflowText(
          step,
          ['id', 'key', 'name', 'type', 'displayType', 'provider', 'next'],
          stepPath,
        );
        if (stepTextFailure !== undefined) return [stepTextFailure];
        const routingFailure = admitStepRouting(step, stepPath, frame.depth, state);
        if (routingFailure !== undefined) return [routingFailure];
        const identity = workflowLocalIdentity(step);
        const code = identity === undefined
          ? 'STEP_IDENTITY_MISSING'
          : seenStepIdentities.has(identity)
            ? 'STEP_IDENTITY_DUPLICATE'
            : undefined;
        if (identity !== undefined) seenStepIdentities.add(identity);
        if (code !== undefined && diagnostics.length < DESIGNER_PROFILE_LIMITS.maxDiagnostics) {
          diagnostics.push(compilerDiagnostic(
            code,
            'workflow',
            stepPath,
            code,
            diagnosticIndex,
            workflowPath,
          ));
          diagnosticIndex += 1;
        }
      }
    }

    const children = boundedCollection(frame.source, 'subWorkflows');
    if (children === undefined) continue;
    if (children.length > DESIGNER_PROFILE_LIMITS.maxItems - state.items - 1) {
      return [compilerDiagnostic(
        'DESIGNER_WORKFLOW_ITEM_LIMIT_EXCEEDED',
        'workflow',
        `${frame.sourcePath}.subWorkflows`,
        'Workflow input exceeds its fixed decoded-item limit.',
      )];
    }
    state.items += children.length + 1;
    const childFrames: WorkflowAdmissionFrame[] = [];
    const seenWorkflowIdentities = new Set<string>();
    for (let index = 0; index < children.length; index += 1) {
      const child = dataValue(children.value, String(index)).value;
      const identity = workflowLocalIdentity(child);
      const duplicate = identity !== undefined && seenWorkflowIdentities.has(identity);
      if (identity !== undefined) seenWorkflowIdentities.add(identity);
      childFrames.push({
        source: child,
        sourcePath: `${frame.sourcePath}.subWorkflows[${index}]`,
        parentPath: workflowPath,
        depth: frame.depth + 1,
        ...(identity === undefined
          ? { identityFailure: 'WORKFLOW_IDENTITY_MISSING' as const }
          : duplicate
            ? { identity, identityFailure: 'WORKFLOW_IDENTITY_DUPLICATE' as const }
            : { identity }),
      });
    }
    for (let index = childFrames.length - 1; index >= 0; index -= 1) {
      pending.push(childFrames[index]!);
    }
  }
  return diagnostics;
};

const compatibilityDiagnostics = (
  profile: unknown,
  registrations: unknown,
): readonly DesignerDiagnostic[] => {
  const diagnostics: DesignerDiagnostic[] = [];
  const profileVersion = dataValue(profile, 'schemaVersion').value;
  if (profileVersion !== DESIGNER_PROFILE_SCHEMA_VERSION) {
    diagnostics.push(createDesignerProfileVersionUnsupportedDiagnostic(profileVersion));
  }

  let registrationsAreArray = false;
  try {
    registrationsAreArray = Array.isArray(registrations);
  } catch {
    throw new TypeError('Compiler registrations must be an ordinary bounded array.');
  }
  const length = dataValue(registrations, 'length').value;
  if (!registrationsAreArray
    || typeof length !== 'number'
    || !Number.isSafeInteger(length)
    || length < 0
    || length > DESIGNER_PROFILE_LIMITS.maxItems) {
    throw new TypeError('Compiler registrations must be an ordinary bounded array.');
  }

  for (let inputIndex = 0; inputIndex < length; inputIndex += 1) {
    const registration = dataValue(registrations, String(inputIndex)).value;
    const registrationVersion = dataValue(registration, 'protocolVersion').value;
    const adapter = dataValue(registration, 'adapter').value;
    const adapterVersion = dataValue(adapter, 'protocolVersion').value;
    if (registrationVersion === DESIGNER_COMPILER_PROTOCOL_VERSION
      && adapterVersion === DESIGNER_COMPILER_PROTOCOL_VERSION) {
      continue;
    }
    diagnostics.push(createDesignerProtocolVersionUnsupportedDiagnostic({
      hostId: stableText(dataValue(registration, 'hostId').value),
      routeId: stableText(dataValue(registration, 'routeId').value),
      registrationProtocolVersion: registrationVersion,
      adapterId: stableText(dataValue(adapter, 'id').value),
      adapterProtocolVersion: adapterVersion,
      inputIndex,
    }));
  }
  return diagnostics
    .sort(compareDesignerDiagnostics)
    .slice(0, DESIGNER_PROFILE_LIMITS.maxDiagnostics);
};

const isObjectReference = (value: unknown): value is object =>
  value !== null && (typeof value === 'object' || typeof value === 'function');

// Allocation-site proof only: neither shape nor frozen status admits a container.
// Records have exclusively enumerable string data properties; arrays have exclusively
// own dense indices and length. A marked container never confers ownership on children.
type FreshOwnedContainers = WeakMap<object, 'record' | 'array'>;
const freshRecord = <const T extends object>(value: T, owned: FreshOwnedContainers): T => {
  owned.set(value, 'record');
  return value;
};
const freshArray = <T extends readonly unknown[]>(value: T, owned: FreshOwnedContainers): T => {
  owned.set(value, 'array');
  return value;
};

const freezeOwned = <T>(
  root: T,
  retained = new WeakSet<object>(),
  opaqueOwned = new WeakSet<object>(),
  freshOwned?: FreshOwnedContainers,
): T => {
  const pending: object[] = [];
  const seen = new WeakSet<object>();
  const enqueue = (value: object): void => {
    if (seen.has(value) || retained.has(value)) return;
    // Mark on discovery, not on removal: shared scene descendants need only one
    // pending slot, and deeply frozen producer graphs never need a pending slot.
    seen.add(value);
    if (opaqueOwned.has(value)) {
      if (!Object.isFrozen(value)) Object.freeze(value);
      return;
    }
    pending.push(value);
  };
  if (isObjectReference(root)) enqueue(root);
  while (pending.length > 0) {
    const value = pending.pop()!;
    const freshKind = freshOwned?.get(value);
    if (freshKind === 'array') {
      const array = value as unknown[];
      for (let index = 0; index < array.length; index += 1) {
        const child: unknown = array[index];
        if (isObjectReference(child)) enqueue(child);
      }
    } else if (freshKind === 'record') {
      const record = value as Record<string, unknown>;
      for (const key in record) {
        // Object.prototype remains caller-modifiable; never read inherited properties.
        if (!Object.prototype.hasOwnProperty.call(record, key)) continue;
        const child = record[key];
        if (isObjectReference(child)) enqueue(child);
      }
    } else {
      for (const key of Reflect.ownKeys(value)) {
        const descriptor = Object.getOwnPropertyDescriptor(value, key);
        if (descriptor === undefined || !('value' in descriptor)) continue;
        const child: unknown = descriptor.value;
        if (isObjectReference(child)) enqueue(child);
      }
    }
    Object.freeze(value);
  }
  return root;
};

const boundedDiagnostics = (
  diagnostics: readonly DesignerDiagnostic[],
): readonly DesignerDiagnostic[] => [...diagnostics]
  .sort((left, right) => {
    const severity = (left.severity === 'error' ? 0 : 1) - (right.severity === 'error' ? 0 : 1);
    return severity === 0 ? compareDesignerDiagnostics(left, right) : severity;
  })
  .slice(0, DESIGNER_PROFILE_LIMITS.maxDiagnostics);

const frozenFailure = (
  diagnostics: readonly DesignerDiagnostic[],
): DesignerCompileFailure => freezeOwned({
  ok: false,
  diagnostics: [...boundedDiagnostics(diagnostics)],
});

const collectResolvedWorkflows = <TStep extends WorkflowStep>(
  root: EntryResolvedWorkflow<TStep>,
): readonly EntryResolvedWorkflow<TStep>[] => {
  const result: EntryResolvedWorkflow<TStep>[] = [];
  const pending: EntryResolvedWorkflow<TStep>[] = [root];
  while (pending.length > 0) {
    const workflow = pending.pop()!;
    result.push(workflow);
    for (let index = workflow.subWorkflows.length - 1; index >= 0; index -= 1) {
      pending.push(workflow.subWorkflows[index]!);
    }
  }
  return result;
};

const scopedIdentity = (workflowPath: readonly string[], localIdentity: string): string =>
  JSON.stringify([workflowPath, localIdentity]);

const identityDiagnostic = <TStep extends WorkflowStep>(
  diagnostic: IdentityDiagnostic<TStep>,
  index: number,
): DesignerDiagnostic => compilerDiagnostic(
  stableText(diagnostic.code),
  'workflow',
  stableText(diagnostic.sourcePath),
  stableText(diagnostic.code),
  index,
  boundedPath(diagnostic.workflowPath),
);

const modelDiagnostic = (
  diagnostic: GenericModelDiagnostic,
  phase: DesignerDiagnosticPhase,
  index: number,
): DesignerDiagnostic => {
  const workflowPath = boundedPath(dataValue(diagnostic, 'workflowPath').value);
  const code = stableText(dataValue(diagnostic, 'code').value) || 'DESIGNER_MODEL_DIAGNOSTIC';
  const idValue = dataValue(diagnostic, 'id').value;
  const severityValue = dataValue(diagnostic, 'severity').value;
  const routeId = dataValue(diagnostic, 'routeId').value;
  const sourceStepIdentity = dataValue(diagnostic, 'sourceStepIdentity').value;
  const sourcePathValue = dataValue(diagnostic, 'sourcePath').value;
  const targetIdentity = dataValue(diagnostic, 'targetIdentity').value;
  const readerId = dataValue(diagnostic, 'readerId').value;
  const safeMessageValue = dataValue(diagnostic, 'safeMessage').value
    ?? dataValue(diagnostic, 'message').value;
  const modelPath = dataValue(diagnostic, 'path').value;
  return {
    schemaVersion: DESIGNER_DIAGNOSTIC_SCHEMA_VERSION,
    id: stableText(typeof idValue === 'string'
      ? idValue
      : `designer:${phase}:${JSON.stringify([workflowPath, code, index])}`),
    code,
    severity: severityValue === 'warning' ? 'warning' : 'error',
    phase,
    workflowPath,
    ...(typeof sourceStepIdentity === 'string'
      ? { sourceStepIdentity: stableText(sourceStepIdentity) }
      : {}),
    ...(Array.isArray(sourcePathValue)
      ? { sourcePath: boundedPath(sourcePathValue) }
      : typeof modelPath === 'string'
        ? { sourcePath: [stableText(modelPath)] }
        : {}),
    ...(typeof routeId === 'string' ? { routeId: stableText(routeId) } : {}),
    ...(typeof targetIdentity === 'string' ? { targetIdentity: stableText(targetIdentity) } : {}),
    ...(typeof readerId === 'string' ? { readerId: stableText(readerId) } : {}),
    safeMessage: stableText(typeof safeMessageValue === 'string' ? safeMessageValue : code),
    safeDetails: {},
  };
};

const projectedModelDiagnostics = (
  groups: readonly Readonly<{
    readonly diagnostics: readonly GenericModelDiagnostic[];
    readonly phase: DesignerDiagnosticPhase;
  }>[],
): readonly DesignerDiagnostic[] => {
  const projected: DesignerDiagnostic[] = [];
  for (const group of groups) {
    for (let index = 0; index < group.diagnostics.length; index += 1) {
      projected.push(modelDiagnostic(group.diagnostics[index]!, group.phase, index));
    }
  }
  return projected;
};

const ownStepLabel = (step: WorkflowStep, fallback: string): string => {
  const name = dataValue(step, 'name').value;
  return typeof name === 'string' && name.trim().length > 0 ? name : fallback;
};

const ownStepKind = (step: WorkflowStep): string => {
  for (const field of ['type', 'displayType', 'provider'] as const) {
    const value = dataValue(step, field).value;
    if (typeof value === 'string') return value;
  }
  return 'step';
};
export const RULE_INPUT_SNAPSHOT_SCHEMA_VERSION = 1 as const;

export const RULE_INPUT_SNAPSHOT_EXTENSION_FIELDS = Object.freeze([
  'name',
  'data',
  'input',
  'inputs',
  'metadata',
  'true',
  'false',
  'cases',
  'onFailure',
  'onCancelled',
] as const);

export const RULE_INPUT_SNAPSHOT_WORKFLOW_FIELDS = Object.freeze([
  'id',
  'key',
  'name',
  'routingFamily',
  'entryStepIdentity',
] as const);

export type RuleInputSnapshotWorkflowField =
  typeof RULE_INPUT_SNAPSHOT_WORKFLOW_FIELDS[number];

export type RuleInputSnapshotExtensionField =
  typeof RULE_INPUT_SNAPSHOT_EXTENSION_FIELDS[number];

export type RuleInputSnapshotRejectedReason =
  | 'accessor'
  | 'non-enumerable'
  | 'non-json';

export type RuleInputSnapshotLimit =
  | 'serialized-bytes'
  | 'depth'
  | 'items';

export type RuleInputSnapshotValueState =
  | Readonly<{ readonly state: 'present'; readonly value: DesignerProfileJsonValue }>
  | Readonly<{ readonly state: 'absent' }>
  | Readonly<{ readonly state: 'rejected'; readonly reason: RuleInputSnapshotRejectedReason }>
  | Readonly<{ readonly state: 'over-limit'; readonly limit: RuleInputSnapshotLimit }>;

export interface RuleInputSnapshot {
  readonly schemaVersion: typeof RULE_INPUT_SNAPSHOT_SCHEMA_VERSION;
  readonly workflowPath: readonly string[];
  readonly workflowSourceIdentity: string;
  readonly workflowFields: Readonly<
    Record<RuleInputSnapshotWorkflowField, RuleInputSnapshotValueState>
  >;
  readonly sourceIdentity: string;
  readonly fields: Readonly<Record<DesignerNodeRuleMatchField, RuleInputSnapshotValueState>>;
  readonly extensions: Readonly<Record<RuleInputSnapshotExtensionField, RuleInputSnapshotValueState>>;
}

interface ClassifiedStep {
  readonly classification: DesignerNodeClassification;
  readonly trace: DesignerNodeRuleTrace;
  readonly diagnostics: readonly DesignerDiagnostic[];
}

interface ClassificationBudget {
  operations: number;
  allocations: number;
  diagnosticDetails: number;
}

interface SnapshotCaptureState {
  items: number;
  bytes: number;
  readonly active: WeakSet<object>;
  readonly budget: ClassificationBudget;
}

type ClassificationBudgetKind = 'operations' | 'allocations' | 'diagnostic-details';

class ClassificationBudgetExceeded extends Error {
  constructor(readonly limit: ClassificationBudgetKind, readonly maximum: number) {
    super('Node classification exceeded its fixed aggregate budget.');
    this.name = 'ClassificationBudgetExceeded';
  }
}

const createClassificationBudget = (): ClassificationBudget => ({
  operations: 0,
  allocations: 0,
  diagnosticDetails: 0,
});

const reserveClassificationBudget = (
  budget: ClassificationBudget,
  limit: ClassificationBudgetKind,
  amount: number,
): void => {
  const maximum = limit === 'operations'
    ? DESIGNER_PROFILE_LIMITS.maxClassificationOperations
    : limit === 'allocations'
      ? DESIGNER_PROFILE_LIMITS.maxClassificationAllocations
      : DESIGNER_PROFILE_LIMITS.maxDiagnosticDetailReferences;
  const used = limit === 'operations'
    ? budget.operations
    : limit === 'allocations'
      ? budget.allocations
      : budget.diagnosticDetails;
  if (qaClassificationBudgetObserver !== undefined) {
    qaClassificationBudgetObserver(limit, used, amount, maximum, amount <= maximum - used);
  }
  if (amount > maximum - used) throw new ClassificationBudgetExceeded(limit, maximum);
  if (limit === 'operations') budget.operations += amount;
  else if (limit === 'allocations') budget.allocations += amount;
  else budget.diagnosticDetails += amount;
};

class SnapshotReflectionFailure extends Error {
  constructor(
    readonly field: string,
    readonly sourcePath: string,
    readonly cause: unknown,
  ) {
    super('Rule input snapshot reflection failed.', { cause });
    this.name = 'SnapshotReflectionFailure';
  }
}

class SnapshotValueFailure extends Error {
  constructor(
    readonly kind: 'rejected' | 'over-limit',
    readonly detail: RuleInputSnapshotRejectedReason | RuleInputSnapshotLimit,
  ) {
    super('Rule input snapshot value could not be captured.');
    this.name = 'SnapshotValueFailure';
  }
}

const ABSENT_SNAPSHOT_VALUE: RuleInputSnapshotValueState = Object.freeze({ state: 'absent' });

const rejectedSnapshotValue = (
  reason: RuleInputSnapshotRejectedReason,
): RuleInputSnapshotValueState => Object.freeze({ state: 'rejected', reason });

const overLimitSnapshotValue = (
  limit: RuleInputSnapshotLimit,
): RuleInputSnapshotValueState => Object.freeze({ state: 'over-limit', limit });

const snapshotPropertyPath = (base: string, key: string): string =>
  `${base}[${JSON.stringify(key)}]`;

const reflectSnapshot = <T>(
  field: string,
  sourcePath: string,
  operation: () => T,
): T => {
  try {
    return operation();
  } catch (cause) {
    if (cause instanceof SnapshotValueFailure || cause instanceof ClassificationBudgetExceeded) {
      throw cause;
    }
    throw new SnapshotReflectionFailure(field, sourcePath, cause);
  }
};
const snapshotReflectionFailure = (error: SnapshotReflectionFailure): RuleInputSnapshotResult =>
  Object.freeze({
    ok: false,
    failure: Object.freeze<RuleInputSnapshotFailure>({
      code: 'DESIGNER_RULE_INPUT_REFLECTION_FAILED',
      field: error.field,
      sourcePath: error.sourcePath,
      cause: error.cause,
    }),
  });


const snapshotTextEncoder = new TextEncoder();
const chargeSnapshotBytes = (state: SnapshotCaptureState, bytes: number): void => {
  if (bytes > DESIGNER_PROFILE_LIMITS.maxRuleInputSnapshotBytes - state.bytes) {
    throw new SnapshotValueFailure('over-limit', 'serialized-bytes');
  }
  state.bytes += bytes;
};

const snapshotJsonStringBytes = (value: string, ceiling: number): number => {
  let bytes = 2;
  if (bytes > ceiling) throw new SnapshotValueFailure('over-limit', 'serialized-bytes');
  for (let index = 0; index < value.length; index += 1) {
    const unit = value.charCodeAt(index);
    if (unit === 0x22 || unit === 0x5c) {
      bytes += 2;
    } else if (unit === 0x08 || unit === 0x09 || unit === 0x0a || unit === 0x0c || unit === 0x0d) {
      bytes += 2;
    } else if (unit < 0x20) {
      bytes += 6;
    } else if (unit >= 0xd800 && unit <= 0xdbff) {
      const next = value.charCodeAt(index + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        bytes += 4;
        index += 1;
      } else {
        bytes += 6;
      }
    } else if (unit >= 0xdc00 && unit <= 0xdfff) {
      bytes += 6;
    } else if (unit <= 0x7f) {
      bytes += 1;
    } else if (unit <= 0x7ff) {
      bytes += 2;
    } else {
      bytes += 3;
    }
    if (bytes > ceiling) throw new SnapshotValueFailure('over-limit', 'serialized-bytes');
  }
  return bytes;
};

const captureSnapshotJson = (
  value: unknown,
  field: string,
  sourcePath: string,
  depth: number,
  state: SnapshotCaptureState,
): DesignerProfileJsonValue => {
  reserveClassificationBudget(state.budget, 'operations', 1);
  if (depth > DESIGNER_PROFILE_LIMITS.maxRuleInputSnapshotDepth) {
    throw new SnapshotValueFailure('over-limit', 'depth');
  }
  if (value === null) {
    chargeSnapshotBytes(state, 4);
    return value;
  }
  if (typeof value === 'boolean') {
    chargeSnapshotBytes(state, value ? 4 : 5);
    return value;
  }
  if (typeof value === 'string') {
    chargeSnapshotBytes(
      state,
      snapshotJsonStringBytes(
        value,
        DESIGNER_PROFILE_LIMITS.maxRuleInputSnapshotBytes - state.bytes,
      ),
    );
    return value;
  }
  if (typeof value === 'number') {
    if (Number.isFinite(value)) {
      chargeSnapshotBytes(state, String(value).length);
      return value;
    }
    throw new SnapshotValueFailure('rejected', 'non-json');
  }
  if (typeof value !== 'object') {
    throw new SnapshotValueFailure('rejected', 'non-json');
  }
  if (state.active.has(value)) {
    throw new SnapshotValueFailure('rejected', 'non-json');
  }

  state.active.add(value);
  try {
    const isArray = reflectSnapshot(field, sourcePath, () => Array.isArray(value));
    const prototype = reflectSnapshot(field, sourcePath, () => Object.getPrototypeOf(value));
    reserveClassificationBudget(state.budget, 'allocations', 1);
    if (isArray) {
      if (prototype !== Array.prototype) {
        throw new SnapshotValueFailure('rejected', 'non-json');
      }
      const lengthPath = snapshotPropertyPath(sourcePath, 'length');
      const lengthDescriptor = reflectSnapshot(
        field,
        lengthPath,
        () => Object.getOwnPropertyDescriptor(value, 'length'),
      );
      const length = lengthDescriptor !== undefined && 'value' in lengthDescriptor
        ? lengthDescriptor.value
        : undefined;
      if (
        typeof length !== 'number'
        || !Number.isSafeInteger(length)
        || length < 0
        || length > DESIGNER_PROFILE_LIMITS.maxRuleInputSnapshotItems - state.items
      ) {
        throw new SnapshotValueFailure('over-limit', 'items');
      }
      let enumerableIndexCount = 0;
      reflectSnapshot(field, sourcePath, () => {
        for (const key in value as unknown as Record<string, unknown>) {
          const descriptor = Object.getOwnPropertyDescriptor(value, key);
          if (descriptor === undefined || descriptor.enumerable !== true) continue;
          reserveClassificationBudget(state.budget, 'operations', 1);
          enumerableIndexCount += 1;
          if (
            enumerableIndexCount > length
            || !/^(?:0|[1-9]\d*)$/.test(key)
            || Number(key) >= length
            || String(Number(key)) !== key
          ) {
            throw new SnapshotValueFailure('rejected', 'non-json');
          }
        }
      });
      if (enumerableIndexCount !== length) {
        throw new SnapshotValueFailure('rejected', 'non-json');
      }
      state.items += length;
      chargeSnapshotBytes(state, 2 + Math.max(0, length - 1));
      const result = new Array<DesignerProfileJsonValue>(length);
      for (let index = 0; index < length; index += 1) {
        const itemPath = `${sourcePath}[${index}]`;
        result[index] = captureSnapshotProperty(value, String(index), field, itemPath, depth + 1, state);
      }
      return Object.freeze(result);
    }
    if (prototype !== Object.prototype && prototype !== null) {
      throw new SnapshotValueFailure('rejected', 'non-json');
    }
    reserveClassificationBudget(state.budget, 'allocations', 1);
    const stringKeys: string[] = [];
    const remainingItems = DESIGNER_PROFILE_LIMITS.maxRuleInputSnapshotItems - state.items;
    reflectSnapshot(field, sourcePath, () => {
      for (const key in value as Record<string, unknown>) {
        const descriptor = Object.getOwnPropertyDescriptor(value, key);
        if (descriptor === undefined || descriptor.enumerable !== true) continue;
        reserveClassificationBudget(state.budget, 'operations', 1);
        if (stringKeys.length >= remainingItems) {
          throw new SnapshotValueFailure('over-limit', 'items');
        }
        stringKeys.push(key);
      }
    });
    state.items += stringKeys.length;
    chargeSnapshotBytes(
      state,
      2 + Math.max(0, stringKeys.length - 1) + stringKeys.length,
    );
    for (const key of stringKeys) {
      chargeSnapshotBytes(
        state,
        snapshotJsonStringBytes(
          key,
          DESIGNER_PROFILE_LIMITS.maxRuleInputSnapshotBytes - state.bytes,
        ),
      );
    }
    stringKeys.sort();
    const result = Object.create(null) as Record<string, DesignerProfileJsonValue>;
    for (const key of stringKeys) {
      const childPath = snapshotPropertyPath(sourcePath, key);
      result[key] = captureSnapshotProperty(value, key, field, childPath, depth + 1, state);
    }
    return Object.freeze(result);
  } finally {
    state.active.delete(value);
  }
};

const captureSnapshotProperty = (
  source: object,
  key: string,
  field: string,
  sourcePath: string,
  depth: number,
  state: SnapshotCaptureState,
): DesignerProfileJsonValue => {
  const descriptor = reflectSnapshot(
    field,
    sourcePath,
    () => Object.getOwnPropertyDescriptor(source, key),
  );
  if (descriptor === undefined || !('value' in descriptor) || descriptor.enumerable !== true) {
    throw new SnapshotValueFailure('rejected', 'non-json');
  }
  return captureSnapshotJson(descriptor.value, field, sourcePath, depth, state);
};

const serializedSnapshotBytes = (snapshot: RuleInputSnapshot): number =>
  snapshotTextEncoder.encode(JSON.stringify(snapshot)).byteLength;

const PRESENT_SNAPSHOT_STATE_PREFIX_BYTES =
  snapshotTextEncoder.encode('{"state":"present","value":').byteLength;
const snapshotValueStateBytes = (
  state: RuleInputSnapshotValueState,
  presentValueBytes = 0,
): number => state.state === 'present'
  ? PRESENT_SNAPSHOT_STATE_PREFIX_BYTES + presentValueBytes + 1
  : snapshotTextEncoder.encode(JSON.stringify(state)).byteLength;

interface SnapshotFieldCapture {
  readonly target: Record<string, RuleInputSnapshotValueState>;
  readonly field: string;
  readonly sourcePath: string;
  readonly descriptor: PropertyDescriptor;
  workflowField?: WorkflowSnapshotFieldCapture;
}

interface WorkflowSnapshotFieldCapture {
  readonly field: RuleInputSnapshotWorkflowField;
  readonly sourcePath: string;
  readonly descriptor: PropertyDescriptor;
  primitiveState?: RuleInputSnapshotValueState;
  primitiveBytes?: number;
}

interface WorkflowSnapshotCaptures {
  fields?: readonly WorkflowSnapshotFieldCapture[];
}

export interface RuleInputSnapshotFailure {
  readonly code: 'DESIGNER_RULE_INPUT_REFLECTION_FAILED';
  readonly field: string;
  readonly sourcePath: string;
  readonly cause: unknown;
}

export type RuleInputSnapshotResult =
  | Readonly<{ readonly ok: true; readonly snapshot: RuleInputSnapshot }>
  | Readonly<{ readonly ok: false; readonly failure: RuleInputSnapshotFailure }>;

export interface RuleInputSnapshotWorkflowScope {
  readonly source: WorkflowDefinition;
  readonly sourceIdentity: string;
  readonly path: readonly string[];
}

const createRuleInputSnapshotWithBudget = (
  step: WorkflowStep,
  sourceIdentity: string,
  workflowScope: RuleInputSnapshotWorkflowScope,
  budget: ClassificationBudget,
  workflowCaptures?: WorkflowSnapshotCaptures,
): RuleInputSnapshotResult => {
  for (const identity of [sourceIdentity, workflowScope.sourceIdentity]) {
    try {
      snapshotJsonStringBytes(
        identity,
        DESIGNER_PROFILE_LIMITS.maxRuleInputSnapshotBytes,
      );
    } catch (error) {
      if (!(error instanceof SnapshotValueFailure)) throw error;
      throw new RangeError('Rule input snapshot identity exceeds the serialized-byte limit.');
    }
  }
  if (workflowScope.path.length > DESIGNER_PROFILE_LIMITS.maxRuleInputSnapshotItems) {
    throw new RangeError('Rule input snapshot workflow path exceeds the item limit.');
  }
  // Absent fields share an immutable marker; only snapshot containers allocate per step.
  reserveClassificationBudget(budget, 'allocations', 6);
  const workflowPath = Object.freeze([...workflowScope.path]);
  for (const segment of workflowPath) {
    try {
      snapshotJsonStringBytes(
        segment,
        DESIGNER_PROFILE_LIMITS.maxRuleInputSnapshotBytes,
      );
    } catch (error) {
      if (!(error instanceof SnapshotValueFailure)) throw error;
      throw new RangeError('Rule input snapshot workflow path exceeds the serialized-byte limit.');
    }
  }
  const workflowFields = Object.create(null) as Record<
    RuleInputSnapshotWorkflowField,
    RuleInputSnapshotValueState
  >;
  const fields = Object.create(null) as Record<
    DesignerNodeRuleMatchField,
    RuleInputSnapshotValueState
  >;
  const extensions = Object.create(null) as Record<
    RuleInputSnapshotExtensionField,
    RuleInputSnapshotValueState
  >;
  for (const field of RULE_INPUT_SNAPSHOT_WORKFLOW_FIELDS) {
    workflowFields[field] = ABSENT_SNAPSHOT_VALUE;
  }
  for (const field of DESIGNER_NODE_RULE_MATCH_FIELDS) fields[field] = ABSENT_SNAPSHOT_VALUE;
  for (const field of RULE_INPUT_SNAPSHOT_EXTENSION_FIELDS) {
    extensions[field] = ABSENT_SNAPSHOT_VALUE;
  }
  const mutableSnapshot = {
    schemaVersion: RULE_INPUT_SNAPSHOT_SCHEMA_VERSION,
    workflowPath,
    workflowSourceIdentity: workflowScope.sourceIdentity,
    workflowFields,
    sourceIdentity,
    fields,
    extensions,
  } as RuleInputSnapshot;
  const serializedLimitState = overLimitSnapshotValue('serialized-bytes');
  const serializedLimitStateBytes = snapshotValueStateBytes(serializedLimitState);
  const captures: SnapshotFieldCapture[] = [];

  try {
    for (const [source, basePath, namespace, names] of [
      [workflowScope.source, '$["workflow"]', workflowFields, RULE_INPUT_SNAPSHOT_WORKFLOW_FIELDS],
      [step, '$["step"]', fields, DESIGNER_NODE_RULE_MATCH_FIELDS],
      [step, '$["step"]', extensions, RULE_INPUT_SNAPSHOT_EXTENSION_FIELDS],
    ] as const) {
      const target = namespace as Record<string, RuleInputSnapshotValueState>;
      if (namespace === workflowFields && workflowCaptures?.fields !== undefined) {
        reserveClassificationBudget(budget, 'operations', workflowCaptures.fields.length);
        for (const capture of workflowCaptures.fields) {
          target[capture.field] = serializedLimitState;
          captures.push({ target, field: capture.field, sourcePath: capture.sourcePath, descriptor: capture.descriptor, workflowField: capture });
        }
        continue;
      }
      const ownedWorkflowCaptures = namespace === workflowFields && workflowCaptures !== undefined
        ? [] as WorkflowSnapshotFieldCapture[]
        : undefined;
      for (const field of names) {
        reserveClassificationBudget(budget, 'operations', 1);
        const sourcePath = snapshotPropertyPath(basePath, field);
        const descriptor = reflectSnapshot(
          field,
          sourcePath,
          () => Object.getOwnPropertyDescriptor(source, field),
        );
        if (descriptor === undefined) continue;
        target[field] = serializedLimitState;
        const capture: SnapshotFieldCapture = { target, field, sourcePath, descriptor };
        if (ownedWorkflowCaptures !== undefined) {
          capture.workflowField = { field: field as RuleInputSnapshotWorkflowField, sourcePath, descriptor };
          ownedWorkflowCaptures.push(capture.workflowField);
        }
        captures.push(capture);
      }
      if (ownedWorkflowCaptures !== undefined) workflowCaptures!.fields = ownedWorkflowCaptures;
    }
  } catch (error) {
    if (error instanceof SnapshotReflectionFailure) return snapshotReflectionFailure(error);
    throw error;
  }

  let currentBytes = serializedSnapshotBytes(mutableSnapshot);
  if (currentBytes > DESIGNER_PROFILE_LIMITS.maxRuleInputSnapshotBytes) {
    throw new RangeError('Rule input snapshot identity and state markers exceed the serialized-byte limit.');
  }
  const captureState: SnapshotCaptureState = {
    items: workflowPath.length,
    bytes: 0,
    active: new WeakSet<object>(),
    budget,
  };

  try {
    for (const capture of captures) {
      const previousItems = captureState.items;
      let candidate: RuleInputSnapshotValueState;
      let candidateBytes: number;
      const cached = capture.workflowField;
      if (cached?.primitiveState === undefined) reserveClassificationBudget(budget, 'allocations', 1);
      if (cached?.primitiveState !== undefined) {
        candidate = cached.primitiveState;
        candidateBytes = cached.primitiveBytes!;
      } else if (!('value' in capture.descriptor)) {
        candidate = rejectedSnapshotValue('accessor');
        candidateBytes = snapshotValueStateBytes(candidate);
      } else if (capture.descriptor.enumerable !== true) {
        candidate = rejectedSnapshotValue('non-enumerable');
        candidateBytes = snapshotValueStateBytes(candidate);
      } else {
        captureState.bytes = 0;
        try {
          candidate = Object.freeze({
            state: 'present' as const,
            value: captureSnapshotJson(
              capture.descriptor.value,
              capture.field,
              capture.sourcePath,
              1,
              captureState,
            ),
          });
          candidateBytes = snapshotValueStateBytes(candidate, captureState.bytes);
        } catch (error) {
          captureState.items = previousItems;
          captureState.bytes = 0;
          if (error instanceof SnapshotReflectionFailure
            || error instanceof ClassificationBudgetExceeded) {
            throw error;
          }
          if (!(error instanceof SnapshotValueFailure)) throw error;
          candidate = error.kind === 'rejected'
            ? rejectedSnapshotValue(error.detail as RuleInputSnapshotRejectedReason)
            : overLimitSnapshotValue(error.detail as RuleInputSnapshotLimit);
          candidateBytes = snapshotValueStateBytes(candidate);
        }
      }
      // A primitive/header refusal has no item/depth dependence. Its admission and immutable
      // state are reusable; the complete snapshot's serialized-byte decision remains per step.
      if (cached !== undefined && (!('value' in capture.descriptor)
        || capture.descriptor.enumerable !== true || capture.descriptor.value === null
        || typeof capture.descriptor.value !== 'object')) {
        cached.primitiveState = candidate;
        cached.primitiveBytes = candidateBytes;
      }
      const nextBytes = currentBytes - serializedLimitStateBytes + candidateBytes;
      if (nextBytes <= DESIGNER_PROFILE_LIMITS.maxRuleInputSnapshotBytes) {
        capture.target[capture.field] = candidate;
        currentBytes = nextBytes;
      } else {
        captureState.items = previousItems;
      }
    }
  } catch (error) {
    if (error instanceof SnapshotReflectionFailure) return snapshotReflectionFailure(error);
    throw error;
  }

  reserveClassificationBudget(budget, 'allocations', 1);
  return Object.freeze({
    ok: true,
    snapshot: Object.freeze({
      ...mutableSnapshot,
      workflowFields: Object.freeze(workflowFields),
      fields: Object.freeze(fields),
      extensions: Object.freeze(extensions),
    }),
  });
};

export const createRuleInputSnapshot = (
  step: WorkflowStep,
  sourceIdentity: string,
  workflowScope: RuleInputSnapshotWorkflowScope,
): RuleInputSnapshotResult => createRuleInputSnapshotWithBudget(
  step,
  sourceIdentity,
  workflowScope,
  createClassificationBudget(),
);

type CompiledSimpleNodeRule = Extract<CompiledDesignerNodeRuleDeclaration, { readonly kind: 'simple' }>;
type CompiledJsonataNodeRule = Extract<
  CompiledDesignerNodeRuleDeclaration,
  { readonly kind: 'jsonata' }
>;

const matchesSimpleRule = (
  rule: CompiledSimpleNodeRule,
  snapshot: RuleInputSnapshot,
  budget: ClassificationBudget,
): boolean => {
  for (const field of DESIGNER_NODE_RULE_MATCH_FIELDS) {
    if (!Object.prototype.hasOwnProperty.call(rule.exactMatcher, field)) continue;
    reserveClassificationBudget(budget, 'operations', 1);
    const candidate = snapshot.fields[field];
    if (candidate.state !== 'present' || !Object.is(candidate.value, rule.exactMatcher[field])) {
      return false;
    }
  }
  return true;
};

interface PreparedNodeRule {
  readonly rule: CompiledDesignerNodeRuleDeclaration;
  readonly specificity: number;
  readonly provenance: DesignerNodeRuleProvenance;
}

interface PreparedNodeRules {
  readonly ordered: readonly PreparedNodeRule[];
  readonly provenanceVectors: Map<string, readonly DesignerNodeRuleProvenance[]>;
}

const comparePreparedNodeRules = (
  left: PreparedNodeRule,
  right: PreparedNodeRule,
): number => {
  const priority = right.rule.priority - left.rule.priority;
  if (priority !== 0) return priority;
  const specificity = right.specificity - left.specificity;
  if (specificity !== 0) return specificity;
  const declaration = left.rule.declarationIndex - right.rule.declarationIndex;
  if (declaration !== 0) return declaration;
  return left.rule.id < right.rule.id ? -1 : left.rule.id > right.rule.id ? 1 : 0;
};

const prepareNodeRules = (
  rules: CompiledDesignerNodeRuleDeclarations,
  budget: ClassificationBudget,
): PreparedNodeRules => {
  reserveClassificationBudget(budget, 'allocations', 2);
  const ordered: PreparedNodeRule[] = [];
  for (const rule of rules) {
    reserveClassificationBudget(budget, 'operations', 1);
    if (!rule.enabled) continue;
    let specificity = 0;
    if (rule.kind === 'simple') {
      for (const field of DESIGNER_NODE_RULE_MATCH_FIELDS) {
        if (Object.prototype.hasOwnProperty.call(rule.exactMatcher, field)) specificity += 1;
      }
    }
    reserveClassificationBudget(budget, 'allocations', 2);
    const provenance: DesignerNodeRuleProvenance = Object.freeze({
      ruleId: rule.id,
      matcherKind: rule.kind,
      priority: rule.priority,
      specificity,
      declarationIndex: rule.declarationIndex,
      outcome: 'matched',
    });
    ordered.push(Object.freeze({ rule, specificity, provenance }));
  }
  ordered.sort(comparePreparedNodeRules);
  return Object.freeze({
    ordered: Object.freeze(ordered),
    provenanceVectors: new Map<string, readonly DesignerNodeRuleProvenance[]>(),
  });
};

const DEFAULT_NODE_CLASSIFICATION: DesignerNodeClassification = Object.freeze({
  shapeId: 'default',
});
const UNKNOWN_NODE_CLASSIFICATION: DesignerNodeClassification = Object.freeze({
  shapeId: 'unknown',
});
const cloneClassification = (
  classification: DesignerNodeClassification,
  budget: ClassificationBudget,
): DesignerNodeClassification => {
  reserveClassificationBudget(budget, 'allocations', 1);
  return Object.freeze({
    shapeId: classification.shapeId,
    ...(classification.contentKey === undefined ? {} : { contentKey: classification.contentKey }),
    ...(classification.styleKey === undefined ? {} : { styleKey: classification.styleKey }),
    ...(classification.connectivityKey === undefined
      ? {}
      : { connectivityKey: classification.connectivityKey }),
    ...(classification.semanticRole === undefined ? {} : { semanticRole: classification.semanticRole }),
  });
};

const updateCoordinateDigest = (value: string, initialHash: number): number => {
  let hash = initialHash;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16_777_619);
  }
  return hash;
};

const formatCoordinateDigest = (hash: number): string => (
  (hash >>> 0).toString(16).padStart(8, '0')
);

interface WorkflowDiagnosticScope {
  readonly workflowPath: readonly string[];
  readonly snapshotScope: RuleInputSnapshotWorkflowScope;
  readonly primaryHash: number;
  readonly secondaryHash: number;
}

const createWorkflowDiagnosticScope = <TStep extends WorkflowStep>(
  workflow: EntryResolvedWorkflow<TStep>,
): WorkflowDiagnosticScope => {
  const frozenWorkflowPath = Object.freeze([...workflow.path]);
  const encodedWorkflowPath = JSON.stringify(frozenWorkflowPath);
  return Object.freeze({
    workflowPath: frozenWorkflowPath,
    snapshotScope: Object.freeze({
      source: workflow.source,
      sourceIdentity: workflow.identity,
      path: frozenWorkflowPath,
    }),
    primaryHash: updateCoordinateDigest(encodedWorkflowPath, 0x811c9dc5),
    secondaryHash: updateCoordinateDigest(encodedWorkflowPath, 0x9e3779b9),
  });
};

const diagnosticId = (
  scope: WorkflowDiagnosticScope,
  phase: DesignerDiagnosticPhase,
  code: string,
  coordinates: readonly DesignerProfileJsonValue[],
): string => {
  const encodedCoordinates = `\0${JSON.stringify(coordinates)}`;
  const primary = updateCoordinateDigest(encodedCoordinates, scope.primaryHash);
  const secondary = updateCoordinateDigest(encodedCoordinates, scope.secondaryHash);
  return `designer:${phase}:${code}:${formatCoordinateDigest(primary)}${formatCoordinateDigest(secondary)}`;
};

const nodeRuleDiagnostic = (
  code: 'DESIGNER_NODE_RULE_FIELD_UNSUPPORTED' | 'DESIGNER_NODE_RULE_MATCHER_INVALID',
  scope: WorkflowDiagnosticScope,
  sourceStepIdentity: string,
  sourcePath: string,
  safeMessage: string,
  safeDetails: Readonly<Record<string, DesignerProfileJsonPrimitive>>,
): DesignerDiagnostic => ({
  schemaVersion: DESIGNER_DIAGNOSTIC_SCHEMA_VERSION,
  id: diagnosticId(scope, 'profile', code, [
    sourceStepIdentity,
    safeDetails.ruleId ?? null,
    safeDetails.declarationIndex ?? null,
    sourcePath,
  ]),
  code,
  severity: 'warning',
  phase: 'profile',
  workflowPath: scope.workflowPath,
  sourceStepIdentity,
  sourcePath: Object.freeze([sourcePath]),
  safeMessage: stableText(safeMessage),
  safeDetails,
});

const reflectionDiagnostic = (
  scope: WorkflowDiagnosticScope,
  sourceStepIdentity: string,
  failure: RuleInputSnapshotFailure,
): DesignerDiagnostic => ({
  schemaVersion: DESIGNER_DIAGNOSTIC_SCHEMA_VERSION,
  id: diagnosticId(scope, 'workflow', 'DESIGNER_RULE_INPUT_REFLECTION_FAILED', [
    sourceStepIdentity,
    failure.field,
    failure.sourcePath,
  ]),
  code: 'DESIGNER_RULE_INPUT_REFLECTION_FAILED',
  severity: 'warning',
  phase: 'workflow',
  workflowPath: scope.workflowPath,
  sourceStepIdentity,
  sourcePath: Object.freeze([failure.sourcePath]),
  safeMessage: 'Rule input snapshot reflection failed; classification used the unknown fallback.',
  safeDetails: Object.freeze({
    field: failure.field,
    fallbackShapeId: 'unknown',
  }),
});
const jsonataDiagnostic = (
  scope: WorkflowDiagnosticScope,
  sourceStepIdentity: string,
  failure: JsonataEvaluationFailure,
): DesignerDiagnostic => {
  const sourcePath = `$["nodeRules"][${failure.declarationIndex}]["classifier"]["expression"]`;
  return Object.freeze({
    schemaVersion: DESIGNER_DIAGNOSTIC_SCHEMA_VERSION,
    id: diagnosticId(scope, 'profile', failure.diagnostic.code, [
      sourceStepIdentity,
      failure.ruleId,
      failure.declarationIndex,
    ]),
    code: failure.diagnostic.code,
    severity: 'warning',
    phase: 'profile',
    workflowPath: scope.workflowPath,
    sourceStepIdentity,
    sourcePath: Object.freeze([sourcePath]),
    safeMessage: 'JSONata classification failed; classification used the unknown fallback.',
    safeDetails: Object.freeze({
      ...failure.diagnostic.safeDetails,
      ...(failure.diagnostic.code === 'DESIGNER_JSONATA_OUTPUT_LIMIT_EXCEEDED'
        ? { maximumBytes: 256 * 1024 }
        : {}),
    }),
  });
};

interface MatchedNodeRule {
  readonly prepared: PreparedNodeRule;
  readonly classification: DesignerNodeClassification;
}
const EMPTY_NODE_RULE_MATCHES = Object.freeze([] as DesignerNodeRuleProvenance[]);
const EMPTY_MATCHED_NODE_RULES = Object.freeze([] as MatchedNodeRule[]);
const DEFAULT_NO_MATCH_FALLBACK = Object.freeze({
  shapeId: 'default' as const,
  reason: 'no-match' as const,
});
const UNKNOWN_INVALID_RULE_FALLBACK = Object.freeze({
  shapeId: 'unknown' as const,
  reason: 'invalid-rule' as const,
});
const UNKNOWN_EVALUATION_FAILED_FALLBACK = Object.freeze({
  shapeId: 'unknown' as const,
  reason: 'evaluation-failed' as const,
});

const createNodeRuleTrace = (
  rules: PreparedNodeRules,
  matchedRules: readonly MatchedNodeRule[],
  fallback: Readonly<{
    readonly shapeId: 'default' | 'unknown';
    readonly reason: DesignerNodeRuleFallbackReason;
  }> | null,
  budget: ClassificationBudget,
): DesignerNodeRuleTrace => {
  reserveClassificationBudget(budget, 'allocations', 1);
  let matches: readonly DesignerNodeRuleProvenance[] = EMPTY_NODE_RULE_MATCHES;
  if (matchedRules.length > 0) {
    const vectorKey = JSON.stringify(matchedRules.map(match => match.prepared.rule.declarationIndex));
    matches = rules.provenanceVectors.get(vectorKey) ?? EMPTY_NODE_RULE_MATCHES;
    if (matches === EMPTY_NODE_RULE_MATCHES) {
      reserveClassificationBudget(budget, 'allocations', 1);
      matches = Object.freeze(matchedRules.map(match => match.prepared.provenance));
      rules.provenanceVectors.set(vectorKey, matches);
    }
  }
  return Object.freeze({
    precedence: DESIGNER_NODE_RULE_PRECEDENCE,
    matches,
    winner: fallback === null ? matches[0] ?? null : null,
    fallback,
  });
};


const dynamicOutcomeKey = (
  evaluationId: string,
  ruleId: string,
  declarationIndex: number,
): string => JSON.stringify([evaluationId, ruleId, declarationIndex]);

const classifyStep = (
  rules: PreparedNodeRules,
  snapshotResult: RuleInputSnapshotResult | undefined,
  evaluationId: string,
  scope: WorkflowDiagnosticScope,
  sourceStepIdentity: string,
  shapes: DesignerShapeDeclarations,
  remainingDiagnostics: number,
  budget: ClassificationBudget,
  dynamicOutcomes: ReadonlyMap<string, JsonataEvaluationSuccess | JsonataEvaluationFailure>,
): ClassifiedStep => {
  if (rules.ordered.length === 0) {
    return {
      classification: cloneClassification(DEFAULT_NODE_CLASSIFICATION, budget),
      trace: createNodeRuleTrace(
        rules,
        EMPTY_MATCHED_NODE_RULES,
        DEFAULT_NO_MATCH_FALLBACK,
        budget,
      ),
      diagnostics: Object.freeze([]),
    };
  }
  if (snapshotResult === undefined) {
    throw new TypeError('A prepared rule input snapshot is required when node rules are enabled.');
  }
  if (!snapshotResult.ok) {
    reserveClassificationBudget(budget, 'allocations', remainingDiagnostics > 0 ? 5 : 1);
    if (remainingDiagnostics > 0) {
      reserveClassificationBudget(budget, 'diagnostic-details', 1);
    }
    return {
      classification: cloneClassification(UNKNOWN_NODE_CLASSIFICATION, budget),
      trace: createNodeRuleTrace(
        rules,
        EMPTY_MATCHED_NODE_RULES,
        UNKNOWN_EVALUATION_FAILED_FALLBACK,
        budget,
      ),
      diagnostics: remainingDiagnostics > 0
        ? Object.freeze([reflectionDiagnostic(
            scope,
            sourceStepIdentity,
            snapshotResult.failure,
          )])
        : Object.freeze([]),
    };
  }


  let invalidApplicable = false;
  let invalidFallbackReason: DesignerNodeRuleFallbackReason = 'evaluation-failed';
  const invalidDiagnostics: DesignerDiagnostic[] = [];
  const matchedRules: MatchedNodeRule[] = [];
  for (const prepared of rules.ordered) {
    reserveClassificationBudget(budget, 'operations', 1);
    if (prepared.rule.kind === 'jsonata') {
      const outcome = dynamicOutcomes.get(dynamicOutcomeKey(
        evaluationId,
        prepared.rule.id,
        prepared.rule.declarationIndex,
      ));
      if (outcome === undefined || outcome.status === 'failed') {
        invalidApplicable = true;
        if (
          outcome?.diagnostic.code === 'DESIGNER_JSONATA_SYNTAX_INVALID'
          || outcome?.diagnostic.code === 'DESIGNER_JSONATA_FUNCTION_UNSUPPORTED'
        ) {
          invalidFallbackReason = 'invalid-rule';
        }
        if (invalidDiagnostics.length < remainingDiagnostics) {
          const failure: JsonataEvaluationFailure = outcome ?? {
            evaluationId,
            ruleId: prepared.rule.id,
            declarationIndex: prepared.rule.declarationIndex,
            status: 'failed',
            outcome: 'unknown',
            fallback: { shapeId: 'unknown' },
            diagnostic: {
              code: 'DESIGNER_JSONATA_OUTPUT_INVALID',
              severity: 'warning',
              safeDetails: {
                ruleId: prepared.rule.id,
                declarationIndex: prepared.rule.declarationIndex,
                reason: 'output-invalid',
                fallbackShapeId: 'unknown',
              },
            },
          };
          reserveClassificationBudget(budget, 'diagnostic-details', 1);
          reserveClassificationBudget(budget, 'allocations', 4);
          invalidDiagnostics.push(jsonataDiagnostic(scope, sourceStepIdentity, failure));
        }
        continue;
      }
      if (outcome.status === 'not-matched') continue;
      if (!Object.prototype.hasOwnProperty.call(shapes, outcome.classification!.shapeId)) {
        invalidApplicable = true;
        if (invalidDiagnostics.length < remainingDiagnostics) {
          reserveClassificationBudget(budget, 'diagnostic-details', 1);
          reserveClassificationBudget(budget, 'allocations', 4);
          const failure: JsonataEvaluationFailure = {
            evaluationId,
            ruleId: outcome.ruleId,
            declarationIndex: outcome.declarationIndex,
            status: 'failed',
            outcome: 'unknown',
            fallback: { shapeId: 'unknown' },
            diagnostic: {
              code: 'DESIGNER_JSONATA_OUTPUT_INVALID',
              severity: 'warning',
              safeDetails: {
                ruleId: outcome.ruleId,
                declarationIndex: outcome.declarationIndex,
                reason: 'output-invalid',
                fallbackShapeId: 'unknown',
              },
            },
          };
          invalidDiagnostics.push(jsonataDiagnostic(scope, sourceStepIdentity, failure));
        }
        continue;
      }
      matchedRules.push({ prepared, classification: outcome.classification! });
      continue;
    }
    const qaMatch = qaPipelineObserver === undefined ? -1 : performance.now();
    const simpleMatch = matchesSimpleRule(prepared.rule, snapshotResult.snapshot, budget);
    if (qaMatch >= 0) endQaPipelinePhase('match', qaMatch);
    if (!simpleMatch) continue;
    if (prepared.rule.invalidMatchers.length > 0) {
      invalidFallbackReason = 'invalid-rule';
      invalidApplicable = true;
      for (const invalid of prepared.rule.invalidMatchers) {
        if (invalidDiagnostics.length >= remainingDiagnostics) break;
        reserveClassificationBudget(budget, 'diagnostic-details', 1);
        reserveClassificationBudget(budget, 'allocations', 4);
        if (invalid.kind === 'field-unsupported') {
          invalidDiagnostics.push(nodeRuleDiagnostic(
            'DESIGNER_NODE_RULE_FIELD_UNSUPPORTED',
            scope,
            sourceStepIdentity,
            invalid.sourcePath,
            `Simple node rule "${prepared.rule.id}" references unsupported declared field "${invalid.field}".`,
            Object.freeze({
              ruleId: prepared.rule.id,
              declarationIndex: prepared.rule.declarationIndex,
              field: invalid.field,
              fallbackShapeId: 'unknown',
            }),
          ));
        } else {
          invalidDiagnostics.push(nodeRuleDiagnostic(
            'DESIGNER_NODE_RULE_MATCHER_INVALID',
            scope,
            sourceStepIdentity,
            invalid.sourcePath,
            `Simple node rule "${prepared.rule.id}" requires an exact declared value for field "${invalid.field}".`,
            Object.freeze({
              ruleId: prepared.rule.id,
              declarationIndex: prepared.rule.declarationIndex,
              field: invalid.field,
              actualValueKind: invalid.actualValueKind,
              fallbackShapeId: 'unknown',
            }),
          ));
        }
      }
      continue;
    }
    matchedRules.push({ prepared, classification: prepared.rule.result });
  }
  if (invalidApplicable) {
    return {
      classification: cloneClassification(UNKNOWN_NODE_CLASSIFICATION, budget),
      trace: createNodeRuleTrace(
        rules,
        matchedRules,
        invalidFallbackReason === 'invalid-rule'
          ? UNKNOWN_INVALID_RULE_FALLBACK
          : UNKNOWN_EVALUATION_FAILED_FALLBACK,
        budget,
      ),
      diagnostics: Object.freeze(invalidDiagnostics),
    };
  }
  const winner = matchedRules[0];
  if (winner === undefined) {
    return {
      classification: cloneClassification(DEFAULT_NODE_CLASSIFICATION, budget),
      trace: createNodeRuleTrace(
        rules,
        matchedRules,
        DEFAULT_NO_MATCH_FALLBACK,
        budget,
      ),
      diagnostics: Object.freeze([]),
    };
  }
  if (matchedRules.length === 1 || remainingDiagnostics === 0) {
    return {
      classification: cloneClassification(winner.classification, budget),
      trace: createNodeRuleTrace(rules, matchedRules, null, budget),
      diagnostics: Object.freeze([]),
    };
  }

  reserveClassificationBudget(budget, 'diagnostic-details', matchedRules.length);
  reserveClassificationBudget(budget, 'allocations', 3);
  const vectorKey = JSON.stringify(matchedRules.map(match => match.prepared.rule.declarationIndex));
  let frozenMatches = rules.provenanceVectors.get(vectorKey);
  if (frozenMatches === undefined) {
    reserveClassificationBudget(budget, 'allocations', 1);
    frozenMatches = Object.freeze(matchedRules.map(match => match.prepared.provenance));
    rules.provenanceVectors.set(vectorKey, frozenMatches);
  }
  const multiMatch: DesignerDiagnostic = {
    schemaVersion: DESIGNER_DIAGNOSTIC_SCHEMA_VERSION,
    id: diagnosticId(scope, 'workflow', 'DESIGNER_NODE_RULE_MULTI_MATCH', [
      sourceStepIdentity,
    ]),
    code: 'DESIGNER_NODE_RULE_MULTI_MATCH',
    severity: 'warning',
    phase: 'workflow',
    workflowPath: scope.workflowPath,
    sourceStepIdentity,
    sourcePath: Object.freeze(['$["nodeRules"]']),
    safeMessage: 'Several enabled node rules matched; deterministic precedence selected one winner.',
    safeDetails: Object.freeze({
      precedence: DESIGNER_NODE_RULE_PRECEDENCE,
      matches: frozenMatches,
      winner: frozenMatches[0]!,
    }),
  };
  return {
    classification: cloneClassification(winner.classification, budget),
    trace: createNodeRuleTrace(rules, matchedRules, null, budget),
    diagnostics: Object.freeze([multiMatch]),
  };
};


const CONNECTION_OWNED_STYLE_FIELDS: Readonly<Record<string, true>> = Object.freeze({
  color: true,
  fill: true,
  stroke: true,
  strokeDasharray: true,
  strokeForm: true,
  dashed: true,
  path: true,
  pathForm: true,
  edge: true,
  marker: true,
  markerStart: true,
  markerEnd: true,
  markerFill: true,
  markerColor: true,
  markerForm: true,
  markerPlacement: true,
  sourceHandle: true,
  targetHandle: true,
  sourceHandleForm: true,
  targetHandleForm: true,
});

const unrelatedEdgeStyle = (
  style: Readonly<Record<string, unknown>> | undefined,
  opaqueOwned: WeakSet<object>,
): Readonly<Record<string, unknown>> | undefined => {
  if (style === undefined) return undefined;
  const result = Object.fromEntries(
    Object.entries(style).filter(([field]) => (
      !Object.prototype.hasOwnProperty.call(CONNECTION_OWNED_STYLE_FIELDS, field)
    )),
  );
  if (Object.keys(result).length === 0) return undefined;
  // Values come exclusively from internally normalized, deeply frozen design JSON.
  // Freezing this detached projection completes its producer-owned graph.
  Object.freeze(result);
  opaqueOwned.add(result);
  return result;
};

interface SceneRouteRecord<TStep extends WorkflowStep = WorkflowStep> {
  readonly key: string;
  readonly scopeKey: string;
  readonly sourceNodeKey: string;
  readonly targetNodeKey?: string;
  sourceRoute?: WorkflowRoutingResult<TStep>['routes'][number];
  projectedRoute?: RoutedEdge;
  authoredDesign?: WorkflowDesign['edges'][string];
  frame?: Readonly<{ readonly x: number; readonly y: number }>;
  connection?: ResolvedRouteConnection;
  label?: WorkflowRendererRoute<TStep>['label'];
  crossings?: Array<WorkflowRendererRoute<TStep>['crossings'][number]>;
  sourcePortId?: string;
  targetPortId?: string;
  missingRoute?: WorkflowRoutingResult<TStep>['routes'][number];
  missingSourcePoint?: Readonly<{ readonly x: number; readonly y: number }>;
  missingTerminus?: Readonly<{ readonly x: number; readonly y: number }>;
  missingDiagnostic?: DesignerDiagnostic;
}

const projectDesignRoutes = <TStep extends WorkflowStep>(
  records: readonly SceneRouteRecord<TStep>[],
  opaqueOwned: WeakSet<object>,
  freshOwned: FreshOwnedContainers,
): void => {
  for (const record of records) {
    const route = record.projectedRoute!;
    // The owned routing producer deeply freezes its numeric point vectors and endpoints.
    opaqueOwned.add(route.points);
    opaqueOwned.add(route.sourcePort.point);
    opaqueOwned.add(route.targetPort.point);
    // Scoped routing publishes detached endpoints with frozen scalar path vectors.
    opaqueOwned.add(route.source);
    opaqueOwned.add(route.target);
    opaqueOwned.add(route.workflowPath);
    const edge = record.authoredDesign;
    const authoredPoints = edge?.waypoints === undefined
      ? route.points
      : [route.sourcePort.point, ...edge.waypoints, route.targetPort.point];
    const points = edge?.waypoints === undefined && route.points.every((point, index) => {
      if (index === 0) return true;
      const previous = route.points[index - 1]!;
      return (previous.x === point.x || previous.y === point.y)
        && (previous.x !== point.x || previous.y !== point.y);
    }) ? route.points : authoredPoints.reduce<Array<{ x: number; y: number }>>((result, point) => {
      const previous = result.at(-1);
      if (previous === undefined) {
        result.push(freshRecord(createOwnedRendererPoint(point.x, point.y), freshOwned));
        return result;
      }
      if (previous.x !== point.x && previous.y !== point.y) {
        result.push(freshRecord(createOwnedRendererPoint(point.x, previous.y), freshOwned));
      }
      const current = result.at(-1);
      if (current?.x !== point.x || current.y !== point.y) {
        result.push(freshRecord(createOwnedRendererPoint(point.x, point.y), freshOwned));
      }
      return result;
    }, freshArray([], freshOwned));
    // A scope's content origin translates restored routes into workflow-local geometry.
    const origin = record.frame ?? {
      x: route.points[0]!.x - route.localPoints[0]!.x,
      y: route.points[0]!.y - route.localPoints[0]!.y,
    };
    if (points === route.points
      && route.localPoints.length === points.length
      && route.sourcePort.localPoint === route.localPoints[0]
      && route.targetPort.localPoint === route.localPoints.at(-1)
      && points.every((point, index) =>
        Object.is(route.localPoints[index]!.x, point.x - origin.x)
        && Object.is(route.localPoints[index]!.y, point.y - origin.y))) {
      // Reuse only deeply frozen routing-owned geometry whose exact local frame is unchanged.
      // Object.is preserves signed-zero differences that numeric equality would miss.
      opaqueOwned.add(route.localPoints);
      opaqueOwned.add(route.sourcePort);
      opaqueOwned.add(route.targetPort);
      continue;
    }
    const localPoints = freshArray(points.map(point => freshRecord(
      createOwnedRendererPoint(point.x - origin.x, point.y - origin.y), freshOwned,
    )), freshOwned);
    // The spread source is the Model's fixed, deeply frozen RoutedEdge literal, never
    // an input record; both port spreads likewise originate in its fixed port producer.
    record.projectedRoute = freshRecord({
      ...route,
      sourcePort: freshRecord({ ...route.sourcePort, localPoint: localPoints[0]! }, freshOwned),
      targetPort: freshRecord({ ...route.targetPort, localPoint: localPoints.at(-1)! }, freshOwned),
      points,
      localPoints,
    }, freshOwned);
  }
};

type SceneBounds = Readonly<{ readonly x: number; readonly y: number; readonly width: number; readonly height: number }>;

const authoredPortPoint = (
  bounds: SceneBounds,
  side: 'top' | 'right' | 'bottom' | 'left',
  offset: number,
  freshOwned: FreshOwnedContainers,
): Readonly<{ readonly x: number; readonly y: number }> => {
  if (side === 'top') return freshRecord(createOwnedRendererPoint(bounds.x + bounds.width * offset, bounds.y), freshOwned);
  if (side === 'right') return freshRecord(createOwnedRendererPoint(bounds.x + bounds.width, bounds.y + bounds.height * offset), freshOwned);
  if (side === 'bottom') return freshRecord(createOwnedRendererPoint(bounds.x + bounds.width * offset, bounds.y + bounds.height), freshOwned);
  return freshRecord(createOwnedRendererPoint(bounds.x, bounds.y + bounds.height * offset), freshOwned);
};

interface ResolvedRouteConnection {
  readonly appearance: ResolvedConnectionAppearance;
  readonly trace: DesignerConnectionTrace;
  readonly diagnostic?: DesignerDiagnostic;
}

const defaultConnectionAppearance = (
  theme: ResolvedDesignerTheme,
): ResolvedConnectionAppearance => Object.freeze({
  color: theme.tokens['connection.stroke'],
  edge: Object.freeze({ path: 'orthogonal', stroke: 'solid' }),
  marker: Object.freeze({ form: 'closed-triangle', placement: 'end' }),
  sourceHandle: Object.freeze({ form: 'circle' }),
  targetHandle: Object.freeze({ form: 'circle' }),
});
const CONNECTIVITY_OPERATION_LIMIT = DESIGNER_PROFILE_LIMITS.maxConnectivityOperations;
const CONNECTIVITY_TRACE_ALLOCATION_LIMIT =
  DESIGNER_PROFILE_LIMITS.maxConnectivityTraceAllocations;

class ConnectivityBudgetExceeded extends Error {
  constructor(
    readonly limit: 'operations' | 'trace-allocations',
    readonly maximum: number,
  ) {
    super('Connectivity resolution exceeded its fixed aggregate budget.');
    this.name = 'ConnectivityBudgetExceeded';
  }
}

const reserveConnectivityBudget = (
  routeCount: number,
  rules: CompiledDesignerConnectivityRuleDeclarations,
): void => {
  const enabledRuleCount = rules.reduce((count, rule) => count + Number(rule.enabled), 0);
  const operations = routeCount * enabledRuleCount;
  if (!Number.isSafeInteger(operations) || operations > CONNECTIVITY_OPERATION_LIMIT) {
    throw new ConnectivityBudgetExceeded('operations', CONNECTIVITY_OPERATION_LIMIT);
  }
};

/**
 * ⛔ THE TRACE-ALLOCATION BUDGET NOW MEASURES TRACE ALLOCATIONS.
 *
 * `reserveConnectivityBudget` used to compute `routeCount * enabledRuleCount` TWICE and compare the one
 * quantity against two different ceilings. Since the allocation ceiling is the smaller of the two, the
 * second check strictly subsumed the first: the `'operations'` branch was unreachable, and the budget
 * named after allocations was rejecting work that allocates nothing near its limit (200 routes x 200
 * rules matching NOTHING creates zero provenance objects and was still refused). Provenance objects are
 * allocated once per MATCH, in `resolveRouteConnection` below, which is where they are now counted. The
 * pre-flight reservation keeps the worst-case `'operations'` gate it always should have been.
 */
class ConnectivityTraceBudget {
  private allocations = 0;

  record(count: number): void {
    this.allocations += count;
    if (
      !Number.isSafeInteger(this.allocations)
      || this.allocations > CONNECTIVITY_TRACE_ALLOCATION_LIMIT
    ) {
      throw new ConnectivityBudgetExceeded(
        'trace-allocations',
        CONNECTIVITY_TRACE_ALLOCATION_LIMIT,
      );
    }
  }
}


const resolveRouteConnection = (
  rules: CompiledDesignerConnectivityRuleDeclarations,
  sourceShapeId: string,
  targetShapeId: string,
  fallback: ResolvedConnectionAppearance,
  scope: WorkflowDiagnosticScope,
  routeId: string,
  traceBudget: ConnectivityTraceBudget,
): ResolvedRouteConnection => {
  const matches: Array<Readonly<{
    readonly provenance: DesignerConnectivityRuleProvenance;
    readonly appearance: DesignerConnectionAppearance;
  }>> = [];
  for (const rule of rules) {
    if (!rule.enabled) continue;
    const sourceMatches = rule.selector.sourceShapeId === undefined
      || rule.selector.sourceShapeId === sourceShapeId;
    const targetMatches = rule.selector.targetShapeId === undefined
      || rule.selector.targetShapeId === targetShapeId;
    if (!sourceMatches || !targetMatches) continue;
    traceBudget.record(1);
    matches.push({
      provenance: Object.freeze({
        ruleId: rule.id,
        priority: rule.priority,
        endpointSpecificity: rule.selector.sourceShapeId !== undefined
          && rule.selector.targetShapeId !== undefined ? 2 : 1,
        declarationIndex: rule.declarationIndex,
        outcome: 'matched',
      }),
      appearance: rule.appearance,
    });
  }
  matches.sort((left, right) => {
    if (left.provenance.priority !== right.provenance.priority) {
      return right.provenance.priority - left.provenance.priority;
    }
    if (left.provenance.endpointSpecificity !== right.provenance.endpointSpecificity) {
      return right.provenance.endpointSpecificity - left.provenance.endpointSpecificity;
    }
    if (left.provenance.declarationIndex !== right.provenance.declarationIndex) {
      return left.provenance.declarationIndex - right.provenance.declarationIndex;
    }
    if (left.provenance.ruleId === right.provenance.ruleId) return 0;
    return left.provenance.ruleId < right.provenance.ruleId ? -1 : 1;
  });

  const winner = matches[0];
  const provenance = Object.freeze(matches.map(match => match.provenance));
  const trace: DesignerConnectionTrace = Object.freeze({
    precedence: DESIGNER_CONNECTIVITY_RULE_PRECEDENCE,
    matches: provenance,
    winner: winner?.provenance ?? null,
  });
  if (matches.length < 2) {
    return Object.freeze({
      appearance: winner?.appearance ?? fallback,
      trace,
    });
  }
  const diagnostic: DesignerDiagnostic = Object.freeze({
    schemaVersion: DESIGNER_DIAGNOSTIC_SCHEMA_VERSION,
    id: diagnosticId(scope, 'workflow', 'DESIGNER_CONNECTIVITY_RULE_MULTI_MATCH', [routeId]),
    code: 'DESIGNER_CONNECTIVITY_RULE_MULTI_MATCH',
    severity: 'warning',
    phase: 'workflow',
    workflowPath: scope.workflowPath,
    routeId,
    sourcePath: Object.freeze(['$["connectivityRules"]']),
    safeMessage: 'Several enabled connectivity rules matched; deterministic precedence selected one winner.',
    safeDetails: Object.freeze({
      precedence: DESIGNER_CONNECTIVITY_RULE_PRECEDENCE,
      matches: provenance,
      winner: winner.provenance,
    }),
  });
  return Object.freeze({
    appearance: winner.appearance,
    trace,
    diagnostic,
  });
};

interface AssembledScene<TStep extends WorkflowStep> {
  readonly scene: WorkflowRendererScene<TStep>;
  readonly diagnostics: readonly DesignerDiagnostic[];
  readonly opaqueOwned: WeakSet<object>;
  readonly freshOwned: FreshOwnedContainers;
}

// No node, design, callback or context aliases exist in the all-absent value.
const absentContentResolution = Object.freeze({
  schemaVersion: CONTENT_RESOLUTION_SCHEMA_VERSION,
  trace: Object.freeze({
    precedence: CONTENT_RESOLUTION_PRECEDENCE,
    candidates: Object.freeze([
      Object.freeze({ source: CONTENT_RESOLUTION_PRECEDENCE[0], key: null, outcome: 'absent' as const }),
      Object.freeze({ source: CONTENT_RESOLUTION_PRECEDENCE[1], key: null, outcome: 'absent' as const }),
      Object.freeze({ source: CONTENT_RESOLUTION_PRECEDENCE[2], key: null, outcome: 'absent' as const }),
      Object.freeze({ source: CONTENT_RESOLUTION_PRECEDENCE[3], key: null, outcome: 'absent' as const }),
    ] as const),
    selectedSource: null,
    selectedKey: null,
  }),
  delivery: null,
});

const contentResolution = <TStep extends WorkflowStep>(
  sourceStepIdentity: string,
  sourceStep: TStep,
  classification: DesignerNodeClassification,
  shape: WorkflowRendererShape | undefined,
  bounds: Readonly<{ readonly x: number; readonly y: number; readonly width: number; readonly height: number }>,
  accessibleName: string,
  visualLabel: string,
  style: Readonly<Record<string, unknown>> | undefined,
  inlineContentKey: string | undefined,
  designState: NodeDesign | undefined,
  workflowPath: readonly string[],
  diagnostics: readonly DesignerDiagnostic[],
  shapeContentKey: string | undefined,
  fallbackContentKey: string | undefined,
  freshOwned: FreshOwnedContainers,
): ContentResolution<TStep> => {
  if (inlineContentKey === undefined && classification.contentKey === undefined
    && shapeContentKey === undefined && fallbackContentKey === undefined) {
    return absentContentResolution;
  }
  const keys = [
    inlineContentKey,
    classification.contentKey,
    shapeContentKey,
    fallbackContentKey,
  ] as const;
  let selectedIndex = -1;
  for (let index = 0; index < keys.length; index += 1) {
    if (keys[index] !== undefined) {
      selectedIndex = index;
      break;
    }
  }
  const candidates = freshArray(CONTENT_RESOLUTION_PRECEDENCE.map((source, index) => freshRecord({
    source,
    key: keys[index] ?? null,
    outcome: keys[index] === undefined
      ? 'absent' as const
      : index === selectedIndex
        ? 'selected' as const
        : 'shadowed' as const,
  }, freshOwned)), freshOwned) as unknown as ContentResolution<TStep>['trace']['candidates'];
  const selectedSource: ContentResolutionSource | null = selectedIndex < 0
    ? null
    : CONTENT_RESOLUTION_PRECEDENCE[selectedIndex]!;
  const selectedKey = selectedIndex < 0 ? null : keys[selectedIndex]!;
  const trace: ContentResolution<TStep>['trace'] = freshRecord({
    precedence: CONTENT_RESOLUTION_PRECEDENCE,
    candidates,
    selectedSource,
    selectedKey,
  }, freshOwned);
  if (selectedSource === null || selectedKey === null || shape === undefined) {
    return freshRecord({
      schemaVersion: CONTENT_RESOLUTION_SCHEMA_VERSION,
      trace,
      delivery: null,
    }, freshOwned);
  }
  const contextDiagnostics = freshArray(diagnostics.filter(diagnostic =>
    diagnostic.routeId === undefined
    && diagnostic.sourceStepIdentity === sourceStepIdentity
    && diagnostic.workflowPath.length === workflowPath.length
    && diagnostic.workflowPath.every((segment, index) => segment === workflowPath[index])), freshOwned);
  const presentation: ContentPresentation = freshRecord({
    bounds,
    contentSafeArea: shape.contentSafeArea,
    accessibleName,
    visualLabel,
    ...(style === undefined ? {} : { style }),
  }, freshOwned);
  const context: ContentContext<TStep> = freshRecord({
    schemaVersion: CONTENT_CONTEXT_SCHEMA_VERSION,
    sourceStep,
    classification,
    shape,
    presentation,
    ...(designState === undefined ? {} : { designState }),
    workflowPath: freshArray([...workflowPath], freshOwned),
    diagnostics: contextDiagnostics,
  }, freshOwned);
  return freshRecord({
    schemaVersion: CONTENT_RESOLUTION_SCHEMA_VERSION,
    trace,
    delivery: freshRecord({
      schemaVersion: CONTENT_RESOLUTION_SCHEMA_VERSION,
      key: selectedKey,
      source: selectedSource,
      region: 'full-content',
      context,
    }, freshOwned),
  }, freshOwned);
};

const clampShapeDimension = (
  value: number,
  minimum: number | undefined,
  maximum: number | undefined,
): number => Math.min(maximum ?? Number.POSITIVE_INFINITY, Math.max(minimum ?? 0, value));

const captureRequestedShapeSize = (
  requestedSize: unknown,
): Readonly<{ readonly width: number; readonly height: number }> | undefined => {
  if (requestedSize === undefined) return undefined;
  let ownKeys: readonly PropertyKey[];
  let prototype: object | null;
  let widthDescriptor: PropertyDescriptor | undefined;
  let heightDescriptor: PropertyDescriptor | undefined;
  try {
    if (requestedSize === null || typeof requestedSize !== 'object' || Array.isArray(requestedSize)) {
      throw new TypeError();
    }
    prototype = Object.getPrototypeOf(requestedSize);
    ownKeys = Reflect.ownKeys(requestedSize);
    widthDescriptor = Object.getOwnPropertyDescriptor(requestedSize, 'width');
    heightDescriptor = Object.getOwnPropertyDescriptor(requestedSize, 'height');
  } catch {
    throw new TypeError('Requested shape size must be an exact ordinary own-data {width,height} record.');
  }
  if (
    (prototype !== Object.prototype && prototype !== null)
    || ownKeys.length !== 2
    || !ownKeys.includes('width')
    || !ownKeys.includes('height')
    || widthDescriptor === undefined
    || heightDescriptor === undefined
    || !('value' in widthDescriptor)
    || !('value' in heightDescriptor)
    || widthDescriptor.enumerable !== true
    || heightDescriptor.enumerable !== true
  ) {
    throw new TypeError('Requested shape size must be an exact ordinary own-data {width,height} record.');
  }
  if (
    !isDesignerShapeDimension(widthDescriptor.value)
    || !isDesignerShapeDimension(heightDescriptor.value)
  ) {
    throw new TypeError(
      `Requested shape dimensions must be finite numbers from ${DESIGNER_SHAPE_DIMENSION_MIN} to ${DESIGNER_SHAPE_DIMENSION_MAX}.`,
    );
  }
  return Object.freeze({
    width: widthDescriptor.value,
    height: heightDescriptor.value,
  });
};

const polygonGeometry = (
  points: readonly (readonly [number, number])[],
): WorkflowRendererShapeGeometry => Object.freeze({
  kind: 'polygon',
  points: Object.freeze(points.map(([x, y]) => Object.freeze({ x, y }))),
});

const resolveValidatedDesignerShape = (
  id: string,
  declaration: DesignerShapeDeclaration,
  requestedSize?: Readonly<{ readonly width: number; readonly height: number }>,
): WorkflowRendererShape => {
  const requestedWidth = requestedSize?.width;
  const requestedHeight = requestedSize?.height;
  if (
    requestedSize !== undefined
    && (
      !isDesignerShapeDimension(requestedWidth)
      || !isDesignerShapeDimension(requestedHeight)
    )
  ) {
    throw new TypeError(
      `Requested shape dimensions must be finite numbers from ${DESIGNER_SHAPE_DIMENSION_MIN} to ${DESIGNER_SHAPE_DIMENSION_MAX}.`,
    );
  }
  const sizing = declaration.sizing;
  const equalAxis = declaration.geometry === 'square' || declaration.geometry === 'circle';
  let width: number;
  let height: number;
  if (sizing.mode === 'fixed') {
    width = sizing.width;
    height = sizing.height;
  } else if (equalAxis) {
    const scalar = clampShapeDimension(
      requestedSize === undefined
        ? sizing.initialWidth
        : Math.max(requestedWidth!, requestedHeight!),
      sizing.minWidth,
      sizing.maxWidth,
    );
    width = scalar;
    height = scalar;
  } else {
    width = clampShapeDimension(
      requestedWidth ?? sizing.initialWidth,
      sizing.minWidth,
      sizing.maxWidth,
    );
    height = clampShapeDimension(
      requestedHeight ?? sizing.initialHeight,
      sizing.minHeight,
      sizing.maxHeight,
    );
  }
  const halfWidth = width / 2;
  const halfHeight = height / 2;
  const quarterWidth = width / 4;
  const quarterHeight = height / 4;

  let geometry: WorkflowRendererShapeGeometry;
  let contentSafeArea: Readonly<{ x: number; y: number; width: number; height: number }>;
  switch (declaration.geometry) {
    case 'rectangle':
    case 'square':
      geometry = polygonGeometry([[0, 0], [width, 0], [width, height], [0, height]]);
      contentSafeArea = { x: 0, y: 0, width, height };
      break;
    case 'triangle-up':
      geometry = polygonGeometry([[halfWidth, 0], [width, height], [0, height]]);
      contentSafeArea = { x: quarterWidth, y: halfHeight, width: halfWidth, height: halfHeight };
      break;
    case 'triangle-right':
      geometry = polygonGeometry([[0, 0], [width, halfHeight], [0, height]]);
      contentSafeArea = { x: 0, y: quarterHeight, width: halfWidth, height: halfHeight };
      break;
    case 'triangle-down':
      geometry = polygonGeometry([[0, 0], [width, 0], [halfWidth, height]]);
      contentSafeArea = { x: quarterWidth, y: 0, width: halfWidth, height: halfHeight };
      break;
    case 'triangle-left':
      geometry = polygonGeometry([[width, 0], [width, height], [0, halfHeight]]);
      contentSafeArea = { x: halfWidth, y: quarterHeight, width: halfWidth, height: halfHeight };
      break;
    case 'diamond':
      geometry = polygonGeometry([
        [halfWidth, 0],
        [width, halfHeight],
        [halfWidth, height],
        [0, halfHeight],
      ]);
      contentSafeArea = {
        x: quarterWidth,
        y: quarterHeight,
        width: halfWidth,
        height: halfHeight,
      };
      break;
    case 'ellipse':
    case 'circle':
      geometry = Object.freeze({
        kind: 'ellipse',
        center: Object.freeze({ x: halfWidth, y: halfHeight }),
        radiusX: halfWidth,
        radiusY: halfHeight,
      });
      contentSafeArea = {
        x: quarterWidth,
        y: quarterHeight,
        width: halfWidth,
        height: halfHeight,
      };
      break;
    case 'hexagon':
      geometry = polygonGeometry([
        [quarterWidth, 0],
        [width - quarterWidth, 0],
        [width, halfHeight],
        [width - quarterWidth, height],
        [quarterWidth, height],
        [0, halfHeight],
      ]);
      contentSafeArea = { x: quarterWidth, y: 0, width: halfWidth, height };
      break;
    default:
      throw new TypeError('Resolved shape geometry must use the DesignerProfile v1 vocabulary.');
  }

  const size = Object.freeze({ width, height });
  const resize = sizing.mode === 'resizable'
    ? Object.freeze({
        ...(sizing.minWidth === undefined ? {} : { minWidth: sizing.minWidth }),
        ...(sizing.minHeight === undefined ? {} : { minHeight: sizing.minHeight }),
        ...(sizing.maxWidth === undefined ? {} : { maxWidth: sizing.maxWidth }),
        ...(sizing.maxHeight === undefined ? {} : { maxHeight: sizing.maxHeight }),
        ...(equalAxis ? { constraint: 'equal-axis' as const } : {}),
      })
    : undefined;
  return Object.freeze({
    id,
    kind: declaration.geometry,
    geometry,
    contentSafeArea: Object.freeze(contentSafeArea),
    size,
    ...(resize === undefined ? {} : { resize }),
  });
};

/** Validates and resolves one declaration into a detached, deeply frozen renderer-neutral shape. */
export const resolveDesignerShape = (
  id: string,
  declaration: DesignerShapeDeclaration,
  requestedSize?: Readonly<{ readonly width: number; readonly height: number }>,
): WorkflowRendererShape => {
  const declarationCatalog = Object.create(null) as Record<string, DesignerShapeDeclaration>;
  declarationCatalog[id] = declaration;
  const validatedDeclaration = validateDesignerShapeDeclarations(declarationCatalog)[id]!;
  return resolveValidatedDesignerShape(
    id,
    validatedDeclaration,
    captureRequestedShapeSize(requestedSize),
  );
};


const assembleScene = async <TStep extends WorkflowStep>(
  root: EntryResolvedWorkflow<TStep>,
  workflows: readonly EntryResolvedWorkflow<TStep>[],
  routing: WorkflowRoutingResult<TStep>,
  design: WorkflowDesign,
  borrowedDesignById: ReadonlyMap<string, NodeDesign>,
  theme: ResolvedDesignerTheme,
  shapes: DesignerShapeDeclarations,
  nodeRules: CompiledDesignerNodeRuleDeclarations,
  connectivityRules: CompiledDesignerConnectivityRuleDeclarations,
  fallbackContentKey: string | undefined,
  profileDiagnostics: readonly DesignerDiagnostic[],
): Promise<AssembledScene<TStep>> => {
  // These paths are detached immutable model outputs; keep their keys only for this assembly.
  const opaqueOwned = new WeakSet<object>();
  // This allocation ledger belongs only to this compile; it is not published or cached.
  const freshOwned: FreshOwnedContainers = new WeakMap();
  opaqueOwned.add(absentContentResolution);
  // Theme resolution produces detached, deeply frozen token and style graphs.
  opaqueOwned.add(theme);
  for (const workflow of workflows) opaqueOwned.add(workflow.path);
  const scopeKeys = new WeakMap<readonly string[], string>();
  const identityKeys = new Map<string, Map<string, string>>();
  const scopeKey = (workflowPath: readonly string[]): string => {
    let scope = scopeKeys.get(workflowPath);
    if (scope === undefined) {
      scope = JSON.stringify(workflowPath);
      scopeKeys.set(workflowPath, scope);
    }
    return scope;
  };
  const scopedIdentity = (workflowPath: readonly string[], localIdentity: string): string => {
    const scope = scopeKey(workflowPath);
    // Independently detached Model paths with equal scalar values name the same scope.
    // Both caches are assembly-local and never retain caller-owned source/design objects.
    let keys = identityKeys.get(scope);
    if (keys === undefined) {
      keys = new Map();
      identityKeys.set(scope, keys);
    }
    const previous = keys.get(localIdentity);
    if (previous !== undefined) return previous;
    const key = `[${scope},${JSON.stringify(localIdentity)}]`;
    keys.set(localIdentity, key);
    return key;
  };
  const designById = new Map<string, NodeDesign>();
  for (const node of Object.values(design.nodes)) {
    designById.set(scopedIdentity(node.workflowPath, node.nodeId), node);
    // Internal design normalization owns and deeply freezes each JSON style tree.
    if (node.style !== undefined) opaqueOwned.add(node.style);
  }
  const classificationsById = new Map<string, DesignerNodeClassification>();
  const classificationTracesById = new Map<string, DesignerNodeRuleTrace>();
  const classificationDiagnostics: DesignerDiagnostic[] = [];
  const shapesById = new Map<string, WorkflowRendererShape>();
  const fixedShapesById = new Map<string, WorkflowRendererShape>();
  const classificationBudget = createClassificationBudget();
  const scopesByPath = new Map<string, WorkflowDiagnosticScope>();
  const preparedNodeRules = prepareNodeRules(nodeRules, classificationBudget);
  const dynamicRules = preparedNodeRules.ordered.filter((
    prepared,
  ): prepared is PreparedNodeRule & Readonly<{ readonly rule: CompiledJsonataNodeRule }> => (
    prepared.rule.kind === 'jsonata'
  ));
  const preparedSteps: Array<Readonly<{
    readonly key: string;
    readonly sourceStepIdentity: string;
    readonly scope: WorkflowDiagnosticScope;
    readonly evaluationId: string;
    readonly snapshotResult?: RuleInputSnapshotResult;
  }>> = [];
  const evaluatorInputs: JsonataEvaluationInput[] = [];
  const sourceById = new Map<string, Readonly<{
    readonly workflow: EntryResolvedWorkflow<TStep>;
    readonly step: EntryResolvedWorkflow<TStep>['steps'][number];
  }>>();
  for (const workflow of workflows) {
    const scope = createWorkflowDiagnosticScope(workflow);
    scopesByPath.set(JSON.stringify(workflow.path), scope);
    // Capture each owning workflow's header descriptors once within this compilation.
    // Standalone createRuleInputSnapshot calls still capture their supplied source afresh.
    const workflowCaptures: WorkflowSnapshotCaptures | undefined = preparedNodeRules.ordered.length === 0 ? undefined : {};
    for (const step of workflow.steps) {
      const key = scopedIdentity(workflow.path, step.identity);
      sourceById.set(key, { workflow, step });
      const evaluationId = key;
      const snapshotResult = preparedNodeRules.ordered.length === 0
        ? undefined
        : createRuleInputSnapshotWithBudget(
            step.source,
            step.identity,
            scope.snapshotScope,
            classificationBudget,
            workflowCaptures,
          );
      preparedSteps.push(Object.freeze({
        key,
        sourceStepIdentity: step.identity,
        scope,
        evaluationId,
        ...(snapshotResult === undefined ? {} : { snapshotResult }),
      }));
      if (snapshotResult?.ok && dynamicRules.length > 0) {
        reserveClassificationBudget(
          classificationBudget,
          'operations',
          dynamicRules.length,
        );
        reserveClassificationBudget(
          classificationBudget,
          'allocations',
          dynamicRules.length + 2,
        );
        evaluatorInputs.push(Object.freeze({
          evaluationId,
          snapshot: snapshotResult.snapshot as unknown as DesignerProfileJsonObject,
          rules: Object.freeze(dynamicRules.map(prepared => Object.freeze({
            ruleId: prepared.rule.id,
            declarationIndex: prepared.rule.declarationIndex,
            expression: prepared.rule.classifier.expression,
          }))),
        }));
      }
    }
  }

  const dynamicOutcomes = new Map<
    string,
    JsonataEvaluationSuccess | JsonataEvaluationFailure
  >();
  if (evaluatorInputs.length > 0) {
    const graphTier = jsonataEvaluationTier({
      nodes: preparedSteps.length,
      routes: routing.routes.length,
      depth: workflows.reduce(
        (maximum, workflow) => Math.max(
          maximum,
          workflow.path.length - root.path.length + 1,
        ),
        1,
      ),
    });
    const evaluator = createJsonataEvaluator({ tier: graphTier });
    try {
      const response = await evaluator.evaluateBatch({
        schemaVersion: 1,
        batchId: JSON.stringify([root.path, preparedSteps.length, routing.routes.length]),
        tier: graphTier,
        inputs: Object.freeze(evaluatorInputs),
      });
      for (const outcome of response.evaluations) {
        reserveClassificationBudget(classificationBudget, 'operations', 1);
        reserveClassificationBudget(classificationBudget, 'allocations', 1);
        dynamicOutcomes.set(dynamicOutcomeKey(
          outcome.evaluationId,
          outcome.ruleId,
          outcome.declarationIndex,
        ), outcome);
      }
      if (response.outputTruncated) {
        for (const input of evaluatorInputs) {
          for (const rule of input.rules) {
            const key = dynamicOutcomeKey(
              input.evaluationId,
              rule.ruleId,
              rule.declarationIndex,
            );
            if (dynamicOutcomes.has(key)) continue;
            reserveClassificationBudget(classificationBudget, 'allocations', 1);
            dynamicOutcomes.set(key, Object.freeze({
              evaluationId: input.evaluationId,
              ruleId: rule.ruleId,
              declarationIndex: rule.declarationIndex,
              status: 'failed',
              outcome: 'unknown',
              fallback: Object.freeze({ shapeId: 'unknown' }),
              diagnostic: Object.freeze({
                code: 'DESIGNER_JSONATA_OUTPUT_LIMIT_EXCEEDED',
                severity: 'warning',
                safeDetails: Object.freeze({
                  ruleId: rule.ruleId,
                  declarationIndex: rule.declarationIndex,
                  reason: 'output-limit',
                  maximumBytes: 256 * 1024,
                  fallbackShapeId: 'unknown',
                }),
              }),
            }));
          }
        }
      }
    } catch {
      for (const input of evaluatorInputs) {
        for (const rule of input.rules) {
          reserveClassificationBudget(classificationBudget, 'allocations', 1);
          dynamicOutcomes.set(dynamicOutcomeKey(
            input.evaluationId,
            rule.ruleId,
            rule.declarationIndex,
          ), Object.freeze({
            evaluationId: input.evaluationId,
            ruleId: rule.ruleId,
            declarationIndex: rule.declarationIndex,
            status: 'failed',
            outcome: 'unknown',
            fallback: Object.freeze({ shapeId: 'unknown' }),
            diagnostic: Object.freeze({
              code: 'DESIGNER_JSONATA_RUNTIME_UNAVAILABLE',
              severity: 'warning',
              safeDetails: Object.freeze({
                ruleId: rule.ruleId,
                declarationIndex: rule.declarationIndex,
                reason: 'runtime-unavailable',
                tier: graphTier,
                fallbackShapeId: 'unknown',
              }),
            }),
          }));
        }
      }
    } finally {
      try { await evaluator.dispose(); } catch { /* every node already has an inert outcome */ }
    }
  }

  const qaClassify = qaPipelineObserver === undefined ? -1 : performance.now();
  for (const prepared of preparedSteps) {
    const classified = classifyStep(
      preparedNodeRules,
      prepared.snapshotResult,
      prepared.evaluationId,
      prepared.scope,
      prepared.sourceStepIdentity,
      shapes,
      DESIGNER_PROFILE_LIMITS.maxDiagnostics - classificationDiagnostics.length,
      classificationBudget,
      dynamicOutcomes,
    );
    classificationsById.set(prepared.key, classified.classification);
    // cloneClassification publishes only a frozen record of captured scalar fields.
    opaqueOwned.add(classified.classification);
    classificationTracesById.set(prepared.key, classified.trace);
    // Trace producers freeze every descendant, including provenance vectors and fallback records.
    opaqueOwned.add(classified.trace);
    classificationDiagnostics.push(...classified.diagnostics);
    const shapeId = classified.classification.shapeId;
    const shapeDeclaration = Object.prototype.hasOwnProperty.call(shapes, shapeId)
      ? shapes[shapeId]
      : undefined;
    if (shapeDeclaration !== undefined) {
      let shape = fixedShapesById.get(shapeId);
      if (shape === undefined) {
        shape = resolveValidatedDesignerShape(
          shapeId,
          shapeDeclaration,
          shapeDeclaration.sizing.mode === 'fixed' ? undefined : designById.get(prepared.key)?.size,
        );
        // The shape producer freezes every detached geometry and sizing descendant.
        opaqueOwned.add(shape);
        // Fixed geometry is deeply frozen and independent of every node's authored size.
        if (shapeDeclaration.sizing.mode === 'fixed') fixedShapesById.set(shapeId, shape);
      }
      shapesById.set(prepared.key, shape);
    }
  }
  if (qaClassify >= 0) endQaPipelinePhase('classify', qaClassify);
  const layoutRoutes = routing.routes
    .filter(route => typeof route.targetIdentity === 'string')
    .map(route => {
      const workflowPath = scopesByPath.get(JSON.stringify(route.workflowPath))?.workflowPath ?? route.workflowPath;
      return createCompilerLayoutRoute(
        route.id, workflowPath,
        createCompilerLayoutEndpoint(workflowPath, route.sourceStepIdentity),
        createCompilerLayoutEndpoint(workflowPath, route.targetIdentity!),
      );
    })
    .filter(route => sourceById.has(scopedIdentity(route.source.workflowPath, route.source.id))
      && sourceById.has(scopedIdentity(route.target.workflowPath, route.target.id)));
  reserveConnectivityBudget(layoutRoutes.length, connectivityRules);
  const connectivityTraceBudget = new ConnectivityTraceBudget();
  const qaLayout = qaPipelineObserver === undefined ? -1 : performance.now();
  const layout = computeOwnedInitialLayout({
    scene: {
      workflowPath: root.path,
      workflows: workflows.map(workflow => createCompilerLayoutWorkflow(
        workflow.path,
        workflow.path.length > root.path.length ? workflow.path.slice(0, -1) : undefined,
        workflow.entryStepIdentity,
      )),
      groups: [],
      nodes: workflows.flatMap(workflow => workflow.steps.map(step => {
        const designState = designById.get(scopedIdentity(workflow.path, step.identity));
        return createCompilerLayoutNode(
          step.identity, workflow.path,
          shapesById?.get(scopedIdentity(workflow.path, step.identity))?.size ?? {
            width: designState?.size?.width ?? 180,
            height: designState?.size?.height ?? 88,
          },
        );
      })),
      routes: layoutRoutes,
    },
    presentation: {
      nodes: Object.values(design.nodes).map(node => {
        const resolvedSize = shapesById?.get(scopedIdentity(node.workflowPath, node.nodeId))?.size;
        return createCompilerLayoutDesignNode(
          node.workflowPath, node.nodeId, node.position,
          resolvedSize === undefined ? node.size : resolvedSize,
        );
      }),
      edges: [],
      workflows: [],
    },
    options: {
      direction: 'right',
      horizontalGap: 96,
      verticalGap: 56,
      workflowPadding: 32,
      groupPadding: 20,
      maxOperations: 250_000,
    },
  });
  if (qaLayout >= 0) endQaPipelinePhase('layout', qaLayout);
  const routingWorkflows = layout.workflows.map(workflow => ({
    workflowPath: scopesByPath.get(JSON.stringify(workflow.workflowPath))!.workflowPath,
    bounds: workflow.bounds,
    localBounds: workflow.localBounds,
    ...(workflow.workflowPath.length > root.path.length
      ? { parentWorkflowPath: scopesByPath.get(JSON.stringify(workflow.workflowPath.slice(0, -1)))!.workflowPath }
      : {}),
    nodes: [] as Array<ScopedEdgeRoutingWorkflow['nodes'][number]>,
    routes: [] as Array<ScopedEdgeRoutingWorkflow['routes'][number]>,
  }));
  const routingWorkflowByPath = new Map(routingWorkflows.map(workflow => [
    JSON.stringify(workflow.workflowPath), workflow,
  ]));
  for (const node of layout.nodes) {
    routingWorkflowByPath.get(JSON.stringify(node.workflowPath))!.nodes.push(node);
  }
  for (const route of layoutRoutes) {
    routingWorkflowByPath.get(JSON.stringify(route.workflowPath))!.routes.push(
      createScopedRoutingRoute(route.id, route.source.id, route.target.id),
    );
  }
  const routed = computeOwnedScopedEdgeRouting({
    scene: {
      workflowPath: root.path,
      workflows: routingWorkflows,
    },
    options: {
      minimumPortSpacing: 20,
      obstacleClearance: 18,
      laneSpacing: 14,
      maxOperations: 500_000,
      allowOverlaps: true,
    },
  });
  const layoutById = new Map(layout.nodes.map(node => [
    scopedIdentity(node.workflowPath, node.id),
    node,
  ]));
  const workflowFrames = new Map<string, Readonly<{ readonly x: number; readonly y: number }>>();
  for (const node of layout.nodes) {
    const key = scopeKey(node.workflowPath);
    const frame = workflowFrames.get(key);
    workflowFrames.set(key, frame === undefined
      ? { x: node.bounds.x, y: node.bounds.y }
      : { x: Math.min(frame.x, node.bounds.x), y: Math.min(frame.y, node.bounds.y) });
  }
  // Geometry follows the scoped routing order; semantic labels below retain their own order.
  // The lookup keeps last-key-wins joins without replacing earlier geometry occurrences.
  const routeRecords: SceneRouteRecord<TStep>[] = [];
  const routeRecordsByKey = new Map<string, SceneRouteRecord<TStep>>();
  for (const route of routed.routes) {
    const key = scopedIdentity(route.workflowPath, route.id);
    const scope = scopeKey(route.workflowPath);
    const record: SceneRouteRecord<TStep> = {
      key,
      scopeKey: scope,
      sourceNodeKey: scopedIdentity(route.source.workflowPath, route.source.id),
      targetNodeKey: scopedIdentity(route.target.workflowPath, route.target.id),
      projectedRoute: route,
      frame: workflowFrames.get(scope),
    };
    routeRecords.push(record);
    routeRecordsByKey.set(key, record);
  }
  for (const route of routing.routes) {
    const record = routeRecordsByKey.get(scopedIdentity(route.workflowPath, route.id));
    if (record !== undefined) record.sourceRoute = route;
  }
  for (const edge of Object.values(design.edges)) {
    const record = routeRecordsByKey.get(scopedIdentity(edge.workflowPath, edge.edgeId));
    if (record !== undefined) record.authoredDesign = edge;
  }
  for (const record of routeRecords) {
    const joined = routeRecordsByKey.get(record.key)!;
    if (record === joined) continue;
    record.sourceRoute = joined.sourceRoute;
    record.authoredDesign = joined.authoredDesign;
  }
  projectDesignRoutes(routeRecords, opaqueOwned, freshOwned);
  const routeLabels = routing.routes
    .filter(route => routeRecordsByKey.has(scopedIdentity(route.workflowPath, route.id)))
    .map(route => {
      const authoredLabel = typeof route.label === 'string' && route.label.trim().length > 0
        ? route.label
        : undefined;
      const fallbackLabel = typeof route.role === 'string' && route.role.trim().length > 0
        ? route.role
        : route.id;
      return {
        workflowPath: route.workflowPath,
        edgeId: route.id,
        text: authoredLabel ?? fallbackLabel,
        role: fallbackLabel,
        sourcePath: route.sourcePath,
      };
    });
  const routesByScope = new Map<string, RoutedEdge[]>();
  for (const record of routeRecords) {
    const values = routesByScope.get(record.scopeKey) ?? [];
    values.push(record.projectedRoute!);
    routesByScope.set(record.scopeKey, values);
  }
  const labelsByScope = new Map<string, typeof routeLabels[number][]>();
  for (const label of routeLabels) {
    const key = scopeKey(label.workflowPath);
    const values = labelsByScope.get(key) ?? [];
    values.push(label);
    labelsByScope.set(key, values);
  }
  const readabilityResults = [...routesByScope.entries()].map(([key, routes]) => ({
    result: computeOwnedEdgeReadability({
      routes,
      labels: labelsByScope.get(key) ?? [],
      options: { crossingTreatment: 'bridge', treatmentSize: 12, maxOperations: 500_000 },
    }),
  }));
  const readabilityDiagnostics = readabilityResults.flatMap(({ result }) => result.diagnostics);
  // The readability producer deeply freezes these graphs. Fresh fallback labels
  // below must still pass through the final unmetered ownership traversal.
  for (const { result } of readabilityResults) {
    for (const label of result.labels) {
      opaqueOwned.add(label);
      const record = routeRecordsByKey.get(scopedIdentity(label.workflowPath, label.edgeId));
      if (record !== undefined) record.label = label;
    }
  }
  // Readability falls back to an empty result when it exhausts its safety budget. The
  // scene still owns every routed edge, so each route without a readability label keeps
  // a directly derived one instead of disappearing from the compiled scene.
  for (const descriptor of routeLabels) {
    const record = routeRecordsByKey.get(scopedIdentity(descriptor.workflowPath, descriptor.edgeId))!;
    if (record.label !== undefined) continue;
    const route = record.projectedRoute;
    if (route === undefined || route.points.length === 0) continue;
    let segmentIndex = 0;
    let longest = -1;
    let orientation: 'horizontal' | 'vertical' = 'horizontal';
    for (let index = 0; index + 1 < route.points.length; index += 1) {
      const start = route.points[index]!;
      const end = route.points[index + 1]!;
      const length = Math.abs(end.x - start.x) + Math.abs(end.y - start.y);
      if (length <= longest) continue;
      longest = length;
      segmentIndex = index;
      orientation = start.y === end.y ? 'horizontal' : 'vertical';
    }
    const start = route.points[segmentIndex]!;
    const end = route.points[segmentIndex + 1] ?? start;
    const anchor = freshRecord(createOwnedRendererPoint((start.x + end.x) / 2, (start.y + end.y) / 2), freshOwned);
    const frame = {
      x: route.points[0]!.x - route.localPoints[0]!.x,
      y: route.points[0]!.y - route.localPoints[0]!.y,
    };
    record.label = freshRecord({
      workflowPath: freshArray([...descriptor.workflowPath], freshOwned),
      edgeId: descriptor.edgeId,
      text: descriptor.text,
      ...(descriptor.role === undefined ? {} : { role: descriptor.role }),
      sourcePath: freshArray([...descriptor.sourcePath], freshOwned),
      segmentIndex,
      anchor,
      localAnchor: freshRecord(createOwnedRendererPoint(anchor.x - frame.x, anchor.y - frame.y), freshOwned),
      orientation,
    }, freshOwned);
  }

  const fallbackConnectionAppearance = defaultConnectionAppearance(theme);
  opaqueOwned.add(fallbackConnectionAppearance);
  const connectionDiagnostics: DesignerDiagnostic[] = [];
  for (const record of routeRecords) {
    const route = record.projectedRoute!;
    const sourceKey = record.sourceNodeKey;
    const targetKey = record.targetNodeKey!;
    const source = sourceById.get(sourceKey);
    const sourceClassification = classificationsById.get(sourceKey);
    const targetClassification = classificationsById.get(targetKey);
    if (
      source === undefined
      || sourceClassification === undefined
      || targetClassification === undefined
    ) continue;
    const resolvedConnection = resolveRouteConnection(
      connectivityRules,
      sourceClassification.shapeId,
      targetClassification.shapeId,
      fallbackConnectionAppearance,
      scopesByPath.get(scopeKey(source.workflow.path))!,
      route.id,
      connectivityTraceBudget,
    );
    routeRecordsByKey.get(record.key)!.connection = resolvedConnection;
    opaqueOwned.add(resolvedConnection.trace);
    // Winners originate in the profile's validated, deeply frozen appearance producer.
    opaqueOwned.add(resolvedConnection.appearance);
    if (resolvedConnection.diagnostic !== undefined) {
      connectionDiagnostics.push(resolvedConnection.diagnostic);
    }
  }
  const projectedRecordCount = routeRecords.length;
  for (const route of routing.routes) {
    if (typeof route.targetIdentity !== 'string') continue;
    const sourceKey = scopedIdentity(route.workflowPath, route.sourceStepIdentity);
    if (!sourceById.has(sourceKey)
      || sourceById.has(scopedIdentity(route.workflowPath, route.targetIdentity))) continue;
    const key = scopedIdentity(route.workflowPath, route.id);
    const record: SceneRouteRecord<TStep> = {
      key,
      scopeKey: scopeKey(route.workflowPath),
      sourceNodeKey: sourceKey,
      sourceRoute: route,
      missingRoute: route,
    };
    routeRecords.push(record);
    // Missing endpoint IDs may overwrite a key, but never its ordinary geometry metadata.
    if (routeRecordsByKey.get(key)?.projectedRoute === undefined) {
      routeRecordsByKey.set(key, record);
    }
  }
  for (const { result } of readabilityResults) {
    for (const crossing of result.crossings) {
      opaqueOwned.add(crossing);
      for (const routeId of crossing.edgeIds) {
        const record = routeRecordsByKey.get(scopedIdentity(crossing.workflowPath, routeId));
        if (record === undefined) continue;
        const values = record.crossings
          ?? freshArray<Array<WorkflowRendererRoute<TStep>['crossings'][number]>>([], freshOwned);
        values.push(crossing);
        record.crossings = values;
      }
    }
  }

  const endpointPortsByNode = new Map<string, WorkflowRendererPort[]>();
  const usedPortIdsByNode = new Map<string, Set<string>>();
  for (const nodeKey of sourceById.keys()) {
    const designState = designById.get(nodeKey);
    usedPortIdsByNode.set(
      nodeKey,
      new Set(Object.values(designState?.ports ?? {}).map(port => port.portId)),
    );
    endpointPortsByNode.set(nodeKey, []);
  }
  for (let routeIndex = 0; routeIndex < projectedRecordCount; routeIndex += 1) {
    const record = routeRecords[routeIndex]!;
    const route = record.projectedRoute!;
    const joined = routeRecordsByKey.get(record.key)!;
    for (let endpointIndex = 0; endpointIndex < 2; endpointIndex += 1) {
      const endpoint = endpointIndex === 0 ? 'source' : 'target';
      const reference = endpoint === 'source' ? route.source : route.target;
      const port = endpoint === 'source' ? route.sourcePort : route.targetPort;
      const nodeKey = endpoint === 'source' ? record.sourceNodeKey : record.targetNodeKey!;
      const node = sourceById.get(nodeKey);
      if (node === undefined) continue;
      const usedIds = usedPortIdsByNode.get(nodeKey)!;
      const baseId = `designer-route:${JSON.stringify([route.workflowPath, route.id, endpoint])}`;
      let portId = baseId;
      for (let suffix = 2; usedIds.has(portId); suffix += 1) portId = `${baseId}:${suffix}`;
      usedIds.add(portId);
      if (endpoint === 'source') joined.sourcePortId = portId;
      else joined.targetPortId = portId;
      const connectionAppearance = joined.connection?.appearance;
      if (connectionAppearance === undefined) continue;
      const bounds = layoutById.get(nodeKey)!.bounds;
      endpointPortsByNode.get(nodeKey)!.push(freshRecord({
        id: portId,
        nodeId: reference.id,
        side: port.side,
        offset: port.offset / (port.side === 'left' || port.side === 'right' ? bounds.height : bounds.width),
        point: port.point,
        accessibleName: `${endpoint === 'source' ? 'Source' : 'Target'} port for ${route.id}`,
        connectionAppearance,
      }, freshOwned));
    }
  }
  const missingRoutesBySource = new Map<string, SceneRouteRecord<TStep>[]>();
  for (let routeIndex = projectedRecordCount; routeIndex < routeRecords.length; routeIndex += 1) {
    const record = routeRecords[routeIndex]!;
    const sourceRoutes = missingRoutesBySource.get(record.sourceNodeKey) ?? [];
    sourceRoutes.push(record);
    missingRoutesBySource.set(record.sourceNodeKey, sourceRoutes);
  }
  for (const [nodeKey, sourceRoutes] of missingRoutesBySource) {
    const sourceLayout = layoutById.get(nodeKey);
    if (sourceLayout === undefined) continue;
    sourceRoutes.sort((left, right) => (
      left.missingRoute!.id === right.missingRoute!.id ? 0
        : left.missingRoute!.id < right.missingRoute!.id ? -1 : 1
    ));
    for (let routeIndex = 0; routeIndex < sourceRoutes.length; routeIndex += 1) {
      const record = sourceRoutes[routeIndex]!;
      const route = record.missingRoute!;
      const joined = routeRecordsByKey.get(record.key)!;
      const usedIds = usedPortIdsByNode.get(nodeKey)!;
      const baseId = `designer-route:${JSON.stringify([route.workflowPath, route.id, 'source'])}`;
      let portId = baseId;
      for (let suffix = 2; usedIds.has(portId); suffix += 1) portId = `${baseId}:${suffix}`;
      usedIds.add(portId);
      joined.sourcePortId = portId;
      const offset = (routeIndex + 1) / (sourceRoutes.length + 1);
      const point = freshRecord(createOwnedRendererPoint(
        sourceLayout.bounds.x + sourceLayout.bounds.width,
        sourceLayout.bounds.y + sourceLayout.bounds.height * offset,
      ), freshOwned);
      endpointPortsByNode.get(nodeKey)!.push(freshRecord({
        id: portId,
        nodeId: route.sourceStepIdentity,
        side: 'right',
        offset,
        point,
        accessibleName: `Source port for missing target ${route.targetIdentity}`,
      }, freshOwned));
      joined.missingSourcePoint = freshRecord(createOwnedRendererPoint(point.x, point.y), freshOwned);
      joined.missingTerminus = freshRecord(createOwnedRendererPoint(point.x + 48, point.y), freshOwned);
    }
  }

  const shellNodes = [...sourceById.entries()].map(([nodeKey, value]) => {
    const localId = value.step.identity;
    const localDesignState = designById.get(nodeKey);
    const layoutState = layoutById.get(nodeKey);
    const shape = shapesById.get(nodeKey);
    // Reuse detached, deeply frozen geometry from the layout producer, not caller bounds.
    if (layoutState !== undefined) {
      opaqueOwned.add(layoutState.bounds);
      opaqueOwned.add(layoutState.localBounds);
    }
    const bounds = layoutState?.bounds ?? freshRecord({
      x: 0,
      y: 0,
      width: shape?.size.width ?? localDesignState?.size?.width ?? 180,
      height: shape?.size.height ?? localDesignState?.size?.height ?? 88,
    }, freshOwned);
    const authoredPorts: WorkflowRendererPort[] = Object.values(localDesignState?.ports ?? {})
      .map(port => freshRecord({
        id: port.portId,
        nodeId: localId,
        side: port.side,
        offset: port.offset,
        point: authoredPortPoint(bounds, port.side, port.offset, freshOwned),
        accessibleName: `Port ${port.portId} for ${localId}`,
      }, freshOwned));
    const projectedPorts = endpointPortsByNode.get(nodeKey) ?? [];
    const ports: readonly WorkflowRendererPort[] = freshArray(authoredPorts.length === 0 && projectedPorts.length === 0
      ? [
          freshRecord({
            id: 'input',
            nodeId: localId,
            side: 'left',
            offset: 0.5,
            point: freshRecord(createOwnedRendererPoint(bounds.x, bounds.y + bounds.height / 2), freshOwned),
            accessibleName: `Input for ${localId}`,
          }, freshOwned),
          freshRecord({
            id: 'output',
            nodeId: localId,
            side: 'right',
            offset: 0.5,
            point: freshRecord(createOwnedRendererPoint(bounds.x + bounds.width, bounds.y + bounds.height / 2), freshOwned),
            accessibleName: `Output for ${localId}`,
          }, freshOwned),
        ]
      : [...authoredPorts, ...projectedPorts], freshOwned);
    return {
      id: localId,
      workflowPath: value.workflow.path,
      kind: ownStepKind(value.step.source),
      bounds,
      accessibleName: ownStepLabel(value.step.source, localId),
      visualLabel: ownStepLabel(value.step.source, localId),
      sourceStep: value.step.source,
      classification: classificationsById.get(nodeKey)!,
      classificationTrace: classificationTracesById.get(nodeKey)!,
      ...(localDesignState?.style === undefined ? {} : { style: localDesignState.style }),
      ...(borrowedDesignById.has(nodeKey)
        ? { designState: borrowedDesignById.get(nodeKey)! }
        : {}),
      ...(shape === undefined ? {} : { shape }),
      ports,
    };
  });

  const routes = freshArray<WorkflowRendererRoute<TStep>[]>([], freshOwned);
  for (let routeIndex = 0; routeIndex < projectedRecordCount; routeIndex += 1) {
    const record = routeRecords[routeIndex]!;
    const route = record.projectedRoute!;
    const joined = routeRecordsByKey.get(record.key)!;
    const { sourceRoute, projectedRoute, sourcePortId, targetPortId, connection, label } = joined;
    if (sourceRoute === undefined
      || projectedRoute === undefined
      || sourcePortId === undefined
      || targetPortId === undefined
      || connection === undefined
      || label === undefined) continue;
    const style = unrelatedEdgeStyle(joined.authoredDesign?.style, opaqueOwned);
    const authoredLabel = typeof sourceRoute.label === 'string'
      && sourceRoute.label.trim().length > 0
      ? sourceRoute.label
      : undefined;
    const fallbackLabel = typeof sourceRoute.role === 'string'
      && sourceRoute.role.trim().length > 0
      ? sourceRoute.role
      : sourceRoute.id;
    // route is either the fixed Model literal or its fixed compiler-owned projection;
    // optional style is a property value, not a spread of dynamic style/content keys.
    routes.push(freshRecord({
      ...route,
      sourcePort: projectedRoute.sourcePort,
      targetPort: projectedRoute.targetPort,
      sourceRoute,
      sourcePortId,
      targetPortId,
      accessibleName: authoredLabel ?? `${fallbackLabel} route`,
      visualLabel: authoredLabel ?? fallbackLabel,
      connectionAppearance: connection.appearance,
      connectionTrace: connection.trace,
      label,
      crossings: joined.crossings ?? freshArray([], freshOwned),
      ...(style === undefined ? {} : { style }),
    }, freshOwned));
  }

  const qaDiagnose = qaPipelineObserver === undefined ? -1 : performance.now();
  const projectedRoutingDiagnostics = routing.diagnostics.map((diagnostic, index) => (
    modelDiagnostic(diagnostic, 'workflow', index)
  ));
  const diagnostics = freshArray(boundedDiagnostics([
    ...profileDiagnostics,
    ...classificationDiagnostics,
    ...connectionDiagnostics,
    ...projectedRoutingDiagnostics,
    ...projectedModelDiagnostics([
      { diagnostics: layout.diagnostics, phase: 'layout' },
      { diagnostics: routed.diagnostics, phase: 'routing' },
      { diagnostics: readabilityDiagnostics, phase: 'readability' },
    ]),
  ]), freshOwned);
  if (qaDiagnose >= 0) endQaPipelinePhase('diagnose', qaDiagnose);
  const nodes = freshArray(shellNodes.map(node => {
    const declaration = shapes[node.classification.shapeId];
    const resolvedNode = freshRecord({
      ...node,
      // Layout preserves every normalized scoped node, including bounded fallback.
      localBounds: layoutById.get(scopedIdentity(node.workflowPath, node.id))!.localBounds,
      content: contentResolution(
        node.id,
        node.sourceStep,
        node.classification,
        node.shape,
        node.bounds,
        node.accessibleName,
        node.visualLabel,
        node.style,
        designById.get(scopedIdentity(node.workflowPath, node.id))?.contentKey,
        node.designState,
        node.workflowPath,
        diagnostics,
        declaration?.contentKey,
        fallbackContentKey,
        freshOwned,
      ),
    }, freshOwned);
    return resolvedNode;
  }), freshOwned);
  const retainedDiagnostics = new Set(diagnostics);
  for (let index = 0; index < routing.diagnostics.length; index += 1) {
    const sourceDiagnostic = routing.diagnostics[index]!;
    const projected = projectedRoutingDiagnostics[index]!;
    if (projected.code !== 'ROUTE_TARGET_MISSING' || !retainedDiagnostics.has(projected)) continue;
    const exactRouteId = dataValue(sourceDiagnostic, 'routeId').value;
    const exactWorkflowPath = dataValue(sourceDiagnostic, 'workflowPath').value;
    if (typeof exactRouteId !== 'string' || !Array.isArray(exactWorkflowPath)) continue;
    const record = routeRecordsByKey.get(scopedIdentity(exactWorkflowPath, exactRouteId));
    if (record !== undefined) record.missingDiagnostic = projected;
  }
  const diagnosticMarkers = freshArray<WorkflowRendererDiagnosticMarker[]>([], freshOwned);
  for (let routeIndex = projectedRecordCount; routeIndex < routeRecords.length; routeIndex += 1) {
    const record = routeRecords[routeIndex]!;
    const route = record.missingRoute!;
    const targetIdentity = route.targetIdentity;
    if (targetIdentity === undefined) continue;
    const joined = routeRecordsByKey.get(record.key)!;
    const point = joined.missingTerminus;
    const sourcePoint = joined.missingSourcePoint;
    const sourcePortId = joined.sourcePortId;
    const diagnostic = joined.missingDiagnostic;
    if (
      point === undefined
      || sourcePoint === undefined
      || sourcePortId === undefined
      || diagnostic === undefined
    ) continue;
    diagnosticMarkers.push(freshRecord({
      id: JSON.stringify(['missing-target', route.workflowPath, route.id]),
      kind: 'missing-target',
      workflowPath: freshArray([...route.workflowPath], freshOwned),
      routeId: route.id,
      sourceNodeId: route.sourceStepIdentity,
      sourcePortId,
      targetIdentity,
      sourcePoint,
      point,
      accessibleName: `Missing target ${targetIdentity}`,
      diagnosticId: diagnostic.id,
    }, freshOwned));
  }
  const focusedNode = nodes.find(node =>
    scopedIdentity(node.workflowPath, node.id)
      === scopedIdentity(root.path, root.entryStepIdentity));
  const scene: WorkflowRendererScene<TStep> = freshRecord({
    theme,
    workflowPath: root.path,
    nodes,
    routes,
    diagnosticMarkers,
    selection: freshRecord({
      nodes: freshArray(focusedNode === undefined
        ? []
        : [freshRecord({ kind: 'node', workflowPath: focusedNode.workflowPath, id: focusedNode.id }, freshOwned)], freshOwned),
      routes: freshArray([], freshOwned),
      ...(focusedNode === undefined
        ? {}
        : { focus: freshRecord({ kind: 'node', workflowPath: focusedNode.workflowPath, id: focusedNode.id }, freshOwned) }),
    }, freshOwned),
    diagnostics,
    preferences: freshRecord({ reducedMotion: false, highContrast: false, pointer: 'fine' }, freshOwned),
  }, freshOwned);
  return { scene, diagnostics, opaqueOwned, freshOwned };
};

const terminalModelDiagnostics = (
  error: unknown,
): readonly DesignerDiagnostic[] | undefined => {
  if (error instanceof WorkflowInputError) {
    return [compilerDiagnostic(
      error.code,
      'workflow',
      stableText(error.context.propertyPath),
      stableText(error.context.reason),
      0,
      boundedPath(error.context.workflowPath),
    )];
  }
  if (error instanceof InitialLayoutError) {
    return projectedModelDiagnostics([{ diagnostics: error.diagnostics, phase: 'layout' }]);
  }
  if (error instanceof EdgeRoutingError) {
    return projectedModelDiagnostics([{ diagnostics: error.diagnostics, phase: 'routing' }]);
  }
  if (error instanceof EdgeReadabilityError) {
    return projectedModelDiagnostics([{ diagnostics: error.diagnostics, phase: 'readability' }]);
  }
  const classification = error instanceof ClassificationBudgetExceeded;
  if (classification || error instanceof ConnectivityBudgetExceeded) {
    const code = classification
      ? 'DESIGNER_NODE_CLASSIFICATION_LIMIT_EXCEEDED'
      : 'DESIGNER_CONNECTIVITY_LIMIT_EXCEEDED';
    return [Object.freeze({
      schemaVersion: DESIGNER_DIAGNOSTIC_SCHEMA_VERSION,
      id: `designer:workflow:${code}:${error.limit}`,
      code,
      severity: 'error',
      phase: 'workflow',
      workflowPath: Object.freeze([]),
      sourcePath: Object.freeze([classification ? '$["nodeRules"]' : '$["connectivityRules"]']),
      safeMessage: classification
        ? 'Node classification exceeded its fixed aggregate work or output budget.'
        : 'Connectivity resolution exceeded its fixed aggregate work or trace-allocation budget.',
      safeDetails: Object.freeze({
        limit: error.limit,
        maximum: error.maximum,
      }),
    })];
  }
  return undefined;
};

/** The sole public awaitable DesignerProfile-to-WorkflowRendererScene compiler boundary. */
export const compile = async <TStep extends WorkflowStep = WorkflowStep>(
  input: DesignerCompileInput<TStep>,
): Promise<DesignerCompileResult<TStep>> => {
  const qaCompile = qaPipelineObserver === undefined ? -1 : performance.now();
  const fields = compileInputFields(input);
  const incompatible = compatibilityDiagnostics(fields.profile, fields.registrations);
  if (incompatible.length > 0) return frozenFailure(incompatible);

  const compiledProfile = compileDesignerProfile(fields.profile);
  const qaInherit = qaPipelineObserver === undefined ? -1 : performance.now();
  const theme = resolveDesignerTheme(compiledProfile.activeThemeId, compiledProfile.themes);
  if (qaInherit >= 0) endQaPipelinePhase('inherit', qaInherit);
  const workflowAdmission = admitWorkflow(fields.workflow);
  if (workflowAdmission.length > 0) return frozenFailure(workflowAdmission);
  const qaCore = qaPipelineObserver === undefined ? -1 : performance.now();
  const design = defineInternalWorkflowDesign(fields.design);
  const designNodesField = dataValue(fields.design, 'nodes');
  const borrowedDesignById = new Map<string, NodeDesign>();
  if (!designNodesField.present || !isObjectReference(designNodesField.value)) {
    throw new TypeError('WorkflowDesign nodes must be an own data record.');
  }
  for (const [entryKey, node] of Object.entries(design.nodes)) {
    const borrowed = dataValue(designNodesField.value, entryKey);
    if (!borrowed.present || !isObjectReference(borrowed.value)) {
      throw new TypeError('WorkflowDesign node entries must be own data records.');
    }
    borrowedDesignById.set(
      scopedIdentity(node.workflowPath, node.nodeId),
      borrowed.value as NodeDesign,
    );
  }
  let identity: IdentityResolutionResult<TStep>;
  try {
    identity = resolveWorkflowIdentities(fields.workflow as WorkflowDefinition<TStep>);
  } catch (error) {
    const diagnostics = terminalModelDiagnostics(error);
    if (diagnostics === undefined) throw error;
    return frozenFailure(diagnostics);
  }
  if (!identity.ok) {
    const diagnostics = identity.diagnostics
      .slice(0, DESIGNER_PROFILE_LIMITS.maxDiagnostics)
      .map((diagnostic, index) => identityDiagnostic(diagnostic, index));
    return frozenFailure(diagnostics);
  }
  let resolved: EntryResolvedWorkflow<TStep>;
  try {
    resolved = resolveWorkflowEntries(identity.value);
  } catch (error) {
    const diagnostics = terminalModelDiagnostics(error);
    if (diagnostics === undefined) throw error;
    return frozenFailure(diagnostics);
  }
  if (design.workflowPath.length !== resolved.path.length
    || design.workflowPath.some((segment, index) => segment !== resolved.path[index])) {
    throw new TypeError('WorkflowDesign workflowPath must match the compiled workflow identity path.');
  }
  const workflows = collectResolvedWorkflows(resolved);
  let routing: WorkflowRoutingResult<TStep>;
  try {
    routing = deriveWorkflowRouting(resolved, {
      maxDiagnostics: DESIGNER_PROFILE_LIMITS.maxDiagnostics,
    });
  } catch (error) {
    const diagnostics = terminalModelDiagnostics(error);
    if (diagnostics === undefined) throw error;
    return frozenFailure(diagnostics);
  }
  if (qaCore >= 0) endQaPipelinePhase('core', qaCore);
  let assembled: AssembledScene<TStep>;
  try {
    assembled = await assembleScene(
      resolved,
      workflows,
      routing,
      design,
      borrowedDesignById,
      theme,
      compiledProfile.shapes,
      compiledProfile.nodeRules,
      compiledProfile.connectivityRules,
      compiledProfile.fallbackContentKey,
      designerThemeStyleDiagnostics(compiledProfile.themes),
    );
  } catch (error) {
    const diagnostics = terminalModelDiagnostics(error);
    if (diagnostics === undefined) throw error;
    return frozenFailure(diagnostics);
  }

  const retainedSources = new WeakSet<object>();
  for (const workflow of workflows) {
    for (const step of workflow.steps) {
      if (isObjectReference(step.source)) retainedSources.add(step.source);
    }
  }
  for (const designState of borrowedDesignById.values()) retainedSources.add(designState);
  for (const route of routing.routes) assembled.opaqueOwned.add(route);
  const result = freezeOwned(freshRecord({
    ok: true as const,
    scene: assembled.scene,
    diagnostics: freshArray([...assembled.diagnostics], assembled.freshOwned),
  }, assembled.freshOwned), retainedSources, assembled.opaqueOwned, assembled.freshOwned);
  if (qaCompile >= 0) endQaPipelinePhase('compile', qaCompile);
  return result;
};
