import { describe, expect, it } from 'vitest';

import * as publicApi from '../index.js';

type Row = Readonly<Record<string, unknown>>;
type Theme = Readonly<{
  id: string;
  tokens: Readonly<Record<string, string | number>>;
}>;
type CompileResult = Readonly<{
  ok: boolean;
  scene?: Readonly<{ theme?: Theme }>;
  diagnostics: readonly Row[];
}>;
type Compile = (input: Readonly<{
  profile: Row;
  workflow: Row;
  design: Row;
  registrations: readonly Row[];
}>) => Promise<CompileResult>;
type Api = Readonly<{
  compile?: Compile;
}>;

const api = publicApi as unknown as Api;

const lightTokens = {
  'canvas.background': '#f7f8fb',
  'canvas.grid.dot': '#d9dde7',
  'canvas.minimap.background': '#ffffff',
  'canvas.controls.background': '#ffffff',
  'canvas.controls.border': '#d9dee8',
  'canvas.controls.icon': '#475569',
  'node.background': '#ffffff',
  'node.border': '#d9dee8',
  'node.shadow': '#0f172a1f',
  'node.radius': 12,
  'node.leadingIcon.background': '#eef2ff',
  'node.leadingIcon.foreground': '#4f46e5',
  'node.trailingIcon.background': 'transparent',
  'node.trailingIcon.foreground': '#64748b',
  'node.eyebrow.text': '#64748b',
  'node.title.text': '#0f172a',
  'node.body.text': '#475569',
  'node.badge.background': '#eef2ff',
  'node.badge.text': '#4338ca',
  'typography.fontFamily': 'Inter, ui-sans-serif, system-ui, sans-serif',
  'typography.fontSize': 14,
  'typography.fontWeight': 400,
  'typography.lineHeight': 1.5,
  'connection.stroke': '#94a3b8',
  'connection.strokeWidth': 2,
  'connection.label.background': '#ffffff',
  'connection.label.text': '#334155',
  'connection.marker.fill': '#64748b',
  'handle.background': '#ffffff',
  'handle.border': '#94a3b8',
  'selection.outline': '#2563eb',
  'focus.outline': '#1d4ed8',
  'focus.ringStyle': 'double',
  'resize.handle.background': '#ffffff',
  'resize.handle.border': '#64748b',
  'diagnostic.warning.background': '#fffbeb',
  'diagnostic.warning.border': '#f59e0b',
  'diagnostic.warning.text': '#92400e',
  'diagnostic.error.background': '#fef2f2',
  'diagnostic.error.border': '#ef4444',
  'diagnostic.error.text': '#991b1b',
  'diagnostic.conflict.background': '#fff7ed',
  'diagnostic.conflict.border': '#f97316',
  'diagnostic.conflict.text': '#9a3412',
} as const;

const darkTokens = {
  'canvas.background': '#0b1020',
  'canvas.grid.dot': '#25304a',
  'canvas.minimap.background': '#111827',
  'canvas.controls.background': '#1b2333',
  'canvas.controls.border': '#334155',
  'canvas.controls.icon': '#cbd5e1',
  'node.background': '#1b2333',
  'node.border': '#334155',
  'node.shadow': '#000000',
  'node.radius': 12,
  'node.leadingIcon.background': '#25304a',
  'node.leadingIcon.foreground': '#c7d2fe',
  'node.trailingIcon.background': 'transparent',
  'node.trailingIcon.foreground': '#94a3b8',
  'node.eyebrow.text': '#94a3b8',
  'node.title.text': '#e5e7eb',
  'node.body.text': '#94a3b8',
  'node.badge.background': '#312e81',
  'node.badge.text': '#e0e7ff',
  'typography.fontFamily': 'Inter, ui-sans-serif, system-ui, sans-serif',
  'typography.fontSize': 14,
  'typography.fontWeight': 400,
  'typography.lineHeight': 1.5,
  'connection.stroke': '#536078',
  'connection.strokeWidth': 2,
  'connection.label.background': '#1b2333',
  'connection.label.text': '#cbd5e1',
  'connection.marker.fill': '#64748b',
  'handle.background': '#1b2333',
  'handle.border': '#64748b',
  'selection.outline': '#7795ff',
  'focus.outline': '#93c5fd',
  'focus.ringStyle': 'double',
  'resize.handle.background': '#25304a',
  'resize.handle.border': '#94a3b8',
  'diagnostic.warning.background': '#422006',
  'diagnostic.warning.border': '#f59e0b',
  'diagnostic.warning.text': '#fde68a',
  'diagnostic.error.background': '#450a0a',
  'diagnostic.error.border': '#f87171',
  'diagnostic.error.text': '#fecaca',
  'diagnostic.conflict.background': '#431407',
  'diagnostic.conflict.border': '#fb923c',
  'diagnostic.conflict.text': '#fed7aa',
} as const;

const semanticTokenKeys = Object.keys(lightTokens);

const styleRegions = [
  'canvas',
  'canvasGrid',
  'minimap',
  'controls',
  'node',
  'nodeLeadingIcon',
  'nodeEyebrow',
  'nodeTitle',
  'nodeBody',
  'nodeTrailingIcon',
  'nodeBadge',
  'nodePort',
  'nodeResizeHandle',
  'connection',
  'connectionLabel',
  'connectionMarker',
  'selection',
  'focus',
  'diagnosticWarning',
  'diagnosticError',
  'diagnosticConflict',
] as const;

const styleValues = {
  backgroundColor: '#ffffff',
  borderColor: '#d9dee8',
  borderStyle: 'solid',
  borderWidth: 1,
  color: '#0f172a',
  fontFamily: 'Inter, system-ui, sans-serif',
  fontSize: 14,
  fontStyle: 'normal',
  fontWeight: 600,
  lineHeight: 1.5,
  opacity: 0.9,
  shadowBlur: 12,
  shadowColor: '#0f172a1f',
  shadowOffsetX: 0,
  shadowOffsetY: 4,
  strokeColor: '#94a3b8',
  strokeDashArray: '6 4',
  strokeLineCap: 'round',
  strokeLineJoin: 'round',
  strokeWidth: 2,
  textDecoration: 'none',
  textTransform: 'none',
} as const;

const profile = (activeThemeId: 'light' | 'dark', overrides: Partial<Row> = {}): Row => ({
  schemaVersion: 1,
  metadata: { id: `built-in-${activeThemeId}`, name: `Built-in ${activeThemeId}` },
  activeThemeId,
  themes: {},
  tokens: {},
  shapes: {},
  nodeRules: [],
  connectivityRules: [],
  canvas: {},
  sampleWorkflows: [],
  ...overrides,
});

const input = (designerProfile: Row) => ({
  profile: designerProfile,
  workflow: {
    id: 'theme-preview',
    name: 'Theme preview',
    steps: [{ id: 'start', rootStep: true, name: 'Start' }],
  },
  design: {
    schemaVersion: 1,
    workflowPath: ['theme-preview'],
    nodes: {},
    edges: {},
  },
  registrations: [{
    hostId: 'theme-atdd',
    routeId: 'theme-preview',
    protocolVersion: 1,
    adapter: { id: 'theme-adapter', protocolVersion: 1, capabilities: [] },
  }],
});

const compile = async (designerProfile: Row): Promise<CompileResult> => {
  expect(api.compile, 'public profile-to-scene compiler').toBeTypeOf('function');
  if (typeof api.compile !== 'function') throw new Error('Missing public compiler');
  return api.compile(input(designerProfile));
};

const resolvedTheme = (result: CompileResult): Theme => {
  expect(result.ok).toBe(true);
  expect(result.scene?.theme).toBeDefined();
  if (result.scene?.theme === undefined) throw new Error('Missing resolved scene theme');
  return result.scene.theme;
};

describe('Story 1.3 — built-in themes and semantic tokens', () => {
  it('[P0] compiles the complete reference-aligned light semantic surface', async () => { const source = profile('light');
  const before = JSON.stringify(source);
  const first = await compile(source);
  const second = await compile(profile('light'));
  const theme = resolvedTheme(first);
  const secondTheme = resolvedTheme(second);
  
  expect(theme.id).toBe('light');
  expect(Object.keys(theme.tokens)).toEqual(semanticTokenKeys);
  expect(theme.tokens).toEqual(lightTokens);
  expect(JSON.stringify(secondTheme)).toBe(JSON.stringify(theme));
  expect(theme).not.toBe(secondTheme);
  expect(theme.tokens).not.toBe(secondTheme.tokens);
  expect(theme).not.toBe(publicApi.DESIGNER_BUILT_IN_THEMES.light);
  expect(theme.tokens).not.toBe(publicApi.DESIGNER_BUILT_IN_THEMES.light.tokens);
  expect(Object.isFrozen(theme)).toBe(true);
  expect(Object.isFrozen(theme.tokens)).toBe(true);
  expect(JSON.stringify(source)).toBe(before); });

  it('[P0] compiles an independently authored complete dark palette', async () => { const light = resolvedTheme(await compile(profile('light')));
  const dark = resolvedTheme(await compile(profile('dark')));
  
  expect(dark.id).toBe('dark');
  expect(Object.keys(dark.tokens)).toEqual(semanticTokenKeys);
  expect(dark.tokens).toEqual(darkTokens);
  expect(dark.tokens).not.toEqual(light.tokens);
  expect(dark.tokens['canvas.background']).not.toBe('#080704');
  expect(Object.isFrozen(dark)).toBe(true); });

  it('[P0] rejects unsupported style properties with a stable profile diagnostic', async () => { const invalid = profile('light', {
    themes: {
      custom: {
        parentId: 'light',
        styles: {
          node: { backgroundColor: '#ffffff', position: 'fixed' },
        },
      },
    },
  });
  const compilerInput = input(invalid);
  let workflowReads = 0;
  Object.defineProperty(compilerInput.workflow, 'steps', {
    enumerable: true,
    get: () => {
      workflowReads += 1;
      throw new Error('workflow must not be read after profile failure');
    },
  });
  
  expect(api.compile, 'public profile-to-scene compiler').toBeTypeOf('function');
  if (typeof api.compile !== 'function') throw new Error('Missing public compiler');
  await expect(api.compile!(compilerInput)).rejects.toMatchObject({
    code: 'DESIGNER_PROFILE_STYLE_PROPERTY_UNSUPPORTED',
    path: '$["themes"]["custom"]["styles"]["node"]["position"]',
  });
  expect(workflowReads).toBe(0);
  expect(resolvedTheme(await compile(profile('light'))).tokens['node.background']).toBe('#ffffff'); });

  it('publishes exact closed region/property vocabularies and accepts every approved property', async () => { expect(publicApi.DESIGNER_THEME_STYLE_REGIONS).toEqual(styleRegions);
  expect(publicApi.DESIGNER_THEME_STYLE_PROPERTIES).toEqual(Object.keys(styleValues));
  
  const styles = Object.fromEntries(styleRegions.map(region => [region, styleValues]));
  const compiled = await compile(profile('light', {
    themes: {
      complete: {
        parentId: 'light',
        tokens: { 'connection.strokeWidth': 3 },
        styles,
      },
    },
  }));
  expect(compiled.ok).toBe(true); });

  it('rejects unknown declaration fields, selector-like regions, and active CSS values deterministically', async () => { const cases = [
    {
      declaration: [],
      code: 'DESIGNER_PROFILE_INVALID_INPUT',
      path: '$["themes"]["custom"]',
    },
    {
      declaration: { tokens: [] },
      code: 'DESIGNER_PROFILE_INVALID_INPUT',
      path: '$["themes"]["custom"]["tokens"]',
    },
    {
      declaration: { tokens: { 'unknown.token': '#ffffff' } },
      code: 'DESIGNER_PROFILE_UNKNOWN_FIELD',
      path: '$["themes"]["custom"]["tokens"]["unknown.token"]',
    },
    {
      declaration: { tokens: { 'connection.strokeWidth': 'wide' } },
      code: 'DESIGNER_PROFILE_INVALID_INPUT',
      path: '$["themes"]["custom"]["tokens"]["connection.strokeWidth"]',
    },
    {
      declaration: { tokens: { 'node.title.text': 42 } },
      code: 'DESIGNER_PROFILE_INVALID_INPUT',
      path: '$["themes"]["custom"]["tokens"]["node.title.text"]',
    },
    {
      declaration: { tokens: { 'focus.ringStyle': 'sparkle' } },
      code: 'DESIGNER_PROFILE_INVALID_INPUT',
      path: '$["themes"]["custom"]["tokens"]["focus.ringStyle"]',
    },
    {
      declaration: { parentId: 'light', extra: true },
      code: 'DESIGNER_PROFILE_UNKNOWN_FIELD',
      path: '$["themes"]["custom"]["extra"]',
    },
    {
      declaration: { parentId: '' },
      code: 'DESIGNER_PROFILE_INVALID_INPUT',
      path: '$["themes"]["custom"]["parentId"]',
    },
    {
      declaration: { styles: { '.node:hover': { color: '#ffffff' } } },
      code: 'DESIGNER_PROFILE_UNKNOWN_FIELD',
      path: '$["themes"]["custom"]["styles"][".node:hover"]',
    },
    {
      declaration: { styles: [] },
      code: 'DESIGNER_PROFILE_INVALID_INPUT',
      path: '$["themes"]["custom"]["styles"]',
    },
    {
      declaration: { styles: { node: [] } },
      code: 'DESIGNER_PROFILE_INVALID_INPUT',
      path: '$["themes"]["custom"]["styles"]["node"]',
    },
    {
      declaration: { styles: { node: { borderStyle: 'groove' } } },
      code: 'DESIGNER_PROFILE_INVALID_INPUT',
      path: '$["themes"]["custom"]["styles"]["node"]["borderStyle"]',
    },
    {
      declaration: { styles: { node: { fontStyle: 'slanted' } } },
      code: 'DESIGNER_PROFILE_INVALID_INPUT',
      path: '$["themes"]["custom"]["styles"]["node"]["fontStyle"]',
    },
    {
      declaration: { styles: { node: { fontWeight: 'semibold' } } },
      code: 'DESIGNER_PROFILE_INVALID_INPUT',
      path: '$["themes"]["custom"]["styles"]["node"]["fontWeight"]',
    },
    {
      declaration: { styles: { connection: { strokeLineCap: 'flat' } } },
      code: 'DESIGNER_PROFILE_INVALID_INPUT',
      path: '$["themes"]["custom"]["styles"]["connection"]["strokeLineCap"]',
    },
    {
      declaration: { styles: { connection: { strokeLineJoin: 'curve' } } },
      code: 'DESIGNER_PROFILE_INVALID_INPUT',
      path: '$["themes"]["custom"]["styles"]["connection"]["strokeLineJoin"]',
    },
    {
      declaration: { styles: { nodeTitle: { textDecoration: 'blink' } } },
      code: 'DESIGNER_PROFILE_INVALID_INPUT',
      path: '$["themes"]["custom"]["styles"]["nodeTitle"]["textDecoration"]',
    },
    {
      declaration: { styles: { nodeTitle: { textTransform: 'small-caps' } } },
      code: 'DESIGNER_PROFILE_INVALID_INPUT',
      path: '$["themes"]["custom"]["styles"]["nodeTitle"]["textTransform"]',
    },
    {
      declaration: { styles: { connection: { strokeDashArray: '6 nope' } } },
      code: 'DESIGNER_PROFILE_INVALID_INPUT',
      path: '$["themes"]["custom"]["styles"]["connection"]["strokeDashArray"]',
    },
    {
      declaration: { styles: { node: { borderStyle: 'Solid' } } },
      code: 'DESIGNER_PROFILE_INVALID_INPUT',
      path: '$["themes"]["custom"]["styles"]["node"]["borderStyle"]',
    },
    {
      declaration: { styles: { node: { fontStyle: 'Italic' } } },
      code: 'DESIGNER_PROFILE_INVALID_INPUT',
      path: '$["themes"]["custom"]["styles"]["node"]["fontStyle"]',
    },
    {
      declaration: { styles: { node: { fontWeight: 'Bold' } } },
      code: 'DESIGNER_PROFILE_INVALID_INPUT',
      path: '$["themes"]["custom"]["styles"]["node"]["fontWeight"]',
    },
    {
      declaration: { styles: { connection: { strokeLineCap: 'Round' } } },
      code: 'DESIGNER_PROFILE_INVALID_INPUT',
      path: '$["themes"]["custom"]["styles"]["connection"]["strokeLineCap"]',
    },
    {
      declaration: { styles: { connection: { strokeLineJoin: 'Bevel' } } },
      code: 'DESIGNER_PROFILE_INVALID_INPUT',
      path: '$["themes"]["custom"]["styles"]["connection"]["strokeLineJoin"]',
    },
    {
      declaration: { styles: { nodeTitle: { textDecoration: 'Underline' } } },
      code: 'DESIGNER_PROFILE_INVALID_INPUT',
      path: '$["themes"]["custom"]["styles"]["nodeTitle"]["textDecoration"]',
    },
    {
      declaration: { styles: { nodeTitle: { textTransform: 'Uppercase' } } },
      code: 'DESIGNER_PROFILE_INVALID_INPUT',
      path: '$["themes"]["custom"]["styles"]["nodeTitle"]["textTransform"]',
    },
    {
      declaration: { styles: { node: { color: 'var(--brand)' } } },
      code: 'DESIGNER_PROFILE_INVALID_INPUT',
      path: '$["themes"]["custom"]["styles"]["node"]["color"]',
    },
    {
      declaration: { styles: { node: { backgroundColor: 'url(https://example.invalid/a)' } } },
      code: 'DESIGNER_PROFILE_INVALID_INPUT',
      path: '$["themes"]["custom"]["styles"]["node"]["backgroundColor"]',
    },
    {
      declaration: { styles: { node: { color: 'red; position: fixed' } } },
      code: 'DESIGNER_PROFILE_INVALID_INPUT',
      path: '$["themes"]["custom"]["styles"]["node"]["color"]',
    },
    {
      declaration: { styles: { node: { backgroundColor: 'paint(server)' } } },
      code: 'DESIGNER_PROFILE_INVALID_INPUT',
      path: '$["themes"]["custom"]["styles"]["node"]["backgroundColor"]',
    },
    {
      declaration: { styles: { node: { opacity: 2 } } },
      code: 'DESIGNER_PROFILE_INVALID_INPUT',
      path: '$["themes"]["custom"]["styles"]["node"]["opacity"]',
    },
    {
      declaration: { tokens: { 'node.title.text': '@import "theme.css"' } },
      code: 'DESIGNER_PROFILE_INVALID_INPUT',
      path: '$["themes"]["custom"]["tokens"]["node.title.text"]',
    },
    {
      declaration: { tokens: { 'node.radius': 'calc(8px + 4px)' } },
      code: 'DESIGNER_PROFILE_INVALID_INPUT',
      path: '$["themes"]["custom"]["tokens"]["node.radius"]',
    },
    {
      declaration: { tokens: { 'node.background': 'linear-gradient(#fff, #000)' } },
      code: 'DESIGNER_PROFILE_INVALID_INPUT',
      path: '$["themes"]["custom"]["tokens"]["node.background"]',
    },
    {
      declaration: { tokens: { 'node.background': 'rgb()' } },
      code: 'DESIGNER_PROFILE_INVALID_INPUT',
      path: '$["themes"]["custom"]["tokens"]["node.background"]',
    },
    {
      declaration: { tokens: { 'node.background': '#12' } },
      code: 'DESIGNER_PROFILE_INVALID_INPUT',
      path: '$["themes"]["custom"]["tokens"]["node.background"]',
    },
    {
      declaration: { tokens: { 'node.background': '#ggg' } },
      code: 'DESIGNER_PROFILE_INVALID_INPUT',
      path: '$["themes"]["custom"]["tokens"]["node.background"]',
    },
    {
      declaration: { tokens: { 'node.background': 'CurrentColor' } },
      code: 'DESIGNER_PROFILE_INVALID_INPUT',
      path: '$["themes"]["custom"]["tokens"]["node.background"]',
    },
    {
      declaration: { styles: { connection: { strokeDashArray: '6,,4' } } },
      code: 'DESIGNER_PROFILE_INVALID_INPUT',
      path: '$["themes"]["custom"]["styles"]["connection"]["strokeDashArray"]',
    },
    {
      declaration: { styles: { connection: { strokeDashArray: '6, ,4' } } },
      code: 'DESIGNER_PROFILE_INVALID_INPUT',
      path: '$["themes"]["custom"]["styles"]["connection"]["strokeDashArray"]',
    },
  ] as const;
  
  for (const invalid of cases) {
    await expect(compile(profile('light', {
      themes: { custom: invalid.declaration },
    }))).rejects.toMatchObject({
      code: invalid.code,
      path: invalid.path,
    });
  }
  expect(await compile(profile('light', {
    themes: {
      custom: {
        parentId: 'light',
        tokens: { 'node.background': 'rgb(255, 255, 255)' },
        styles: {
          node: { color: 'hsl(210 50% 40% / 75%)' },
          connection: { strokeDashArray: '6, 4' },
        },
      },
    },
  }))).toEqual(expect.objectContaining({ ok: true })); });

  it('keeps definitions and exported vocabularies frozen while returning fresh detached resolutions', async () => { const definition = publicApi.DESIGNER_BUILT_IN_THEMES.light;
  const first = publicApi.resolveBuiltInDesignerTheme('light');
  const second = publicApi.resolveBuiltInDesignerTheme('light');
  const tokenKeys = [...publicApi.DESIGNER_SEMANTIC_TOKEN_KEYS];
  const styleProperties = [...publicApi.DESIGNER_THEME_STYLE_PROPERTIES];
  const styleRegionsBefore = [...publicApi.DESIGNER_THEME_STYLE_REGIONS];
  
  expect(Object.isFrozen(publicApi.DESIGNER_SEMANTIC_TOKEN_KEYS)).toBe(true);
  expect(publicApi.BUILT_IN_DESIGNER_THEME_IDS).toEqual(['light', 'dark']);
  expect(Object.isFrozen(publicApi.BUILT_IN_DESIGNER_THEME_IDS)).toBe(true);
  expect(Reflect.set(publicApi.BUILT_IN_DESIGNER_THEME_IDS, 0, 'changed')).toBe(false);
  expect(Object.isFrozen(publicApi.DESIGNER_THEME_STYLE_PROPERTIES)).toBe(true);
  expect(Object.isFrozen(publicApi.DESIGNER_THEME_STYLE_REGIONS)).toBe(true);
  expect(Reflect.set(publicApi.DESIGNER_SEMANTIC_TOKEN_KEYS, 0, 'changed')).toBe(false);
  expect(Reflect.set(publicApi.DESIGNER_THEME_STYLE_PROPERTIES, 0, 'changed')).toBe(false);
  expect(Reflect.set(publicApi.DESIGNER_THEME_STYLE_REGIONS, 0, 'changed')).toBe(false);
  expect([...publicApi.DESIGNER_SEMANTIC_TOKEN_KEYS]).toEqual(tokenKeys);
  expect([...publicApi.DESIGNER_THEME_STYLE_PROPERTIES]).toEqual(styleProperties);
  expect([...publicApi.DESIGNER_THEME_STYLE_REGIONS]).toEqual(styleRegionsBefore);
  const afterMutationAttempt = publicApi.resolveBuiltInDesignerTheme('light');
  expect(Object.keys(afterMutationAttempt.tokens)).toEqual(tokenKeys);
  expect(afterMutationAttempt.tokens).toEqual(lightTokens);
  expect(Object.isFrozen(publicApi.DESIGNER_BUILT_IN_THEMES)).toBe(true);
  expect(Object.isFrozen(definition)).toBe(true);
  expect(Object.isFrozen(definition.tokens)).toBe(true);
  expect(first).not.toBe(second);
  expect(Object.isFrozen(publicApi.DESIGNER_BUILT_IN_THEMES.dark)).toBe(true);
  expect(Object.isFrozen(publicApi.DESIGNER_BUILT_IN_THEMES.dark.tokens)).toBe(true);
  expect(first).not.toBe(definition);
  expect(first.tokens).not.toBe(second.tokens);
  expect(first.tokens).not.toBe(definition.tokens);
  expect(first.tokens).toEqual(lightTokens);
  expect(Reflect.set(first.tokens, 'canvas.background', '#000000')).toBe(false);
  expect(Reflect.set(definition.tokens, 'canvas.background', '#000000')).toBe(false);
  expect(first.tokens['canvas.background']).toBe('#f7f8fb');
  expect(definition.tokens['canvas.background']).toBe('#f7f8fb'); });

  it('[P0] rejects an unknown active theme through the typed profile boundary', async () => { await expect(compile({
    ...profile('light'),
    activeThemeId: 'custom',
  })).rejects.toMatchObject({
    code: 'DESIGNER_PROFILE_THEME_UNSUPPORTED',
    path: '$["activeThemeId"]',
  }); });
});
