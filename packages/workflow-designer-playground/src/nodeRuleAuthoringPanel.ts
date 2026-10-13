/**
 * Story 9.8 — the Node rule authoring panel the Node Rule Studio shows above the live canvas, and the live resolution
 * trace of the selected step. Internal: the workspace owns it and no public entry re-exports it.
 *
 * Every affordance is a native, labelled `<input>`, `<select>`, `<textarea>` or `<button>`. Matcher and result
 * controls are the published `DESIGNER_NODE_RULE_MATCH_FIELDS` / `DESIGNER_NODE_RULE_RESULT_FIELDS`; the classifier
 * states `DESIGNER_PROFILE_LIMITS.maxExpressionBytes`. A refused value stays visible in its control, which says
 * `aria-invalid` and is described by the reason; nothing is applied. Controls are created once and reused, so the
 * control a user just operated keeps focus after the edit re-renders the panel.
 *
 * The trace is the compiler's own `classificationTrace` for the selected step — matches in winner order, the winner
 * or the fallback — plus the step's diagnostics from the node-rules catalogue topic. Nothing is re-derived here.
 */
import {
  DESIGNER_NODE_RULE_MATCH_FIELDS,
  DESIGNER_NODE_RULE_PRECEDENCE,
  DESIGNER_NODE_RULE_RESULT_FIELDS,
  DESIGNER_PROFILE_LIMITS,
  designerDiagnosticCatalogEntry,
  type DesignerNodeRuleFallbackReason,
  type DesignerProfileJsonValue,
  type WorkflowStep,
} from '@beehexa/workflow-designer-core';
import type {
  PlaygroundNodeRuleAuthoringCommand,
  PlaygroundNodeRuleAuthoringField,
} from './nodeRuleAuthoring.js';
import type { PlaygroundResolvedSnapshot } from './playgroundSession.js';

export type NodeRuleAuthoringOutcome =
  | Readonly<{ readonly ok: true }>
  | Readonly<{ readonly ok: false; readonly reason: string; readonly field: PlaygroundNodeRuleAuthoringField }>;

export interface NodeRuleAuthoringPanelHost {
  /** Applies one command; `onOutcome` runs inside the transaction, before its settlement is observable. */
  readonly authorNodeRule: (
    command: PlaygroundNodeRuleAuthoringCommand,
    onOutcome: (outcome: NodeRuleAuthoringOutcome) => void,
  ) => void;
  /** Makes the step at the active workflow level the workspace selection; selection is not an edit. */
  readonly selectStep: (nodeId: string) => void;
}

export interface NodeRuleAuthoringPanelState<TStep extends WorkflowStep> {
  readonly snapshot: PlaygroundResolvedSnapshot<TStep>;
  /** The active workflow level: the steps the trace may target. */
  readonly workflowPath: readonly string[];
}

export interface NodeRuleAuthoringPanel<TStep extends WorkflowStep> {
  readonly element: HTMLElement;
  readonly update: (state: NodeRuleAuthoringPanelState<TStep>) => void;
  readonly announce: (message: string) => void;
}

type Control = HTMLInputElement | HTMLSelectElement | HTMLButtonElement | HTMLTextAreaElement;

const PRECEDENCE_TEXT: Readonly<Record<typeof DESIGNER_NODE_RULE_PRECEDENCE[number], string>> = Object.freeze({
  'priority:desc': 'priority (highest first)',
  'specificity:desc': 'specificity (highest first)',
  'declarationIndex:asc': 'declaration index (lowest first)',
  'ruleId:asc': 'rule ID (A to Z)',
});
const FALLBACK_TEXT: Readonly<Record<DesignerNodeRuleFallbackReason, string>> = Object.freeze({
  'no-match': 'no enabled rule matched this step',
  'invalid-rule': 'a rule that applies to this step is invalid',
  'evaluation-failed': 'a rule that applies to this step could not be evaluated',
});
const ROOT_STEP_CHOICES: readonly (readonly [string, string])[] = Object.freeze([
  ['', 'any (not matched)'],
  ['true', 'true'],
  ['false', 'false'],
] as const);
const CLASSIFIER_BOUNDS = `A bounded JSONata expression of at most ${DESIGNER_PROFILE_LIMITS.maxExpressionBytes} UTF-8 `
  + `bytes (${DESIGNER_PROFILE_LIMITS.maxTotalExpressionBytes} across all JSONata rules, at most `
  + `${DESIGNER_PROFILE_LIMITS.maxJsonataRules} JSONata rules). It returns a classification such as `
  + '{"shapeId": "default"}; a failed evaluation falls back to the unknown shape and is shown in the trace.';

const pathsEqual = (left: readonly string[], right: readonly string[]): boolean =>
  left.length === right.length && left.every((segment, index) => segment === right[index]);

/** A matcher value as a text control shows it: a string as itself, any other JSON value as JSON. */
const matcherText = (value: DesignerProfileJsonValue | undefined): string =>
  value === undefined ? '' : typeof value === 'string' ? value : JSON.stringify(value);

let panelInstance = 0;

export const createNodeRuleAuthoringPanel = <TStep extends WorkflowStep>(
  document: Document,
  host: NodeRuleAuthoringPanelHost,
): NodeRuleAuthoringPanel<TStep> => {
  panelInstance += 1;
  const idPrefix = `playground-node-rule-authoring-${panelInstance}`;
  let controlCount = 0;
  let state: NodeRuleAuthoringPanelState<TStep> | null = null;
  let editingRuleId = '';
  let synced: Readonly<{ state: NodeRuleAuthoringPanelState<TStep>; editingRuleId: string }> | null = null;
  const errors = new Map<Control, HTMLElement>();

  const element = document.createElement('section');
  element.setAttribute('role', 'region');
  element.setAttribute('aria-label', 'Node rule authoring');
  const heading = document.createElement('h2');
  heading.textContent = 'Node rule authoring';
  const status = document.createElement('p');
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  status.setAttribute('aria-label', 'Node rule authoring status');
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
  const labelled = <T extends HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(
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
    command: PlaygroundNodeRuleAuthoringCommand,
    targets: Partial<Record<PlaygroundNodeRuleAuthoringField, Control>> = {},
    accepted: () => void = () => undefined,
  ): void => {
    clearRefusal(origin);
    for (const target of Object.values(targets)) clearRefusal(target);
    host.authorNodeRule(command, outcome => {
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
  const newKindSelect = labelled(catalogueGroup, 'New rule kind', document.createElement('select'));
  syncOptions(newKindSelect, [['simple', 'simple'], ['jsonata', 'jsonata']]);
  newIdInput.addEventListener('change', () => clearRefusal(newIdInput));
  newKindSelect.addEventListener('change', () => clearRefusal(newKindSelect));
  const createButton = button(catalogueGroup, 'Create rule');
  createButton.addEventListener('click', () => {
    const ruleId = newIdInput.value;
    submit(newIdInput, { kind: 'createNodeRule', ruleId, matcherKind: newKindSelect.value }, {
      ruleId: newIdInput,
      matcherKind: newKindSelect,
    }, () => {
      editingRuleId = ruleId;
      newIdInput.value = '';
      sync(true);
    });
  });
  const moveButtons = (['up', 'down'] as const).map(direction => {
    const move = button(catalogueGroup, `Move rule ${direction}`);
    move.addEventListener('click', () => {
      submit(move, { kind: 'moveNodeRule', ruleId: editingRuleId, direction });
    });
    return move;
  });
  const deleteButton = button(catalogueGroup, 'Delete rule');
  deleteButton.addEventListener('click', () => {
    submit(deleteButton, { kind: 'deleteNodeRule', ruleId: editingRuleId });
  });

  // The edited rule: whether it applies and how strongly.
  const ruleGroup = group('Rule');
  const enabledInput = labelled(ruleGroup, 'Enabled', input('checkbox'));
  enabledInput.addEventListener('change', () => {
    submit(enabledInput, { kind: 'setNodeRuleEnabled', ruleId: editingRuleId, enabled: enabledInput.checked });
  });
  const priorityInput = labelled(ruleGroup, 'Priority', input('number'));
  priorityInput.step = '1';
  priorityInput.min = String(Number.MIN_SAFE_INTEGER);
  priorityInput.max = String(Number.MAX_SAFE_INTEGER);
  priorityInput.addEventListener('change', () => {
    // An empty or unparsable entry reaches the plan as NaN, so the one priority rule states the reason.
    const raw = priorityInput.value;
    const priority = raw.trim() === '' || priorityInput.validity?.badInput === true ? Number.NaN : Number(raw);
    submit(priorityInput, { kind: 'setNodeRulePriority', ruleId: editingRuleId, priority });
  });

  // A simple rule: exact declared-field matchers and the classification it resolves to.
  const matcherGroup = group('Matcher');
  const matcherControls = DESIGNER_NODE_RULE_MATCH_FIELDS.map(field => {
    const control = field === 'rootStep'
      ? labelled(matcherGroup, `Match ${field}`, document.createElement('select'))
      : labelled(matcherGroup, `Match ${field}`, input('text'));
    control.addEventListener('change', () => {
      const raw = control.value;
      if (raw === '') {
        submit(control, { kind: 'removeNodeRuleMatcherField', ruleId: editingRuleId, field });
        return;
      }
      if (field !== 'rootStep') {
        submit(control, { kind: 'setNodeRuleMatcherField', ruleId: editingRuleId, field, value: raw });
      } else if (raw === 'true' || raw === 'false') {
        submit(control, { kind: 'setNodeRuleMatcherField', ruleId: editingRuleId, field, value: raw === 'true' });
      }
      // Any other rootStep option is the non-boolean value the profile already carries: re-selecting it is no edit.
    });
    return [field, control] as const;
  });
  const resultGroup = group('Result');
  const resultControls = DESIGNER_NODE_RULE_RESULT_FIELDS.map(field => {
    const control = field === 'shapeId'
      ? labelled(resultGroup, 'Result shape', document.createElement('select'))
      : labelled(resultGroup, `Result ${field}`, input('text'));
    control.addEventListener('change', () => {
      const value = control.value === '' && field !== 'shapeId' ? null : control.value;
      submit(control, { kind: 'setNodeRuleResultField', ruleId: editingRuleId, field, value });
    });
    return [field, control] as const;
  });

  // A JSONata rule: its bounded classifier.
  const classifierGroup = group('JSONata classifier');
  const classifierBounds = document.createElement('p');
  classifierBounds.id = `${idPrefix}-classifier-bounds`;
  classifierBounds.textContent = CLASSIFIER_BOUNDS;
  const classifierInput = labelled(
    classifierGroup, 'JSONata classifier', document.createElement('textarea'), [classifierBounds.id],
  );
  classifierInput.rows = 4;
  classifierGroup.append(classifierBounds);
  classifierInput.addEventListener('change', () => {
    submit(classifierInput, { kind: 'setNodeRuleClassifier', ruleId: editingRuleId, expression: classifierInput.value });
  });

  // The live resolution trace of the selected step.
  const traceGroup = group('Resolution trace');
  const traceStepSelect = labelled(traceGroup, 'Trace step', document.createElement('select'));
  traceStepSelect.addEventListener('change', () => {
    if (traceStepSelect.value !== '') host.selectStep(traceStepSelect.value);
  });
  const winnerOrder = document.createElement('p');
  winnerOrder.setAttribute('aria-label', 'Winner order');
  winnerOrder.textContent = `Winner order: ${DESIGNER_NODE_RULE_PRECEDENCE.map(entry => PRECEDENCE_TEXT[entry]).join(', then ')}.`;
  const matchedRules = document.createElement('ol');
  matchedRules.setAttribute('aria-label', 'Matched rules');
  const traceOutcome = document.createElement('p');
  traceOutcome.setAttribute('aria-label', 'Trace outcome');
  traceOutcome.setAttribute('aria-live', 'polite');
  const traceDiagnostics = document.createElement('ul');
  traceDiagnostics.setAttribute('aria-label', 'Trace diagnostics');
  traceGroup.append(winnerOrder, matchedRules, traceOutcome, traceDiagnostics);

  const lines = (list: HTMLElement, texts: readonly string[]): void => {
    list.replaceChildren(...texts.map(text => {
      const item = document.createElement('li');
      item.textContent = text;
      return item;
    }));
  };

  /** Shows the selected step's compiled classification trace; there is always an outcome, never a blank. */
  const syncTrace = (current: NodeRuleAuthoringPanelState<TStep>): void => {
    const { scene } = current.snapshot;
    const levelNodes = scene.nodes.filter(node => pathsEqual(node.workflowPath, current.workflowPath));
    const selection = current.snapshot.state.selection;
    const atLevel = [...(selection.focus === undefined ? [] : [selection.focus]), ...selection.nodes]
      .find(identity => identity.kind === 'node' && pathsEqual(identity.workflowPath, current.workflowPath)
        && levelNodes.some(node => node.id === identity.id));
    const node = levelNodes.find(candidate => candidate.id === atLevel?.id);
    syncOptions(traceStepSelect, [
      ...(node === undefined ? [['', 'Choose a step to trace'] as const] : []),
      ...levelNodes.map(candidate => [candidate.id, candidate.visualLabel || candidate.id] as const),
    ]);
    traceStepSelect.value = node?.id ?? '';
    if (node === undefined) {
      lines(matchedRules, ['Choose a step to see the rules that matched it.']);
      traceOutcome.textContent = 'No step is selected.';
      lines(traceDiagnostics, ['No step is selected.']);
      return;
    }
    const trace = node.classificationTrace;
    const winner = trace.winner;
    lines(matchedRules, trace.matches.length === 0
      ? ['No enabled rule matched this step.']
      : trace.matches.map(match => `${match.ruleId} (${match.matcherKind}) — priority ${match.priority}, `
        + `specificity ${match.specificity}, declaration index ${match.declarationIndex}`
        + (winner !== null && winner.ruleId === match.ruleId && winner.declarationIndex === match.declarationIndex
          ? ' — winner'
          : '')));
    const shapeId = node.classification.shapeId;
    traceOutcome.textContent = winner !== null
      ? `Winner: "${winner.ruleId}"; the step resolves to shape "${shapeId}".`
      : trace.fallback !== null
        ? `No winner: fallback shape "${trace.fallback.shapeId}" (${trace.fallback.reason}) because `
          + `${FALLBACK_TEXT[trace.fallback.reason]}.`
        : `The step resolves to shape "${shapeId}".`;
    const diagnostics = scene.diagnostics.filter(diagnostic => diagnostic.sourceStepIdentity === node.id
      && pathsEqual(diagnostic.workflowPath, node.workflowPath)
      && designerDiagnosticCatalogEntry(diagnostic.code)?.topicId === 'node-rules');
    lines(traceDiagnostics, diagnostics.length === 0
      ? ['No node-rule diagnostics for this step.']
      : diagnostics.map(diagnostic => {
          const ruleId = diagnostic.safeDetails.ruleId;
          return `${diagnostic.code}: ${diagnostic.safeMessage}${typeof ruleId === 'string' ? ` (rule "${ruleId}")` : ''}`;
        }));
  };

  /** Re-shows the committed profile; a new profile also clears refusals, since their controls now show it. */
  const sync = (force: boolean): void => {
    if (state === null) return;
    const current = state;
    const profile = current.snapshot.state.profile;
    const rules = profile.nodeRules;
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
          `${index + 1}. ${rule.id} (${rule.classifier === undefined ? 'simple' : 'jsonata'}`
            + `${rule.enabled ? '' : ', disabled'})`,
        ] as const));
    editingSelect.value = editingRuleId;
    const index = rules.findIndex(rule => rule.id === editingRuleId);
    const rule = rules[index];
    for (const control of [deleteButton, enabledInput, priorityInput]) control.disabled = rule === undefined;
    moveButtons[0]!.disabled = rule === undefined;
    moveButtons[1]!.disabled = rule === undefined;
    enabledInput.checked = rule?.enabled ?? false;
    priorityInput.value = rule === undefined ? '' : String(rule.priority);

    const simple = rule !== undefined && rule.classifier === undefined;
    matcherGroup.hidden = !simple;
    resultGroup.hidden = !simple;
    classifierGroup.hidden = rule?.classifier === undefined;
    const matcher = (simple ? rule.matcher : {}) as Readonly<Record<string, DesignerProfileJsonValue>>;
    for (const [field, control] of matcherControls) {
      const value = matcher[field];
      if (control instanceof HTMLSelectElement) {
        const text = matcherText(value);
        syncOptions(control, typeof value === 'boolean' || value === undefined
          ? ROOT_STEP_CHOICES
          : [...ROOT_STEP_CHOICES, [text, `${text} (not true or false)`]]);
        control.value = text;
      } else {
        control.value = matcherText(value);
      }
      control.disabled = !simple;
    }
    const shapeIds = Object.keys(profile.shapes).sort();
    for (const [field, control] of resultControls) {
      const value = simple ? rule.result?.[field] : undefined;
      if (control instanceof HTMLSelectElement) syncOptions(control, shapeIds.map(id => [id, id] as const));
      control.value = value ?? '';
      control.disabled = !simple;
    }
    classifierInput.value = rule?.classifier?.expression ?? '';
    classifierInput.disabled = rule?.classifier === undefined;
    syncTrace(current);
  };

  return Object.freeze({
    element,
    update: (next: NodeRuleAuthoringPanelState<TStep>): void => {
      if (state !== null && state.snapshot === next.snapshot && pathsEqual(state.workflowPath, next.workflowPath)) return;
      state = next;
      sync(false);
    },
    announce,
  });
};
