/**
 * Story 9.9 — the Connectivity rule authoring panel the Connectivity Studio shows above the live canvas, and the live
 * connection trace of the selected route. Internal: the workspace owns it and no public entry re-exports it.
 *
 * Every affordance is a native, labelled `<input>`, `<select>` or `<button>`. Appearance controls are the published
 * closed `DESIGNER_CONNECTIVITY_*` vocabularies; endpoint controls choose `any` or a declared shape; the colour
 * control states the portable paints it accepts. A refused value stays visible in its control, which says
 * `aria-invalid` and is described by the reason; nothing is applied. Controls are created once and reused, so the
 * control a user just operated keeps focus after the edit re-renders the panel.
 *
 * The trace is the compiler's own `connectionTrace` for the selected route — matches in winner order, the winner or
 * the theme fallback — plus the paint the renderers consume (route appearance, projected marker, endpoint ports) and
 * the route's diagnostics from the connectivity catalogue topic. Nothing is re-derived here.
 */
import {
  DESIGNER_CONNECTIVITY_RULE_PRECEDENCE,
  designerDiagnosticCatalogEntry,
  projectDesignerThemeConnectionMarker,
  type WorkflowRendererRoute,
  type WorkflowStep,
} from '@beehexa/workflow-designer-core';
import {
  PLAYGROUND_CONNECTIVITY_PAINT_TEXT,
  PLAYGROUND_CONNECTIVITY_RULE_APPEARANCE_VOCABULARIES,
  type PlaygroundConnectivityRuleAppearanceField,
  type PlaygroundConnectivityRuleAuthoringCommand,
  type PlaygroundConnectivityRuleAuthoringField,
  type PlaygroundConnectivityRuleEndpoint,
} from './connectivityRuleAuthoring.js';
import type { PlaygroundResolvedSnapshot } from './playgroundSession.js';

export type ConnectivityRuleAuthoringOutcome =
  | Readonly<{ readonly ok: true }>
  | Readonly<{ readonly ok: false; readonly reason: string; readonly field: PlaygroundConnectivityRuleAuthoringField }>;

export interface ConnectivityRuleAuthoringPanelHost {
  /** Applies one command; `onOutcome` runs inside the transaction, before its settlement is observable. */
  readonly authorConnectivityRule: (
    command: PlaygroundConnectivityRuleAuthoringCommand,
    onOutcome: (outcome: ConnectivityRuleAuthoringOutcome) => void,
  ) => void;
  /** Makes the route at the active workflow level the workspace selection; selection is not an edit. */
  readonly selectRoute: (routeId: string) => void;
}

export interface ConnectivityRuleAuthoringPanelState<TStep extends WorkflowStep> {
  readonly snapshot: PlaygroundResolvedSnapshot<TStep>;
  /** The active workflow level: the routes the trace may target. */
  readonly workflowPath: readonly string[];
}

export interface ConnectivityRuleAuthoringPanel<TStep extends WorkflowStep> {
  readonly element: HTMLElement;
  readonly update: (state: ConnectivityRuleAuthoringPanelState<TStep>) => void;
  readonly announce: (message: string) => void;
}

type Control = HTMLInputElement | HTMLSelectElement | HTMLButtonElement;

const PRECEDENCE_TEXT: Readonly<Record<typeof DESIGNER_CONNECTIVITY_RULE_PRECEDENCE[number], string>> = Object.freeze({
  'priority:desc': 'priority (highest first)',
  'endpointSpecificity:desc': 'endpoint specificity (both endpoints before one)',
  'declarationIndex:asc': 'declaration index (lowest first)',
  'ruleId:asc': 'rule ID (A to Z)',
});
const APPEARANCE_LABELS: Readonly<Record<Exclude<PlaygroundConnectivityRuleAppearanceField, 'color'>, string>> =
  Object.freeze({
    edgePath: 'Edge path',
    edgeStroke: 'Edge stroke',
    markerForm: 'Marker form',
    markerPlacement: 'Marker placement',
    sourceHandleForm: 'Source handle form',
    targetHandleForm: 'Target handle form',
  });

const pathsEqual = (left: readonly string[], right: readonly string[]): boolean =>
  left.length === right.length && left.every((segment, index) => segment === right[index]);

let panelInstance = 0;

export const createConnectivityRuleAuthoringPanel = <TStep extends WorkflowStep>(
  document: Document,
  host: ConnectivityRuleAuthoringPanelHost,
): ConnectivityRuleAuthoringPanel<TStep> => {
  panelInstance += 1;
  const idPrefix = `playground-connectivity-rule-authoring-${panelInstance}`;
  let controlCount = 0;
  let state: ConnectivityRuleAuthoringPanelState<TStep> | null = null;
  let editingRuleId = '';
  let synced: Readonly<{ state: ConnectivityRuleAuthoringPanelState<TStep>; editingRuleId: string }> | null = null;
  const errors = new Map<Control, HTMLElement>();

  const element = document.createElement('section');
  element.setAttribute('role', 'region');
  element.setAttribute('aria-label', 'Connectivity rule authoring');
  const heading = document.createElement('h2');
  heading.textContent = 'Connectivity rule authoring';
  const status = document.createElement('p');
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  status.setAttribute('aria-label', 'Connectivity rule authoring status');
  element.append(heading, status);

  const announce = (message: string): void => {
    status.textContent = message;
  };

  const group = (legend: string): HTMLFieldSetElement => {
    const fieldset = document.createElement('fieldset');
    const caption = document.createElement('legend');
    caption.textContent = legend;
    fieldset.append(caption);
    element.append(fieldset);
    return fieldset;
  };

  /** Registers the element that carries `control`'s refusal text, and describes the control by it. */
  const describe = (control: Control, describedBy: readonly string[], parent: HTMLElement): void => {
    controlCount += 1;
    const error = document.createElement('span');
    error.id = `${idPrefix}-error-${controlCount}`;
    control.setAttribute('aria-describedby', [...describedBy, error.id].join(' '));
    errors.set(control, error);
    parent.append(error);
  };

  /** A labelled native control on its own line, described by its own refusal text (and any further descriptions). */
  const labelled = <T extends HTMLInputElement | HTMLSelectElement>(
    parent: HTMLElement,
    name: string,
    control: T,
    describedBy: readonly string[] = [],
  ): T => {
    const line = document.createElement('div');
    const label = document.createElement('label');
    const caption = document.createElement('span');
    caption.textContent = `${name} `;
    control.setAttribute('aria-label', name);
    label.append(caption, control);
    line.append(label);
    describe(control, describedBy, label);
    parent.append(line);
    return control;
  };

  const input = (type: string): HTMLInputElement => {
    const control = document.createElement('input');
    control.type = type;
    return control;
  };

  const button = (parent: HTMLElement, text: string): HTMLButtonElement => {
    const control = document.createElement('button');
    control.type = 'button';
    control.textContent = text;
    parent.append(control);
    describe(control, [], parent);
    return control;
  };

  function syncOptions(control: HTMLSelectElement, entries: readonly (readonly [string, string])[]): void {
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
  }

  const clearRefusal = (control: Control): void => {
    control.removeAttribute('aria-invalid');
    const error = errors.get(control);
    if (error !== undefined) error.textContent = '';
  };

  const markRefusal = (control: Control, reason: string): void => {
    // A button is not an input that can be invalid; its refusal is the text it is described by.
    if (control.tagName !== 'BUTTON') control.setAttribute('aria-invalid', 'true');
    const error = errors.get(control);
    if (error !== undefined) error.textContent = reason;
  };

  /** Submits one command from `origin`; a refusal marks the control the refused field belongs to. */
  const submit = (
    origin: Control,
    command: PlaygroundConnectivityRuleAuthoringCommand,
    targets: Partial<Record<PlaygroundConnectivityRuleAuthoringField, Control>> = {},
    accepted: () => void = () => undefined,
  ): void => {
    clearRefusal(origin);
    for (const target of Object.values(targets)) clearRefusal(target);
    host.authorConnectivityRule(command, outcome => {
      if (outcome.ok) {
        accepted();
        return;
      }
      // A refused toggle leaves the rule as it was, so the checkbox shows the committed state again.
      if (origin instanceof HTMLInputElement && origin.type === 'checkbox') origin.checked = !origin.checked;
      markRefusal(targets[outcome.field] ?? origin, outcome.reason);
    });
  };

  // The catalogue: which rule is edited, a new rule, its position, and deleting it.
  const catalogueGroup = group('Rules');
  const editingSelect = labelled(catalogueGroup, 'Editing rule', document.createElement('select'));
  editingSelect.addEventListener('change', () => {
    editingRuleId = editingSelect.value;
    sync(false);
  });
  const newIdInput = labelled(catalogueGroup, 'New rule ID', input('text'));
  const newSourceSelect = labelled(catalogueGroup, 'New rule source shape', document.createElement('select'));
  const newTargetSelect = labelled(catalogueGroup, 'New rule target shape', document.createElement('select'));
  for (const control of [newIdInput, newSourceSelect, newTargetSelect]) {
    control.addEventListener('change', () => clearRefusal(control));
  }
  const createButton = button(catalogueGroup, 'Create rule');
  createButton.addEventListener('click', () => {
    const ruleId = newIdInput.value;
    submit(newIdInput, {
      kind: 'createConnectivityRule',
      ruleId,
      sourceShapeId: newSourceSelect.value === '' ? null : newSourceSelect.value,
      targetShapeId: newTargetSelect.value === '' ? null : newTargetSelect.value,
      // The active theme's connection stroke: the colour the canvas already paints an unmatched connection with.
      color: state?.snapshot.scene.theme.tokens['connection.stroke'] ?? '',
    }, {
      ruleId: newIdInput,
      sourceShapeId: newSourceSelect,
      targetShapeId: newTargetSelect,
      color: newIdInput,
    }, () => {
      editingRuleId = ruleId;
      newIdInput.value = '';
      sync(true);
    });
  });
  const moveButtons = (['up', 'down'] as const).map(direction => {
    const move = button(catalogueGroup, `Move rule ${direction}`);
    move.addEventListener('click', () => {
      submit(move, { kind: 'moveConnectivityRule', ruleId: editingRuleId, direction });
    });
    return move;
  });
  const deleteButton = button(catalogueGroup, 'Delete rule');
  deleteButton.addEventListener('click', () => {
    submit(deleteButton, { kind: 'deleteConnectivityRule', ruleId: editingRuleId });
  });

  // The edited rule: whether it applies and how strongly.
  const ruleGroup = group('Rule');
  const enabledInput = labelled(ruleGroup, 'Enabled', input('checkbox'));
  enabledInput.addEventListener('change', () => {
    submit(enabledInput, { kind: 'setConnectivityRuleEnabled', ruleId: editingRuleId, enabled: enabledInput.checked });
  });
  const priorityInput = labelled(ruleGroup, 'Priority', input('number'));
  priorityInput.step = '1';
  priorityInput.min = String(Number.MIN_SAFE_INTEGER);
  priorityInput.max = String(Number.MAX_SAFE_INTEGER);
  priorityInput.addEventListener('change', () => {
    // An empty or unparsable entry reaches the plan as NaN, so the one priority rule states the reason.
    const raw = priorityInput.value;
    const priority = raw.trim() === '' || priorityInput.validity?.badInput === true ? Number.NaN : Number(raw);
    submit(priorityInput, { kind: 'setConnectivityRulePriority', ruleId: editingRuleId, priority });
  });

  // The selector: the resolved shape at each endpoint, or any shape.
  const selectorGroup = group('Selector');
  const endpointControls = (['source', 'target'] as const).map(endpoint => {
    const control = labelled(
      selectorGroup, endpoint === 'source' ? 'Source shape' : 'Target shape', document.createElement('select'),
    );
    control.addEventListener('change', () => {
      submit(control, {
        kind: 'setConnectivityRuleEndpoint',
        ruleId: editingRuleId,
        endpoint,
        shapeId: control.value === '' ? null : control.value,
      });
    });
    return [endpoint, control] as const satisfies readonly [PlaygroundConnectivityRuleEndpoint, HTMLSelectElement];
  });

  // The appearance: one paint and the closed edge, marker and handle vocabularies.
  const appearanceGroup = group('Appearance');
  const paintText = document.createElement('p');
  paintText.id = `${idPrefix}-paint`;
  paintText.textContent = `${PLAYGROUND_CONNECTIVITY_PAINT_TEXT} The colour paints the edge, its marker and both `
    + 'handles.';
  const colourInput = labelled(appearanceGroup, 'Colour', input('text'), [paintText.id]);
  appearanceGroup.append(paintText);
  colourInput.addEventListener('change', () => {
    submit(colourInput, {
      kind: 'setConnectivityRuleAppearance', ruleId: editingRuleId, field: 'color', value: colourInput.value,
    });
  });
  const appearanceControls = (Object.keys(APPEARANCE_LABELS) as (keyof typeof APPEARANCE_LABELS)[]).map(field => {
    const control = labelled(appearanceGroup, APPEARANCE_LABELS[field], document.createElement('select'));
    syncOptions(control, PLAYGROUND_CONNECTIVITY_RULE_APPEARANCE_VOCABULARIES[field].map(value => [value, value] as const));
    control.addEventListener('change', () => {
      submit(control, { kind: 'setConnectivityRuleAppearance', ruleId: editingRuleId, field, value: control.value });
    });
    return [field, control] as const;
  });

  // The live connection trace of the selected route.
  const traceGroup = group('Connection trace');
  const traceRouteSelect = labelled(traceGroup, 'Trace connection', document.createElement('select'));
  traceRouteSelect.addEventListener('change', () => {
    if (traceRouteSelect.value !== '') host.selectRoute(traceRouteSelect.value);
  });
  const winnerOrder = document.createElement('p');
  winnerOrder.setAttribute('aria-label', 'Winner order');
  winnerOrder.textContent = 'Winner order: '
    + `${DESIGNER_CONNECTIVITY_RULE_PRECEDENCE.map(entry => PRECEDENCE_TEXT[entry]).join(', then ')}.`;
  const matchedRules = document.createElement('ol');
  matchedRules.setAttribute('aria-label', 'Matched rules');
  const connectionOutcome = document.createElement('p');
  connectionOutcome.setAttribute('aria-label', 'Connection outcome');
  connectionOutcome.setAttribute('aria-live', 'polite');
  const resolvedPaint = document.createElement('ul');
  resolvedPaint.setAttribute('aria-label', 'Resolved paint');
  const paintSummary = document.createElement('p');
  paintSummary.setAttribute('aria-label', 'Paint summary');
  const connectionDiagnostics = document.createElement('ul');
  connectionDiagnostics.setAttribute('aria-label', 'Connection diagnostics');
  traceGroup.append(winnerOrder, matchedRules, connectionOutcome, resolvedPaint, paintSummary, connectionDiagnostics);

  const lines = (list: HTMLElement, texts: readonly string[]): void => {
    list.replaceChildren(...texts.map(text => {
      const item = document.createElement('li');
      item.textContent = text;
      return item;
    }));
  };

  /** The paint each rendered part of `route` carries, read from what the renderers consume. */
  const paintOf = (
    current: ConnectivityRuleAuthoringPanelState<TStep>,
    route: WorkflowRendererRoute<TStep>,
  ): readonly (readonly [string, string])[] => {
    const { scene } = current.snapshot;
    const portColour = (portId: string): string => {
      for (const node of scene.nodes) {
        const port = node.ports.find(candidate => candidate.id === portId);
        if (port !== undefined) return (port.connectionAppearance ?? route.connectionAppearance).color;
      }
      return route.connectionAppearance.color;
    };
    return [
      ['Edge', route.connectionAppearance.color],
      ...(route.connectionAppearance.marker.form === 'none'
        ? []
        : [['Marker', projectDesignerThemeConnectionMarker(scene.theme, route).stroke] as const]),
      ['Source handle', portColour(route.sourcePortId)],
      ['Target handle', portColour(route.targetPortId)],
    ];
  };

  /** Shows the selected route's compiled connection trace; there is always an outcome, never a blank. */
  const syncTrace = (current: ConnectivityRuleAuthoringPanelState<TStep>): void => {
    const { scene } = current.snapshot;
    const levelRoutes = scene.routes.filter(route => pathsEqual(route.workflowPath, current.workflowPath));
    const selection = current.snapshot.state.selection;
    const atLevel = [...(selection.focus === undefined ? [] : [selection.focus]), ...selection.routes]
      .find(identity => identity.kind === 'route' && pathsEqual(identity.workflowPath, current.workflowPath)
        && levelRoutes.some(route => route.id === identity.id));
    const route = levelRoutes.find(candidate => candidate.id === atLevel?.id);
    syncOptions(traceRouteSelect, [
      ...(route === undefined ? [['', 'Choose a connection to trace'] as const] : []),
      ...levelRoutes.map(candidate => [candidate.id, candidate.accessibleName || candidate.id] as const),
    ]);
    traceRouteSelect.value = route?.id ?? '';
    if (route === undefined) {
      lines(matchedRules, ['Choose a connection to see the rules that matched it.']);
      connectionOutcome.textContent = 'No connection is selected.';
      lines(resolvedPaint, ['No connection is selected.']);
      paintSummary.textContent = '';
      lines(connectionDiagnostics, ['No connection is selected.']);
      return;
    }
    const trace = route.connectionTrace;
    const winner = trace.winner;
    lines(matchedRules, trace.matches.length === 0
      ? ['No enabled rule matched this connection.']
      : trace.matches.map(match => `${match.ruleId} — priority ${match.priority}, endpoint specificity `
        + `${match.endpointSpecificity}, declaration index ${match.declarationIndex} — `
        + (winner !== null && winner.ruleId === match.ruleId && winner.declarationIndex === match.declarationIndex
          ? 'winner'
          : `competing, lost to "${winner?.ruleId ?? ''}"`)));
    connectionOutcome.textContent = winner !== null
      ? `Winner: "${winner.ruleId}" paints this connection.`
      : 'No winner: the theme fallback appearance applies (the active theme\'s connection.stroke, orthogonal solid '
        + 'edge, closed-triangle marker at the end, circle handles).';
    const paint = paintOf(current, route);
    lines(resolvedPaint, paint.map(([part, colour]) => `${part}: ${colour}`));
    const colours = new Set(paint.map(([, colour]) => colour));
    const parts = paint.map(([part]) => part.toLowerCase());
    const partList = `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`;
    paintSummary.textContent = colours.size === 1
      ? `One colour, ${paint[0]![1]}, paints the ${partList}.`
      : `The ${partList} are painted in ${colours.size} different colours.`;
    const diagnostics = scene.diagnostics.filter(diagnostic => diagnostic.routeId === route.id
      && pathsEqual(diagnostic.workflowPath, route.workflowPath)
      && designerDiagnosticCatalogEntry(diagnostic.code)?.topicId === 'connectivity');
    lines(connectionDiagnostics, diagnostics.length === 0
      ? ['No connectivity diagnostics for this connection.']
      : diagnostics.map(diagnostic => `${diagnostic.code}: ${diagnostic.safeMessage}`));
  };

  /** Re-shows the committed profile; a new profile also clears refusals, since their controls now show it. */
  const sync = (force: boolean): void => {
    if (state === null) return;
    const current = state;
    const profile = current.snapshot.state.profile;
    const rules = profile.connectivityRules;
    if (!rules.some(rule => rule.id === editingRuleId)) editingRuleId = rules[0]?.id ?? '';
    if (!force && synced !== null && synced.state === current && synced.editingRuleId === editingRuleId) return;
    if (synced === null || synced.state.snapshot.state.profile !== profile) {
      for (const control of errors.keys()) clearRefusal(control);
    }
    synced = { state: current, editingRuleId };

    syncOptions(editingSelect, rules.length === 0
      ? [['', 'No rule — create one to edit it']]
      : rules.map((rule, index) => [
          rule.id,
          `${index + 1}. ${rule.id} (${rule.selector.sourceShapeId ?? 'any'} → ${rule.selector.targetShapeId ?? 'any'}`
            + `${rule.enabled ? '' : ', disabled'})`,
        ] as const));
    editingSelect.value = editingRuleId;
    const rule = rules.find(candidate => candidate.id === editingRuleId);

    const shapeChoices: readonly (readonly [string, string])[] = [
      ['', 'any shape'],
      ...Object.keys(profile.shapes).sort().map(id => [id, id] as const),
    ];
    for (const control of [newSourceSelect, newTargetSelect]) syncOptions(control, shapeChoices);
    for (const [endpoint, control] of endpointControls) {
      syncOptions(control, shapeChoices);
      control.value = (endpoint === 'source' ? rule?.selector.sourceShapeId : rule?.selector.targetShapeId) ?? '';
    }
    const ruleControls: Control[] = [
      deleteButton, ...moveButtons, enabledInput, priorityInput, colourInput,
      ...endpointControls.map(([, control]) => control), ...appearanceControls.map(([, control]) => control),
    ];
    for (const control of ruleControls) control.disabled = rule === undefined;
    enabledInput.checked = rule?.enabled ?? false;
    priorityInput.value = rule === undefined ? '' : String(rule.priority);
    colourInput.value = rule?.appearance.color ?? '';
    for (const [field, control] of appearanceControls) {
      const appearance = rule?.appearance;
      control.value = appearance === undefined
        ? ''
        : {
            edgePath: appearance.edge.path,
            edgeStroke: appearance.edge.stroke,
            markerForm: appearance.marker.form,
            markerPlacement: appearance.marker.placement,
            sourceHandleForm: appearance.sourceHandle.form,
            targetHandleForm: appearance.targetHandle.form,
          }[field];
    }
    syncTrace(current);
  };

  return Object.freeze({
    element,
    update: (next: ConnectivityRuleAuthoringPanelState<TStep>): void => {
      if (state !== null && state.snapshot === next.snapshot && pathsEqual(state.workflowPath, next.workflowPath)) return;
      state = next;
      sync(false);
    },
    announce,
  });
};
