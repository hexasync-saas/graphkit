// @vitest-environment jsdom
/// <reference lib="dom" />
/**
 * Story 9.6 — author themes, tokens and style regions.
 *
 * Proved at the DOM through the public workspace: real sessions (studio, composition, history), the real vanilla
 * renderer on the canvas, and the Theme authoring controls a keyboard user actually reaches. Control kinds are
 * checked against the published profile contract vocabulary, every accepted edit is exactly ONE history entry,
 * and every invalid value is refused at the control — with its reason — before anything is applied.
 */
import { afterEach, beforeEach, describe, expect, test, vi, type Mock } from 'vitest';
import {
  DESIGNER_BUILT_IN_THEMES,
  DESIGNER_NUMERIC_SEMANTIC_TOKEN_KEYS,
  DESIGNER_NUMERIC_THEME_STYLE_PROPERTIES,
  DESIGNER_SEMANTIC_TOKEN_KEYS,
  DESIGNER_THEME_FONT_WEIGHT_TEXT_VALUES,
  DESIGNER_THEME_NUMBER_DOMAINS,
  DESIGNER_THEME_RING_STYLES,
  DESIGNER_THEME_STYLE_ENUMS,
  DESIGNER_THEME_STYLE_PROPERTIES,
  DESIGNER_THEME_STYLE_REGIONS,
  DESIGNER_THEME_STYLE_REGION_DISPOSITIONS,
  compileDesignerProfile,
  defineWorkflowInteractionHandlers,
  deriveWorkflowInteractionAvailability,
  exportDesignerProfileYaml,
  type DesignerProfile,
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

const profile = (): Row => ({
  schemaVersion: 1,
  metadata: { id: 'story-9-6', name: 'Theme authoring' },
  activeThemeId: 'light',
  themes: {},
  tokens: {},
  shapes: {
    default: { geometry: 'rectangle', sizing: { mode: 'fixed', width: 200, height: 80 } },
    unknown: { geometry: 'rectangle', sizing: { mode: 'fixed', width: 200, height: 80 } },
  },
  nodeRules: [],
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
  hostId: 'story-9-6',
  routeId: ROOT,
  protocolVersion: 1,
  adapter: Object.freeze({ id: 'story-9-6-adapter', protocolVersion: 1, capabilities: Object.freeze([]) }),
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
  initialDestination: playground.PlaygroundWorkspaceDestinationId = 'theme-studio',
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

const themeRegion = (container: HTMLElement): HTMLElement => {
  const region = Array.from(container.querySelectorAll<HTMLElement>('[role="region"]'))
    .find(element => element.getAttribute('aria-label') === 'Theme authoring');
  expect(region, 'the Theme Studio publishes one Theme authoring region').toBeDefined();
  return region!;
};

const control = <T extends HTMLElement = HTMLInputElement>(container: HTMLElement, label: string): T => {
  const found = Array.from(themeRegion(container).querySelectorAll<HTMLElement>('input, select, button'))
    .find(element => (element.getAttribute('aria-label') ?? element.textContent?.trim()) === label);
  expect(found, `theme control "${label}"`).toBeDefined();
  return found as T;
};

const statusOf = (container: HTMLElement): HTMLElement => {
  const status = Array.from(themeRegion(container).querySelectorAll<HTMLElement>('[role="status"]'))
    .find(element => element.getAttribute('aria-label') === 'Theme authoring status');
  expect(status, 'theme outcomes are announced in a status').toBeDefined();
  return status!;
};

/** The reason a control carries for its refusal: aria-invalid plus the text it is described by. */
const refusalOf = (container: HTMLElement, label: string): string | null => {
  const element = control<HTMLElement>(container, label);
  if (element.getAttribute('aria-invalid') !== 'true') return null;
  const ids = (element.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean);
  return ids.map(id => element.ownerDocument.getElementById(id)?.textContent ?? '').join(' ').trim();
};

/** Keyboard path: focus the native control, set its value, commit it, wait for the edit and the canvas. */
const commit = async (mount: Mounted, label: string, value: string): Promise<void> => {
  const element = control<HTMLInputElement | HTMLSelectElement>(mount.container, label);
  element.focus();
  expect(document.activeElement).toBe(element);
  element.value = value;
  element.dispatchEvent(new Event('input', { bubbles: true }));
  element.dispatchEvent(new Event('change', { bubbles: true }));
  await mount.workspace.settleAuthoring();
};

const press = async (mount: Mounted, label: string): Promise<void> => {
  const element = control<HTMLButtonElement>(mount.container, label);
  element.focus();
  element.click();
  await mount.workspace.settleAuthoring();
};

const createTheme = async (mount: Mounted, id: string, parent: string): Promise<void> => {
  await commit(mount, 'New theme ID', id);
  await commit(mount, 'New theme parent', parent);
  await press(mount, 'Create theme');
};

const depth = (mount: Mounted): number => mount.history.getView().undoDepth;
const activeProfile = (mount: Mounted) => mount.history.getView().snapshot.state.profile;
const bytes = (mount: Mounted): string => new TextDecoder().decode(exportDesignerProfileYaml(activeProfile(mount)));
const nodeArticle = (mount: Mounted): HTMLElement => {
  const article = mount.container.querySelector<HTMLElement>('[data-playground-renderer-stage] article[data-hexasync-node-id]');
  expect(article, 'the vanilla renderer paints a node').not.toBeNull();
  return article!;
};
const optionValues = (select: HTMLSelectElement): string[] => Array.from(select.options).map(option => option.value);
const PAINT_STYLE_PROPERTIES = ['backgroundColor', 'borderColor', 'color', 'shadowColor', 'strokeColor'];

describe('Story 9.6 — author themes, tokens and style regions', () => {
  test('[P0] the Theme Studio is implemented and is the only destination with theme controls; the canvas stays live (AC-1)', async () => {
    const mount = await mountStudio('workbench');
    expect(playground.PLAYGROUND_WORKSPACE_DESTINATIONS.find(destination => destination.id === 'theme-studio')?.availability)
      .toBe('implemented');
    const regionFor = () => Array.from(mount.container.querySelectorAll<HTMLElement>('[role="region"]'))
      .find(element => element.getAttribute('aria-label') === 'Theme authoring');
    expect(regionFor()?.hidden ?? true, 'Workbench shows no theme controls').toBe(true);
    mount.workspace.navigate('theme-studio');
    expect(regionFor()?.hidden).toBe(false);
    const statement = Array.from(mount.container.querySelectorAll<HTMLElement>('[role="region"]'))
      .find(element => element.getAttribute('aria-label') === 'Theme Studio status' && !element.hidden);
    expect(statement, 'the Theme Studio no longer says it is not yet implemented').toBeUndefined();
    expect(mount.container.querySelector('[data-playground-renderer-stage]')?.textContent).toContain('Receive order');
  });

  test('[P0] every semantic token control has the input type its contract declares (AC-1)', async () => {
    const mount = await mountStudio();
    await createTheme(mount, 'brand', 'light');
    const numeric = new Set<string>(DESIGNER_NUMERIC_SEMANTIC_TOKEN_KEYS);
    for (const token of DESIGNER_SEMANTIC_TOKEN_KEYS) {
      if (numeric.has(token)) {
        const input = control<HTMLInputElement>(mount.container, token);
        expect(input.tagName, token).toBe('INPUT');
        expect(input.type, `${token} is numeric`).toBe('number');
        const domain = DESIGNER_THEME_NUMBER_DOMAINS[token];
        expect(domain, `${token} has a published numeric domain`).toBeDefined();
        expect(input.min, `${token} minimum`).toBe(String(domain!.min));
        expect(input.max, `${token} maximum`).toBe(domain!.max === undefined ? '' : String(domain!.max));
      } else if (token === 'focus.ringStyle') {
        const select = control<HTMLSelectElement>(mount.container, token);
        expect(select.tagName).toBe('SELECT');
        expect(optionValues(select).filter(Boolean)).toEqual([...DESIGNER_THEME_RING_STYLES]);
      } else if (token === 'typography.fontFamily') {
        expect(control<HTMLInputElement>(mount.container, token).type).toBe('text');
      } else {
        expect(control<HTMLInputElement>(mount.container, token).type, `${token} is a colour`).toBe('color');
        expect(control<HTMLInputElement>(mount.container, `${token} value`).type).toBe('text');
      }
    }
  });

  test('[P0] every admitted style region and every style property is offered with its contract input type (AC-1)', async () => {
    const mount = await mountStudio();
    await createTheme(mount, 'brand', 'light');
    const regionSelect = control<HTMLSelectElement>(mount.container, 'Style region');
    expect(regionSelect.tagName).toBe('SELECT');
    expect(optionValues(regionSelect)).toEqual([...DESIGNER_THEME_STYLE_REGIONS]);
    const numeric = new Set<string>(DESIGNER_NUMERIC_THEME_STYLE_PROPERTIES);
    for (const region of DESIGNER_THEME_STYLE_REGIONS) {
      await commit(mount, 'Style region', region);
      for (const property of DESIGNER_THEME_STYLE_PROPERTIES) {
        const label = `Style ${property}`;
        const enumValues = DESIGNER_THEME_STYLE_ENUMS[property];
        if (numeric.has(property)) {
          expect(control<HTMLInputElement>(mount.container, label).type, `${region}.${property}`).toBe('number');
        } else if (property === 'fontWeight') {
          expect(control<HTMLInputElement>(mount.container, label).type).toBe('number');
          expect(optionValues(control<HTMLSelectElement>(mount.container, `${label} keyword`)).filter(Boolean))
            .toEqual([...DESIGNER_THEME_FONT_WEIGHT_TEXT_VALUES]);
        } else if (enumValues !== undefined) {
          const select = control<HTMLSelectElement>(mount.container, label);
          expect(select.tagName, `${region}.${property}`).toBe('SELECT');
          expect(optionValues(select).filter(Boolean)).toEqual([...enumValues]);
        } else if (PAINT_STYLE_PROPERTIES.includes(property)) {
          expect(control<HTMLInputElement>(mount.container, label).type, `${region}.${property}`).toBe('color');
          expect(control<HTMLInputElement>(mount.container, `${label} value`).type).toBe('text');
        } else {
          expect(['fontFamily', 'strokeDashArray']).toContain(property);
          expect(control<HTMLInputElement>(mount.container, label).type).toBe('text');
        }
      }
    }
  });

  test('[P0] selecting the active theme is one entry and repaints the canvas; undo restores it (AC-1)', async () => {
    const mount = await mountStudio();
    const before = bytes(mount);
    const activeSelect = control<HTMLSelectElement>(mount.container, 'Active theme');
    expect(optionValues(activeSelect)).toEqual(['light', 'dark']);
    await commit(mount, 'Active theme', 'dark');
    expect(depth(mount)).toBe(1);
    expect(activeProfile(mount).activeThemeId).toBe('dark');
    const darkBackground = String(DESIGNER_BUILT_IN_THEMES.dark.tokens['node.background']);
    const probe = document.createElement('i');
    probe.style.backgroundColor = darkBackground;
    expect(nodeArticle(mount).style.backgroundColor).toBe(probe.style.backgroundColor);
    expect(statusOf(mount.container).textContent).toContain('dark');
    await mount.history.undo();
    expect(bytes(mount)).toBe(before);
  });

  test('[P0] creates a custom theme with one parent as one entry, and refuses bad identities at the control (AC-1, AC-2)', async () => {
    const mount = await mountStudio();
    await createTheme(mount, 'brand', 'light');
    expect(depth(mount)).toBe(1);
    expect(activeProfile(mount).themes.brand?.parentId).toBe('light');
    expect(activeProfile(mount).activeThemeId).toBe('brand');
    expect(control<HTMLSelectElement>(mount.container, 'Editing theme').value).toBe('brand');
    expect(optionValues(control<HTMLSelectElement>(mount.container, 'Active theme'))).toEqual(['light', 'dark', 'brand']);

    for (const [id, reason] of [['', /theme ID/i], ['brand', /already/i], ['dark', /built-in/i]] as const) {
      const snapshot = mount.history.getView().snapshot;
      await createTheme(mount, id, 'light');
      expect(depth(mount), `"${id}" is not applied`).toBe(1);
      expect(mount.history.getView().snapshot).toBe(snapshot);
      expect(refusalOf(mount.container, 'New theme ID')).toMatch(reason);
      expect(statusOf(mount.container).textContent).toMatch(reason);
    }
  });

  test('[P0] sets and clears semantic tokens; the canvas paints them; invalid values are refused at the control (AC-1, AC-2)', async () => {
    const mount = await mountStudio();
    await createTheme(mount, 'brand', 'light');
    await commit(mount, 'node.background', '#112233');
    expect(depth(mount)).toBe(2);
    expect(activeProfile(mount).themes.brand?.tokens?.['node.background']).toBe('#112233');
    expect(nodeArticle(mount).style.backgroundColor).toBe('rgb(17, 34, 51)');

    await commit(mount, 'node.background value', 'rgb(1 2 3 / 50%)');
    expect(activeProfile(mount).themes.brand?.tokens?.['node.background']).toBe('rgb(1 2 3 / 50%)');
    await commit(mount, 'focus.ringStyle', 'dashed');
    await commit(mount, 'node.radius', '12');
    expect(activeProfile(mount).themes.brand?.tokens?.['focus.ringStyle']).toBe('dashed');
    expect(activeProfile(mount).themes.brand?.tokens?.['node.radius']).toBe(12);
    expect(depth(mount)).toBe(5);

    await commit(mount, 'node.background value', '');
    expect(depth(mount)).toBe(6);
    expect(activeProfile(mount).themes.brand?.tokens?.['node.background']).toBeUndefined();
    expect(control<HTMLInputElement>(mount.container, 'node.background value').value)
      .toBe(String(DESIGNER_BUILT_IN_THEMES.light.tokens['node.background']));

    const invalid: ReadonlyArray<readonly [string, string, RegExp]> = [
      ['node.background value', 'blue-ish', /colou?r/i],
      ['connection.strokeWidth', '0', /greater than 0/i],
      ['node.radius', '-1', /at least 0/i],
      ['typography.fontWeight', '1001', /at most 1000/i],
      ['typography.fontFamily', 'Inter; color: red', /font family/i],
    ];
    for (const [label, value, reason] of invalid) {
      const snapshot = mount.history.getView().snapshot;
      await commit(mount, label, value);
      expect(depth(mount), `${label}=${value} is not applied`).toBe(6);
      expect(mount.history.getView().snapshot).toBe(snapshot);
      expect(refusalOf(mount.container, label), `${label}=${value} reason`).toMatch(reason);
    }
    // A later accepted value clears the refusal from the control.
    await commit(mount, 'node.radius', '4');
    expect(refusalOf(mount.container, 'node.radius')).toBeNull();
  });

  test('[P0] built-in themes are not edited in place: token edits without a custom theme are refused with the reason (AC-2)', async () => {
    const mount = await mountStudio();
    const editing = control<HTMLSelectElement>(mount.container, 'Editing theme');
    expect(editing.value).toBe('');
    await commit(mount, 'node.radius', '9');
    expect(depth(mount)).toBe(0);
    expect(refusalOf(mount.container, 'node.radius')).toMatch(/create a custom theme/i);
  });

  test('[P0] sets and clears style-region properties; invalid ones are refused at the control (AC-1, AC-2)', async () => {
    const mount = await mountStudio();
    await createTheme(mount, 'brand', 'light');
    await commit(mount, 'Style region', 'node');
    await commit(mount, 'Style borderWidth', '3');
    await commit(mount, 'Style borderStyle', 'dashed');
    await commit(mount, 'Style backgroundColor', '#aabbcc');
    await commit(mount, 'Style fontWeight keyword', 'bold');
    expect(depth(mount)).toBe(5);
    expect(activeProfile(mount).themes.brand?.styles?.node).toEqual({
      backgroundColor: '#aabbcc', borderStyle: 'dashed', borderWidth: 3, fontWeight: 'bold',
    });
    expect(mount.history.getView().snapshot.scene.theme.styles.node?.borderWidth).toBe(3);

    await commit(mount, 'Style fontWeight', '700');
    expect(activeProfile(mount).themes.brand?.styles?.node?.fontWeight).toBe(700);
    await commit(mount, 'Style borderWidth', '');
    expect(activeProfile(mount).themes.brand?.styles?.node?.borderWidth).toBeUndefined();
    expect(depth(mount)).toBe(7);

    for (const [label, value, reason] of [
      ['Style opacity', '2', /at most 1/i],
      ['Style strokeDashArray', '4 x', /dash/i],
      ['Style fontWeight', '0', /at least 1/i],
    ] as const) {
      await commit(mount, label, value);
      expect(depth(mount), `${label}=${value} is not applied`).toBe(7);
      expect(refusalOf(mount.container, label)).toMatch(reason);
    }
  });

  test('[P0] unknown regions and properties are refused at the command boundary with the reason (AC-2)', async () => {
    const mount = await mountStudio();
    await createTheme(mount, 'brand', 'light');
    const unknownRegion = await mount.workspace.authorTheme({
      kind: 'setThemeStyle', themeId: 'brand', region: 'sidebar', property: 'opacity', value: 0.5,
    });
    expect(unknownRegion.ok).toBe(false);
    if (!unknownRegion.ok) expect(unknownRegion.diagnostics[0]?.safeMessage).toMatch(/region "sidebar"/i);
    const unknownProperty = await mount.workspace.authorTheme({
      kind: 'setThemeStyle', themeId: 'brand', region: 'node', property: 'cursor', value: 'pointer',
    });
    expect(unknownProperty.ok).toBe(false);
    if (!unknownProperty.ok) expect(unknownProperty.diagnostics[0]?.safeMessage).toMatch(/property "cursor"/i);
    const unknownToken = playground.planPlaygroundThemeAuthoringEdit(
      { ...profile(), themes: { brand: { parentId: 'light' } } } as unknown as DesignerProfile,
      { kind: 'setThemeToken', themeId: 'brand', token: 'node.glow', value: '#fff' },
    );
    expect(unknownToken.ok).toBe(false);
    if (!unknownToken.ok) {
      expect(unknownToken.field).toBe('token');
      expect(unknownToken.diagnostic.safeMessage).toMatch(/token "node.glow"/i);
    }
    expect(depth(mount)).toBe(1);
    expect(statusOf(mount.container).textContent).toMatch(/property "cursor"/i);
  });

  test('[P0] a missing parent, two parents, an unknown parent and an inheritance cycle are refused at the control (AC-2)', async () => {
    const mount = await mountStudio();
    await createTheme(mount, 'brand', 'light');
    await createTheme(mount, 'campaign', 'brand');
    expect(depth(mount)).toBe(2);
    const settled = mount.history.getView().snapshot;
    const revision = mount.history.getView().revision;

    // Through the control: the parent picker is the closed theme vocabulary; a descendant closes a cycle.
    await commit(mount, 'Editing theme', 'brand');
    const parentSelect = control<HTMLSelectElement>(mount.container, 'Editing theme parent');
    expect(parentSelect.tagName).toBe('SELECT');
    expect(parentSelect.multiple, 'a theme has exactly one parent').toBe(false);
    await commit(mount, 'Editing theme parent', 'campaign');
    expect(refusalOf(mount.container, 'Editing theme parent')).toContain('brand → campaign → brand');
    await commit(mount, 'New theme ID', 'orphan');
    await commit(mount, 'New theme parent', '');
    await press(mount, 'Create theme');
    expect(refusalOf(mount.container, 'New theme parent')).toMatch(/parent/i);

    // Through the public command boundary every structural parent fault is refused with its reason.
    const cases: ReadonlyArray<readonly [playground.PlaygroundThemeAuthoringCommand, RegExp]> = [
      [{ kind: 'setThemeParent', themeId: 'brand', parentId: ['light', 'dark'] }, /exactly one parent/i],
      [{ kind: 'createTheme', themeId: 'twin', parentId: ['light', 'dark'] }, /exactly one parent/i],
      [{ kind: 'setThemeParent', themeId: 'brand', parentId: '' }, /parent/i],
      [{ kind: 'setThemeParent', themeId: 'brand', parentId: 'nope' }, /not declared/i],
      [{ kind: 'setThemeParent', themeId: 'brand', parentId: 'brand' }, /brand → brand/],
    ];
    for (const [command, reason] of cases) {
      const result = await mount.workspace.authorTheme(command);
      expect(result.ok, JSON.stringify(command)).toBe(false);
      if (!result.ok) expect(result.diagnostics[0]?.safeMessage, JSON.stringify(command)).toMatch(reason);
    }
    expect(mount.history.getView().revision, 'refusals never reach the history session').toBe(revision);
    expect(mount.history.getView().snapshot).toBe(settled);

    // Re-parenting to a legitimate ancestor is accepted as one entry.
    await commit(mount, 'Editing theme parent', 'dark');
    expect(depth(mount)).toBe(3);
    expect(activeProfile(mount).themes.brand?.parentId).toBe('dark');
  });

  test('[P0] regions that carry no projected style are labelled so, with the contract reason (AC-3)', async () => {
    const mount = await mountStudio();
    await createTheme(mount, 'brand', 'light');
    const regionSelect = control<HTMLSelectElement>(mount.container, 'Style region');
    for (const row of DESIGNER_THEME_STYLE_REGION_DISPOSITIONS) {
      const option = Array.from(regionSelect.options).find(candidate => candidate.value === row.region)!;
      await commit(mount, 'Style region', row.region);
      const projection = Array.from(themeRegion(mount.container).querySelectorAll<HTMLElement>('[aria-label="Region projection"]'))
        .find(element => !element.hidden);
      expect(projection, `${row.region} states its projection`).toBeDefined();
      if (row.disposition === 'non-projecting') {
        expect(option.textContent, row.region).toContain('carries no projected style');
        expect(projection!.textContent).toContain('carries no projected style');
        expect(projection!.textContent).toContain(row.reason);
      } else {
        expect(option.textContent, row.region).not.toContain('carries no projected style');
        expect(projection!.textContent).not.toContain('carries no projected style');
        if (row.properties !== 'all') {
          for (const property of DESIGNER_THEME_STYLE_PROPERTIES) {
            const label = control<HTMLElement>(mount.container, `Style ${property}`).closest('label')?.textContent ?? '';
            if (row.properties.includes(property)) expect(label, `${row.region}.${property}`).not.toContain('not projected');
            else expect(label, `${row.region}.${property}`).toContain('not projected');
          }
        }
      }
    }
  });

  test('[P0] the same theme edits replay to byte-identical profiles; undo then redo restores identical bytes (AC-1)', async () => {
    const run = async (): Promise<{ mount: Mounted; trail: string[] }> => {
      const mount = await mountStudio();
      const trail = [bytes(mount)];
      await createTheme(mount, 'brand', 'light');
      trail.push(bytes(mount));
      for (const [label, value] of [
        ['node.radius', '8'], ['node.background', '#102030'], ['Style region', 'connection'],
        ['Style strokeWidth', '2'], ['Style strokeColor value', 'hsl(200 50% 40%)'], ['Active theme', 'dark'],
      ] as const) {
        await commit(mount, label, value);
        if (label !== 'Style region') trail.push(bytes(mount));
      }
      return { mount, trail };
    };
    const first = await run();
    const second = await run();
    expect(second.trail).toEqual(first.trail);
    expect(first.mount.history.getView().undoDepth).toBe(first.trail.length - 1);
    for (let index = first.trail.length - 2; index >= 0; index -= 1) {
      await first.mount.history.undo();
      expect(bytes(first.mount)).toBe(first.trail[index]);
    }
    for (let index = 1; index < first.trail.length; index += 1) {
      await first.mount.history.redo();
      expect(bytes(first.mount)).toBe(first.trail[index]);
    }
  });

  test('[P1] every theme affordance is a labelled native control, focus survives re-render, outcomes are announced (AC-1)', async () => {
    const mount = await mountStudio();
    await createTheme(mount, 'brand', 'light');
    const region = themeRegion(mount.container);
    const controls = Array.from(region.querySelectorAll<HTMLElement>('button, input, select'));
    expect(controls.length).toBeGreaterThan(DESIGNER_SEMANTIC_TOKEN_KEYS.length + DESIGNER_THEME_STYLE_PROPERTIES.length);
    for (const element of controls) {
      const name = element.getAttribute('aria-label') ?? element.textContent?.trim() ?? '';
      expect(name.length, `${element.outerHTML.slice(0, 80)} has an accessible name`).toBeGreaterThan(0);
      expect(element.tabIndex, `${name} is in the tab order`).toBeGreaterThanOrEqual(0);
    }
    expect(region.querySelectorAll('[onclick], div[role="button"], span[role="button"]').length).toBe(0);
    const radius = control<HTMLInputElement>(mount.container, 'node.radius');
    await commit(mount, 'node.radius', '10');
    expect(control<HTMLInputElement>(mount.container, 'node.radius')).toBe(radius);
    expect(document.activeElement).toBe(radius);
    const status = statusOf(mount.container);
    expect(status.getAttribute('aria-live')).toBe('polite');
    expect(status.textContent).toContain('node.radius');
  });

  test('[P0] theme edits land only in playground state; nothing is written elsewhere', async () => {
    const mount = await mountStudio();
    const fetchSpy = vi.fn(async () => new Response(''));
    vi.stubGlobal('fetch', fetchSpy);
    const storageBefore = JSON.stringify({ ...localStorage });
    await createTheme(mount, 'brand', 'light');
    await commit(mount, 'node.background', '#334455');
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(mount.writes.applyDesign).not.toHaveBeenCalled();
    expect(mount.writes.resetDesign).not.toHaveBeenCalled();
    expect(mount.writes.relayout).not.toHaveBeenCalled();
    expect(JSON.stringify({ ...localStorage })).toBe(storageBefore);
    expect(activeProfile(mount).themes.brand?.tokens?.['node.background']).toBe('#334455');
  });
});
