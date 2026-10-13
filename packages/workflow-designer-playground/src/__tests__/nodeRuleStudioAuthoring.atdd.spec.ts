// @vitest-environment jsdom
/// <reference lib="dom" />
/**
 * Story 9.8 — author node classification rules and see the trace.
 *
 * Proved at the DOM through the public workspace: real sessions (studio, composition, history), the real vanilla
 * renderer on the canvas, the real core compiler and its isolated JSONata evaluator, and the Node rule authoring
 * controls a keyboard user actually reaches. Matcher fields are the published `DESIGNER_NODE_RULE_MATCH_FIELDS`,
 * the trace is the compiler's own `classificationTrace` in `DESIGNER_NODE_RULE_PRECEDENCE` order, every accepted
 * edit is exactly ONE history entry, every invalid value is refused at the control with its reason, and a failed
 * JSONata evaluation shows its fallback and diagnostic instead of a blank result.
 */
import { afterEach, beforeEach, describe, expect, test, vi, type Mock } from 'vitest';
import {
  DESIGNER_NODE_RULE_MATCH_FIELDS,
  DESIGNER_NODE_RULE_RESULT_FIELDS,
  DESIGNER_PROFILE_LIMITS,
  compileDesignerProfile,
  defineWorkflowInteractionHandlers,
  deriveWorkflowInteractionAvailability,
  exportDesignerProfileYaml,
  type DesignerRegistration,
  type WorkflowDefinition,
  type WorkflowDesign,
  type WorkflowDesignerFacade,
  type WorkflowStep,
} from '@beehexa/workflow-designer-core';
import * as playground from '../index.js';

type Row = Readonly<Record<string, unknown>>;

interface TestStep extends WorkflowStep {
  readonly id: string;
  readonly name: string;
  readonly rootStep?: boolean;
}

const ROOT = 'order-flow';
const ROUTE_KEY = '$playground.sample-route';
/** Catastrophic backtracking: the isolated evaluator reaps it at its deadline (Story 1.7's own fixture shape). */
const SLOW_EXPRESSION = `$replace("${'a'.repeat(26)}b", /(a+)+c/, "x")`;
const INVALID_EXPRESSION = '{"shapeId": ';

const profile = (): Row => ({
  schemaVersion: 1,
  metadata: { id: 'story-9-8', name: 'Node rule authoring' },
  activeThemeId: 'light',
  themes: {},
  tokens: {},
  shapes: {
    default: { geometry: 'rectangle', sizing: { mode: 'fixed', width: 200, height: 80 } },
    unknown: { geometry: 'rectangle', sizing: { mode: 'fixed', width: 200, height: 80 } },
    entry: { geometry: 'ellipse', sizing: { mode: 'fixed', width: 160, height: 80 } },
    card: { geometry: 'hexagon', sizing: { mode: 'fixed', width: 180, height: 90 } },
  },
  nodeRules: [
    { id: 'root-entry', enabled: true, priority: 10, matcher: { rootStep: true }, result: { shapeId: 'entry' } },
    {
      id: 'receive-card',
      enabled: true,
      priority: 10,
      matcher: { id: 'receive', rootStep: true },
      result: { shapeId: 'card', semanticRole: 'intake' },
    },
    { id: 'ship-card', enabled: true, priority: 5, matcher: { id: 'ship' }, result: { shapeId: 'card' } },
  ],
  connectivityRules: [],
  canvas: {},
  sampleWorkflows: [],
});

const workflow = (): WorkflowDefinition<TestStep> => ({
  id: ROOT,
  name: 'Order flow',
  steps: [
    { id: 'receive', name: 'Receive order', rootStep: true, next: { routeKey: ROUTE_KEY, routes: { ok: 'ship' } } },
    { id: 'ship', name: 'Ship order' },
  ],
});

const design = (): WorkflowDesign => ({ schemaVersion: 1, workflowPath: [ROOT], nodes: {}, edges: {} });

const registrations: readonly DesignerRegistration[] = Object.freeze([Object.freeze({
  hostId: 'story-9-8',
  routeId: ROOT,
  protocolVersion: 1,
  adapter: Object.freeze({ id: 'story-9-8-adapter', protocolVersion: 1, capabilities: Object.freeze([]) }),
})]);

const handlers = defineWorkflowInteractionHandlers({});
const availability = deriveWorkflowInteractionAvailability(handlers, {
  moveNode: false,
  resizeNode: false,
  editWaypoints: false,
  editNodeStyle: false,
  editEdgeStyle: false,
  collapseWorkflow: false,
});

const facadeFor = (currentDesign: () => WorkflowDesign) => {
  const writes = { applyDesign: vi.fn(), resetDesign: vi.fn(), relayout: vi.fn() };
  const designer = {
    getCurrentDesign: currentDesign,
    ...writes,
    focus: vi.fn(),
    navigate: vi.fn(),
    getInteractionAvailability: () => availability,
    dispose: vi.fn(),
  } as unknown as WorkflowDesignerFacade;
  return { designer, writes };
};

const mounted: Array<() => void> = [];
let resizeObserverDescriptor: PropertyDescriptor | undefined;
let bboxDescriptor: PropertyDescriptor | undefined;

beforeEach(() => {
  resizeObserverDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'ResizeObserver');
  Object.defineProperty(globalThis, 'ResizeObserver', {
    configurable: true,
    writable: true,
    value: class {
      public observe(): void {}
      public unobserve(): void {}
      public disconnect(): void {}
    },
  });
  bboxDescriptor = Object.getOwnPropertyDescriptor(SVGElement.prototype, 'getBBox');
  Object.defineProperty(SVGElement.prototype, 'getBBox', {
    configurable: true,
    value: () => ({ x: 0, y: 0, width: 40, height: 12 }),
  });
});

afterEach(() => {
  while (mounted.length > 0) mounted.pop()!();
  if (resizeObserverDescriptor === undefined) Reflect.deleteProperty(globalThis, 'ResizeObserver');
  else Object.defineProperty(globalThis, 'ResizeObserver', resizeObserverDescriptor);
  if (bboxDescriptor === undefined) Reflect.deleteProperty(SVGElement.prototype, 'getBBox');
  else Object.defineProperty(SVGElement.prototype, 'getBBox', bboxDescriptor);
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

interface Mounted {
  readonly history: playground.PlaygroundWorkspaceHistorySession<TestStep>;
  readonly container: HTMLElement;
  readonly workspace: playground.PlaygroundWorkspaceMount<TestStep>;
  readonly writes: Readonly<Record<'applyDesign' | 'resetDesign' | 'relayout', Mock>>;
}

const mountStudio = async (
  initialDestination: playground.PlaygroundWorkspaceDestinationId = 'node-rule-studio',
): Promise<Mounted> => {
  const studio = playground.createPlaygroundProfileStudioSession<TestStep>({
    profile: profile(), workflow: workflow(), design: design(), registrations, initialFocus: { kind: 'theme' },
  });
  const composition = playground.createSampleWorkflowCompositionSession<TestStep>({
    profile: compileDesignerProfile(profile()), workflow: workflow(), design: design(), registrations,
  });
  expect((await studio.open()).ok).toBe(true);
  expect((await composition.open()).ok).toBe(true);
  const history = playground.createPlaygroundWorkspaceHistorySession<TestStep>({
    profileStudioSession: studio, compositionSession: composition, historyLimit: 100,
  });
  const { designer, writes } = facadeFor(() => history.getView().snapshot.state.design);
  const container = document.createElement('main');
  document.body.append(container);
  const workspace = playground.mountPlaygroundWorkspace<TestStep>({
    container,
    studioSession: studio,
    compositionSession: composition,
    historySession: history,
    renderers: {
      adapters: { vanilla: playground.createVanillaPlaygroundRendererAdapter<TestStep>({ designer, handlers }) },
      initialMode: 'vanilla',
    },
    initialDestination,
    initialViewportWidth: 1_280,
  });
  mounted.push(() => {
    workspace.dispose();
    container.remove();
  });
  await workspace.settleRenderer();
  return { history, container, workspace, writes };
};

const ruleRegion = (container: HTMLElement): HTMLElement => {
  const region = Array.from(container.querySelectorAll<HTMLElement>('[role="region"]'))
    .find(element => element.getAttribute('aria-label') === 'Node rule authoring');
  expect(region, 'the Node Rule Studio publishes one Node rule authoring region').toBeDefined();
  return region!;
};

const control = <T extends HTMLElement = HTMLInputElement>(container: HTMLElement, label: string): T => {
  const found = Array.from(ruleRegion(container).querySelectorAll<HTMLElement>('input, select, button, textarea'))
    .find(element => (element.getAttribute('aria-label') ?? element.textContent?.trim()) === label);
  expect(found, `node rule control "${label}"`).toBeDefined();
  return found as T;
};

const labelled = (container: HTMLElement, label: string): HTMLElement => {
  const found = Array.from(ruleRegion(container).querySelectorAll<HTMLElement>('[aria-label]'))
    .find(element => element.getAttribute('aria-label') === label);
  expect(found, `node rule element "${label}"`).toBeDefined();
  return found!;
};

const statusOf = (container: HTMLElement): HTMLElement => {
  const status = labelled(container, 'Node rule authoring status');
  expect(status.getAttribute('role')).toBe('status');
  return status;
};

/** The text a control is described by. */
const descriptionOf = (container: HTMLElement, label: string): string => {
  const element = control<HTMLElement>(container, label);
  const ids = (element.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean);
  return ids.map(id => element.ownerDocument.getElementById(id)?.textContent ?? '').join(' ').trim();
};

/** The reason a control carries for its refusal: aria-invalid plus the text it is described by. */
const refusalOf = (container: HTMLElement, label: string): string | null =>
  control<HTMLElement>(container, label).getAttribute('aria-invalid') === 'true' ? descriptionOf(container, label) : null;

/** Keyboard path: focus the native control, set its value, commit it, wait for the edit and the canvas. */
const commit = async (mount: Mounted, label: string, value: string): Promise<void> => {
  const element = control<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(mount.container, label);
  element.focus();
  expect(document.activeElement).toBe(element);
  element.value = value;
  element.dispatchEvent(new Event('input', { bubbles: true }));
  element.dispatchEvent(new Event('change', { bubbles: true }));
  await mount.workspace.settleAuthoring();
};

/** Buttons and the Enabled checkbox: Enter/Space on a focused native control activates it as a click. */
const press = async (mount: Mounted, label: string): Promise<void> => {
  const element = control<HTMLButtonElement | HTMLInputElement>(mount.container, label);
  element.focus();
  element.click();
  await mount.workspace.settleAuthoring();
};

const createRule = async (mount: Mounted, id: string, kind: 'simple' | 'jsonata'): Promise<void> => {
  await commit(mount, 'New rule ID', id);
  await commit(mount, 'New rule kind', kind);
  await press(mount, 'Create rule');
};

const depth = (mount: Mounted): number => mount.history.getView().undoDepth;
const rules = (mount: Mounted) => mount.history.getView().snapshot.state.profile.nodeRules;
const ruleIds = (mount: Mounted): string[] => rules(mount).map(rule => rule.id);
const bytes = (mount: Mounted): string =>
  new TextDecoder().decode(exportDesignerProfileYaml(mount.history.getView().snapshot.state.profile));
const optionValues = (select: HTMLSelectElement): string[] => Array.from(select.options).map(option => option.value);

/** The trace as the region shows it: one line per matched rule, the outcome, the diagnostics and the order. */
interface ShownTrace {
  readonly matches: readonly string[];
  readonly outcome: string;
  readonly diagnostics: readonly string[];
  readonly order: string;
}

const traceOf = (container: HTMLElement): ShownTrace => ({
  matches: Array.from(labelled(container, 'Matched rules').querySelectorAll('li'))
    .map(item => item.textContent?.trim() ?? ''),
  outcome: labelled(container, 'Trace outcome').textContent?.trim() ?? '',
  diagnostics: Array.from(labelled(container, 'Trace diagnostics').querySelectorAll('li'))
    .map(item => item.textContent?.trim() ?? ''),
  order: labelled(container, 'Winner order').textContent?.trim() ?? '',
});

describe('Story 9.8 — author node classification rules and see the trace', () => {
  test('[P0] the Node Rule Studio is implemented and is the only destination with rule controls; the canvas stays live (AC-1)', async () => {
    const mount = await mountStudio('workbench');
    expect(playground.PLAYGROUND_WORKSPACE_DESTINATIONS.find(destination => destination.id === 'node-rule-studio')
      ?.availability).toBe('implemented');
    const regionFor = () => Array.from(mount.container.querySelectorAll<HTMLElement>('[role="region"]'))
      .find(element => element.getAttribute('aria-label') === 'Node rule authoring');
    expect(regionFor()?.hidden ?? true, 'Workbench shows no rule controls').toBe(true);
    mount.workspace.navigate('node-rule-studio');
    expect(regionFor()?.hidden).toBe(false);
    const statement = Array.from(mount.container.querySelectorAll<HTMLElement>('[role="region"]'))
      .find(element => element.getAttribute('aria-label') === 'Node Rule Studio status' && !element.hidden);
    expect(statement, 'the Node Rule Studio no longer says it is not yet implemented').toBeUndefined();
    mount.workspace.navigate('shape-studio');
    expect(regionFor()?.hidden, 'the Shape Studio shows no rule controls').toBe(true);
    expect(mount.container.querySelector('[data-playground-renderer-stage]')?.textContent).toContain('Receive order');
  });

  test('[P0] every rule control has the input the contract declares: seven matcher fields, closed selects, a bounded classifier (AC-1)', async () => {
    const mount = await mountStudio();
    const editing = control<HTMLSelectElement>(mount.container, 'Editing rule');
    expect(editing.tagName).toBe('SELECT');
    expect(optionValues(editing), 'rules keep declaration order').toEqual(['root-entry', 'receive-card', 'ship-card']);
    expect(editing.value).toBe('root-entry');
    expect(optionValues(control<HTMLSelectElement>(mount.container, 'New rule kind'))).toEqual(['simple', 'jsonata']);
    expect(control<HTMLInputElement>(mount.container, 'New rule ID').type).toBe('text');

    expect(DESIGNER_NODE_RULE_MATCH_FIELDS).toHaveLength(7);
    for (const field of DESIGNER_NODE_RULE_MATCH_FIELDS) {
      const matcher = control<HTMLInputElement | HTMLSelectElement>(mount.container, `Match ${field}`);
      if (field === 'rootStep') {
        expect(matcher.tagName, field).toBe('SELECT');
        expect(optionValues(matcher as HTMLSelectElement)).toEqual(['', 'true', 'false']);
      } else {
        expect((matcher as HTMLInputElement).type, field).toBe('text');
      }
    }
    const resultShape = control<HTMLSelectElement>(mount.container, 'Result shape');
    expect(resultShape.tagName).toBe('SELECT');
    expect(optionValues(resultShape)).toEqual(['card', 'default', 'entry', 'unknown']);
    for (const field of DESIGNER_NODE_RULE_RESULT_FIELDS.slice(1)) {
      expect(control<HTMLInputElement>(mount.container, `Result ${field}`).type, field).toBe('text');
    }
    const priority = control<HTMLInputElement>(mount.container, 'Priority');
    expect(priority.type).toBe('number');
    expect(priority.step).toBe('1');
    expect(control<HTMLInputElement>(mount.container, 'Enabled').type).toBe('checkbox');
    const classifier = control<HTMLTextAreaElement>(mount.container, 'JSONata classifier');
    expect(classifier.tagName).toBe('TEXTAREA');
    expect(descriptionOf(mount.container, 'JSONata classifier'))
      .toContain(String(DESIGNER_PROFILE_LIMITS.maxExpressionBytes));

    // The edited rule's committed declaration is what the controls show.
    expect(control<HTMLSelectElement>(mount.container, 'Match rootStep').value).toBe('true');
    expect(control<HTMLInputElement>(mount.container, 'Match id').value).toBe('');
    expect(resultShape.value).toBe('entry');
    expect(priority.value).toBe('10');
    expect(control<HTMLInputElement>(mount.container, 'Enabled').checked).toBe(true);
    await commit(mount, 'Editing rule', 'receive-card');
    expect(control<HTMLInputElement>(mount.container, 'Match id').value).toBe('receive');
    expect(control<HTMLInputElement>(mount.container, 'Result semanticRole').value).toBe('intake');
    expect(depth(mount), 'choosing the edited rule is not an edit').toBe(0);
  });

  test('[P0] creates simple and JSONata rules as one entry each, refuses bad identities, and deletes (AC-1)', async () => {
    const mount = await mountStudio();
    await createRule(mount, 'audit', 'simple');
    expect(depth(mount)).toBe(1);
    expect(ruleIds(mount)).toEqual(['root-entry', 'receive-card', 'ship-card', 'audit']);
    expect(rules(mount)[3]).toEqual({
      id: 'audit', enabled: true, priority: 0, matcher: { rootStep: true }, result: { shapeId: 'default' },
    });
    expect(control<HTMLSelectElement>(mount.container, 'Editing rule').value).toBe('audit');
    await createRule(mount, 'dynamic', 'jsonata');
    expect(depth(mount)).toBe(2);
    expect(rules(mount)[4]).toEqual({
      id: 'dynamic', enabled: true, priority: 0, classifier: { language: 'jsonata', expression: '{"shapeId":"default"}' },
    });
    expect(statusOf(mount.container).textContent).toContain('dynamic');

    for (const [id, reason] of [['', /rule ID/i], [' audit', /spaces/i], ['audit', /already/i]] as const) {
      const snapshot = mount.history.getView().snapshot;
      await createRule(mount, id, 'simple');
      expect(depth(mount), `"${id}" is not applied`).toBe(2);
      expect(mount.history.getView().snapshot).toBe(snapshot);
      expect(refusalOf(mount.container, 'New rule ID')).toMatch(reason);
      expect(statusOf(mount.container).textContent).toMatch(reason);
    }

    await commit(mount, 'Editing rule', 'audit');
    await press(mount, 'Delete rule');
    expect(depth(mount)).toBe(3);
    expect(ruleIds(mount)).toEqual(['root-entry', 'receive-card', 'ship-card', 'dynamic']);
    expect(optionValues(control<HTMLSelectElement>(mount.container, 'Editing rule')))
      .toEqual(['root-entry', 'receive-card', 'ship-card', 'dynamic']);
  });

  test('[P0] the trace names every matched rule with priority, specificity and declaration index, and the winner in winner order (AC-2)', async () => {
    const mount = await mountStudio();
    await commit(mount, 'Trace step', 'receive');
    expect(mount.history.getView().snapshot.state.selection.nodes.map(identity => identity.id),
      'tracing a step selects it').toEqual(['receive']);
    let trace = traceOf(mount.container);
    expect(trace.order).toMatch(/priority.*specificity.*declaration index.*rule ID/i);
    expect(trace.matches).toHaveLength(2);
    // Same priority: the more specific rule wins although it is declared later.
    expect(trace.matches[0]).toMatch(/receive-card.*priority 10.*specificity 2.*declaration index 1/);
    expect(trace.matches[0]).toMatch(/winner/i);
    expect(trace.matches[1]).toMatch(/root-entry.*priority 10.*specificity 1.*declaration index 0/);
    expect(trace.matches[1]).not.toMatch(/winner/i);
    expect(trace.outcome).toContain('receive-card');
    expect(trace.outcome).toContain('card');

    // A priority edit changes the winner live, without a manual refresh.
    await commit(mount, 'Editing rule', 'root-entry');
    await commit(mount, 'Priority', '20');
    expect(depth(mount)).toBe(1);
    trace = traceOf(mount.container);
    expect(trace.matches[0]).toMatch(/root-entry.*priority 20.*winner/i);
    expect(trace.outcome).toContain('root-entry');

    // Disabling a rule removes it from the trace.
    await press(mount, 'Enabled');
    expect(depth(mount)).toBe(2);
    expect(rules(mount)[0]?.enabled).toBe(false);
    trace = traceOf(mount.container);
    expect(trace.matches).toHaveLength(1);
    expect(trace.matches[0]).toMatch(/receive-card.*winner/i);
    await press(mount, 'Enabled');
    expect(rules(mount)[0]?.enabled).toBe(true);

    // A selection made on the canvas retargets the trace.
    const identity = Object.freeze({ kind: 'node' as const, workflowPath: Object.freeze([ROOT]), id: 'ship' });
    mount.history.setSelection(Object.freeze({ nodes: Object.freeze([identity]), routes: Object.freeze([]), focus: identity }));
    await mount.workspace.settleAuthoring();
    expect(control<HTMLSelectElement>(mount.container, 'Trace step').value).toBe('ship');
    trace = traceOf(mount.container);
    expect(trace.matches).toHaveLength(1);
    expect(trace.matches[0]).toMatch(/ship-card.*priority 5.*specificity 1.*declaration index 2.*winner/i);
  });

  test('[P0] reorders rules, which changes their declaration index in the trace; edges and bad priorities are refused (AC-1, AC-2)', async () => {
    const mount = await mountStudio();
    await commit(mount, 'Trace step', 'receive');
    await commit(mount, 'Editing rule', 'receive-card');
    await press(mount, 'Move rule up');
    expect(depth(mount)).toBe(1);
    expect(ruleIds(mount)).toEqual(['receive-card', 'root-entry', 'ship-card']);
    expect(traceOf(mount.container).matches[0]).toMatch(/receive-card.*declaration index 0/);
    expect(traceOf(mount.container).matches[1]).toMatch(/root-entry.*declaration index 1/);

    const revision = mount.history.getView().revision;
    await press(mount, 'Move rule up');
    expect(mount.history.getView().revision, 'the refusal never reaches the history session').toBe(revision);
    expect(descriptionOf(mount.container, 'Move rule up')).toMatch(/first/i);
    await commit(mount, 'Editing rule', 'ship-card');
    await press(mount, 'Move rule down');
    expect(descriptionOf(mount.container, 'Move rule down')).toMatch(/last/i);
    expect(mount.history.getView().revision).toBe(revision);
    await press(mount, 'Move rule up');
    expect(ruleIds(mount)).toEqual(['receive-card', 'ship-card', 'root-entry']);

    for (const value of ['1.5', String(Number.MAX_SAFE_INTEGER + 2), '']) {
      const before = depth(mount);
      await commit(mount, 'Priority', value);
      expect(depth(mount), `priority "${value}" is not applied`).toBe(before);
      expect(refusalOf(mount.container, 'Priority'), value).toMatch(/whole number/i);
    }
  });

  test('[P0] edits declared-field matchers and the result; a matcher with no predicate is refused at the control (AC-1)', async () => {
    const mount = await mountStudio();
    await commit(mount, 'Trace step', 'receive');
    await commit(mount, 'Editing rule', 'ship-card');
    await commit(mount, 'Match id', 'receive');
    expect(depth(mount)).toBe(1);
    expect(rules(mount)[2]).toMatchObject({ matcher: { id: 'receive' } });
    expect(traceOf(mount.container).matches.some(line => /ship-card.*priority 5/.test(line))).toBe(true);

    await commit(mount, 'Match id', '');
    expect(depth(mount), 'the only predicate cannot be removed').toBe(1);
    expect(refusalOf(mount.container, 'Match id')).toMatch(/at least one/i);

    await commit(mount, 'Match rootStep', 'true');
    await commit(mount, 'Match id', '');
    expect(depth(mount)).toBe(3);
    expect(rules(mount)[2]).toMatchObject({ matcher: { rootStep: true } });
    expect(Object.keys(rules(mount)[2]?.matcher ?? {})).toEqual(['rootStep']);
    await commit(mount, 'Match type', 'task');
    expect(rules(mount)[2]).toMatchObject({ matcher: { rootStep: true, type: 'task' } });

    await commit(mount, 'Result shape', 'entry');
    await commit(mount, 'Result semanticRole', 'audit');
    expect(rules(mount)[2]).toMatchObject({ result: { shapeId: 'entry', semanticRole: 'audit' } });
    await commit(mount, 'Result semanticRole', '');
    expect(rules(mount)[2]?.result).toEqual({ shapeId: 'entry' });

    // With ship-card retargeted, "ship" is matched by no rule: the trace states the documented fallback.
    await commit(mount, 'Trace step', 'ship');
    const trace = traceOf(mount.container);
    expect(trace.matches.join(' ')).toMatch(/no enabled rule matched/i);
    expect(trace.outcome).toMatch(/default/);
    expect(trace.outcome).toMatch(/no-match/);
  });

  test('[P0] an invalid or timed-out JSONata evaluation shows the fallback and its diagnostic, never a blank result (AC-2)', async () => {
    // The isolated evaluator's T1 deadline (250 ms) includes worker start-up (~180 ms on an idle machine), so under a
    // loaded parallel run ANY expression can be reaped at the deadline. The contract then requires the trace to show
    // that timeout fallback and diagnostic instead; only the slow expression below times out on every machine.
    const reapedAtDeadline = (trace: ShownTrace): boolean =>
      trace.diagnostics.some(line => line.startsWith('DESIGNER_JSONATA_TIMEOUT') && line.includes('"dynamic"'));
    const mount = await mountStudio();
    await commit(mount, 'Trace step', 'ship');
    await createRule(mount, 'dynamic', 'jsonata');
    await commit(mount, 'Priority', '50');
    await commit(mount, 'JSONata classifier', '{"shapeId": "entry"}');
    let trace = traceOf(mount.container);
    if (reapedAtDeadline(trace)) {
      expect(trace.outcome, JSON.stringify(trace)).toMatch(/unknown.*evaluation-failed/);
    } else {
      expect(trace.matches[0], JSON.stringify(trace))
        .toMatch(/dynamic.*jsonata.*priority 50.*specificity 0.*declaration index 3.*winner/i);
      expect(trace.outcome).toContain('entry');
    }

    await commit(mount, 'JSONata classifier', INVALID_EXPRESSION);
    expect(rules(mount)[3]?.classifier).toEqual({ language: 'jsonata', expression: INVALID_EXPRESSION });
    trace = traceOf(mount.container);
    expect(trace.outcome).toMatch(/unknown/);
    if (reapedAtDeadline(trace)) {
      expect(trace.outcome, JSON.stringify(trace)).toMatch(/evaluation-failed/);
    } else {
      expect(trace.outcome, JSON.stringify(trace)).toMatch(/invalid-rule/);
      expect(trace.diagnostics.join(' ')).toMatch(/DESIGNER_JSONATA_SYNTAX_INVALID.*"dynamic"/);
    }

    await commit(mount, 'JSONata classifier', SLOW_EXPRESSION);
    trace = traceOf(mount.container);
    expect(trace.outcome).toMatch(/unknown/);
    expect(trace.outcome).toMatch(/evaluation-failed/);
    expect(reapedAtDeadline(trace), JSON.stringify(trace)).toBe(true);

    const before = depth(mount);
    const limit = DESIGNER_PROFILE_LIMITS.maxExpressionBytes;
    await commit(mount, 'JSONata classifier', `"${'é'.repeat(limit / 2)}"`);
    expect(depth(mount), 'an over-limit expression is not applied').toBe(before);
    expect(refusalOf(mount.container, 'JSONata classifier')).toContain(String(limit));
    await commit(mount, 'JSONata classifier', '   ');
    expect(depth(mount)).toBe(before);
    expect(refusalOf(mount.container, 'JSONata classifier')).toMatch(/expression/i);
  }, 30_000);

  test('[P0] the same rule edits replay to byte-identical profiles; undo then redo restores identical bytes (AC-1)', async () => {
    const run = async (): Promise<{ mount: Mounted; trail: string[] }> => {
      const mount = await mountStudio();
      const trail = [bytes(mount)];
      await createRule(mount, 'audit', 'simple');
      trail.push(bytes(mount));
      for (const [label, value] of [
        ['Priority', '7'], ['Match type', 'task'], ['Result shape', 'card'], ['Editing rule', 'root-entry'],
        ['Match id', 'receive'],
      ] as const) {
        await commit(mount, label, value);
        if (label !== 'Editing rule') trail.push(bytes(mount));
      }
      await press(mount, 'Move rule down');
      trail.push(bytes(mount));
      await press(mount, 'Enabled');
      trail.push(bytes(mount));
      await createRule(mount, 'dynamic', 'jsonata');
      trail.push(bytes(mount));
      await commit(mount, 'JSONata classifier', '{"shapeId": "card"}');
      trail.push(bytes(mount));
      await commit(mount, 'Editing rule', 'ship-card');
      await press(mount, 'Delete rule');
      trail.push(bytes(mount));
      return { mount, trail };
    };
    const first = await run();
    const second = await run();
    expect(second.trail).toEqual(first.trail);
    expect(new Set(first.trail).size, 'every edit changed the bytes').toBe(first.trail.length);
    expect(first.mount.history.getView().undoDepth).toBe(first.trail.length - 1);
    for (let index = first.trail.length - 2; index >= 0; index -= 1) {
      await first.mount.history.undo();
      expect(bytes(first.mount)).toBe(first.trail[index]);
    }
    for (let index = 1; index < first.trail.length; index += 1) {
      await first.mount.history.redo();
      expect(bytes(first.mount)).toBe(first.trail[index]);
    }
  }, 30_000);

  test('[P1] every rule affordance is a labelled native control, focus survives re-render, outcomes are announced (AC-1)', async () => {
    const mount = await mountStudio();
    const region = ruleRegion(mount.container);
    const controls = Array.from(region.querySelectorAll<HTMLElement>('button, input, select, textarea'));
    expect(controls.length).toBeGreaterThanOrEqual(DESIGNER_NODE_RULE_MATCH_FIELDS.length + DESIGNER_NODE_RULE_RESULT_FIELDS.length + 10);
    for (const element of controls) {
      const name = element.getAttribute('aria-label') ?? element.textContent?.trim() ?? '';
      expect(name.length, `${element.outerHTML.slice(0, 80)} has an accessible name`).toBeGreaterThan(0);
      expect(element.tabIndex, `${name} is in the tab order`).toBeGreaterThanOrEqual(0);
    }
    expect(region.querySelectorAll('[onclick], div[role="button"], span[role="button"]').length).toBe(0);
    const priority = control<HTMLInputElement>(mount.container, 'Priority');
    await commit(mount, 'Priority', '12');
    expect(control<HTMLInputElement>(mount.container, 'Priority')).toBe(priority);
    expect(document.activeElement).toBe(priority);
    const status = statusOf(mount.container);
    expect(status.getAttribute('aria-live')).toBe('polite');
    expect(status.textContent).toMatch(/root-entry/);
  });

  test('[P0] rule edits land only in playground state; nothing is written elsewhere', async () => {
    const mount = await mountStudio();
    const fetchSpy = vi.fn(async () => new Response(''));
    vi.stubGlobal('fetch', fetchSpy);
    const storageBefore = JSON.stringify({ ...localStorage });
    await createRule(mount, 'audit', 'simple');
    await commit(mount, 'Priority', '3');
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(mount.writes.applyDesign).not.toHaveBeenCalled();
    expect(mount.writes.resetDesign).not.toHaveBeenCalled();
    expect(mount.writes.relayout).not.toHaveBeenCalled();
    expect(JSON.stringify({ ...localStorage })).toBe(storageBefore);
    expect(rules(mount)[3]).toMatchObject({ id: 'audit', priority: 3 });
  });
});
