/**
 * Story 9.5 — the framework-free authoring command layer. A command is what a designer asks for on the canvas;
 * planning turns it into exactly ONE composition edit, so every command is one transactional edit and one
 * history entry. Identities are derived deterministically from names and the addressed scope, so the same
 * command sequence always produces the same `WorkflowDefinition` and `WorkflowDesign` bytes.
 */
import {
  DESIGNER_DIAGNOSTIC_SCHEMA_VERSION,
  type DesignerDiagnostic,
  type WorkflowDefinition,
  type WorkflowRendererNode,
} from '@beehexa/workflow-designer-core';
import type { PlaygroundResolvedSnapshot } from './playgroundSession.js';
import {
  PLAYGROUND_SAMPLE_ROUTE_KEY,
  type PlaygroundSampleStep,
  type PlaygroundSampleWorkflowEdit,
} from './sampleWorkflowComposition.js';

export type PlaygroundCanvasAlignEdge = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom';

export type PlaygroundCanvasAuthoringCommand =
  | Readonly<{ readonly kind: 'addStep'; readonly name: string }>
  | Readonly<{ readonly kind: 'renameStep'; readonly nodeId: string; readonly name: string }>
  | Readonly<{ readonly kind: 'duplicateStep'; readonly nodeId: string }>
  | Readonly<{ readonly kind: 'deleteStep'; readonly nodeId: string }>
  | Readonly<{
      readonly kind: 'connect';
      readonly sourceNodeId: string;
      readonly targetNodeId: string;
      /** Defaults to the first free label of `next`, `next-2`, `next-3`… on the source. */
      readonly label?: string;
    }>
  | Readonly<{ readonly kind: 'reconnect'; readonly sourceNodeId: string; readonly label: string; readonly targetNodeId: string }>
  | Readonly<{ readonly kind: 'disconnect'; readonly sourceNodeId: string; readonly label: string }>
  | Readonly<{ readonly kind: 'nest'; readonly nodeIds: readonly string[]; readonly name: string }>
  | Readonly<{ readonly kind: 'unnest'; readonly nodeId: string }>
  | Readonly<{ readonly kind: 'move'; readonly nodeId: string; readonly position: Readonly<{ readonly x: number; readonly y: number }> }>
  | Readonly<{ readonly kind: 'resize'; readonly nodeId: string; readonly size: Readonly<{ readonly width: number; readonly height: number }> }>
  | Readonly<{ readonly kind: 'align'; readonly nodeIds: readonly string[]; readonly edge: PlaygroundCanvasAlignEdge }>
  /** Screen pixels at the current scale; positive `dx` moves the view right. */
  | Readonly<{ readonly kind: 'pan'; readonly dx: number; readonly dy: number }>
  /** Multiplies the scale around the viewport centre. */
  | Readonly<{ readonly kind: 'zoom'; readonly factor: number }>
  | Readonly<{ readonly kind: 'fit' }>;

export type PlaygroundCanvasAuthoringPlan<TStep extends PlaygroundSampleStep = PlaygroundSampleStep> =
  | Readonly<{
      readonly ok: true;
      readonly edit: PlaygroundSampleWorkflowEdit<TStep>;
      /** What the live status announces once the edit commits. */
      readonly announcement: string;
      /** What the live status says the user tried, when the session refuses the edit. */
      readonly attempt: string;
    }>
  | Readonly<{ readonly ok: false; readonly attempt: string; readonly diagnostic: DesignerDiagnostic }>;

export type PlaygroundCanvasResizeAvailability =
  | Readonly<{ readonly resizable: true }>
  | Readonly<{ readonly resizable: false; readonly reason: string }>;

export const PLAYGROUND_CANVAS_DEFAULT_VIEWPORT = Object.freeze({ x: 0, y: 0, width: 1_280, height: 720, scale: 1 });
export const PLAYGROUND_CANVAS_MIN_SCALE = 0.25;
export const PLAYGROUND_CANVAS_MAX_SCALE = 4;
const FIT_PADDING = 40;

export const PLAYGROUND_CANVAS_AUTHORING_REFUSED = 'DESIGNER_PLAYGROUND_AUTHORING_REFUSED';

const pathsEqual = (left: readonly string[], right: readonly string[]): boolean =>
  left.length === right.length && left.every((segment, index) => segment === right[index]);

const workflowIdentity = (workflow: WorkflowDefinition): string =>
  typeof workflow.id === 'string' && workflow.id.trim().length > 0 ? workflow.id : workflow.key ?? '';

/** Resolves the workflow level a composition path addresses, or `null` when the path no longer resolves. */
export const resolvePlaygroundWorkflowLevel = <TStep extends PlaygroundSampleStep>(
  root: WorkflowDefinition<TStep>,
  path: readonly string[],
): WorkflowDefinition<TStep> | null => {
  if (path[0] !== workflowIdentity(root)) return null;
  let scope: WorkflowDefinition<TStep> | undefined = root;
  for (const identity of path.slice(1)) {
    scope = scope?.subWorkflows?.find(child => workflowIdentity(child) === identity);
  }
  return scope ?? null;
};

/** Lower-case kebab slug of a display name; `fallback` when nothing identifier-like remains. */
const slug = (name: string, fallback: string): string => {
  const value = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 64);
  return value.length === 0 ? fallback : value;
};

const uniqueIdentity = (base: string, taken: ReadonlySet<string>): string => {
  if (!taken.has(base)) return base;
  let suffix = 2;
  while (taken.has(`${base}-${suffix}`)) suffix += 1;
  return `${base}-${suffix}`;
};

const round3 = (value: number): number => Math.round(value * 1_000) / 1_000;
/** The zoom range every viewport command keeps the scale inside. */
const clampScale = (scale: number): number =>
  Math.min(PLAYGROUND_CANVAS_MAX_SCALE, Math.max(PLAYGROUND_CANVAS_MIN_SCALE, scale));

class AuthoringRefusal extends Error {}

const refuse = (message: string): never => {
  throw new AuthoringRefusal(message);
};

const nonblankName = (value: string, label: string): string => {
  const name = typeof value === 'string' ? value.trim() : '';
  if (name.length === 0) refuse(`${label} must not be blank.`);
  return name;
};

/** The scene nodes of one workflow level, by step identity. */
const sceneNodesAt = <TStep extends PlaygroundSampleStep>(
  snapshot: PlaygroundResolvedSnapshot<TStep>,
  path: readonly string[],
): ReadonlyMap<string, WorkflowRendererNode<TStep>> => {
  const nodes = new Map<string, WorkflowRendererNode<TStep>>();
  for (const node of snapshot.scene.nodes) {
    if (pathsEqual(node.workflowPath, path)) nodes.set(node.sourceStep.id, node);
  }
  return nodes;
};

/** Whether a node's resolved shape admits resizing (FR7): fixed-size shapes publish no `resize` bounds. */
export const resolvePlaygroundCanvasResizeAvailability = <TStep extends PlaygroundSampleStep>(
  snapshot: PlaygroundResolvedSnapshot<TStep>,
  workflowPath: readonly string[],
  nodeId: string,
): PlaygroundCanvasResizeAvailability => {
  const node = sceneNodesAt(snapshot, workflowPath).get(nodeId);
  if (node === undefined) {
    return Object.freeze({ resizable: false, reason: `Step ${nodeId} is not on the canvas.` });
  }
  if (node.shape?.resize === undefined) {
    const shapeId = node.shape?.id ?? node.classification.shapeId;
    return Object.freeze({
      resizable: false,
      reason: `“${node.sourceStep.name}” uses the “${shapeId}” shape, which has fixed sizing, so it cannot be resized.`,
    });
  }
  return Object.freeze({ resizable: true });
};

/** Explains why a step's connections cannot be edited here, or `null` when they can. */
export const playgroundCanvasConnectionRefusal = (step: PlaygroundSampleStep): string | null => {
  const next = step.next as unknown;
  if (next === undefined) return null;
  if (next !== null && typeof next === 'object' && !Array.isArray(next)
    && (next as Readonly<Record<string, unknown>>).routeKey === PLAYGROUND_SAMPLE_ROUTE_KEY) {
    return null;
  }
  return `The connections of “${step.name}” are authored in its workflow source, so the designer does not edit them.`;
};

/** Connections the designer authored on a step, by label, or `null` when another `next` shape owns them. */
export const playgroundCanvasStepConnections = (
  step: PlaygroundSampleStep,
): Readonly<Record<string, string>> | null => {
  if (playgroundCanvasConnectionRefusal(step) !== null) return null;
  const next = step.next as Readonly<{ routes?: Readonly<Record<string, string>> }> | undefined;
  return Object.freeze({ ...(next?.routes ?? {}) });
};

const planOne = <TStep extends PlaygroundSampleStep>(
  snapshot: PlaygroundResolvedSnapshot<TStep>,
  workflowPath: readonly string[],
  command: PlaygroundCanvasAuthoringCommand,
): Readonly<{ edit: PlaygroundSampleWorkflowEdit<TStep>; announcement: string }> => {
  const workflowPathCopy = Object.freeze([...workflowPath]);
  const scope = resolvePlaygroundWorkflowLevel(snapshot.state.workflow, workflowPath)
    ?? refuse('The active workflow level no longer exists.');
  const stepIds = new Set(scope.steps.map(step => step.id));
  const stepOf = (nodeId: string): TStep =>
    scope.steps.find(step => step.id === nodeId) ?? refuse(`Step ${String(nodeId)} is not in this workflow level.`);
  const childIds = new Set((scope.subWorkflows ?? []).map(workflowIdentity));
  const viewport = snapshot.state.design.viewport ?? PLAYGROUND_CANVAS_DEFAULT_VIEWPORT;
  const setViewport = (next: typeof viewport, announcement: string) => Object.freeze({
    edit: Object.freeze({
      kind: 'setViewport' as const,
      workflowPath: workflowPathCopy,
      viewport: Object.freeze({
        x: round3(next.x),
        y: round3(next.y),
        width: next.width,
        height: next.height,
        scale: next.scale,
      }),
    }),
    announcement,
  });

  switch (command.kind) {
    case 'addStep': {
      const name = nonblankName(command.name, 'A step name');
      const id = uniqueIdentity(slug(name, 'step'), stepIds);
      return {
        edit: Object.freeze({
          kind: 'addNode',
          workflowPath: workflowPathCopy,
          step: Object.freeze({ id, name }) as unknown as TStep,
        }),
        announcement: `Added step “${name}”.`,
      };
    }
    case 'renameStep': {
      const step = stepOf(command.nodeId);
      const name = nonblankName(command.name, 'A step name');
      return {
        edit: Object.freeze({
          kind: 'changeNode',
          workflowPath: workflowPathCopy,
          nodeId: step.id,
          step: Object.freeze({ ...step, name }),
        }),
        announcement: `Renamed “${step.name}” to “${name}”.`,
      };
    }
    case 'duplicateStep': {
      const step = stepOf(command.nodeId);
      const newNodeId = uniqueIdentity(`${step.id}-copy`, stepIds);
      const name = `${step.name} (copy)`;
      return {
        edit: Object.freeze({
          kind: 'duplicateNode',
          workflowPath: workflowPathCopy,
          nodeId: step.id,
          newNodeId,
          name,
          ...(step.subWorkflowId === undefined
            ? {}
            : { childWorkflowId: uniqueIdentity(`${step.subWorkflowId}-copy`, childIds) }),
        }),
        announcement: `Duplicated “${step.name}” as “${name}”.`,
      };
    }
    case 'deleteStep': {
      const step = stepOf(command.nodeId);
      return {
        edit: Object.freeze({ kind: 'deleteNode', workflowPath: workflowPathCopy, nodeId: step.id }),
        announcement: `Deleted “${step.name}” and its connections.`,
      };
    }
    case 'connect': {
      const source = stepOf(command.sourceNodeId);
      const target = stepOf(command.targetNodeId);
      const routes = playgroundCanvasStepConnections(source)
        ?? refuse(playgroundCanvasConnectionRefusal(source) ?? 'This step cannot be connected here.');
      const label = command.label === undefined
        ? uniqueIdentity('next', new Set(Object.keys(routes)))
        : nonblankName(command.label, 'A connection label');
      if (Object.hasOwn(routes, label)) refuse(`“${source.name}” already has a connection named ${label}.`);
      return {
        edit: Object.freeze({
          kind: 'addConnection',
          workflowPath: workflowPathCopy,
          sourceNodeId: source.id,
          targetNodeId: target.id,
          semanticLabel: label,
        }),
        announcement: `Connected “${source.name}” to “${target.name}” as ${label}.`,
      };
    }
    case 'reconnect': {
      const source = stepOf(command.sourceNodeId);
      const target = stepOf(command.targetNodeId);
      const routes = playgroundCanvasStepConnections(source)
        ?? refuse(playgroundCanvasConnectionRefusal(source) ?? 'This connection cannot be edited here.');
      if (!Object.hasOwn(routes, command.label)) refuse(`“${source.name}” has no connection named ${command.label}.`);
      return {
        edit: Object.freeze({
          kind: 'changeConnection',
          workflowPath: workflowPathCopy,
          sourceNodeId: source.id,
          semanticLabel: command.label,
          nextTargetNodeId: target.id,
          nextSemanticLabel: command.label,
        }),
        announcement: `Reconnected ${command.label} of “${source.name}” to “${target.name}”.`,
      };
    }
    case 'disconnect': {
      const source = stepOf(command.sourceNodeId);
      const routes = playgroundCanvasStepConnections(source)
        ?? refuse(playgroundCanvasConnectionRefusal(source) ?? 'This connection cannot be edited here.');
      if (!Object.hasOwn(routes, command.label)) refuse(`“${source.name}” has no connection named ${command.label}.`);
      return {
        edit: Object.freeze({
          kind: 'removeConnection',
          workflowPath: workflowPathCopy,
          sourceNodeId: source.id,
          semanticLabel: command.label,
        }),
        announcement: `Disconnected ${command.label} from “${source.name}”.`,
      };
    }
    case 'nest': {
      if (command.nodeIds.length === 0) refuse('Select the steps to nest.');
      const nested = new Set(command.nodeIds.map(nodeId => stepOf(nodeId).id));
      if (nested.size !== command.nodeIds.length) refuse('Each step can be nested once.');
      const name = nonblankName(command.name, 'A subworkflow name');
      const base = slug(name, 'subworkflow');
      const ownerNodeId = uniqueIdentity(base, new Set([...stepIds].filter(id => !nested.has(id))));
      const childWorkflowId = uniqueIdentity(`${base}-flow`, childIds);
      return {
        edit: Object.freeze({
          kind: 'nestNodes',
          workflowPath: workflowPathCopy,
          nodeIds: Object.freeze(scope.steps.map(step => step.id).filter(id => nested.has(id))),
          ownerNodeId,
          childWorkflowId,
          name,
        }),
        announcement: `Nested ${nested.size} step${nested.size === 1 ? '' : 's'} into the subworkflow “${name}”.`,
      };
    }
    case 'unnest': {
      const owner = stepOf(command.nodeId);
      if (owner.subWorkflowId === undefined) refuse(`“${owner.name}” does not own a subworkflow.`);
      return {
        edit: Object.freeze({ kind: 'unnestNode', workflowPath: workflowPathCopy, nodeId: owner.id }),
        announcement: `Un-nested the subworkflow of “${owner.name}” into this level.`,
      };
    }
    case 'move': {
      const step = stepOf(command.nodeId);
      const { x, y } = command.position;
      if (!Number.isFinite(x) || !Number.isFinite(y)) refuse('A position needs finite coordinates.');
      return {
        edit: Object.freeze({
          kind: 'moveNode',
          workflowPath: workflowPathCopy,
          nodeId: step.id,
          position: Object.freeze({ x, y }),
        }),
        announcement: `Moved “${step.name}” to ${x}, ${y}.`,
      };
    }
    case 'resize': {
      const step = stepOf(command.nodeId);
      const availability = resolvePlaygroundCanvasResizeAvailability(snapshot, workflowPath, step.id);
      if (!availability.resizable) refuse(availability.reason);
      const { width, height } = command.size;
      if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
        refuse('A size needs finite positive dimensions.');
      }
      return {
        edit: Object.freeze({
          kind: 'resizeNode',
          workflowPath: workflowPathCopy,
          nodeId: step.id,
          size: Object.freeze({ width, height }),
        }),
        announcement: `Resized “${step.name}” to ${width} by ${height}.`,
      };
    }
    case 'align': {
      const nodes = sceneNodesAt(snapshot, workflowPath);
      const ids = scope.steps.map(step => step.id).filter(id => command.nodeIds.includes(id));
      if (ids.length < 2 || new Set(command.nodeIds).size !== command.nodeIds.length
        || ids.length !== command.nodeIds.length) {
        refuse('Select two or more steps of this level to align.');
      }
      const bounds = ids.map(id => (nodes.get(id) ?? refuse(`Step ${id} is not on the canvas.`)).bounds);
      const left = Math.min(...bounds.map(box => box.x));
      const right = Math.max(...bounds.map(box => box.x + box.width));
      const top = Math.min(...bounds.map(box => box.y));
      const bottom = Math.max(...bounds.map(box => box.y + box.height));
      const moves = ids.map((nodeId, index) => {
        const box = bounds[index]!;
        const horizontal = command.edge === 'left' ? left
          : command.edge === 'right' ? right - box.width
            : command.edge === 'center' ? (left + right) / 2 - box.width / 2 : box.x;
        const vertical = command.edge === 'top' ? top
          : command.edge === 'bottom' ? bottom - box.height
            : command.edge === 'middle' ? (top + bottom) / 2 - box.height / 2 : box.y;
        return Object.freeze({ nodeId, position: Object.freeze({ x: round3(horizontal), y: round3(vertical) }) });
      });
      return {
        edit: Object.freeze({ kind: 'moveNodes', workflowPath: workflowPathCopy, moves: Object.freeze(moves) }),
        announcement: `Aligned ${ids.length} steps to the ${command.edge} edge.`,
      };
    }
    case 'pan': {
      if (!Number.isFinite(command.dx) || !Number.isFinite(command.dy)) refuse('A pan needs finite distances.');
      return setViewport({
        ...viewport,
        x: viewport.x + command.dx / viewport.scale,
        y: viewport.y + command.dy / viewport.scale,
      }, 'Panned the canvas.');
    }
    case 'zoom': {
      if (!Number.isFinite(command.factor) || command.factor <= 0) refuse('A zoom needs a positive factor.');
      const scale = round3(clampScale(viewport.scale * command.factor));
      const centreX = viewport.x + viewport.width / (2 * viewport.scale);
      const centreY = viewport.y + viewport.height / (2 * viewport.scale);
      return setViewport({
        ...viewport,
        scale,
        x: centreX - viewport.width / (2 * scale),
        y: centreY - viewport.height / (2 * scale),
      }, `Zoomed to ${Math.round(scale * 100)}%.`);
    }
    case 'fit': {
      const bounds = [...sceneNodesAt(snapshot, workflowPath).values()].map(node => node.bounds);
      if (bounds.length === 0) refuse('There are no steps on this level to fit.');
      const left = Math.min(...bounds.map(box => box.x)) - FIT_PADDING;
      const top = Math.min(...bounds.map(box => box.y)) - FIT_PADDING;
      const contentWidth = Math.max(...bounds.map(box => box.x + box.width)) + FIT_PADDING - left;
      const contentHeight = Math.max(...bounds.map(box => box.y + box.height)) + FIT_PADDING - top;
      // Floor, not round: a rounded-up scale would push the far edge just outside the view.
      const scale = clampScale(Math.floor(Math.min(viewport.width / contentWidth, viewport.height / contentHeight) * 1_000) / 1_000);
      return setViewport({
        ...viewport,
        scale,
        x: left - (viewport.width / scale - contentWidth) / 2,
        y: top - (viewport.height / scale - contentHeight) / 2,
      }, `Fitted the workflow at ${Math.round(scale * 100)}%.`);
    }
  }
};

const ATTEMPTS: Readonly<Record<PlaygroundCanvasAuthoringCommand['kind'], string>> = Object.freeze({
  addStep: 'add the step',
  renameStep: 'rename the step',
  duplicateStep: 'duplicate the step',
  deleteStep: 'delete the step',
  connect: 'connect the steps',
  reconnect: 'reconnect the connection',
  disconnect: 'disconnect the connection',
  nest: 'nest the steps',
  unnest: 'un-nest the subworkflow',
  move: 'move the step',
  resize: 'resize the step',
  align: 'align the steps',
  pan: 'pan the canvas',
  zoom: 'zoom the canvas',
  fit: 'fit the workflow',
});

/**
 * Plans one authoring command against the committed snapshot at the active workflow level. A refusal names the
 * reason before any session is touched; an accepted plan is exactly one composition edit.
 */
export const planPlaygroundCanvasAuthoringEdit = <TStep extends PlaygroundSampleStep>(
  snapshot: PlaygroundResolvedSnapshot<TStep>,
  workflowPath: readonly string[],
  command: PlaygroundCanvasAuthoringCommand,
): PlaygroundCanvasAuthoringPlan<TStep> => {
  const attempt = Object.hasOwn(ATTEMPTS, command?.kind ?? '') ? ATTEMPTS[command.kind] : 'author the workflow';
  try {
    const planned = planOne(snapshot, workflowPath, command);
    return Object.freeze({ ok: true, edit: planned.edit, announcement: planned.announcement, attempt });
  } catch (error) {
    const safeMessage = error instanceof AuthoringRefusal ? error.message : 'The authoring command is not valid.';
    return Object.freeze({
      ok: false,
      attempt,
      diagnostic: Object.freeze({
        schemaVersion: DESIGNER_DIAGNOSTIC_SCHEMA_VERSION,
        id: JSON.stringify([PLAYGROUND_CANVAS_AUTHORING_REFUSED, workflowPath, attempt, safeMessage]),
        code: PLAYGROUND_CANVAS_AUTHORING_REFUSED,
        severity: 'error',
        phase: 'workflow',
        workflowPath: Object.freeze([...workflowPath]),
        safeMessage,
        safeDetails: Object.freeze({ command: attempt }),
      }) as DesignerDiagnostic,
    });
  }
};
