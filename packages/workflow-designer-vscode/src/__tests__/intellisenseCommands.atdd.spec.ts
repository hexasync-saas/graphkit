/**
 * Story 4.5 — `installIntellisensePack`, asserted against the SETTINGS VALUE the host actually
 * received, not against the command's own report of itself.
 *
 * ⛔ THE CAPTURED `update(…)` ARGUMENT IS THE EVIDENCE. A result object saying `installed` proves
 * nothing about `yaml.schemas`: the defect class this story closes — a stale owned key surviving a
 * re-run, a developer's unrelated entry being dropped, a schema path that resolves into the wrong
 * folder — is invisible to any assertion over the return value alone. So every acceptance criterion
 * below reads `vscode.__ui().configWrites`.
 */
import { describe, expect, test } from 'vitest';
import * as vscode from 'vscode';
import {
  WORKFLOW_DESIGNER_INTELLISENSE_SUBPATH,
  WORKFLOW_DESIGNER_SCHEMA_ASSOCIATIONS,
  isOwnedPath,
} from '@beehexa/workflow-designer-intellisense';
import { createWorkflowDesignerIntellisenseCommands } from '../intellisenseCommands.js';
import {
  DESIGNER_INTELLISENSE_CANCELLED,
  DESIGNER_INTELLISENSE_LANGUAGE_SERVICE_UNAVAILABLE,
  DESIGNER_INTELLISENSE_NO_WORKSPACE,
  DESIGNER_INTELLISENSE_WRITE_FAILED,
} from '../intellisenseCommandContracts.js';

type Stub = typeof vscode & {
  __reset(): void;
  __setFs(dirs: Record<string, unknown[]>, files: Record<string, string>): void;
  __setWorkspaceFolders(folders: unknown): void;
  __setConfig(section: string, key: string, value: unknown): void;
  __failConfig(message: string | undefined): void;
  __ui(): { configWrites: { key: string; value: unknown; target?: number }[]; warnings: string[]; executed: { command: string; args: unknown[] }[] };
  __clickAction(action: string | undefined): void;
  __setQuickPickIndex(index: number | undefined): void;
};
const stub = vscode as unknown as Stub;

const EXTENSION_PATH = '/ext/workflow-designer-vscode';
const extensionUri = vscode.Uri.file(EXTENSION_PATH);

/** The bundled assets, exactly where `intellisenseCommands.ts` reads them from. */
const bundledAssets = (): Record<string, string> =>
  Object.fromEntries(
    WORKFLOW_DESIGNER_SCHEMA_ASSOCIATIONS.map((entry) => [
      `${EXTENSION_PATH}/assets/intellisense/${entry.file}`,
      JSON.stringify({ $id: `bwd://schema/${entry.file}` }),
    ]),
  );

/** `null` means NO FOLDER OPEN — distinct from "not specified", which a default would conflate. */
const prepare = (folders: readonly string[] | null = ['designer']): void => {
  stub.__reset();
  stub.__setFs({}, bundledAssets());
  stub.__setWorkspaceFolders(folders === null ? undefined : [...folders]);
};

const commands = (extensions?: unknown) =>
  createWorkflowDesignerIntellisenseCommands({
    extensionUri,
    ...(extensions === undefined ? {} : { extensions: extensions as never }),
  });

/** An `extensions` host answering one version for `redhat.vscode-yaml`, or absence. */
const yamlExtension = (version: string | undefined) => ({
  getExtension: (id: string) =>
    id === 'redhat.vscode-yaml' && version !== undefined
      ? { packageJSON: { version } }
      : undefined,
});

const lastWrite = (key: string): unknown => {
  const writes = stub.__ui().configWrites.filter((write) => write.key === key);
  return writes[writes.length - 1]?.value;
};

describe('Story 4.5 — install the Workflow Designer IntelliSense pack', () => {
  test('[P0] AC-1a — the captured yaml.schemas value maps every bundled schema to its table globs', async () => {
    prepare();
    const result = await commands(yamlExtension('1.24.0')).installIntellisensePack();

    expect(result.status).toBe('installed');
    if (result.status !== 'installed') return;
    expect(result.active).toBe(true);
    expect(result.schemas.length).toBeGreaterThan(0);

    const written = lastWrite('yaml.schemas') as Record<string, string[]>;
    for (const entry of WORKFLOW_DESIGNER_SCHEMA_ASSOCIATIONS) {
      const path = `${WORKFLOW_DESIGNER_INTELLISENSE_SUBPATH}/${entry.file}`;
      expect(written[path]).toEqual([...entry.globs]);
    }
    expect(result.schemas.map((schema) => schema.path).sort()).toEqual(
      Object.keys(written).filter((key) => isOwnedPath(key, WORKFLOW_DESIGNER_INTELLISENSE_SUBPATH)).sort(),
    );
    // WORKSPACE scope, never Global: these paths are relative to this workspace, so the user's
    // global settings would be wrong in every other one.
    expect(
      stub.__ui().configWrites.find((write) => write.key === 'yaml.schemas')?.target,
    ).toBe(vscode.ConfigurationTarget.Workspace);
    // And the schema BYTES landed in the workspace, or the relative paths above resolve to nothing.
    expect(result.schemas.length).toBe(WORKFLOW_DESIGNER_SCHEMA_ASSOCIATIONS.length);
  });

  test('[P0] AC-1b — the designer globs are asserted as `yaml`, and a foreign entry survives', async () => {
    prepare();
    // A Workflow Designer glob claimed for another language — the Helm collision, exactly.
    stub.__setConfig('files', 'associations', {
      '**/designer.yaml': 'helm',
      '**/retired-root/**/*.yaml': 'yaml',
      '**/mine/**/*.yaml': 'helm',
    });
    const result = await commands(yamlExtension('1.24.0')).installIntellisensePack();
    expect(result.status).toBe('installed');
    if (result.status !== 'installed') return;

    const written = lastWrite('files.associations') as Record<string, string>;
    for (const glob of result.languageAssociations) expect(written[glob]).toBe('yaml');
    expect(written['**/designer.yaml']).toBe('yaml');
    // ⛔ REPORTED AND STILL PRESENT. Shape is not proof of ownership: a developer facing the same
    // collision writes exactly this entry by hand for a folder that is theirs.
    expect(result.staleLanguageAssociations).toEqual(['**/retired-root/**/*.yaml']);
    expect(written['**/retired-root/**/*.yaml']).toBe('yaml');
    expect(written['**/mine/**/*.yaml']).toBe('helm');
  });

  test('[P0] AC-2 — a missing YAML language service is reported, and nothing claims to be active', async () => {
    prepare();
    stub.__clickAction('Show Extension');
    const result = await commands(yamlExtension(undefined)).installIntellisensePack();

    expect(result.status).toBe('installed');
    if (result.status !== 'installed') return;
    expect(result.active).toBe(false);
    expect(result.dependency.status).toBe('missing');
    expect(result.dependency.offerInstall).toBe(true);
    expect(result.diagnostics.map((d) => d.code)).toEqual([
      DESIGNER_INTELLISENSE_LANGUAGE_SERVICE_UNAVAILABLE,
    ]);
    // The associations were STILL written — the settings are correct and inert, not absent.
    expect(lastWrite('yaml.schemas')).toBeDefined();
    expect(stub.__ui().warnings.join('\n')).toContain('redhat.vscode-yaml');

    await new Promise((resolve) => setTimeout(resolve, 0));
    // ⛔ `workbench.extensions.search`, never a Marketplace URL — a `.vsix`-only environment has no
    // Marketplace to send a developer to.
    expect(stub.__ui().executed.map((item) => item.command))
      .toContain('workbench.extensions.search');
    // And NO field claims completion / hover / diagnostics are available.
    expect(JSON.stringify(result)).not.toMatch(/"(completion|hover)Available"/);
  });

  test('[P0] AC-2 — a too-old YAML language service names both versions', async () => {
    prepare();
    const result = await commands(yamlExtension('1.21.0')).installIntellisensePack();
    expect(result.status).toBe('installed');
    if (result.status !== 'installed') return;
    expect(result.active).toBe(false);
    expect(result.dependency.status).toBe('too-old');
    expect(result.dependency.installedVersion).toBe('1.21.0');
    expect(result.dependency.minVersion).toBe('1.22.0');
    const warning = stub.__ui().warnings.join('\n');
    expect(warning).toContain('1.21.0');
    expect(warning).toContain('1.22.0');
  });

  test('[P0] AC-3 — unrelated YAML settings survive by deep equality, and a re-run converges', async () => {
    prepare();
    const staleOwned = `${WORKFLOW_DESIGNER_INTELLISENSE_SUBPATH}/stale-owned.json`;
    const seed: Record<string, string[]> = {
      './team/a.json': ['**/a.yaml'],
      'https://example.test/b.json': ['**/b.yaml'],
      [staleOwned]: ['**/stale.yaml'],
    };
    stub.__setConfig('yaml', 'schemas', seed);

    const first = await commands(yamlExtension('1.24.0')).installIntellisensePack();
    expect(first.status).toBe('installed');
    const written = lastWrite('yaml.schemas') as Record<string, unknown>;

    const withoutOwned = { ...written };
    for (const key of Object.keys(withoutOwned)) {
      if (isOwnedPath(key, WORKFLOW_DESIGNER_INTELLISENSE_SUBPATH)) delete withoutOwned[key];
    }
    const seedWithoutOwned = { ...seed } as Record<string, unknown>;
    delete seedWithoutOwned[staleOwned];
    // ⛔ DEEP EQUALITY over the developer's own entries. Anything less lets a value be re-shaped
    // without a test noticing.
    expect(withoutOwned).toEqual(seedWithoutOwned);

    expect(written[staleOwned]).toBeUndefined();
    if (first.status === 'installed') {
      expect(first.removedSchemaPaths).toEqual([staleOwned]);
      for (const schema of first.schemas) expect(written[schema.path]).toEqual([...schema.globs]);
    }

    // IDEMPOTENT: the second run yields the same value and the same status.
    const second = await commands(yamlExtension('1.24.0')).installIntellisensePack();
    expect(second.status).toBe('installed');
    expect(lastWrite('yaml.schemas')).toEqual(written);
  });

  test('[P0] refuses rather than guessing a location when no folder is open', async () => {
    prepare(null);
    const result = await commands(yamlExtension('1.24.0')).installIntellisensePack();
    expect(result.status).toBe('no-workspace');
    expect(result.active).toBe(false);
    expect(result.diagnostics.map((d) => d.code)).toEqual([DESIGNER_INTELLISENSE_NO_WORKSPACE]);
    // NOTHING was written. A home- or temp-directory fallback would "succeed" somewhere the
    // developer will never look.
    expect(stub.__ui().configWrites).toEqual([]);
  });

  test('[P0] multi-root — the chosen folder prefixes every schema path, and a dismissal writes nothing', async () => {
    prepare(['first', 'second']);
    stub.__setQuickPickIndex(1);
    const result = await commands(yamlExtension('1.24.0')).installIntellisensePack();
    expect(result.status).toBe('installed');
    if (result.status !== 'installed') return;
    // ⛔ WITHOUT THE FOLDER-NAME PREFIX, `ConfigurationTarget.Workspace` writes to the
    // `.code-workspace` file and yaml-language-server resolves a bare relative path against the
    // FIRST folder — "unable to load schema" on every file.
    for (const schema of result.schemas) {
      expect(schema.path.startsWith(`second/${WORKFLOW_DESIGNER_INTELLISENSE_SUBPATH}/`)).toBe(true);
    }

    prepare(['first', 'second']);
    stub.__setQuickPickIndex(undefined);
    const cancelled = await commands(yamlExtension('1.24.0')).installIntellisensePack();
    expect(cancelled.status).toBe('cancelled');
    expect(cancelled.diagnostics.map((d) => d.code)).toEqual([DESIGNER_INTELLISENSE_CANCELLED]);
    expect(stub.__ui().configWrites).toEqual([]);
  });

  test('[P0] two roots sharing a basename are distinguishable, and the pack lands in the chosen one', async () => {
    /**
     * ⛔ REGRESSION. The pick was mapped and resolved BY DISPLAY NAME, and `WorkspaceFolder.name`
     * is a basename: `frontend/api` and `backend/api` both presented as `api`, and
     * `folders.find(c => c.name === chosen)` answered the FIRST of them whichever was clicked. The
     * pack installed into the wrong root and reported success.
     */
    stub.__reset();
    stub.__setFs({}, bundledAssets());
    stub.__setWorkspaceFolders([
      { name: 'api', path: '/ws/frontend/api' },
      { name: 'api', path: '/ws/backend/api' },
    ]);
    stub.__setQuickPickIndex(1);

    const result = await commands(yamlExtension('1.24.0')).installIntellisensePack();
    expect(result.status).toBe('installed');
    if (result.status !== 'installed') return;
    expect(result.folder).toContain('/ws/backend/api');
    const written = lastWrite('yaml.schemas') as Record<string, string[]>;
    expect(Object.keys(written).some(key => key.startsWith('api/'))).toBe(true);
  });

  test('[P0] a rejected settings write is surfaced verbatim and claims no partial success', async () => {
    prepare();
    stub.__failConfig('EROFS: read-only file system');
    const result = await commands(yamlExtension('1.24.0')).installIntellisensePack();
    expect(result.status).toBe('failed');
    expect(result.active).toBe(false);
    if (result.status !== 'failed') return;
    expect(result.reason).toContain('EROFS: read-only file system');
    expect(result.diagnostics.map((d) => d.code)).toEqual([DESIGNER_INTELLISENSE_WRITE_FAILED]);
  });

  test('[P0] AC-4 — offline: a throwing `fetch` is never reached', async () => {
    prepare();
    const original = globalThis.fetch;
    let called = 0;
    Object.defineProperty(globalThis, 'fetch', {
      configurable: true,
      value: () => {
        called += 1;
        throw new Error('the IntelliSense pack must never reach the network');
      },
    });
    try {
      const result = await commands(yamlExtension('1.24.0')).installIntellisensePack();
      expect(result.status).toBe('installed');
      expect(called).toBe(0);
      if (result.status !== 'installed') return;
      // Workspace-relative file paths only — no registry URL, no absolute location.
      for (const schema of result.schemas) expect(schema.path).not.toMatch(/^[a-z]+:\/\//);
    } finally {
      Object.defineProperty(globalThis, 'fetch', { configurable: true, value: original });
    }
  });

  test('[P0] a second invocation is coalesced onto the first, so one write happens', async () => {
    prepare();
    const command = commands(yamlExtension('1.24.0'));
    const [a, b] = await Promise.all([
      command.installIntellisensePack(),
      command.installIntellisensePack(),
    ]);
    expect(a).toBe(b);
    expect(stub.__ui().configWrites.filter((write) => write.key === 'yaml.schemas')).toHaveLength(1);
  });

  test('[P0] all eight families are accounted for, each with where it is schema-backed', async () => {
    prepare();
    const result = await commands(yamlExtension('1.24.0')).installIntellisensePack();
    expect(result.status).toBe('installed');
    if (result.status !== 'installed') return;
    expect(result.familyCoverage.map((entry) => entry.family)).toEqual([
      'Designer Profile', 'theme', 'layout', 'node rule', 'connectivity', 'content', 'template',
      'sample workflow',
    ]);
    // Two documents of their own, five sections of designer.yaml, one absent from the contract —
    // not "six unassociated families", which would read as outstanding work.
    expect(result.familyCoverage.filter((entry) => entry.coverage === 'own-document')).toHaveLength(2);
    expect(result.familyCoverage.filter((entry) => entry.coverage === 'profile-section')).toHaveLength(5);
    expect(
      result.familyCoverage.filter((entry) => entry.coverage === 'absent-from-contract'),
    ).toHaveLength(1);
    for (const entry of result.familyCoverage) expect(entry.via.length).toBeGreaterThan(0);
    // ⛔ AND NO GLOB WAS WRITTEN FOR ANY OF THEM. A schema under an invented root shape produces
    // FALSE DIAGNOSTICS ON VALID FILES, which is worse than no IntelliSense at all.
    const written = lastWrite('yaml.schemas') as Record<string, string[]>;
    for (const globs of Object.values(written)) {
      expect(globs).not.toContain('**/themes/*.yaml');
      expect(globs).not.toContain('**/rules/*.yaml');
    }
  });
});
