/**
 * Story 9.5 — the Workflow Authoring panel the Workflow Composer shows above the live canvas. Internal: the
 * workspace owns it and no public entry re-exports it.
 *
 * Every affordance is a native, labelled `<button>`, `<input>` or `<select>`, so keyboard and screen-reader
 * users reach all of it; an affordance that does not apply stays focusable, says `aria-disabled` and announces
 * why when pressed. Elements are reused across renders (keyed by step and connection) so the control a user
 * just operated keeps focus after the edit re-renders the panel.
 */
import type { WorkflowRendererBounds } from '@beehexa/workflow-designer-core';
import {
  playgroundCanvasConnectionRefusal,
  playgroundCanvasStepConnections,
  resolvePlaygroundCanvasResizeAvailability,
  PLAYGROUND_CANVAS_DEFAULT_VIEWPORT,
  type PlaygroundCanvasAlignEdge,
  type PlaygroundCanvasAuthoringCommand,
} from './canvasAuthoring.js';
import type { PlaygroundResolvedSnapshot } from './playgroundSession.js';
import type { PlaygroundSampleStep } from './sampleWorkflowComposition.js';

export interface WorkflowAuthoringPanelHost {
  readonly author: (command: PlaygroundCanvasAuthoringCommand) => void;
  readonly toggleSelection: (nodeId: string) => void;
  readonly enterSubworkflow: (nodeId: string) => void;
  readonly leaveSubworkflow: () => void;
}

export interface WorkflowAuthoringPanelState<TStep extends PlaygroundSampleStep> {
  readonly snapshot: PlaygroundResolvedSnapshot<TStep>;
  readonly workflowPath: readonly string[];
  readonly levelLabel: string;
  /** The steps of the active workflow level, in authored order. */
  readonly steps: readonly TStep[];
  /** Selected step identities of the active level, in authored order. */
  readonly selectedNodeIds: readonly string[];
  readonly canLeave: boolean;
}

export interface WorkflowAuthoringPanel<TStep extends PlaygroundSampleStep> {
  readonly element: HTMLElement;
  readonly update: (state: WorkflowAuthoringPanelState<TStep>) => void;
  readonly announce: (message: string) => void;
}

const NUDGE_DISTANCE = 10;
const PAN_DISTANCE = 80;
const ZOOM_IN_FACTOR = 1.25;
const ZOOM_OUT_FACTOR = 0.8;
const ALIGN_EDGES: readonly PlaygroundCanvasAlignEdge[] = Object.freeze(['left', 'center', 'right', 'top', 'middle', 'bottom']);

let panelInstance = 0;

export const createWorkflowAuthoringPanel = <TStep extends PlaygroundSampleStep>(
  document: Document,
  host: WorkflowAuthoringPanelHost,
): WorkflowAuthoringPanel<TStep> => {
  panelInstance += 1;
  const idPrefix = `playground-workflow-authoring-${panelInstance}`;
  let state: WorkflowAuthoringPanelState<TStep> | null = null;
  const unavailable = new Map<HTMLButtonElement, string>();

  const region = document.createElement('section');
  region.setAttribute('role', 'region');
  region.setAttribute('aria-label', 'Workflow authoring');
  const heading = document.createElement('h2');
  heading.textContent = 'Workflow authoring';
  const level = document.createElement('p');
  const status = document.createElement('p');
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  status.setAttribute('aria-label', 'Authoring status');
  const selectionHint = document.createElement('p');
  selectionHint.id = `${idPrefix}-selection`;
  region.append(heading, level, status, selectionHint);

  const announce = (message: string): void => {
    status.textContent = message;
  };

  const group = (legend: string): HTMLFieldSetElement => {
    const fieldset = document.createElement('fieldset');
    const caption = document.createElement('legend');
    caption.textContent = legend;
    fieldset.append(caption);
    region.append(fieldset);
    return fieldset;
  };

  const labelled = <T extends HTMLInputElement | HTMLSelectElement>(
    parent: HTMLElement,
    text: string,
    control: T,
  ): T => {
    const label = document.createElement('label');
    const caption = document.createElement('span');
    caption.textContent = `${text} `;
    control.setAttribute('aria-label', text);
    label.append(caption, control);
    parent.append(label);
    return control;
  };

  const textInput = (parent: HTMLElement, text: string, type: 'text' | 'number' = 'text'): HTMLInputElement => {
    const input = document.createElement('input');
    input.type = type;
    return labelled(parent, text, input);
  };

  const selectInput = (parent: HTMLElement, text: string): HTMLSelectElement =>
    labelled(parent, text, document.createElement('select'));

  const action = (parent: HTMLElement, text: string, run: () => void, describedBy?: string): HTMLButtonElement => {
    const control = document.createElement('button');
    control.type = 'button';
    control.textContent = text;
    if (describedBy !== undefined) control.setAttribute('aria-describedby', describedBy);
    control.addEventListener('click', () => {
      const reason = unavailable.get(control);
      if (reason !== undefined) {
        announce(`${text} is not available: ${reason}`);
        return;
      }
      run();
    });
    parent.append(control);
    return control;
  };

  /** Keeps the control focusable and labelled; an unavailable one announces its reason instead of acting. */
  const offer = (control: HTMLButtonElement, reason: string | null): void => {
    if (reason === null) {
      unavailable.delete(control);
      control.removeAttribute('aria-disabled');
    } else {
      unavailable.set(control, reason);
      control.setAttribute('aria-disabled', 'true');
    }
  };

  const syncOptions = (control: HTMLSelectElement, entries: readonly (readonly [string, string])[]): void => {
    const signature = JSON.stringify(entries);
    if (control.dataset.options === signature) return;
    const previous = control.value;
    control.replaceChildren(...entries.map(([value, text]) => {
      const option = document.createElement('option');
      option.value = value;
      option.textContent = text;
      return option;
    }));
    control.dataset.options = signature;
    if (entries.some(([value]) => value === previous)) control.value = previous;
  };

  const selectionDescription = selectionHint.id;
  const single = (): TStep | null => {
    if (state === null || state.selectedNodeIds.length !== 1) return null;
    return state.steps.find(step => step.id === state!.selectedNodeIds[0]) ?? null;
  };
  const boundsOf = (nodeId: string): WorkflowRendererBounds | null => {
    if (state === null) return null;
    const path = state.workflowPath;
    return state.snapshot.scene.nodes.find(node => node.sourceStep.id === nodeId
      && node.workflowPath.length === path.length
      && node.workflowPath.every((segment, index) => segment === path[index]))?.bounds ?? null;
  };
  const withSingle = (run: (step: TStep) => void) => (): void => {
    const step = single();
    if (step !== null) run(step);
  };
  const numberOf = (input: HTMLInputElement): number => Number.parseFloat(input.value);

  // Steps: the keyboard path to selection.
  const stepsGroup = group('Steps');
  const stepList = document.createElement('ul');
  stepList.setAttribute('aria-label', 'Steps');
  stepsGroup.append(stepList);
  const stepItems = new Map<string, Readonly<{ item: HTMLLIElement; toggle: HTMLButtonElement }>>();
  const leaveButton = action(stepsGroup, 'Leave subworkflow', () => host.leaveSubworkflow());

  // Step: add, name, duplicate, delete, nesting navigation.
  const stepGroup = group('Step');
  const nameInput = textInput(stepGroup, 'Step name');
  action(stepGroup, 'Add step', () => host.author({ kind: 'addStep', name: nameInput.value }));
  const renameButton = action(stepGroup, 'Rename selected step', withSingle(step =>
    host.author({ kind: 'renameStep', nodeId: step.id, name: nameInput.value })), selectionDescription);
  const duplicateButton = action(stepGroup, 'Duplicate selected step', withSingle(step =>
    host.author({ kind: 'duplicateStep', nodeId: step.id })), selectionDescription);
  const deleteButton = action(stepGroup, 'Delete selected step', withSingle(step =>
    host.author({ kind: 'deleteStep', nodeId: step.id })), selectionDescription);

  // Connections of the selected step.
  const connectionsGroup = group('Connections');
  const targetSelect = selectInput(connectionsGroup, 'Connection target');
  const connectButton = action(connectionsGroup, 'Connect selected step', withSingle(step =>
    host.author({ kind: 'connect', sourceNodeId: step.id, targetNodeId: targetSelect.value })), selectionDescription);
  const connectionRefusal = document.createElement('p');
  connectionRefusal.id = `${idPrefix}-connections`;
  const connectionList = document.createElement('ul');
  connectionList.setAttribute('aria-label', 'Connections of the selected step');
  connectionsGroup.append(connectionRefusal, connectionList);
  const connectionItems = new Map<string, Readonly<{
    item: HTMLLIElement;
    text: HTMLSpanElement;
    target: HTMLSelectElement;
  }>>();

  // Subworkflows.
  const nestingGroup = group('Subworkflows');
  const nestNameInput = textInput(nestingGroup, 'Subworkflow name');
  const nestButton = action(nestingGroup, 'Nest selected steps', () => {
    if (state !== null) host.author({ kind: 'nest', nodeIds: state.selectedNodeIds, name: nestNameInput.value });
  }, selectionDescription);
  const openButton = action(nestingGroup, 'Open selected subworkflow', withSingle(step =>
    host.enterSubworkflow(step.id)), selectionDescription);
  const unnestButton = action(nestingGroup, 'Un-nest selected subworkflow', withSingle(step =>
    host.author({ kind: 'unnest', nodeId: step.id })), selectionDescription);

  // Geometry: move, nudge, resize, align.
  const geometryGroup = group('Position and size');
  const xInput = textInput(geometryGroup, 'X position', 'number');
  const yInput = textInput(geometryGroup, 'Y position', 'number');
  const moveButton = action(geometryGroup, 'Move selected step', withSingle(step => host.author({
    kind: 'move',
    nodeId: step.id,
    position: { x: numberOf(xInput), y: numberOf(yInput) },
  })), selectionDescription);
  const nudgeButtons = ([
    ['Nudge left', -NUDGE_DISTANCE, 0],
    ['Nudge right', NUDGE_DISTANCE, 0],
    ['Nudge up', 0, -NUDGE_DISTANCE],
    ['Nudge down', 0, NUDGE_DISTANCE],
  ] as const).map(([text, dx, dy]) => action(geometryGroup, text, withSingle(step => {
    const bounds = boundsOf(step.id);
    if (bounds !== null) host.author({ kind: 'move', nodeId: step.id, position: { x: bounds.x + dx, y: bounds.y + dy } });
  }), selectionDescription));
  const resizeGroup = document.createElement('div');
  geometryGroup.append(resizeGroup);
  const widthInput = textInput(resizeGroup, 'Width', 'number');
  const heightInput = textInput(resizeGroup, 'Height', 'number');
  const resizeButton = action(resizeGroup, 'Resize selected step', withSingle(step => host.author({
    kind: 'resize',
    nodeId: step.id,
    size: { width: numberOf(widthInput), height: numberOf(heightInput) },
  })), selectionDescription);
  const resizeAvailability = document.createElement('p');
  resizeAvailability.setAttribute('aria-label', 'Resize availability');
  geometryGroup.append(resizeAvailability);
  const alignSelect = selectInput(geometryGroup, 'Align edge');
  syncOptions(alignSelect, ALIGN_EDGES.map(edge => [edge, edge] as const));
  const alignButton = action(geometryGroup, 'Align selected steps', () => {
    if (state !== null) {
      host.author({ kind: 'align', nodeIds: state.selectedNodeIds, edge: alignSelect.value as PlaygroundCanvasAlignEdge });
    }
  }, selectionDescription);
  let geometrySignature = '';

  // Viewport.
  const viewportGroup = group('Viewport');
  for (const [text, dx, dy] of [
    ['Pan left', -PAN_DISTANCE, 0],
    ['Pan right', PAN_DISTANCE, 0],
    ['Pan up', 0, -PAN_DISTANCE],
    ['Pan down', 0, PAN_DISTANCE],
  ] as const) {
    action(viewportGroup, text, () => host.author({ kind: 'pan', dx, dy }));
  }
  action(viewportGroup, 'Zoom in', () => host.author({ kind: 'zoom', factor: ZOOM_IN_FACTOR }));
  action(viewportGroup, 'Zoom out', () => host.author({ kind: 'zoom', factor: ZOOM_OUT_FACTOR }));
  action(viewportGroup, 'Fit workflow', () => host.author({ kind: 'fit' }));
  const zoomLevel = document.createElement('p');
  viewportGroup.append(zoomLevel);

  /** Places `items` in order, moving an element only when it is out of place so focus survives a re-render. */
  const placeInOrder = (list: HTMLElement, items: readonly HTMLElement[]): void => {
    items.forEach((item, index) => {
      if (list.children[index] !== item) list.insertBefore(item, list.children[index] ?? null);
    });
    while (list.children.length > items.length) list.lastElementChild!.remove();
  };

  const update = (next: WorkflowAuthoringPanelState<TStep>): void => {
    state = next;
    const selected = new Set(next.selectedNodeIds);
    const nameOf = (nodeId: string): string => next.steps.find(step => step.id === nodeId)?.name ?? nodeId;
    level.textContent = `Authoring level: ${next.levelLabel}`;

    for (const [nodeId, entry] of stepItems) {
      if (!next.steps.some(step => step.id === nodeId)) {
        entry.item.remove();
        stepItems.delete(nodeId);
      }
    }
    placeInOrder(stepList, next.steps.map(step => {
      let entry = stepItems.get(step.id);
      if (entry === undefined) {
        const item = document.createElement('li');
        const toggle = document.createElement('button');
        toggle.type = 'button';
        toggle.addEventListener('click', () => host.toggleSelection(step.id));
        item.append(toggle);
        entry = Object.freeze({ item, toggle });
        stepItems.set(step.id, entry);
      }
      entry.toggle.textContent = `Select ${step.name}`;
      entry.toggle.setAttribute('aria-pressed', selected.has(step.id) ? 'true' : 'false');
      return entry.item;
    }));

    const step = single();
    selectionHint.textContent = next.selectedNodeIds.length === 0
      ? 'No step selected. Select a step to rename, duplicate, delete, connect, nest, move or resize it.'
      : `Selected: ${next.selectedNodeIds.map(nameOf).join(', ')}.`;
    const needsOne = step === null ? 'Select exactly one step first.' : null;
    for (const control of [renameButton, duplicateButton, deleteButton, moveButton, ...nudgeButtons]) {
      offer(control, needsOne);
    }
    offer(leaveButton, next.canLeave ? null : 'This is already the top workflow level.');
    offer(nestButton, next.selectedNodeIds.length === 0 ? 'Select the steps to nest first.' : null);
    offer(alignButton, next.selectedNodeIds.length < 2 ? 'Select two or more steps to align.' : null);
    const ownerReason = needsOne ?? (step?.subWorkflowId === undefined ? `“${step?.name}” does not own a subworkflow.` : null);
    offer(openButton, ownerReason);
    offer(unnestButton, ownerReason);

    // Connections.
    syncOptions(targetSelect, next.steps.map(candidate => [candidate.id, candidate.name] as const));
    const refusal = step === null ? null : playgroundCanvasConnectionRefusal(step);
    connectionRefusal.hidden = refusal === null;
    connectionRefusal.textContent = refusal ?? '';
    offer(connectButton, needsOne ?? refusal);
    const routes = step === null ? null : playgroundCanvasStepConnections(step);
    const wanted = new Set<string>();
    const connectionElements = Object.entries(routes ?? {}).map(([label, target]) => {
      const key = JSON.stringify([step!.id, label]);
      wanted.add(key);
      let entry = connectionItems.get(key);
      if (entry === undefined) {
        const item = document.createElement('li');
        const text = document.createElement('span');
        item.append(text);
        const reconnectTarget = selectInput(item, `Reconnect ${label} to`);
        const sourceId = step!.id;
        action(item, `Reconnect ${label}`, () => host.author({
          kind: 'reconnect',
          sourceNodeId: sourceId,
          label,
          targetNodeId: reconnectTarget.value,
        }));
        action(item, `Disconnect ${label}`, () => host.author({ kind: 'disconnect', sourceNodeId: sourceId, label }));
        entry = Object.freeze({ item, text, target: reconnectTarget });
        connectionItems.set(key, entry);
      }
      entry.text.textContent = `${label} → ${nameOf(target)} `;
      syncOptions(entry.target, next.steps.map(candidate => [candidate.id, candidate.name] as const));
      return entry.item;
    });
    for (const key of [...connectionItems.keys()]) {
      if (!wanted.has(key)) connectionItems.delete(key);
    }
    placeInOrder(connectionList, connectionElements);

    // Geometry.
    const bounds = step === null ? null : boundsOf(step.id);
    const signature = step === null || bounds === null ? '' : JSON.stringify([step.id, bounds]);
    if (signature !== geometrySignature) {
      geometrySignature = signature;
      if (bounds !== null) {
        xInput.value = String(bounds.x);
        yInput.value = String(bounds.y);
        widthInput.value = String(bounds.width);
        heightInput.value = String(bounds.height);
      }
    }
    const resize = step === null
      ? null
      : resolvePlaygroundCanvasResizeAvailability(next.snapshot, next.workflowPath, step.id);
    resizeGroup.hidden = resize !== null && !resize.resizable;
    offer(resizeButton, needsOne);
    resizeAvailability.hidden = resize === null;
    resizeAvailability.textContent = resize === null
      ? ''
      : resize.resizable ? `“${step!.name}” can be resized.` : resize.reason;

    const scale = (next.snapshot.state.design.viewport ?? PLAYGROUND_CANVAS_DEFAULT_VIEWPORT).scale;
    zoomLevel.textContent = `Zoom: ${Math.round(scale * 100)}%`;
  };

  return Object.freeze({ element: region, update, announce });
};
