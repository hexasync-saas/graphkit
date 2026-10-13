import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, expectTypeOf, it } from 'vitest';

import * as publicApi from '../index.js';
import type {
  NodeRenderContext as PublicNodeRenderContext,
  NodeRenderContextInput as PublicNodeRenderContextInput,
  WorkflowStep,
} from '../index.js';

type SourceStep = Record<string, unknown>;
type DesignState = Record<string, unknown>;

type Route = Readonly<{
  id: string;
  workflowPath: readonly string[];
  sourceStep: SourceStep;
  sourceStepIdentity: string;
  sourcePath: readonly string[];
  routeFamily: string;
  role: string;
  targetIdentity?: string;
}>;

type Diagnostic = Readonly<{
  id: string;
  code: string;
  workflowPath: readonly string[];
  sourceStepIdentity?: string;
}>;

type RoutingResult = Readonly<{
  routes: readonly Route[];
  diagnostics: readonly Diagnostic[];
  readerSelections: readonly unknown[];
}>;

type NodeRenderContext = Readonly<{
  workflowPath: readonly string[];
  sourceStepIdentity: string;
  sourceStep: SourceStep;
  designState: DesignState;
  routes: readonly Route[];
  diagnostics: readonly Diagnostic[];
}>;

type CreateNodeRenderContext = (
  input: Readonly<{
    workflowPath: readonly string[];
    sourceStepIdentity: string;
    sourceStep: SourceStep;
    routing: RoutingResult;
    designState: DesignState;
  }>,
) => NodeRenderContext;

type PublicApiProbe = Readonly<{
  createNodeRenderContext?: CreateNodeRenderContext;
}>;

interface TypedSourceStep extends WorkflowStep {
  readonly data?: { readonly payload: string };
  readonly hostField: 'host-value';
}

interface TypedDesignState {
  readonly position: Readonly<{ x: number; y: number }>;
}

const api = publicApi as unknown as PublicApiProbe;
const packageRoot = resolve(process.cwd(), 'packages/workflow-designer-model');

const requireCreateNodeRenderContext = (): CreateNodeRenderContext => {
  const candidate = api.createNodeRenderContext;
  expect(candidate, 'public createNodeRenderContext contract').toBeTypeOf('function');
  if (typeof candidate !== 'function') {
    throw new Error('Missing public createNodeRenderContext');
  }
  return candidate;
};

const route = (
  id: string,
  workflowPath: readonly string[],
  sourceStep: SourceStep,
  sourceStepIdentity = 'source',
): Route => ({
  id,
  workflowPath,
  sourceStep,
  sourceStepIdentity,
  sourcePath: ['next'],
  routeFamily: 'next',
  role: 'next',
  targetIdentity: 'target',
});

const diagnostic = (
  id: string,
  workflowPath: readonly string[],
  sourceStepIdentity?: string,
): Diagnostic => ({
  id,
  code: 'ROUTE_TARGET_MISSING',
  workflowPath,
  ...(sourceStepIdentity === undefined ? {} : { sourceStepIdentity }),
});

const routing = (
  routes: readonly Route[] = [],
  diagnostics: readonly Diagnostic[] = [],
): RoutingResult => ({ routes, diagnostics, readerSelections: [] });

const createContext = (
  overrides: Partial<Parameters<CreateNodeRenderContext>[0]> = {},
): NodeRenderContext => {
  const sourceStep = overrides.sourceStep ?? { id: 'source', name: 'Source' };
  return requireCreateNodeRenderContext()({
    workflowPath: ['root', 'child'],
    sourceStepIdentity: 'source',
    sourceStep,
    routing: routing(),
    designState: {},
    ...overrides,
  });
};

const productionFiles = (directory: string): readonly string[] =>
  readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const path = resolve(directory, entry.name);
    if (entry.isDirectory()) return entry.name === '__tests__' ? [] : productionFiles(path);
    return entry.isFile() && /\.(?:ts|tsx|js|mjs)$/.test(entry.name) ? [path] : [];
  });

const importSpecifiers = (source: string): readonly string[] => [
  ...source.matchAll(
    /(?:\bfrom\s*|\bimport\s*(?:\(\s*)?|\brequire\s*\(\s*)['"]([^'"]+)['"]/g,
  ),
].map(match => match[1]);

describe('Story 2.2 — provide readonly render context', () => {
  it('exports a generic factory whose public input and result preserve source and design types', () => {
    const typedFactory = publicApi.createNodeRenderContext<TypedSourceStep, TypedDesignState>;

    expectTypeOf(typedFactory)
      .parameter(0)
      .toEqualTypeOf<PublicNodeRenderContextInput<TypedSourceStep, TypedDesignState>>();
    expectTypeOf(typedFactory)
      .returns
      .toEqualTypeOf<PublicNodeRenderContext<TypedSourceStep, TypedDesignState>>();
  });

  it('preserves exact source and opaque cyclic design references without inspecting either value (AC1, AC5)', () => {
    let sourceAccessorReads = 0;
    const sourceStep: SourceStep = { id: 'source', name: 'Source' };
    Object.defineProperty(sourceStep, 'payload', {
      enumerable: true,
      get: () => {
        sourceAccessorReads += 1;
        throw new Error('source payload must remain opaque');
      },
    });
    let designAccessorReads = 0;
    const designState: DesignState = { selected: true };
    designState.self = designState;
    Object.defineProperty(designState, 'hostState', {
      enumerable: true,
      get: () => {
        designAccessorReads += 1;
        throw new Error('design state must remain opaque');
      },
    });
    const sourceDescriptors = Object.getOwnPropertyDescriptors(sourceStep);
    const designDescriptors = Object.getOwnPropertyDescriptors(designState);
    const sourceStepIdentity = 'caller-owned-source-identity';

    const context = createContext({ sourceStep, sourceStepIdentity, designState });

    expect(context.sourceStep).toBe(sourceStep);
    expect(context.sourceStepIdentity).toBe(sourceStepIdentity);
    expect(context.designState).toBe(designState);
    expect(sourceAccessorReads).toBe(0);
    expect(designAccessorReads).toBe(0);
    expect(Object.getOwnPropertyDescriptors(sourceStep)).toEqual(sourceDescriptors);
    expect(Object.getOwnPropertyDescriptors(designState)).toEqual(designDescriptors);
    expect(Object.isFrozen(sourceStep)).toBe(false);
    expect(Object.isFrozen(designState)).toBe(false);
  });

  it('selects exact-source routes in the exact structured workflow path and aggregate order (AC2)', () => {
    const sourceStep: SourceStep = { id: 'source', name: 'Source' };
    const equalLookingStep: SourceStep = { id: 'source', name: 'Source' };
    const first = route('first', ['root', 'child'], sourceStep);
    const equalLooking = route('equal-looking', ['root', 'child'], equalLookingStep);
    const otherScope = route('other-scope', ['root', 'other'], sourceStep);
    const second = route('second', ['root', 'child'], sourceStep);

    const context = createContext({
      sourceStep,
      routing: routing([first, equalLooking, otherScope, second]),
    });

    expect(context.routes).toEqual([first, second]);
    expect(context.routes[0]).toBe(first);
    expect(context.routes[1]).toBe(second);
  });

  it('includes workflow-scoped and matching-node diagnostics only, preserving exact order and references (AC3)', () => {
    const workflowScoped = diagnostic('workflow', ['root', 'child']);
    const matchingNode = diagnostic('matching', ['root', 'child'], 'source');
    const otherNode = diagnostic('other-node', ['root', 'child'], 'different');
    const otherScope = diagnostic('other-scope', ['root', 'other']);
    const laterWorkflowScoped = diagnostic('later-workflow', ['root', 'child']);

    const context = createContext({
      routing: routing([], [
        workflowScoped,
        matchingNode,
        otherNode,
        otherScope,
        laterWorkflowScoped,
      ]),
    });

    expect(context.diagnostics).toEqual([
      workflowScoped,
      matchingNode,
      laterWorkflowScoped,
    ]);
    expect(context.diagnostics[0]).toBe(workflowScoped);
    expect(context.diagnostics[1]).toBe(matchingNode);
    expect(context.diagnostics[2]).toBe(laterWorkflowScoped);
  });

  it('freezes detached owned containers but leaves supplied route, diagnostic, source, and design values untouched (AC1, AC4)', () => {
    const workflowPath = ['root', 'child'];
    const sourceStep: SourceStep = { id: 'source', name: 'Source' };
    const designState: DesignState = { x: 10, y: 20 };
    const matchingRoute = route('matching', workflowPath, sourceStep);
    const matchingDiagnostic = diagnostic('matching', workflowPath, 'source');
    const routes: Route[] = [matchingRoute];
    const diagnostics: Diagnostic[] = [matchingDiagnostic];
    const aggregate: {
      routes: Route[];
      diagnostics: Diagnostic[];
      readerSelections: unknown[];
    } = { routes, diagnostics, readerSelections: [] };

    const context = createContext({
      workflowPath,
      sourceStep,
      designState,
      routing: aggregate,
    });

    workflowPath.push('mutated');
    routes.length = 0;
    diagnostics.push(diagnostic('late', ['root', 'child'], 'source'));

    expect(context.workflowPath).toEqual(['root', 'child']);
    expect(context.routes).toEqual([matchingRoute]);
    expect(context.diagnostics).toEqual([matchingDiagnostic]);
    expect(Object.isFrozen(context)).toBe(true);
    expect(Object.isFrozen(context.workflowPath)).toBe(true);
    expect(Object.isFrozen(context.routes)).toBe(true);
    expect(Object.isFrozen(context.diagnostics)).toBe(true);
    expect(Object.isFrozen(matchingRoute)).toBe(false);
    expect(Object.isFrozen(matchingDiagnostic)).toBe(false);
    expect(Object.isFrozen(sourceStep)).toBe(false);
    expect(Object.isFrozen(designState)).toBe(false);
  });

  it('copies and matches caller arrays without invoking overridable array methods (AC2, AC4, AC5)', () => {
    const workflowPath = ['root', 'child'];
    const routePath = ['root', 'child'];
    const diagnosticPath = ['root', 'child'];
    const sourceStep: SourceStep = { id: 'source', name: 'Source' };
    const matchingRoute = route('matching', routePath, sourceStep);
    const matchingDiagnostic = diagnostic('matching', diagnosticPath, 'source');
    const routes: Route[] = [matchingRoute];
    const diagnostics: Diagnostic[] = [matchingDiagnostic];
    let overriddenMethodCalls = 0;
    const failIfCalled = () => {
      overriddenMethodCalls += 1;
      throw new Error('caller array method must not be invoked');
    };
    for (const path of [workflowPath, routePath, diagnosticPath]) {
      Object.defineProperty(path, 'every', { value: failIfCalled });
    }
    Object.defineProperty(routes, 'filter', { value: failIfCalled });
    Object.defineProperty(diagnostics, 'filter', { value: failIfCalled });

    const context = createContext({
      workflowPath,
      sourceStep,
      routing: { routes, diagnostics, readerSelections: [] },
    });

    expect(overriddenMethodCalls).toBe(0);
    expect(context.routes).toEqual([matchingRoute]);
    expect(context.diagnostics).toEqual([matchingDiagnostic]);
    expect(Object.isFrozen(routes)).toBe(false);
    expect(Object.isFrozen(diagnostics)).toBe(false);
  });

  it('does not conflate delimiter-collision paths or equal-looking source objects (AC2, AC3)', () => {
    const sourceStep: SourceStep = { id: 'same', name: 'Same' };
    const equalLookingStep: SourceStep = { id: 'same', name: 'Same' };
    const exactRoute = route('exact', ['a|b', 'c'], sourceStep, 'same');
    const collisionRoute = route('collision-route', ['a', 'b|c'], sourceStep, 'same');
    const equalLookingRoute = route('equal-looking-route', ['a|b', 'c'], equalLookingStep, 'same');
    const exactDiagnostic = diagnostic('exact-diagnostic', ['a|b', 'c'], 'same');
    const collisionDiagnostic = diagnostic('collision-diagnostic', ['a', 'b|c'], 'same');

    const context = createContext({
      workflowPath: ['a|b', 'c'],
      sourceStepIdentity: 'same',
      sourceStep,
      routing: routing(
        [collisionRoute, equalLookingRoute, exactRoute],
        [collisionDiagnostic, exactDiagnostic],
      ),
    });

    expect(context.routes).toEqual([exactRoute]);
    expect(context.diagnostics).toEqual([exactDiagnostic]);
    expect(context.routes[0]).toBe(exactRoute);
    expect(context.diagnostics[0]).toBe(exactDiagnostic);
  });

  it('keeps the public factory synchronous, deterministic, framework-neutral, and free of render or persistence side effects (AC5)', () => {
    const sourceStep: SourceStep = { id: 'source', name: 'Source' };
    const designState: DesignState = { position: { x: 1, y: 2 } };
    const matchingRoute = route('matching', ['root', 'child'], sourceStep);
    const matchingDiagnostic = diagnostic('matching', ['root', 'child'], 'source');
    const input = {
      workflowPath: ['root', 'child'],
      sourceStepIdentity: 'source',
      sourceStep,
      routing: routing([matchingRoute], [matchingDiagnostic]),
      designState,
    };

    const first = requireCreateNodeRenderContext()(input);
    const second = requireCreateNodeRenderContext()(input);

    expect(first).not.toBeInstanceOf(Promise);
    expect(second).toEqual(first);
    expect(first.sourceStep).toBe(sourceStep);
    expect(first.designState).toBe(designState);
    expect(Object.values(first).every(value => typeof value !== 'function')).toBe(true);

    const imports = productionFiles(resolve(packageRoot, 'src'))
      .flatMap(file => importSpecifiers(readFileSync(file, 'utf8')));
    expect(imports.filter(specifier =>
      /^(?:vue|react|vscode|@vue\/|@vitejs\/|idb(?:\/|$)|fake-indexeddb)/.test(specifier),
    )).toEqual([]);
  });
});
