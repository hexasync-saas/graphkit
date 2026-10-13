import {
  encodeWorkflowPath,
  type WorkflowNavigationIdentity,
  type WorkflowNavigationKind,
  type WorkflowNavigationPreferences,
  type WorkflowNavigationSelection,
} from '@beehexa/workflow-designer-core';
import type {
  PlaygroundCompositionNodeAddress,
  PlaygroundCompositionView,
  PlaygroundSampleStep,
  SampleWorkflowCompositionSession,
} from './sampleWorkflowComposition.js';

const MAX_NODES = 2_000;
const MAX_ROUTES = 4_000;
const MAX_DIAGNOSTICS = 4_096;
const MAX_TEXT_LENGTH = 4_096;
const MAX_WORKFLOW_DEPTH = 12;
const MAX_OPERATIONS = 200_000;

export type PlaygroundAccessibilityItemKind = WorkflowNavigationKind;
export type PlaygroundAccessibilitySemanticState =
  | 'focused'
  | 'selected'
  | 'warning'
  | 'conflict';
export type PlaygroundAccessibilityKeyboardCommand =
  | 'zoom-in'
  | 'zoom-out'
  | 'pan-up'
  | 'pan-right'
  | 'pan-down'
  | 'pan-left'
  | 'enter-subworkflow'
  | 'return'
  | 'select'
  | 'inspect';
export type PlaygroundAccessibilityKeyboardBindingCommand =
  | 'focus-next'
  | 'focus-previous'
  | PlaygroundAccessibilityKeyboardCommand;

export type PlaygroundAccessibilityPreferences = Readonly<
  Pick<WorkflowNavigationPreferences, 'reducedMotion' | 'highContrast'>
>;

export interface PlaygroundAccessibilityNode {
  readonly identity: WorkflowNavigationIdentity;
  readonly label: string;
  readonly declarationIndex: number;
  readonly customContent: boolean;
  readonly subworkflowPath?: readonly string[];
}

export interface PlaygroundAccessibilityRoute {
  readonly identity: WorkflowNavigationIdentity;
  readonly label: string;
  readonly declarationIndex: number;
  readonly sourceNodeId: string;
  readonly targetNodeId: string;
}

export interface PlaygroundAccessibilityBreadcrumb {
  readonly workflowIdentity: string;
  readonly workflowPath: readonly string[];
  readonly label: string;
}

export interface PlaygroundAccessibilityScene {
  readonly workflowPath: readonly string[];
  readonly entryIdentity?: WorkflowNavigationIdentity;
  readonly breadcrumbs?: readonly PlaygroundAccessibilityBreadcrumb[];
  readonly nodes: readonly PlaygroundAccessibilityNode[];
  readonly routes: readonly PlaygroundAccessibilityRoute[];
}

export interface PlaygroundAccessibilitySemanticStateInput {
  readonly target: WorkflowNavigationIdentity;
  readonly states: readonly PlaygroundAccessibilitySemanticState[];
}

export interface PlaygroundAccessibilityDiagnosticInput {
  readonly id: string;
  readonly severity: 'info' | 'warning' | 'error';
  readonly safeMessage: string;
  readonly target?: WorkflowNavigationIdentity;
}

export interface PlaygroundAssistiveAnnouncement {
  readonly id: string;
  readonly text: string;
  readonly channel: 'status';
  readonly politeness: 'polite';
  readonly atomic: true;
  readonly availableToAssistiveTechnology: true;
}

export interface PlaygroundAccessibilityVisibleCue {
  readonly state: PlaygroundAccessibilitySemanticState;
  readonly indicator:
    | 'outline-and-focus-marker'
    | 'selection-marker-and-label'
    | 'warning-icon-and-label'
    | 'conflict-pattern-icon-and-label';
  readonly usesColorOnly: false;
}

export interface AccessiblePlaygroundItemView {
  readonly identity: WorkflowNavigationIdentity;
  readonly accessibleName: string;
  readonly position: number;
  readonly count: number;
  readonly states: readonly PlaygroundAccessibilitySemanticState[];
  readonly assistiveLabel: string;
  readonly visibleCues: readonly PlaygroundAccessibilityVisibleCue[];
  readonly contentKind: 'default' | 'custom';
  readonly shell: Readonly<{
    readonly focusOwner: 'designer-shell';
    readonly contrastOwner: 'designer-shell';
    readonly focusIndicator: 'outline-and-marker';
    readonly highContrastToken: 'CanvasText';
  }>;
}

export interface AccessiblePlaygroundView {
  readonly focus: WorkflowNavigationIdentity | null;
  readonly breadcrumbs: readonly PlaygroundAccessibilityBreadcrumb[];
  readonly readingOrder: Readonly<{
    readonly items: readonly WorkflowNavigationIdentity[];
    readonly strategy: 'workflow-reading-order';
    readonly cycleFallback: 'stable-declaration-order';
    readonly documentation: string;
  }>;
  readonly keyboardAlternatives: Readonly<
    Record<PlaygroundAccessibilityKeyboardBindingCommand, readonly string[]>
  >;
  readonly items: readonly AccessiblePlaygroundItemView[];
  readonly presentation: Readonly<{
    readonly motion: Readonly<{
      readonly reduced: boolean;
      readonly animateTransitions: boolean;
      readonly transitionDurationMs: number;
    }>;
    readonly contrast: Readonly<{
      readonly highContrast: boolean;
      readonly tokenSource: 'profile' | 'system-colors';
      readonly foreground: string;
      readonly background: string;
    }>;
  }>;
  readonly announcements: readonly PlaygroundAssistiveAnnouncement[];
  readonly operationCount: Readonly<{
    readonly limit: number;
    readonly used: number;
    readonly exhausted: false;
    readonly measurement: 'operation-count';
  }>;
}

export interface PlaygroundAccessibilityFocusTransition {
  readonly identity: WorkflowNavigationIdentity | null;
  readonly wrapped: boolean;
  readonly position: number;
  readonly count: number;
}

export type PlaygroundAccessibilityKeyboardEffect =
  | Readonly<{ readonly kind: 'viewport'; readonly operation: 'zoom'; readonly delta: 1 | -1 }>
  | Readonly<{
      readonly kind: 'viewport';
      readonly operation: 'pan';
      readonly x: -1 | 0 | 1;
      readonly y: -1 | 0 | 1;
    }>
  | Readonly<{
      readonly kind: 'workflow';
      readonly operation: 'enter' | 'return';
      readonly workflowPath: readonly string[];
    }>
  | Readonly<{
      readonly kind: 'selection';
      readonly target: WorkflowNavigationIdentity;
    }>
  | Readonly<{
      readonly kind: 'inspection';
      readonly target: WorkflowNavigationIdentity;
    }>;

export type PlaygroundAccessibilityKeyboardDispatchResult =
  | Readonly<{
      readonly handled: true;
      readonly command: PlaygroundAccessibilityKeyboardCommand;
      readonly binding: string;
      readonly effect: PlaygroundAccessibilityKeyboardEffect;
      readonly view: AccessiblePlaygroundView;
    }>
  | Readonly<{
      readonly handled: false;
      readonly command: PlaygroundAccessibilityKeyboardCommand;
      readonly binding: string;
      readonly effect: null;
      readonly view: AccessiblePlaygroundView;
    }>;

export interface PlaygroundAccessibilityOwnerProjection {
  readonly scene: PlaygroundAccessibilityScene;
  readonly focus?: WorkflowNavigationIdentity;
  readonly semanticStates?: readonly PlaygroundAccessibilitySemanticStateInput[];
}

export type PlaygroundAccessibilityViewportEffect = Extract<
  PlaygroundAccessibilityKeyboardEffect,
  Readonly<{ readonly kind: 'viewport' }>
>;

export interface PlaygroundAccessibilityOwnerBindings {
  readonly select?: (
    target: WorkflowNavigationIdentity,
  ) => PlaygroundAccessibilityOwnerProjection | null;
  readonly inspect?: (target: WorkflowNavigationIdentity) => void;
  readonly enterSubworkflow?: (
    owner: PlaygroundCompositionNodeAddress,
  ) => PlaygroundAccessibilityOwnerProjection | null;
  readonly returnToParent?: (
    parentWorkflowPath: readonly string[],
  ) => PlaygroundAccessibilityOwnerProjection | null;
  readonly applyViewport?: (effect: PlaygroundAccessibilityViewportEffect) => void;
}

export interface CreatePlaygroundAccessibilityOwnerBindingsOptions<
  TStep extends PlaygroundSampleStep = PlaygroundSampleStep,
> {
  readonly compositionSession: SampleWorkflowCompositionSession<TStep>;
  readonly inspect?: (target: WorkflowNavigationIdentity) => void;
  readonly applyViewport?: (effect: PlaygroundAccessibilityViewportEffect) => void;
}

export interface AccessiblePlaygroundNavigation {
  readonly getView: () => AccessiblePlaygroundView;
  readonly moveFocus: (
    command: 'next' | 'previous',
  ) => PlaygroundAccessibilityFocusTransition;
  readonly dispatchKeyboard: (
    command: PlaygroundAccessibilityKeyboardCommand,
  ) => PlaygroundAccessibilityKeyboardDispatchResult;
  readonly updateSemanticStates: (
    states: readonly PlaygroundAccessibilitySemanticStateInput[],
  ) => AccessiblePlaygroundView;
  readonly setPreferences: (
    preferences: PlaygroundAccessibilityPreferences,
  ) => AccessiblePlaygroundView;
  readonly publishDiagnostics: (
    diagnostics: readonly PlaygroundAccessibilityDiagnosticInput[],
  ) => AccessiblePlaygroundView;
}

export interface CreateAccessiblePlaygroundNavigationSessionOptions {
  readonly scene: PlaygroundAccessibilityScene;
  readonly initialFocus: WorkflowNavigationIdentity;
  readonly preferences: PlaygroundAccessibilityPreferences;
  readonly owners?: PlaygroundAccessibilityOwnerBindings;
  readonly onAnnouncement?: (
    announcement: PlaygroundAssistiveAnnouncement,
  ) => void;
}

type CapturedItem = Readonly<{
  readonly identity: WorkflowNavigationIdentity;
  readonly label: string;
  readonly declarationIndex: number;
  readonly customContent: boolean;

  readonly subworkflowPath?: readonly string[];
}>;

type CapturedNode = CapturedItem & Readonly<{ readonly kind: 'node' }>;
type CapturedRoute = CapturedItem & Readonly<{
  readonly kind: 'route';
  readonly sourceNodeId: string;
  readonly targetNodeId: string;
}>;

interface CapturedAccessibilityScene {
  readonly workflowPath: readonly string[];
  readonly entryIdentity: WorkflowNavigationIdentity | null;
  readonly breadcrumbs: readonly PlaygroundAccessibilityBreadcrumb[];
  readonly nodes: readonly CapturedNode[];
  readonly routes: readonly CapturedRoute[];
}

interface AccessibilityOperationCounter {
  readonly limit: number;
  used: number;
}

interface ComputedAccessibilityOrder {
  readonly items: readonly CapturedItem[];
  readonly operationCount: AccessiblePlaygroundView['operationCount'];
}

const STATE_ORDER = Object.freeze([
  'focused',
  'selected',
  'warning',
  'conflict',
] as const satisfies readonly PlaygroundAccessibilitySemanticState[]);

const CUE_BY_STATE: Readonly<
  Record<PlaygroundAccessibilitySemanticState, PlaygroundAccessibilityVisibleCue['indicator']>
> = Object.freeze({
  focused: 'outline-and-focus-marker',
  selected: 'selection-marker-and-label',
  warning: 'warning-icon-and-label',
  conflict: 'conflict-pattern-icon-and-label',
});

export const PLAYGROUND_ACCESSIBILITY_KEYBOARD_ALTERNATIVES: Readonly<
  Record<PlaygroundAccessibilityKeyboardBindingCommand, readonly string[]>
> = Object.freeze({
  'focus-next': Object.freeze(['Tab']),
  'focus-previous': Object.freeze(['Shift+Tab']),
  'zoom-in': Object.freeze(['+']),
  'zoom-out': Object.freeze(['-']),
  'pan-up': Object.freeze(['Control+ArrowUp']),
  'pan-right': Object.freeze(['Control+ArrowRight']),
  'pan-down': Object.freeze(['Control+ArrowDown']),
  'pan-left': Object.freeze(['Control+ArrowLeft']),
  'enter-subworkflow': Object.freeze(['Alt+Enter']),
  return: Object.freeze(['Escape']),
  select: Object.freeze(['Space']),
  inspect: Object.freeze(['Enter']),
});

const READING_ORDER_DOCUMENTATION =
  'When a cycle blocks topological progress, visit remaining routes and nodes by stable workflow declaration order.';

const DESIGNER_SHELL = Object.freeze({
  focusOwner: 'designer-shell' as const,
  contrastOwner: 'designer-shell' as const,
  focusIndicator: 'outline-and-marker' as const,
  highContrastToken: 'CanvasText' as const,
});

const nonblank = (value: unknown, label: string): string => {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new TypeError(`${label} must be a nonblank string.`);
  }
  if (value.length > MAX_TEXT_LENGTH) throw new RangeError(`${label} exceeds its text limit.`);
  return value;
};

const booleanValue = (value: unknown, label: string): boolean => {
  if (typeof value !== 'boolean') throw new TypeError(`${label} must be boolean.`);
  return value;
};


const declarationIndex = (value: unknown): number => {
  if (!Number.isSafeInteger(value) || (value as number) < 0) {
    throw new TypeError('Accessibility declaration indexes must be non-negative safe integers.');
  }
  return value as number;
};

const ownDataValue = (
  record: object,
  key: PropertyKey,
  label: string,
  optional = false,
): unknown => {
  const descriptor = Object.getOwnPropertyDescriptor(record, key);
  if (descriptor === undefined && optional) return undefined;
  if (descriptor === undefined || !('value' in descriptor)) {
    throw new TypeError(`${label} must be an own data property.`);
  }
  return descriptor.value;
};

const captureDenseArray = <T>(
  value: unknown,
  maximum: number,
  label: string,
): readonly T[] => {
  if (!Array.isArray(value)) throw new TypeError(`${label} must be an array.`);
  const lengthDescriptor = Object.getOwnPropertyDescriptor(value, 'length');
  const length = lengthDescriptor?.value;
  if (!Number.isSafeInteger(length) || length < 0 || length > maximum) {
    throw new RangeError(`${label} exceeds its inherited collection limit.`);
  }
  const captured: T[] = [];
  for (let index = 0; index < length; index += 1) {
    const descriptor = Object.getOwnPropertyDescriptor(value, String(index));
    if (descriptor === undefined || !('value' in descriptor)) {
      throw new TypeError(`${label} must be a dense own-data array.`);
    }
    captured.push(descriptor.value as T);
  }
  return captured;
};

const freezePath = (path: readonly string[]): readonly string[] => {
  const segments = captureDenseArray<unknown>(path, MAX_WORKFLOW_DEPTH, 'Accessibility workflow path');
  if (segments.length === 0) {
    throw new TypeError('Accessibility workflow paths must contain at least one segment.');
  }
  const captured: string[] = [];
  for (let index = 0; index < segments.length; index += 1) {
    captured.push(nonblank(segments[index], `Workflow path segment ${index}`));
  }
  return Object.freeze(captured);
};

const pathsEqual = (left: readonly string[], right: readonly string[]): boolean =>
  left.length === right.length && left.every((segment, index) => segment === right[index]);

const isDirectChildPath = (
  parent: readonly string[],
  child: readonly string[],
): boolean => child.length === parent.length + 1
  && parent.every((segment, index) => child[index] === segment);

const consumeOperations = (
  counter: AccessibilityOperationCounter,
  amount = 1,
): void => {
  counter.used += amount;
  if (counter.used > counter.limit) {
    throw new RangeError('Accessibility navigation exceeded the canonical operation budget.');
  }
};

const freezeIdentity = (
  identity: WorkflowNavigationIdentity,
  expectedKind?: PlaygroundAccessibilityItemKind,
): WorkflowNavigationIdentity => {
  if (identity === null || typeof identity !== 'object') {
    throw new TypeError('Accessibility identities must be objects.');
  }
  if (identity.kind !== 'node' && identity.kind !== 'route') {
    throw new TypeError('Accessibility identity kind must be node or route.');
  }
  if (expectedKind !== undefined && identity.kind !== expectedKind) {
    throw new TypeError('Accessibility identity kind does not match its collection.');
  }
  return Object.freeze({
    kind: identity.kind,
    workflowPath: freezePath(identity.workflowPath),
    id: nonblank(identity.id, 'Accessibility identity id'),
  });
};

const identityKey = (identity: WorkflowNavigationIdentity): string =>
  JSON.stringify([encodeWorkflowPath(identity.workflowPath), identity.kind, identity.id]);

const nodeAddressKey = (workflowPath: readonly string[], nodeId: string): string =>
  JSON.stringify([encodeWorkflowPath(workflowPath), nodeId]);

const compareText = (left: string, right: string): number =>
  left < right ? -1 : left > right ? 1 : 0;

const stableDeclarationOrder = (left: CapturedItem, right: CapturedItem): number =>
  left.declarationIndex - right.declarationIndex
  || compareText(identityKey(left.identity), identityKey(right.identity));

const captureBreadcrumbs = (
  breadcrumbsValue: readonly PlaygroundAccessibilityBreadcrumb[] | undefined,
  workflowPath: readonly string[],
): readonly PlaygroundAccessibilityBreadcrumb[] => {
  if (breadcrumbsValue === undefined) return Object.freeze([]);
  const breadcrumbs = captureDenseArray<PlaygroundAccessibilityBreadcrumb>(
    breadcrumbsValue,
    MAX_WORKFLOW_DEPTH,
    'Accessibility breadcrumbs',
  );
  if (breadcrumbs.length !== workflowPath.length) {
    throw new TypeError('Accessibility breadcrumbs must resolve every active workflow-path level.');
  }
  const captured: PlaygroundAccessibilityBreadcrumb[] = [];
  for (let index = 0; index < breadcrumbs.length; index += 1) {
    const breadcrumb = breadcrumbs[index]!;
    const breadcrumbPath = freezePath(breadcrumb.workflowPath);
    const expectedPath = workflowPath.slice(0, index + 1);
    const workflowIdentity = nonblank(
      breadcrumb.workflowIdentity,
      'Breadcrumb workflow identity',
    );
    if (!pathsEqual(breadcrumbPath, expectedPath)
      || workflowIdentity !== workflowPath[index]) {
      throw new TypeError('Accessibility breadcrumbs must be resolved prefixes of the active workflow path.');
    }
    captured.push(Object.freeze({
      workflowIdentity,
      workflowPath: breadcrumbPath,
      label: nonblank(breadcrumb.label, 'Breadcrumb label'),
    }));
  }
  return Object.freeze(captured);
};

const captureScene = (scene: PlaygroundAccessibilityScene): CapturedAccessibilityScene => {
  if (scene === null || typeof scene !== 'object') {
    throw new TypeError('Accessibility scene must be an object.');
  }
  const workflowPath = freezePath(ownDataValue(
    scene,
    'workflowPath',
    'Accessibility scene workflow path',
  ) as readonly string[]);
  const nodeValues = captureDenseArray<PlaygroundAccessibilityNode>(
    ownDataValue(scene, 'nodes', 'Accessibility scene nodes'),
    MAX_NODES,
    'Accessibility scene nodes',
  );
  const routeValues = captureDenseArray<PlaygroundAccessibilityRoute>(
    ownDataValue(scene, 'routes', 'Accessibility scene routes'),
    MAX_ROUTES,
    'Accessibility scene routes',
  );
  const seen = new Set<string>();
  const nodes: CapturedNode[] = [];
  for (let index = 0; index < nodeValues.length; index += 1) {
    const node = nodeValues[index]!;
    const identity = freezeIdentity(node.identity, 'node');
    const key = identityKey(identity);
    if (seen.has(key)) throw new TypeError('Accessibility scene identities must be collision-safe and unique.');
    seen.add(key);
    const subworkflowPath = node.subworkflowPath === undefined
      ? undefined
      : freezePath(node.subworkflowPath);
    if (subworkflowPath !== undefined && !isDirectChildPath(identity.workflowPath, subworkflowPath)) {
      throw new TypeError('Accessibility subworkflow paths must identify one direct child of the owner node scope.');
    }
    nodes.push(Object.freeze({
      kind: 'node' as const,
      identity,
      label: nonblank(node.label, 'Accessibility node label'),
      declarationIndex: declarationIndex(node.declarationIndex),
      customContent: booleanValue(node.customContent, 'Accessibility custom-content state'),
      ...(subworkflowPath === undefined ? {} : { subworkflowPath }),
    }));
  }
  const routes: CapturedRoute[] = [];
  for (let index = 0; index < routeValues.length; index += 1) {
    const route = routeValues[index]!;
    const identity = freezeIdentity(route.identity, 'route');
    const key = identityKey(identity);
    if (seen.has(key)) throw new TypeError('Accessibility scene identities must be collision-safe and unique.');
    seen.add(key);
    routes.push(Object.freeze({
      kind: 'route' as const,
      identity,
      label: nonblank(route.label, 'Accessibility route label'),
      declarationIndex: declarationIndex(route.declarationIndex),
      customContent: false,
      sourceNodeId: nonblank(route.sourceNodeId, 'Accessibility route source node id'),
      targetNodeId: nonblank(route.targetNodeId, 'Accessibility route target node id'),
    }));
  }
  const entryValue = ownDataValue(scene, 'entryIdentity', 'Accessibility entry identity', true);
  const requestedEntry = entryValue === undefined
    ? null
    : freezeIdentity(entryValue as WorkflowNavigationIdentity, 'node');
  const defaultEntry = [...nodes].sort(stableDeclarationOrder)[0]?.identity ?? null;
  if (requestedEntry !== null && !seen.has(identityKey(requestedEntry))) {
    throw new TypeError('Accessibility entry identity is not present in the scene.');
  }
  return Object.freeze({
    workflowPath,
    entryIdentity: requestedEntry ?? defaultEntry,
    breadcrumbs: captureBreadcrumbs(
      ownDataValue(scene, 'breadcrumbs', 'Accessibility breadcrumbs', true) as
        | readonly PlaygroundAccessibilityBreadcrumb[]
        | undefined,
      workflowPath,
    ),
    nodes: Object.freeze(nodes),
    routes: Object.freeze(routes),
  });
};

const computeReadingOrder = (
  scene: CapturedAccessibilityScene,
): ComputedAccessibilityOrder => {
  const counter: AccessibilityOperationCounter = { limit: MAX_OPERATIONS, used: 0 };
  const nodesByAddress = new Map<string, CapturedNode>();
  const routesBySource = new Map<string, CapturedRoute[]>();
  for (let index = 0; index < scene.nodes.length; index += 1) {
    consumeOperations(counter);
    const node = scene.nodes[index]!;
    nodesByAddress.set(nodeAddressKey(node.identity.workflowPath, node.identity.id), node);
  }
  for (let index = 0; index < scene.routes.length; index += 1) {
    consumeOperations(counter);
    const route = scene.routes[index]!;
    const sourceKey = nodeAddressKey(route.identity.workflowPath, route.sourceNodeId);
    const outgoing = routesBySource.get(sourceKey);
    if (outgoing === undefined) routesBySource.set(sourceKey, [route]);
    else outgoing.push(route);
  }
  for (const outgoing of routesBySource.values()) {
    outgoing.sort((left, right) => {
      consumeOperations(counter);
      return stableDeclarationOrder(left, right);
    });
  }

  const ordered: CapturedItem[] = [];
  const visited = new Set<string>();
  const activeNodes = new Set<string>();
  const append = (item: CapturedItem): void => {
    consumeOperations(counter);
    const key = identityKey(item.identity);
    if (visited.has(key)) return;
    visited.add(key);
    ordered.push(item);
  };
  const visitNode = (node: CapturedNode): void => {
    consumeOperations(counter);
    const address = nodeAddressKey(node.identity.workflowPath, node.identity.id);
    const nodeKey = identityKey(node.identity);
    if (visited.has(nodeKey)) return;
    append(node);
    activeNodes.add(address);
    const outgoing = routesBySource.get(address) ?? [];
    for (let index = 0; index < outgoing.length; index += 1) {
      consumeOperations(counter);
      const route = outgoing[index]!;
      append(route);
      const targetAddress = nodeAddressKey(route.identity.workflowPath, route.targetNodeId);
      const target = nodesByAddress.get(targetAddress);
      if (target === undefined
        || activeNodes.has(targetAddress)
        || visited.has(identityKey(target.identity))) {
        continue;
      }
      visitNode(target);
    }
    activeNodes.delete(address);
  };

  if (scene.entryIdentity !== null) {
    const entry = nodesByAddress.get(nodeAddressKey(
      scene.entryIdentity.workflowPath,
      scene.entryIdentity.id,
    ));
    if (entry !== undefined) visitNode(entry);
  }

  const fallback: CapturedItem[] = [];
  for (const item of [...scene.nodes, ...scene.routes]) {
    consumeOperations(counter);
    if (!visited.has(identityKey(item.identity))) fallback.push(item);
  }
  fallback.sort((left, right) => {
    consumeOperations(counter);
    return stableDeclarationOrder(left, right);
  });
  for (let index = 0; index < fallback.length; index += 1) append(fallback[index]!);
  return Object.freeze({
    items: Object.freeze(ordered),
    operationCount: Object.freeze({
      limit: counter.limit,
      used: counter.used,
      exhausted: false as const,
      measurement: 'operation-count' as const,
    }),
  });
};

const capturePreferences = (
  preferences: PlaygroundAccessibilityPreferences,
): PlaygroundAccessibilityPreferences => Object.freeze({
  reducedMotion: booleanValue(preferences.reducedMotion, 'Reduced-motion preference'),
  highContrast: booleanValue(preferences.highContrast, 'High-contrast preference'),
});

const preferencesView = (
  preferences: PlaygroundAccessibilityPreferences,
): AccessiblePlaygroundView['presentation'] => Object.freeze({
  motion: Object.freeze({
    reduced: preferences.reducedMotion,
    animateTransitions: !preferences.reducedMotion,
    transitionDurationMs: preferences.reducedMotion ? 0 : 160,
  }),
  contrast: Object.freeze(preferences.highContrast
    ? {
        highContrast: true,
        tokenSource: 'system-colors' as const,
        foreground: 'CanvasText',
        background: 'Canvas',
      }
    : {
        highContrast: false,
        tokenSource: 'profile' as const,
        foreground: 'var(--designer-foreground)',
        background: 'var(--designer-background)',
      }),
});

const effectFor = (
  command: PlaygroundAccessibilityKeyboardCommand,
  focused: CapturedItem | undefined,
  scene: CapturedAccessibilityScene,
): PlaygroundAccessibilityKeyboardEffect | null => {
  switch (command) {
    case 'zoom-in':
      return Object.freeze({ kind: 'viewport', operation: 'zoom', delta: 1 });
    case 'zoom-out':
      return Object.freeze({ kind: 'viewport', operation: 'zoom', delta: -1 });
    case 'pan-up':
      return Object.freeze({ kind: 'viewport', operation: 'pan', x: 0, y: -1 });
    case 'pan-right':
      return Object.freeze({ kind: 'viewport', operation: 'pan', x: 1, y: 0 });
    case 'pan-down':
      return Object.freeze({ kind: 'viewport', operation: 'pan', x: 0, y: 1 });
    case 'pan-left':
      return Object.freeze({ kind: 'viewport', operation: 'pan', x: -1, y: 0 });
    case 'enter-subworkflow':
      return focused?.identity.kind === 'node' && focused.subworkflowPath !== undefined
        ? Object.freeze({
            kind: 'workflow',
            operation: 'enter',
            workflowPath: focused.subworkflowPath,
          })
        : null;
    case 'return':
      return scene.workflowPath.length > 1
        ? Object.freeze({
            kind: 'workflow',
            operation: 'return',
            workflowPath: Object.freeze(scene.workflowPath.slice(0, -1)),
          })
        : null;
    case 'select':
      return focused === undefined
        ? null
        : Object.freeze({ kind: 'selection', target: focused.identity });
    case 'inspect':
      return focused === undefined
        ? null
        : Object.freeze({ kind: 'inspection', target: focused.identity });
  }
};

const diagnosticFingerprint = (diagnostic: PlaygroundAccessibilityDiagnosticInput): string =>
  JSON.stringify([
    diagnostic.id,
    diagnostic.severity,
    diagnostic.safeMessage,
    diagnostic.target === undefined ? null : identityKey(diagnostic.target),
  ]);

const announcementText = (
  severity: string,
  safeMessage: string,
  targetLabel: string | undefined,
): string => {
  const prefix = `${severity}: ${safeMessage}`;
  if (targetLabel === undefined) return prefix.slice(0, MAX_TEXT_LENGTH);
  const complete = `${prefix} ${targetLabel}.`;
  return complete.length <= MAX_TEXT_LENGTH
    ? complete
    : prefix.slice(0, MAX_TEXT_LENGTH);
};

const identityFromSceneItem = (
  kind: PlaygroundAccessibilityItemKind,
  workflowPath: readonly string[],
  id: string,
): WorkflowNavigationIdentity => Object.freeze({
  kind,
  workflowPath: Object.freeze([...workflowPath]),
  id,
});

const selectedSemanticStates = (
  selection: WorkflowNavigationSelection,
): readonly PlaygroundAccessibilitySemanticStateInput[] => {
  const states: PlaygroundAccessibilitySemanticStateInput[] = [];
  for (const target of [...selection.nodes, ...selection.routes]) {
    states.push(Object.freeze({
      target: freezeIdentity(target),
      states: Object.freeze(['selected'] as const),
    }));
  }
  return Object.freeze(states);
};

export const projectAccessiblePlaygroundCompositionView = <
  TStep extends PlaygroundSampleStep = PlaygroundSampleStep,
>(
  view: PlaygroundCompositionView<TStep>,
): PlaygroundAccessibilityScene => {
  const activeWorkflowPath = freezePath(view.activeWorkflowPath);
  const nodes: PlaygroundAccessibilityNode[] = [];
  let entryIdentity: WorkflowNavigationIdentity | undefined;
  for (let index = 0; index < view.snapshot.scene.nodes.length; index += 1) {
    const node = view.snapshot.scene.nodes[index]!;
    if (!pathsEqual(node.workflowPath, activeWorkflowPath)) continue;
    const identity = identityFromSceneItem('node', node.workflowPath, node.id);
    const subWorkflowId = node.sourceStep.subWorkflowId;
    const subworkflowPath = typeof subWorkflowId === 'string' && subWorkflowId.trim().length > 0
      ? Object.freeze([...activeWorkflowPath, subWorkflowId])
      : undefined;
    nodes.push(Object.freeze({
      identity,
      label: node.accessibleName,
      declarationIndex: index,
      customContent: node.content.delivery !== null,
      ...(subworkflowPath === undefined ? {} : { subworkflowPath }),
    }));
    if (entryIdentity === undefined && node.sourceStep.rootStep === true) entryIdentity = identity;
  }
  const routes: PlaygroundAccessibilityRoute[] = [];
  for (let index = 0; index < view.snapshot.scene.routes.length; index += 1) {
    const route = view.snapshot.scene.routes[index]!;
    if (!pathsEqual(route.workflowPath, activeWorkflowPath)) continue;
    routes.push(Object.freeze({
      identity: identityFromSceneItem('route', route.workflowPath, route.id),
      label: route.accessibleName,
      declarationIndex: index,
      sourceNodeId: route.source.id,
      targetNodeId: route.target.id,
    }));
  }
  return Object.freeze({
    workflowPath: activeWorkflowPath,
    ...(entryIdentity === undefined
      ? nodes[0] === undefined ? {} : { entryIdentity: nodes[0].identity }
      : { entryIdentity }),
    breadcrumbs: Object.freeze(view.breadcrumbs.map(breadcrumb => Object.freeze({
      workflowIdentity: breadcrumb.workflowIdentity,
      workflowPath: Object.freeze([...breadcrumb.workflowPath]),
      label: breadcrumb.label,
    }))),
    nodes: Object.freeze(nodes),
    routes: Object.freeze(routes),
  });
};

const compositionProjection = <TStep extends PlaygroundSampleStep>(
  view: PlaygroundCompositionView<TStep>,
): PlaygroundAccessibilityOwnerProjection => Object.freeze({
  scene: projectAccessiblePlaygroundCompositionView(view),
  ...(view.selection.focus === undefined ? {} : { focus: view.selection.focus }),
  semanticStates: selectedSemanticStates(view.selection),
});

export const createPlaygroundAccessibilityOwnerBindings = <
  TStep extends PlaygroundSampleStep = PlaygroundSampleStep,
>(
  options: CreatePlaygroundAccessibilityOwnerBindingsOptions<TStep>,
): PlaygroundAccessibilityOwnerBindings => Object.freeze({
  select: (target: WorkflowNavigationIdentity) => {
    const selection: WorkflowNavigationSelection = Object.freeze({
      nodes: Object.freeze(target.kind === 'node' ? [target] : []),
      routes: Object.freeze(target.kind === 'route' ? [target] : []),
      focus: target,
    });
    return compositionProjection(options.compositionSession.setSelection(selection));
  },
  ...(options.inspect === undefined ? {} : { inspect: options.inspect }),
  enterSubworkflow: (owner: PlaygroundCompositionNodeAddress) =>
    compositionProjection(options.compositionSession.enterSubworkflow(owner)),
  returnToParent: () =>
    compositionProjection(options.compositionSession.leaveSubworkflow()),
  ...(options.applyViewport === undefined ? {} : { applyViewport: options.applyViewport }),
});

export const createAccessiblePlaygroundNavigationSession = (
  options: CreateAccessiblePlaygroundNavigationSessionOptions,
): AccessiblePlaygroundNavigation => {
  const onAnnouncement = options.onAnnouncement;
  if (onAnnouncement !== undefined && typeof onAnnouncement !== 'function') {
    throw new TypeError('Announcement observer must be callable.');
  }
  const owners = options.owners;
  let scene = captureScene(options.scene);
  let computedOrder = computeReadingOrder(scene);
  let ordered = computedOrder.items;
  let operationCount = computedOrder.operationCount;
  let indexByIdentity = new Map(
    ordered.map((item, index) => [identityKey(item.identity), index]),
  );
  const requestedFocus = freezeIdentity(options.initialFocus);
  let focusIndex = indexByIdentity.get(identityKey(requestedFocus))
    ?? (ordered.length === 0 ? -1 : 0);
  let preferences = capturePreferences(options.preferences);
  let semanticStates = new Map<string, ReadonlySet<PlaygroundAccessibilitySemanticState>>();
  let announcements: readonly PlaygroundAssistiveAnnouncement[] = Object.freeze([]);
  let publishedDiagnostics = new Map<string, string>();
  const parentFrames: Array<Readonly<{
    workflowPath: readonly string[];
    focus: WorkflowNavigationIdentity | null;
  }>> = [];
  let view: AccessiblePlaygroundView;

  const captureSemanticStateMap = (
    inputs: readonly PlaygroundAccessibilitySemanticStateInput[],
    available: ReadonlyMap<string, number>,
    itemCount: number,
  ): Map<string, ReadonlySet<PlaygroundAccessibilitySemanticState>> => {
    const capturedInputs = captureDenseArray<PlaygroundAccessibilitySemanticStateInput>(
      inputs,
      itemCount,
      'Semantic state inputs',
    );
    const next = new Map<string, Set<PlaygroundAccessibilitySemanticState>>();
    for (let index = 0; index < capturedInputs.length; index += 1) {
      const input = capturedInputs[index]!;
      const target = freezeIdentity(input.target);
      const key = identityKey(target);
      if (!available.has(key)) {
        throw new TypeError('A semantic state target is not present in the accessibility scene.');
      }
      const states = captureDenseArray<PlaygroundAccessibilitySemanticState>(
        input.states,
        STATE_ORDER.length,
        'Semantic states',
      );
      const admitted = next.get(key) ?? new Set<PlaygroundAccessibilitySemanticState>();
      for (let stateIndex = 0; stateIndex < states.length; stateIndex += 1) {
        const state = states[stateIndex]!;
        if (!STATE_ORDER.includes(state)) throw new TypeError('Semantic state is unsupported.');
        if (state !== 'focused') admitted.add(state);
      }
      next.set(key, admitted);
    }
    return next;
  };

  const project = (): AccessiblePlaygroundView => {
    const focus = focusIndex < 0 ? null : ordered[focusIndex]!.identity;
    const items = Object.freeze(ordered.map((item, index): AccessiblePlaygroundItemView => {
      const stored = semanticStates.get(identityKey(item.identity));
      const states = Object.freeze(STATE_ORDER.filter(state =>
        state === 'focused' ? index === focusIndex : stored?.has(state) === true));
      const visibleCues = Object.freeze(states.map(state => Object.freeze({
        state,
        indicator: CUE_BY_STATE[state],
        usesColorOnly: false as const,
      })));
      return Object.freeze({
        identity: item.identity,
        accessibleName: item.label,
        position: index + 1,
        count: ordered.length,
        states,
        assistiveLabel: [item.label, ...states].join(', '),
        visibleCues,
        contentKind: item.customContent ? 'custom' : 'default',
        shell: DESIGNER_SHELL,
      });
    }));
    return Object.freeze({
      focus,
      breadcrumbs: scene.breadcrumbs,
      readingOrder: Object.freeze({
        items: Object.freeze(ordered.map(item => item.identity)),
        strategy: 'workflow-reading-order' as const,
        cycleFallback: 'stable-declaration-order' as const,
        documentation: READING_ORDER_DOCUMENTATION,
      }),
      keyboardAlternatives: PLAYGROUND_ACCESSIBILITY_KEYBOARD_ALTERNATIVES,
      items,
      presentation: preferencesView(preferences),
      announcements,
      operationCount,
    });
  };

  const adoptOwnerProjection = (
    projection: PlaygroundAccessibilityOwnerProjection,
    expectedWorkflowPath: readonly string[],
    preferredFocus: WorkflowNavigationIdentity | null,
    useFirstItem: boolean,
  ): void => {
    const nextScene = captureScene(projection.scene);
    if (!pathsEqual(nextScene.workflowPath, expectedWorkflowPath)) {
      throw new TypeError('Accessibility owner projection returned an unexpected workflow path.');
    }
    const nextComputedOrder = computeReadingOrder(nextScene);
    const nextOrdered = nextComputedOrder.items;
    const nextIndexByIdentity = new Map(
      nextOrdered.map((item, index) => [identityKey(item.identity), index]),
    );
    const nextSemanticStates = projection.semanticStates === undefined
      ? new Map<string, ReadonlySet<PlaygroundAccessibilitySemanticState>>()
      : captureSemanticStateMap(
          projection.semanticStates,
          nextIndexByIdentity,
          nextOrdered.length,
        );
    const projectedFocus = projection.focus === undefined
      ? null
      : freezeIdentity(projection.focus);
    const preferredIndex = preferredFocus === null
      ? undefined
      : nextIndexByIdentity.get(identityKey(preferredFocus));
    const projectedIndex = projectedFocus === null
      ? undefined
      : nextIndexByIdentity.get(identityKey(projectedFocus));
    const nextFocusIndex = nextOrdered.length === 0
      ? -1
      : useFirstItem ? 0 : preferredIndex ?? projectedIndex ?? 0;

    scene = nextScene;
    computedOrder = nextComputedOrder;
    ordered = nextOrdered;
    operationCount = nextComputedOrder.operationCount;
    indexByIdentity = nextIndexByIdentity;
    semanticStates = nextSemanticStates;
    focusIndex = nextFocusIndex;
    view = project();
  };

  view = project();

  const moveFocus = (
    command: 'next' | 'previous',
  ): PlaygroundAccessibilityFocusTransition => {
    if (ordered.length === 0) {
      return Object.freeze({ identity: null, wrapped: false, position: 0, count: 0 });
    }
    const previousIndex = focusIndex < 0 ? 0 : focusIndex;
    const nextIndex = command === 'next'
      ? (previousIndex + 1) % ordered.length
      : (previousIndex - 1 + ordered.length) % ordered.length;
    const wrapped = command === 'next'
      ? previousIndex === ordered.length - 1
      : previousIndex === 0;
    focusIndex = nextIndex;
    view = project();
    return Object.freeze({
      identity: ordered[nextIndex]!.identity,
      wrapped,
      position: nextIndex + 1,
      count: ordered.length,
    });
  };

  const unhandled = (
    command: PlaygroundAccessibilityKeyboardCommand,
    binding: string,
  ): PlaygroundAccessibilityKeyboardDispatchResult => Object.freeze({
    handled: false,
    command,
    binding,
    effect: null,
    view,
  });

  const handled = (
    command: PlaygroundAccessibilityKeyboardCommand,
    binding: string,
    effect: PlaygroundAccessibilityKeyboardEffect,
  ): PlaygroundAccessibilityKeyboardDispatchResult => Object.freeze({
    handled: true,
    command,
    binding,
    effect,
    view,
  });

  const dispatchKeyboard = (
    command: PlaygroundAccessibilityKeyboardCommand,
  ): PlaygroundAccessibilityKeyboardDispatchResult => {
    const binding = PLAYGROUND_ACCESSIBILITY_KEYBOARD_ALTERNATIVES[command][0]!;
    const focused = focusIndex < 0 ? undefined : ordered[focusIndex];
    const effect = effectFor(command, focused, scene);
    if (effect === null) return unhandled(command, binding);

    if (effect.kind === 'viewport') {
      if (owners?.applyViewport === undefined) return unhandled(command, binding);
      owners.applyViewport(effect);
      view = project();
      return handled(command, binding, effect);
    }
    if (effect.kind === 'selection') {
      if (owners?.select === undefined) return unhandled(command, binding);
      const projection = owners.select(effect.target);
      if (projection === null) return unhandled(command, binding);
      adoptOwnerProjection(projection, scene.workflowPath, effect.target, false);
      return handled(command, binding, effect);
    }
    if (effect.kind === 'inspection') {
      if (owners?.inspect === undefined) return unhandled(command, binding);
      owners.inspect(effect.target);
      view = project();
      return handled(command, binding, effect);
    }
    if (effect.operation === 'enter') {
      if (owners?.enterSubworkflow === undefined || focused === undefined) {
        return unhandled(command, binding);
      }
      const projection = owners.enterSubworkflow(Object.freeze({
        workflowPath: focused.identity.workflowPath,
        nodeId: focused.identity.id,
      }));
      if (projection === null) return unhandled(command, binding);
      const parentFrame = Object.freeze({
        workflowPath: scene.workflowPath,
        focus: view.focus,
      });
      adoptOwnerProjection(projection, effect.workflowPath, null, true);
      parentFrames.push(parentFrame);
      return handled(command, binding, effect);
    }
    if (owners?.returnToParent === undefined) return unhandled(command, binding);
    const projection = owners.returnToParent(effect.workflowPath);
    if (projection === null) return unhandled(command, binding);
    const parentFrame = parentFrames[parentFrames.length - 1];
    const preferredFocus = parentFrame !== undefined
      && pathsEqual(parentFrame.workflowPath, effect.workflowPath)
      ? parentFrame.focus
      : null;
    adoptOwnerProjection(projection, effect.workflowPath, preferredFocus, false);
    if (parentFrame !== undefined) parentFrames.pop();
    return handled(command, binding, effect);
  };

  const updateSemanticStates = (
    inputs: readonly PlaygroundAccessibilitySemanticStateInput[],
  ): AccessiblePlaygroundView => {
    semanticStates = captureSemanticStateMap(inputs, indexByIdentity, ordered.length);
    view = project();
    return view;
  };

  const setPreferences = (
    nextPreferences: PlaygroundAccessibilityPreferences,
  ): AccessiblePlaygroundView => {
    preferences = capturePreferences(nextPreferences);
    view = project();
    return view;
  };

  const publishDiagnostics = (
    diagnosticsInput: readonly PlaygroundAccessibilityDiagnosticInput[],
  ): AccessiblePlaygroundView => {
    const diagnostics = captureDenseArray<PlaygroundAccessibilityDiagnosticInput>(
      diagnosticsInput,
      MAX_DIAGNOSTICS,
      'Accessibility diagnostics',
    );
    const accepted = new Map<string, Readonly<{
      diagnostic: PlaygroundAccessibilityDiagnosticInput;
      fingerprint: string;
    }>>();
    for (let index = 0; index < diagnostics.length; index += 1) {
      const diagnostic = diagnostics[index]!;
      const id = nonblank(diagnostic.id, 'Diagnostic id');
      const safeMessage = nonblank(diagnostic.safeMessage, 'Diagnostic safe message');
      if (diagnostic.severity !== 'info'
        && diagnostic.severity !== 'warning'
        && diagnostic.severity !== 'error') {
        throw new TypeError('Diagnostic severity is unsupported.');
      }
      const target = diagnostic.target === undefined ? undefined : freezeIdentity(diagnostic.target);
      const captured = Object.freeze({
        id,
        severity: diagnostic.severity,
        safeMessage,
        ...(target === undefined ? {} : { target }),
      });
      const fingerprint = diagnosticFingerprint(captured);
      const prior = accepted.get(id);
      if (prior !== undefined && prior.fingerprint !== fingerprint) {
        throw new TypeError('Diagnostics with the same ID must have identical safe content.');
      }
      if (prior === undefined) {
        accepted.set(id, Object.freeze({ diagnostic: captured, fingerprint }));
      }
    }

    const nextFingerprints = new Map<string, string>();
    const additions: PlaygroundAssistiveAnnouncement[] = [];
    for (const [id, acceptedDiagnostic] of accepted) {
      nextFingerprints.set(id, acceptedDiagnostic.fingerprint);
      if (publishedDiagnostics.get(id) === acceptedDiagnostic.fingerprint) continue;
      const target = acceptedDiagnostic.diagnostic.target;
      const targetItem = target === undefined
        ? undefined
        : ordered[indexByIdentity.get(identityKey(target)) ?? -1];
      const severity = acceptedDiagnostic.diagnostic.severity[0]!.toUpperCase()
        + acceptedDiagnostic.diagnostic.severity.slice(1);
      additions.push(Object.freeze({
        id,
        text: announcementText(
          severity,
          acceptedDiagnostic.diagnostic.safeMessage,
          targetItem?.label,
        ),
        channel: 'status' as const,
        politeness: 'polite' as const,
        atomic: true as const,
        availableToAssistiveTechnology: true as const,
      }));
    }
    publishedDiagnostics = nextFingerprints;
    if (additions.length > 0) {
      announcements = Object.freeze([...announcements, ...additions].slice(-MAX_DIAGNOSTICS));
      view = project();
      for (const announcement of additions) {
        try {
          onAnnouncement?.(announcement);
        } catch {
          // Host announcement observers cannot alter canonical accessibility state.
        }
      }
    }
    return view;
  };

  return Object.freeze({
    getView: () => view,
    moveFocus,
    dispatchKeyboard,
    updateSemanticStates,
    setPreferences,
    publishDiagnostics,
  });
};
