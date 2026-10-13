/**
 * Story 4.4 — the profile lifecycle, driven from VS Code commands.
 *
 * Every scenario goes through `activateWorkflowDesignerExtension` and
 * `vscode.commands.executeCommand('beehexa.workflowDesigner.…')` rather than calling the factory,
 * because the story's claim is about the COMMAND surface: Story 4.1 gates cohort → capability →
 * port presence, and four ports that were declared but never bound is exactly the defect this story
 * closes.
 *
 * `vscode.workspace.fs` is wrapped by a recording proxy for the duration of each scenario, so
 * "nothing was written before the prompt was answered" is a MEASUREMENT rather than a promise.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import * as vscode from 'vscode';
import {
  exportDesignerProfileYaml,
  prepareDesignerProfileYamlImport,
  type DesignerDiagnostic,
} from '@beehexa/workflow-designer-core';
import { createProfileSampleBundleExchangeSession } from '@beehexa/workflow-designer-playground';
import {
  DESIGNER_PROFILE_COMMAND_CANCELLED,
  DESIGNER_PROFILE_COMMAND_NO_SESSION,
  DESIGNER_PROFILE_COMMAND_NO_TARGET,
  DESIGNER_PROFILE_COMMAND_STATE_UNAVAILABLE,
  WORKFLOW_DESIGNER_PROFILE_COMMAND_EXPLANATIONS,
  activateWorkflowDesignerExtension,
  deactivateWorkflowDesignerExtension,
  type WorkflowDesignerProfileCommandResult,
} from '../index.js';
// Imported DIRECTLY, never through `../index.js` — see the note there about the playground barrel's
// transform cost and Story 4.1's frozen 5 s ATDD budget.
import { createWorkflowDesignerProfileFolderBridge } from '../profileFolderBridge.js';
import { createWorkflowDesignerProfileCommands } from '../profileCommands.js';
import { createWorkflowDesignerBundleCodec } from '@beehexa/workflow-designer-playground/profileFolderSession';

type Row = Readonly<Record<string, unknown>>;
type Disposable = Readonly<{ dispose(): unknown }>;

const packageRoot = resolve(fileURLToPath(new URL('../../', import.meta.url)));
const encoder = new TextEncoder();
const decoder = new TextDecoder();

const vscodeStub = vscode as unknown as Readonly<{
  __reset(): void;
  __setFs(dirs: Record<string, [string, number][]>, files: Record<string, string>): void;
  __setWorkspaceFolders(
    folders: (string | { name: string; path?: string; uri?: string })[] | undefined,
  ): void;
  __setWritableSchemes(schemes: Record<string, boolean> | undefined): void;
  __clickAction(label: string | undefined): void;
  __setFileDialogAnswers(answers: readonly (string | readonly string[] | undefined)[]): void;
  __shownFileDialogs(): readonly Readonly<{ kind: 'open' | 'save'; options: Record<string, unknown> }>[];
  __failPicker(message: string | undefined): void;
  __fire(which: string, value?: unknown): Promise<void>;
  __ui(): Readonly<{ warnings: readonly string[] }>;
  __written(): Map<string, string>;
  Uri: Readonly<{ file(path: string): vscode.Uri }>;
  commands: Readonly<{ executeCommand(command: string, ...args: unknown[]): Promise<unknown> }>;
}>;

const extensionContext = (): Row => ({
  subscriptions: [] as Disposable[],
  extensionUri: vscodeStub.Uri.file(packageRoot),
  extension: {
    id: 'beehexa-corp.workflow-designer-vscode',
    packageJSON: JSON.parse(readFileSync(resolve(packageRoot, 'package.json'), 'utf8')) as Row,
  },
});

const HOST_FACTS = Object.freeze({
  uiKind: 'desktop' as const,
  extensionKind: 'workspace' as const,
  hasWorkspaceFs: true,
  hasNodeRuntime: true,
  playgroundRunning: false,
});

// ───────────────────────────── canonical fixtures ─────────────────────────────

/** A valid `DesignerProfile`, shaped exactly as Story 1.2's own ATDD fixture is. */
const profileFixture = (id: string): Row => ({
  schemaVersion: 1,
  metadata: { id, name: `${id} profile` },
  activeThemeId: 'light',
  themes: {},
  tokens: { spacing: { medium: 12, small: 8 } },
  shapes: {},
  nodeRules: [],
  connectivityRules: [],
  canvas: { gridSize: 16 },
  sampleWorkflows: [],
});

/** A valid bundle sample, shaped exactly as Story 2.9's own ATDD fixture is. */
const sampleFixture = (id: string, label: string): Row => ({
  id,
  workflow: {
    id,
    name: label,
    steps: [
      { id: 'start', name: `${label} start`, rootStep: true, type: 'TASK', next: 'done' },
      { id: 'done', name: `${label} done` },
    ],
  },
  design: {
    schemaVersion: 1,
    workflowPath: [id],
    nodes: {},
    edges: {},
    viewport: { x: 0, y: 0, width: 1_280, height: 720, scale: 1 },
  },
});

const profileYaml = (id: string): string =>
  decoder.decode(exportDesignerProfileYaml(profileFixture(id)));

/** The SAME canonical JSON the host writes into a `samples/<id>.yaml` member. */
const sampleMember = (sample: Row): string => JSON.stringify(canonical(sample));

const canonical = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(canonical);
  if (value !== null && typeof value === 'object') {
    const source = value as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(source).sort()) out[key] = canonical(source[key]);
    return out;
  }
  return value;
};

/** A profile folder holding the canonical member plus one sample. */
const layout = (
  base: string,
  members: Readonly<Record<string, string>>,
): Readonly<{ dirs: Record<string, [string, number][]>; files: Record<string, string> }> => {
  const dirs: Record<string, [string, number][]> = { [base]: [] };
  const files: Record<string, string> = {};
  for (const [path, text] of Object.entries(members)) {
    files[`${base}/${path}`] = text;
    const slash = path.indexOf('/');
    if (slash < 0) {
      dirs[base]!.push([path, 1]);
      continue;
    }
    const directory = path.slice(0, slash);
    if (!dirs[base]!.some(([name]) => name === directory)) dirs[base]!.push([directory, 2]);
    const key = `${base}/${directory}`;
    dirs[key] = dirs[key] ?? [];
    dirs[key]!.push([path.slice(slash + 1), 1]);
  }
  return { dirs, files };
};

/**
 * The folder's canonical members: the profile, plus one sample in the encoding this host writes.
 *
 */
const members = (overrides: Readonly<Record<string, string>> = {}): Record<string, string> => ({
  'designer.yaml': profileYaml('local-profile'),
  'samples/order-sync.yaml': sampleMember(sampleFixture('order-sync', 'Order sync')),
  ...overrides,
});

// ───────────────────────────── the recording proxy ─────────────────────────────

type Recorded = Readonly<{ method: string; uri: string }>;
let recorded: Recorded[] = [];
let restoreFs: (() => void) | undefined;

const FS_METHODS = ['stat', 'readDirectory', 'readFile', 'createDirectory', 'writeFile', 'delete'] as const;

const recordFs = (): void => {
  const fs = (vscode.workspace as unknown as { fs: Record<string, unknown> }).fs;
  const originals = new Map<string, unknown>();
  for (const method of FS_METHODS) {
    const original = fs[method] as (...args: unknown[]) => unknown;
    originals.set(method, original);
    fs[method] = (...args: unknown[]) => {
      recorded.push(Object.freeze({
        method,
        uri: String((args[0] as { path?: string } | undefined)?.path ?? ''),
      }));
      return original(...args);
    };
  }
  restoreFs = () => {
    for (const [method, original] of originals) fs[method] = original;
    restoreFs = undefined;
  };
};

const mutations = (): readonly Recorded[] =>
  recorded.filter((call) => call.method === 'writeFile'
    || call.method === 'createDirectory'
    || call.method === 'delete');

// ───────────────────────────── the harness ─────────────────────────────

type Bridge = ReturnType<typeof createWorkflowDesignerProfileFolderBridge>;

let bridge: Bridge | undefined;

const activate = async (
  facts: Readonly<Record<string, unknown>> = HOST_FACTS,
): Promise<Bridge> => {
  const folder = createWorkflowDesignerProfileFolderBridge();
  const commands = createWorkflowDesignerProfileCommands({ folder });
  await activateWorkflowDesignerExtension(extensionContext() as never, {
    hostFacts: facts as never,
    capabilityPorts: {
      'beehexa.workflowDesigner.openProfileFolder': () => folder.open(),
      'beehexa.workflowDesigner.validateProfile': (target?: unknown) => commands.validateProfile(target),
      'beehexa.workflowDesigner.importProfile': (source?: unknown) => commands.importProfile(source),
      'beehexa.workflowDesigner.exportProfile': (input?: unknown) => commands.exportProfile(input),
      'beehexa.workflowDesigner.reloadProfile': () => commands.reloadProfile(),
    },
  });
  bridge = folder;
  return folder;
};

const run = async (
  command: string,
  ...args: readonly unknown[]
): Promise<WorkflowDesignerProfileCommandResult> =>
  await vscodeStub.commands.executeCommand(
    `beehexa.workflowDesigner.${command}`,
    ...args,
  ) as WorkflowDesignerProfileCommandResult;

const openFolderAt = async (base: string, uri?: string): Promise<void> => {
  vscodeStub.__setWorkspaceFolders([
    uri === undefined ? { name: 'profile', path: base } : { name: 'profile', uri },
  ]);
  await vscodeStub.commands.executeCommand('beehexa.workflowDesigner.openProfileFolder');
};

const codes = (diagnostics: readonly DesignerDiagnostic[]): readonly string[] =>
  diagnostics.map((diagnostic) => diagnostic.code);

beforeEach(() => {
  vscodeStub.__reset();
  recorded = [];
  bridge = undefined;
  recordFs();
});

afterEach(async () => {
  restoreFs?.();
  bridge?.dispose();
  await deactivateWorkflowDesignerExtension();
  vscodeStub.__reset();
});

describe('Story 4.4 — the four profile commands answer, and answer canonically', () => {
  test('a valid open folder validates with the canonical preview diagnostics and writes nothing', async () => {
    const { dirs, files } = layout('/ws/profile', members());
    vscodeStub.__setFs(dirs, files);
    await activate();
    await openFolderAt('/ws/profile');
    recorded = [];

    const result = await run('validateProfile');

    expect(result.ok).toBe(true);
    expect(result.command).toBe('beehexa.workflowDesigner.validateProfile');
    const direct = prepareDesignerProfileYamlImport(encoder.encode(profileYaml('local-profile')));
    expect(direct.ok).toBe(true);
    expect(result.diagnostics).toEqual(direct.ok ? direct.preview.diagnostics : []);
    // Every byte arrived on `workspace.fs`, at a `joinPath`-derived URI, and nothing was written.
    expect(recorded.some((call) => call.method === 'readFile' && call.uri.endsWith('/designer.yaml')))
      .toBe(true);
    expect(mutations()).toEqual([]);
  });

  test('an invalid profile validates to the canonical failure diagnostics, verbatim', async () => {
    const broken = 'schemaVersion: 1\nmetadata:\n  id: 42\n  name: broken\n';
    const { dirs, files } = layout('/ws/profile', members({ 'designer.yaml': broken }));
    vscodeStub.__setFs(dirs, files);
    await activate();
    await openFolderAt('/ws/profile');
    recorded = [];

    const result = await run('validateProfile', vscodeStub.Uri.file('/ws/profile/designer.yaml'));

    expect(result.ok).toBe(false);
    const direct = prepareDesignerProfileYamlImport(encoder.encode(broken));
    expect(direct.ok).toBe(false);
    expect(result.diagnostics).toEqual(direct.diagnostics);
    expect(codes(result.diagnostics).every((code) => code.startsWith('DESIGNER_PROFILE'))).toBe(true);
    expect(mutations()).toEqual([]);
  });

  test('with no folder open and no argument, validation refuses without touching `workspace.fs`', async () => {
    await activate();
    recorded = [];

    const result = await run('validateProfile');

    expect(result.ok).toBe(false);
    expect(codes(result.diagnostics)).toEqual([DESIGNER_PROFILE_COMMAND_NO_TARGET]);
    expect(result.diagnostics[0]!.safeMessage).toBe(
      WORKFLOW_DESIGNER_PROFILE_COMMAND_EXPLANATIONS[DESIGNER_PROFILE_COMMAND_NO_TARGET],
    );
    expect(recorded).toEqual([]);
  });

  /**
   * ⛔ THE DIFFERENTIAL TEST — the reason "diagnostics match the playground" is provable rather
   * than claimed.
   *
   * There is no second validator to keep in step: `prepareDesignerProfileYamlImport` is ONE exported
   * function, the playground calls it at `profileSampleBundles.ts:521`, and the command calls the
   * same import. So this compares two call sites of one symbol over identical bytes — it can only
   * fail if the command mutates, filters, re-orders or re-wraps the result, which is precisely the
   * failure worth catching.
   */
  test('validation is field-for-field identical to the canonical import over six inputs', async () => {
    const oversized = `metadata:\n  name: "${'x'.repeat(2 * 1024 * 1024)}"\n`;
    const table: Readonly<Record<string, string>> = Object.freeze({
      valid: profileYaml('differential'),
      unsupportedSchemaVersion: 'schemaVersion: 99\nmetadata:\n  id: later\n  name: Later\n',
      badMetadataId: 'schemaVersion: 1\nmetadata:\n  id: "  "\n  name: Blank\n',
      themeCycle: profileYaml('cycle').replace(
        'themes: {}',
        'themes:\n  a:\n    parentId: b\n    styles: {}\n  b:\n    parentId: a\n    styles: {}',
      ),
      oversized,
      malformed: '\t- [unclosed\n: :\n',
    });

    const dirs: Record<string, [string, number][]> = { '/ws/inputs': [] };
    const files: Record<string, string> = {};
    for (const [name, text] of Object.entries(table)) {
      dirs['/ws/inputs']!.push([`${name}.yaml`, 1]);
      files[`/ws/inputs/${name}.yaml`] = text;
    }
    vscodeStub.__setFs(dirs, files);
    await activate();

    for (const [name, text] of Object.entries(table)) {
      const result = await run('validateProfile', vscodeStub.Uri.file(`/ws/inputs/${name}.yaml`));
      const direct = prepareDesignerProfileYamlImport(encoder.encode(text));
      const expected = direct.ok ? direct.preview.diagnostics : direct.diagnostics;
      expect(result.ok, name).toBe(direct.ok);
      // Field for field, INCLUDING `id`, `safeDetails` and order.
      expect(result.diagnostics, name).toEqual(expected);
    }
  });

  test('`file:`, `vscode-remote:` and `vscode-vfs:` roots validate identically', async () => {
    const answers: string[] = [];
    const roots = [
      { uri: 'file:///ws/profile', base: '/ws/profile' },
      { uri: 'vscode-remote://ssh-remote+box/remote/profile', base: '/remote/profile' },
      { uri: 'vscode-vfs://github/owner/repo', base: '/owner/repo' },
    ];
    for (const root of roots) {
      vscodeStub.__reset();
      const { dirs, files } = layout(root.base, members());
      vscodeStub.__setFs(dirs, files);
      await activate();
      await openFolderAt(root.base, root.uri);
      const result = await run('validateProfile');
      expect(result.ok, root.uri).toBe(true);
      answers.push(JSON.stringify(result.diagnostics));
      bridge?.dispose();
      await deactivateWorkflowDesignerExtension();
    }
    expect(new Set(answers).size).toBe(1);
  });

  test('an export with no secrets emits deterministic bytes, and writes only when given a target', async () => {
    const { dirs, files } = layout('/ws/profile', members());
    vscodeStub.__setFs(dirs, files);
    await activate();
    await openFolderAt('/ws/profile');
    recorded = [];

    const first = await run('exportProfile', {});
    const second = await run('exportProfile', {});

    expect(first.ok, JSON.stringify(first.diagnostics)).toBe(true);
    expect(first.artifact).toBeDefined();
    expect(first.artifact!.kind).toBe('complete');
    expect(vscodeStub.__ui().warnings).toEqual([]);
    // Byte-identical across repeated executions — Story 2.9 AC-1, through this host's codec.
    expect(decoder.decode(second.artifact!.bytes)).toBe(decoder.decode(first.artifact!.bytes));
    // No target argument, so nothing was written.
    expect(mutations()).toEqual([]);

    const third = await run('exportProfile', { target: vscodeStub.Uri.file('/ws/out.bundle') });
    expect(third.ok).toBe(true);
    expect(vscodeStub.__written().get('/ws/out.bundle'))
      .toBe(decoder.decode(first.artifact!.bytes));
  });

  test('a credential-shaped value is warned about before emission, and dismissal cancels it', async () => {
    const secret = members({
      'samples/order-sync.yaml': sampleMember(sampleFixture('order-sync', 'sk_live_abcdefghijkl')),
    });
    const { dirs, files } = layout('/ws/profile', secret);
    vscodeStub.__setFs(dirs, files);
    await activate();
    await openFolderAt('/ws/profile');
    recorded = [];

    // 1. Dismissed → no artifact, no write, and `emitExport` was never reached.
    vscodeStub.__clickAction(undefined);
    const cancelled = await run('exportProfile', {});
    expect(cancelled.ok).toBe(false);
    expect(cancelled.cancelled).toBe(true);
    expect(codes(cancelled.diagnostics)).toEqual([DESIGNER_PROFILE_COMMAND_CANCELLED]);
    expect(cancelled.artifact).toBeUndefined();
    expect(mutations()).toEqual([]);
    const warning = vscodeStub.__ui().warnings[0] ?? '';
    expect(warning).toContain('secrets');
    expect(warning).toContain('[REDACTED]');
    // ⛔ The value itself never reaches a notification.
    expect(warning).not.toContain('sk_live_abcdefghijkl');

    // 2. Acknowledged → `acknowledgeExport` then `emitExport`, and the artifact arrives.
    vscodeStub.__clickAction('Export Anyway');
    const exported = await run('exportProfile', {});
    expect(exported.ok).toBe(true);
    expect(exported.artifact).toBeDefined();
    expect(mutations()).toEqual([]);
  });

  test('a valid bundle imports, publishes through `session.save`, and a malformed one changes nothing', async () => {
    const { dirs, files } = layout('/ws/profile', members());
    const codec = createWorkflowDesignerBundleCodec();
    const source = createProfileSampleBundleExchangeSession({
      initialState: { profile: profileFixture('imported') as never, samples: [] },
      codec,
    });
    const preview = source.previewExport('profile-only');
    const emitted = source.emitExport({ preview });
    expect(emitted.ok).toBe(true);
    if (!emitted.ok) throw new Error('fixture bundle failed to emit');
    files['/ws/bundle.json'] = decoder.decode(emitted.artifact.bytes);
    files['/ws/broken.json'] = 'this is not a bundle';
    dirs['/ws'] = [['bundle.json', 1], ['broken.json', 1], ['profile', 2]];
    vscodeStub.__setFs(dirs, files);
    await activate();
    await openFolderAt('/ws/profile');

    const imported = await run('importProfile', vscodeStub.Uri.file('/ws/bundle.json'));

    expect(imported.ok).toBe(true);
    expect(imported.status).toBe('saved');
    expect(imported.active).toBeDefined();
    // The canonical member was republished with the imported profile.
    expect(vscodeStub.__written().get('/ws/profile/designer.yaml')).toBe(profileYaml('imported'));

    const before = new Map(vscodeStub.__written());
    recorded = [];
    const malformed = await run('importProfile', vscodeStub.Uri.file('/ws/broken.json'));
    expect(malformed.ok).toBe(false);
    expect(codes(malformed.diagnostics)).toContain('DESIGNER_BUNDLE_MALFORMED');
    expect(mutations()).toEqual([]);
    expect(vscodeStub.__written()).toEqual(before);
  });

  test('reload re-inspects through the session and reports the refreshed view', async () => {
    const { dirs, files } = layout('/ws/profile', members());
    vscodeStub.__setFs(dirs, files);
    await activate();
    await openFolderAt('/ws/profile');

    const result = await run('reloadProfile');

    expect(result.ok).toBe(true);
    expect(result.status).toBe('saved');
    expect(result.active).toBeDefined();
  });

  test('a reload that lands on an external change is NOT reported as success', async () => {
    const { dirs, files } = layout('/ws/profile', members());
    vscodeStub.__setFs(dirs, files);
    await activate();
    await openFolderAt('/ws/profile');
    const session = bridge!.current()!.session!;
    expect((await session.save(bridge!.current()!.active.files)).status).toBe('saved');

    // An external process rewrites a member after the publication.
    await (vscode.workspace as unknown as {
      fs: { writeFile(uri: unknown, bytes: Uint8Array): Promise<void> };
    }).fs.writeFile(
      vscodeStub.Uri.file('/ws/profile/samples/order-sync.yaml'),
      encoder.encode(sampleMember(sampleFixture('order-sync', 'Edited outside'))),
    );

    const result = await run('reloadProfile');

    // ⛔ The status is carried faithfully AND `ok` follows it. Reporting a refresh that found an
    // external change as success is how a stale folder gets edited over.
    expect(result.status).toBe('externally-changed');
    expect(result.ok).toBe(false);
  });

  test('an export target that is not a URI is refused rather than silently skipped', async () => {
    const { dirs, files } = layout('/ws/profile', members());
    vscodeStub.__setFs(dirs, files);
    await activate();
    await openFolderAt('/ws/profile');
    recorded = [];

    const result = await run('exportProfile', { target: '/ws/out.bundle' });

    expect(result.ok).toBe(false);
    expect(codes(result.diagnostics)).toEqual([DESIGNER_PROFILE_COMMAND_NO_TARGET]);
    expect(result.artifact).toBeUndefined();
    expect(mutations()).toEqual([]);
  });

  /**
   * ⛔ The refusal that prevents SILENT DATA LOSS, exercised.
   *
   * `session.save` publishes the candidate as the whole folder, so a `samples/<id>.yaml` this host
   * cannot admit must stop the operation: dropping it from the projection would omit it from an
   * export and DELETE it on the next import.
   */
  test.each([
    ['malformed YAML', 'id: [unclosed'],
    ['a JSON array', '[]'],
    ['a JSON string', '"order-sync"'],
    ['JSON null', 'null'],
    ['an id that disagrees with its filename', sampleMember(sampleFixture('other-id', 'Other'))],
  ])('a sample member this host cannot admit (%s) refuses, and writes nothing', async (_label, text) => {
    const { dirs, files } = layout('/ws/profile', members({ 'samples/order-sync.yaml': text }));
    vscodeStub.__setFs(dirs, files);
    await activate();
    await openFolderAt('/ws/profile');
    recorded = [];

    const result = await run('exportProfile', {});

    expect(result.ok).toBe(false);
    expect(codes(result.diagnostics)).toEqual([DESIGNER_PROFILE_COMMAND_STATE_UNAVAILABLE]);
    expect(result.diagnostics[0]?.safeDetails).toMatchObject({
      file: 'samples/order-sync.yaml',
      reason: expect.any(String),
    });
    expect(result.artifact).toBeUndefined();
    expect(mutations()).toEqual([]);
  });

  test('handwritten YAML loads and canonical re-export stays byte-identical', async () => {
    const text = 'id: order-sync\nworkflow:\n  id: order-sync\n  name: Hand written\n  steps:\n    - id: start\n      rootStep: true\n      name: Start\ndesign:\n  schemaVersion: 1\n  workflowPath: [order-sync]\n  nodes: {}\n  edges: {}\n  viewport: {x: 0, y: 0, width: 1280, height: 720, scale: 1}\n';
    const { dirs, files } = layout('/ws/profile', members({ 'samples/order-sync.yaml': text }));
    vscodeStub.__setFs(dirs, files);
    await activate();
    await openFolderAt('/ws/profile');
    const first = await run('exportProfile', {});
    expect(first.ok).toBe(true);
    const decoded = createWorkflowDesignerBundleCodec().decode(first.artifact!.bytes) as {
      members: { path: string; value: Row }[];
    };
    expect(decoded.members.find(member => member.path === 'samples/order-sync.yaml')?.value).toMatchObject({
      id: 'order-sync',
      workflow: { name: 'Hand written', steps: [{ id: 'start', rootStep: true }] },
    });
    const second = await run('exportProfile', {});
    expect(second.artifact!.bytes).toEqual(first.artifact!.bytes);
  });

  test.each([
    ['samples/order-sync.txt', 'id: order-sync\nworkflow: {}\n', 'unidentifiable-sample-member'],
    ['samples/nested/order-sync.yaml', 'id: order-sync\nworkflow: {}\n', 'unidentifiable-sample-member'],
    ['samples/.yaml', 'id: order-sync\nworkflow: {}\n', 'unidentifiable-sample-member'],
    ['samples/ spaced.yaml', 'id: " spaced"\nworkflow: {}\ndesign: {}\n', 'unidentifiable-sample-member'],
    ['samples/control\u0001.yaml', 'id: "control\\u0001"\nworkflow: {}\ndesign: {}\n', 'unidentifiable-sample-member'],
    ['samples/e\u0301.yaml', 'id: "e\u0301"\nworkflow: {}\ndesign: {}\n', 'unidentifiable-sample-member'],
    ['samples/order-sync.yaml', 'id: [unclosed', 'DESIGNER_PROFILE_YAML_MALFORMED'],
    ['samples/order-sync.yaml', '[]', 'sample-must-be-a-mapping'],
    ['samples/order-sync.yaml', sampleMember(sampleFixture('other-id', 'Other')), 'sample-id-does-not-match-filename'],
  ])('an unprojectable sample %s is diagnosed and preserved by import and export', async (path, text, reason) => {
    const { dirs, files } = layout('/ws/profile', members({ [path]: text }));
    if (path === 'samples/nested/order-sync.yaml') {
      dirs['/ws/profile/samples'] = [['order-sync.yaml', 1], ['nested', 2]];
      dirs['/ws/profile/samples/nested'] = [['order-sync.yaml', 1]];
    }
    const source = createProfileSampleBundleExchangeSession({
      initialState: { profile: profileFixture('replacement'), samples: [] },
      codec: createWorkflowDesignerBundleCodec(),
    });
    const preview = source.previewExport('complete');
    const emitted = source.emitExport({ preview });
    expect(emitted.ok).toBe(true);
    if (!emitted.ok) throw new Error('Expected valid export');
    files['/ws/import.bundle'] = decoder.decode(emitted.artifact.bytes);
    vscodeStub.__setFs(dirs, files);
    await activate();
    await openFolderAt('/ws/profile');
    recorded = [];
    for (const result of [
      await run('exportProfile', {}),
      await run('importProfile', vscodeStub.Uri.file('/ws/import.bundle')),
    ]) {
      expect(result.ok).toBe(false);
      expect(result.diagnostics[0]?.safeDetails).toMatchObject({
        file: path,
        reason,
      });
    }
    expect(mutations()).toEqual([]);
    const preserved = bridge!.current()!.session!.getView().active.files.find(file => file.path === path)!;
    expect(decoder.decode(Uint8Array.from(preserved.bytes))).toBe(text);
  });

  test('a SECOND import projects the LIVE folder, not the member set the open read', async () => {
    /**
     * ⛔ REGRESSION. `exportProfile` and `importProfile` both projected `current.active` — the
     * snapshot taken when the folder was OPENED — while the save session's own view is the live
     * workspace, and the two diverge the moment anything commits. Because
     * `projectStateToCandidate` carries through only what the stale set names and `session.save`
     * publishes the candidate as the WHOLE folder, a member that arrived after the open was
     * silently DELETED by the next import. The same decision, for the same reason, as `runPublish`
     * in `playgroundWorkspaceLink.ts`.
     */
    const { dirs, files } = layout('/ws/profile', members());
    const codec = createWorkflowDesignerBundleCodec();

    /** Bundle one ADDS a second sample. */
    const withExtra = createProfileSampleBundleExchangeSession({
      initialState: {
        profile: profileFixture('imported') as never,
        samples: [
          sampleFixture('order-sync', 'Order sync') as never,
          sampleFixture('invoice-sync', 'Invoice sync') as never,
        ],
      },
      codec,
    });
    const first = withExtra.emitExport({ preview: withExtra.previewExport('complete') });
    if (!first.ok) throw new Error('fixture bundle failed to emit');

    /** Bundle two touches the PROFILE only, so every existing sample must survive it. */
    const profileOnly = createProfileSampleBundleExchangeSession({
      initialState: { profile: profileFixture('second-import') as never, samples: [] },
      codec,
    });
    const second = profileOnly.emitExport({ preview: profileOnly.previewExport('profile-only') });
    if (!second.ok) throw new Error('fixture bundle failed to emit');

    files['/ws/first.json'] = decoder.decode(first.artifact.bytes);
    files['/ws/second.json'] = decoder.decode(second.artifact.bytes);
    dirs['/ws'] = [['first.json', 1], ['second.json', 1], ['profile', 2]];
    vscodeStub.__setFs(dirs, files);
    await activate();
    await openFolderAt('/ws/profile');

    expect((await run('importProfile', vscodeStub.Uri.file('/ws/first.json'))).ok).toBe(true);
    const afterFirst = bridge!.current()!.session!.getView().active.files.map((file) => file.path);
    expect(afterFirst).toContain('samples/invoice-sync.yaml');

    // ⛔ THE SECOND IMPORT, against a folder that has moved since the open.
    expect((await run('importProfile', vscodeStub.Uri.file('/ws/second.json'))).ok).toBe(true);
    const afterSecond = bridge!.current()!.session!.getView().active.files.map((file) => file.path);
    expect(afterSecond).toContain('samples/invoice-sync.yaml');
    expect(afterSecond).toContain('samples/order-sync.yaml');
  });

  test('members outside `designer.yaml` and `samples/` survive an import untouched', async () => {
    const rule = 'rules:\n  - id: r1\n';
    const theme = 'themes:\n  - id: light\n';
    const { dirs, files } = layout('/ws/profile', members({
      'rules/base.yaml': rule,
      'themes/light.yaml': theme,
    }));
    const codec = createWorkflowDesignerBundleCodec();
    const source = createProfileSampleBundleExchangeSession({
      initialState: { profile: profileFixture('imported') as never, samples: [] },
      codec,
    });
    const emitted = source.emitExport({ preview: source.previewExport('profile-only') });
    if (!emitted.ok) throw new Error('fixture bundle failed to emit');
    files['/ws/bundle.json'] = decoder.decode(emitted.artifact.bytes);
    dirs['/ws'] = [['bundle.json', 1], ['profile', 2]];
    vscodeStub.__setFs(dirs, files);
    await activate();
    await openFolderAt('/ws/profile');

    const result = await run('importProfile', vscodeStub.Uri.file('/ws/bundle.json'));

    expect(result.ok).toBe(true);
    // ⛔ THE CARRY-THROUGH, MEASURED. `save` publishes the candidate as the WHOLE folder, so a
    // projection built only from the bundle would have deleted both of these.
    const active = bridge!.current()!.session!.getView().active;
    const surviving = Object.fromEntries(
      active.files.map((file) => [file.path, decoder.decode(Uint8Array.from(file.bytes))]),
    );
    expect(surviving['rules/base.yaml']).toBe(rule);
    expect(surviving['themes/light.yaml']).toBe(theme);
  });
});

/**
 * ⛔ AC-2's three outcomes, exercised in the REAL order: save → external edit → command → prompt.
 *
 * The scenario is only observable because of `621087c`. Before that fix the publication manifest
 * carried the member bytes and `inspect()` short-circuited on it, so after the first save no
 * external edit could ever produce `conflict` — the prompt would never appear and a "no write on
 * cancel" assertion would be asserting over an unreachable code path.
 */
describe('Story 4.4 — a destructive command asks before it writes', () => {
  const stage = async (): Promise<{ bundle: vscode.Uri }> => {
    const { dirs, files } = layout('/ws/profile', members());
    const codec = createWorkflowDesignerBundleCodec();
    const source = createProfileSampleBundleExchangeSession({
      initialState: { profile: profileFixture('imported') as never, samples: [] },
      codec,
    });
    const emitted = source.emitExport({ preview: source.previewExport('profile-only') });
    if (!emitted.ok) throw new Error('fixture bundle failed to emit');
    files['/ws/bundle.json'] = decoder.decode(emitted.artifact.bytes);
    dirs['/ws'] = [['bundle.json', 1], ['profile', 2]];
    vscodeStub.__setFs(dirs, files);
    await activate();
    await openFolderAt('/ws/profile');

    // 1. One published revision, so the folder has a manifest to compare against.
    const session = bridge!.current()!.session!;
    const saved = await session.save(bridge!.current()!.active.files);
    expect(saved.status).toBe('saved');

    // 2. An external process rewrites a member AFTER the publication.
    await (vscode.workspace as unknown as {
      fs: { writeFile(uri: unknown, bytes: Uint8Array): Promise<void> };
    }).fs.writeFile(
      vscodeStub.Uri.file('/ws/profile/samples/order-sync.yaml'),
      encoder.encode(sampleMember(sampleFixture('order-sync', 'Edited outside'))),
    );
    await vscodeStub.__fire('fileChange', vscodeStub.Uri.file('/ws/profile/samples/order-sync.yaml'));
    const refreshed = await session.refresh();
    expect(refreshed.status).toBe('externally-changed');

    recorded = [];
    return { bundle: vscodeStub.Uri.file('/ws/bundle.json') };
  };

  beforeEach(() => {
    vscodeStub.__reset();
    recorded = [];
    bridge = undefined;
    recordFs();
  });

  afterEach(async () => {
    restoreFs?.();
    bridge?.dispose();
    await deactivateWorkflowDesignerExtension();
    vscodeStub.__reset();
  });

  test('dismissing the prompt cancels: `resolve` is never called and nothing is written', async () => {
    const { bundle } = await stage();
    vscodeStub.__clickAction(undefined);

    const result = await run('importProfile', bundle);

    expect(result.ok).toBe(false);
    expect(result.cancelled).toBe(true);
    expect(codes(result.diagnostics)).toEqual([DESIGNER_PROFILE_COMMAND_CANCELLED]);
    // ⛔ ZERO write-bearing calls, and the prompt was nevertheless shown.
    expect(mutations()).toEqual([]);
    expect(vscodeStub.__ui().warnings.length).toBeGreaterThan(0);
  });

  test('the prompt offers exactly the session view\u2019s own actions, and Reload publishes nothing', async () => {
    const { bundle } = await stage();
    vscodeStub.__clickAction('Reload');

    const result = await run('importProfile', bundle);

    expect(result.status).toBe('saved');
    // ⛔ `ok` FOLLOWS PUBLICATION, not the settled status. `reload` answers `saved` having thrown the
    // caller's bundle away, so an `ok: true` here would tell the caller their import had landed.
    expect(result.ok).toBe(false);
    // The caller's candidate was NOT published: the folder still holds the external edit.
    expect(vscodeStub.__written().get('/ws/profile/designer.yaml')).not.toBe(profileYaml('imported'));
  });

  /**
   * ⛔ THE PRE-SAVE BRANCH, which the three scenarios above do NOT reach.
   *
   * They drive the session to `externally-changed`, which `needsResolution` deliberately does not
   * admit — that state carries `['reload']` alone, so it is not yet a decision about the caller's
   * candidate, and `save` turns it into one without writing. A session already parked in `conflict`
   * by an EARLIER attempt is the other entry, and it must be asked about BEFORE `save` is called at
   * all: its candidate is someone else's, and resolving it re-reads the folder.
   */
  test('a session already parked in conflict is asked about BEFORE save, and dismissal cancels', async () => {
    const { bundle } = await stage();
    const session = bridge!.current()!.session!;
    // Park it: this save conflicts (the folder moved) and writes nothing.
    const parked = await session.save(bridge!.current()!.active.files);
    expect(parked.status).toBe('conflict');
    const parkedConfirmation = parked.confirmation;
    recorded = [];
    vscodeStub.__clickAction(undefined);

    const result = await run('importProfile', bundle);

    expect(result.ok).toBe(false);
    expect(result.cancelled).toBe(true);
    expect(codes(result.diagnostics)).toEqual([DESIGNER_PROFILE_COMMAND_CANCELLED]);
    expect(vscodeStub.__ui().warnings.length).toBeGreaterThan(0);
    expect(mutations()).toEqual([]);
    // ⛔ The discriminator between the two branches: a `save` would have re-inspected and minted a
    // NEW conflict confirmation. The parked one is untouched, so the prompt came first.
    expect(session.getView().confirmation).toBe(parkedConfirmation);
  });

  test('a bundle whose member path escapes `samples/` is refused with nothing written', async () => {
    await stage();
    const escaping = encoder.encode(JSON.stringify({
      kind: 'samples-only',
      members: [{ path: 'samples/../../escape.yaml', section: 'sample', value: { id: '../escape' } }],
      schemaVersion: 1,
    }));
    (vscode.workspace as unknown as {
      fs: { writeFile(uri: unknown, bytes: Uint8Array): Promise<void> };
    }).fs.writeFile(vscodeStub.Uri.file('/ws/escape.json'), escaping);
    recorded = [];

    const result = await run('importProfile', vscodeStub.Uri.file('/ws/escape.json'));

    expect(result.ok).toBe(false);
    expect(mutations()).toEqual([]);
  });

  test('Overwrite carries the session-issued confirmation and publishes one new revision', async () => {
    const { bundle } = await stage();
    vscodeStub.__clickAction('Overwrite');

    const result = await run('importProfile', bundle);

    expect(result.status).toBe('saved');
    expect(result.ok).toBe(true);
    expect(vscodeStub.__written().get('/ws/profile/designer.yaml')).toBe(profileYaml('imported'));
  });
});

/**
 * The boundary Story 4.4 recorded and the packaging story revisited (2026-10-03).
 *
 * ⛔ THE DEFECT THESE CLOSE. The frozen `when` clause is a CAPABILITY, so "Import Profile" is
 * visible in the Command Palette of every host — and a palette invocation carries no argument, so
 * every one of them answered `DESIGNER_PROFILE_COMMAND_NO_TARGET` with no way to supply a target.
 * Export was quieter and no better: it succeeded, and wrote nothing anywhere.
 *
 * Asserted against the CAPTURED writes and the CAPTURED dialogs, never against the result object
 * alone: "the picker was bypassed" and "nothing was written" are both absences, and an absence a
 * test does not measure is an absence it cannot see.
 */
describe('Story 4.4 — the palette can supply a file, and cancelling says so', () => {
  /** The folder, plus a real bundle at `/ws/bundle.json` for the dialog to answer with. */
  const folderWithBundle = (): Readonly<{
    dirs: Record<string, [string, number][]>;
    files: Record<string, string>;
  }> => {
    const { dirs, files } = layout('/ws/profile', members());
    const source = createProfileSampleBundleExchangeSession({
      initialState: { profile: profileFixture('imported') as never, samples: [] },
      codec: createWorkflowDesignerBundleCodec(),
    });
    const emitted = source.emitExport({ preview: source.previewExport('profile-only') });
    if (!emitted.ok) throw new Error('fixture bundle failed to emit');
    files['/ws/bundle.json'] = decoder.decode(emitted.artifact.bytes);
    dirs['/ws'] = [['bundle.json', 1], ['profile', 2]];
    return { dirs, files };
  };

  test('a palette import with no argument opens the file dialog and imports what was chosen', async () => {
    const { dirs, files } = folderWithBundle();
    vscodeStub.__setFs(dirs, files);
    await activate();
    await openFolderAt('/ws/profile');
    vscodeStub.__setFileDialogAnswers(['/ws/bundle.json']);
    recorded = [];

    const result = await run('importProfile');

    expect(result.ok, JSON.stringify(result.diagnostics)).toBe(true);
    expect(result.status).toBe('saved');
    // The chosen file reached the folder — measured on the write, not on the result.
    expect(vscodeStub.__written().get('/ws/profile/designer.yaml')).toBe(profileYaml('imported'));
    expect(mutations().some((call) => call.method === 'writeFile')).toBe(true);

    // And the dialog was defaulted sensibly: one open dialog, files only, bundle filters, and a
    // starting point derived from the OPEN FOLDER rather than an invented path.
    const dialogs = vscodeStub.__shownFileDialogs();
    expect(dialogs.length).toBe(1);
    expect(dialogs[0]!.kind).toBe('open');
    expect(dialogs[0]!.options.canSelectMany).toBe(false);
    expect(dialogs[0]!.options.canSelectFiles).toBe(true);
    expect(dialogs[0]!.options.canSelectFolders).toBe(false);
    expect(Object.values(dialogs[0]!.options.filters as Record<string, string[]>).flat())
      .toContain('json');
    expect(String((dialogs[0]!.options.defaultUri as { toString(): string }).toString()))
      .toBe(vscodeStub.Uri.file('/ws/profile').toString());
  });

  test('a cancelled import dialog answers CANCELLED, not NO_TARGET, and writes nothing', async () => {
    const { dirs, files } = folderWithBundle();
    vscodeStub.__setFs(dirs, files);
    await activate();
    await openFolderAt('/ws/profile');
    // No queued answer at all — the dialog is dismissed.
    recorded = [];

    const result = await run('importProfile');

    expect(result.ok).toBe(false);
    expect(result.cancelled).toBe(true);
    expect(codes(result.diagnostics)).toEqual([DESIGNER_PROFILE_COMMAND_CANCELLED]);
    // ⛔ The distinction this whole change exists to make.
    expect(codes(result.diagnostics)).not.toContain(DESIGNER_PROFILE_COMMAND_NO_TARGET);
    expect(result.diagnostics[0]!.safeMessage).toBe(
      WORKFLOW_DESIGNER_PROFILE_COMMAND_EXPLANATIONS[DESIGNER_PROFILE_COMMAND_CANCELLED],
    );
    expect(vscodeStub.__shownFileDialogs().length).toBe(1);
    expect(mutations()).toEqual([]);
    expect(vscodeStub.__written().size).toBe(0);
  });

  test('a dialog the host cannot show is a dismissal, never an implied file', async () => {
    const { dirs, files } = folderWithBundle();
    vscodeStub.__setFs(dirs, files);
    await activate();
    await openFolderAt('/ws/profile');
    vscodeStub.__failPicker('no dialog service in this host');
    vscodeStub.__setFileDialogAnswers(['/ws/bundle.json']);
    recorded = [];

    const result = await run('importProfile');

    expect(result.cancelled).toBe(true);
    expect(codes(result.diagnostics)).toEqual([DESIGNER_PROFILE_COMMAND_CANCELLED]);
    expect(mutations()).toEqual([]);
  });

  test('an explicit URI argument bypasses the dialog entirely', async () => {
    const { dirs, files } = folderWithBundle();
    vscodeStub.__setFs(dirs, files);
    await activate();
    await openFolderAt('/ws/profile');
    // Queued, so a command that opened a dialog anyway would still SUCCEED — only the recorded
    // dialog list can tell the two apart, which is why the assertion is on that list.
    vscodeStub.__setFileDialogAnswers(['/ws/bundle.json']);

    const result = await run('importProfile', vscodeStub.Uri.file('/ws/bundle.json'));

    expect(result.ok).toBe(true);
    expect(vscodeStub.__shownFileDialogs()).toEqual([]);
    expect(vscodeStub.__written().get('/ws/profile/designer.yaml')).toBe(profileYaml('imported'));
  });

  test('an argument that is present but not a URI is still refused, with no dialog', async () => {
    const { dirs, files } = folderWithBundle();
    vscodeStub.__setFs(dirs, files);
    await activate();
    await openFolderAt('/ws/profile');
    vscodeStub.__setFileDialogAnswers(['/ws/bundle.json']);
    recorded = [];

    const result = await run('importProfile', '/ws/bundle.json');

    expect(result.ok).toBe(false);
    expect(codes(result.diagnostics)).toEqual([DESIGNER_PROFILE_COMMAND_NO_TARGET]);
    expect(vscodeStub.__shownFileDialogs()).toEqual([]);
    expect(mutations()).toEqual([]);
  });

  test('a host that cannot import is refused BEFORE a file is asked for', async () => {
    const { dirs, files } = layout('/owner/repo', members());
    vscodeStub.__setFs(dirs, files);
    vscodeStub.__setWritableSchemes({ 'vscode-vfs': false });
    await activate();
    await openFolderAt('/owner/repo', 'vscode-vfs://github/owner/repo');
    vscodeStub.__setFileDialogAnswers(['/owner/repo/designer.yaml']);

    const result = await run('importProfile');

    expect(codes(result.diagnostics)).toEqual([DESIGNER_PROFILE_COMMAND_NO_SESSION]);
    expect(vscodeStub.__shownFileDialogs()).toEqual([]);
  });

  test('a palette export with no argument opens the save dialog and writes the chosen file', async () => {
    const { dirs, files } = layout('/ws/profile', members());
    vscodeStub.__setFs(dirs, files);
    await activate();
    await openFolderAt('/ws/profile');
    vscodeStub.__setFileDialogAnswers(['/ws/chosen.bundle.json']);
    recorded = [];

    const result = await run('exportProfile');

    expect(result.ok, JSON.stringify(result.diagnostics)).toBe(true);
    expect(result.artifact).toBeDefined();
    expect(vscodeStub.__written().get('/ws/chosen.bundle.json'))
      .toBe(decoder.decode(result.artifact!.bytes));

    const dialogs = vscodeStub.__shownFileDialogs();
    expect(dialogs.length).toBe(1);
    expect(dialogs[0]!.kind).toBe('save');
    // A sane default FILENAME, inside the open folder.
    expect(String((dialogs[0]!.options.defaultUri as { toString(): string }).toString()))
      .toBe(vscodeStub.Uri.file('/ws/profile/profile-bundle.json').toString());
  });

  test('a cancelled save dialog answers CANCELLED and leaves the filesystem untouched', async () => {
    const { dirs, files } = layout('/ws/profile', members());
    vscodeStub.__setFs(dirs, files);
    await activate();
    await openFolderAt('/ws/profile');
    recorded = [];

    const result = await run('exportProfile');

    expect(result.ok).toBe(false);
    expect(result.cancelled).toBe(true);
    expect(codes(result.diagnostics)).toEqual([DESIGNER_PROFILE_COMMAND_CANCELLED]);
    expect(result.artifact).toBeUndefined();
    expect(mutations()).toEqual([]);
    expect(vscodeStub.__written().size).toBe(0);
  });

  test('an explicit export request opens no dialog, whether or not it names a target', async () => {
    const { dirs, files } = layout('/ws/profile', members());
    vscodeStub.__setFs(dirs, files);
    await activate();
    await openFolderAt('/ws/profile');
    vscodeStub.__setFileDialogAnswers(['/ws/never.json', '/ws/never.json']);

    const inMemory = await run('exportProfile', {});
    const toTarget = await run('exportProfile', { target: vscodeStub.Uri.file('/ws/out.bundle') });

    expect(inMemory.ok).toBe(true);
    expect(toTarget.ok).toBe(true);
    expect(vscodeStub.__shownFileDialogs()).toEqual([]);
    expect(vscodeStub.__written().has('/ws/never.json')).toBe(false);
    expect(vscodeStub.__written().get('/ws/out.bundle'))
      .toBe(decoder.decode(inMemory.artifact!.bytes));
  });
});

describe('Story 4.4 — degraded hosts answer honestly', () => {
  test('a read-only host still validates and exports, and refuses to import or reload', async () => {
    const { dirs, files } = layout('/owner/repo', members());
    vscodeStub.__setFs(dirs, files);
    vscodeStub.__setWritableSchemes({ 'vscode-vfs': false });
    await activate();
    await openFolderAt('/owner/repo', 'vscode-vfs://github/owner/repo');
    expect(bridge!.current()!.session).toBeUndefined();
    recorded = [];

    expect((await run('validateProfile')).ok).toBe(true);
    const exported = await run('exportProfile', {});
    expect(exported.ok).toBe(true);
    expect(exported.artifact).toBeDefined();

    for (const command of ['importProfile', 'reloadProfile'] as const) {
      const result = command === 'importProfile'
        ? await run(command, vscodeStub.Uri.file('/owner/repo/designer.yaml'))
        : await run(command);
      expect(result.ok, command).toBe(false);
      expect(codes(result.diagnostics), command).toEqual([DESIGNER_PROFILE_COMMAND_NO_SESSION]);
      expect(result.diagnostics[0]!.safeMessage).toBe(
        WORKFLOW_DESIGNER_PROFILE_COMMAND_EXPLANATIONS[DESIGNER_PROFILE_COMMAND_NO_SESSION],
      );
    }
    expect(mutations()).toEqual([]);
  });

  test('a restricted host answers Story 4.1\u2019s `capability-unavailable` for all four', async () => {
    const { dirs, files } = layout('/ws/profile', members());
    vscodeStub.__setFs(dirs, files);
    vscodeStub.__setWorkspaceFolders([{ name: 'profile', path: '/ws/profile' }]);
    await activate({ ...HOST_FACTS, hasWorkspaceFs: false, hasNodeRuntime: false });
    recorded = [];

    for (const command of ['validateProfile', 'importProfile', 'exportProfile', 'reloadProfile']) {
      const result = await run(command) as unknown as Readonly<{ ok: boolean; reason: string }>;
      expect(result.ok, command).toBe(false);
      expect(result.reason, command).toBe('capability-unavailable');
    }
    // ⛔ Not one `workspace.fs` call was made under a refused capability.
    expect(recorded).toEqual([]);

    // `openGuidelines` and `showStatus` are unaffected by the gate this story binds ports behind.
    const guidelines = await vscodeStub.commands.executeCommand(
      'beehexa.workflowDesigner.openGuidelines',
    ) as Readonly<{ reason?: string }>;
    expect(guidelines.reason).toBe('capability-port-unregistered');
  });
});


describe('Story 4.4 — the bridge hands out a LIVE folder, or none at all', () => {
  /**
   * ⛔ `current()` IS THE SESSION'S LIFETIME, stated as assertions.
   *
   * It is the only route to the live Story 2.8 save session, and `releaseOpen` disposes that session
   * along with the watcher. A `current()` that survived disposal would let `reloadProfile` and
   * `importProfile` drive a disposed session against a stale snapshot — silently, because a disposed
   * session answers its last view rather than throwing.
   */
  test('current() is defined after a successful open, and undefined after dispose and after a failing re-open', async () => {
    const { dirs, files } = layout('/ws/profile', members());
    vscodeStub.__setFs(dirs, files);
    const folder = await activate();
    expect(folder.current()).toBeUndefined();

    await openFolderAt('/ws/profile');
    expect(folder.current()).toBeDefined();
    expect(folder.current()!.session).toBeDefined();
    expect((await run('reloadProfile')).ok).toBe(true);

    folder.dispose();
    expect(folder.current()).toBeUndefined();
    // And the commands answer honestly rather than driving a disposed session.
    expect(codes((await run('reloadProfile')).diagnostics)).toEqual([
      DESIGNER_PROFILE_COMMAND_NO_TARGET,
    ]);

    // A re-open that FAILS must not resurrect the previous result either.
    await openFolderAt('/ws/profile');
    expect(folder.current()).toBeDefined();
    vscodeStub.__setWorkspaceFolders(undefined);
    await vscodeStub.commands.executeCommand('beehexa.workflowDesigner.openProfileFolder');
    expect(folder.current()).toBeUndefined();
  });
});

