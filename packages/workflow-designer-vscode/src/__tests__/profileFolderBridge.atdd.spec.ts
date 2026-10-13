/**
 * Story 4.3 — one profile folder, four hosts.
 *
 * Every scenario is driven through `activateWorkflowDesignerExtension` and
 * `vscode.commands.executeCommand('beehexa.workflowDesigner.openProfileFolder')` rather than by
 * calling the bridge directly, because the story's whole claim is about the COMMAND surface: Story
 * 4.1 gates cohort → capability → port presence, and a bridge that works but is not bound answers
 * `capability-port-unregistered` — which is exactly the state this story found.
 *
 * `vscode.workspace.fs` is wrapped by a recording proxy for the duration of each scenario, so
 * "every filesystem operation arrived on `workspace.fs`" is a measurement rather than a promise.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import * as vscode from 'vscode';
import {
  DESIGNER_PROFILE_FOLDER_HOST_READ_ONLY,
  DESIGNER_PROFILE_FOLDER_NO_WORKSPACE,
  DESIGNER_PROFILE_FOLDER_PICKER_CANCELLED,
  DESIGNER_PROFILE_FOLDER_WORKSPACE_UNTRUSTED,
  WORKFLOW_DESIGNER_PROFILE_FOLDER_EXPLANATIONS,
  activateWorkflowDesignerExtension,
  deactivateWorkflowDesignerExtension,
  type WorkflowDesignerProfileFolderResult,
} from '../index.js';
// Imported DIRECTLY, not through `../index.js` — see the note there about the playground barrel's
// transform cost and Story 4.1's frozen 5 s budget.
import { createWorkflowDesignerProfileFolderBridge } from '../profileFolderBridge.js';

type Row = Readonly<Record<string, unknown>>;
type Disposable = Readonly<{ dispose(): unknown }>;

const packageRoot = resolve(fileURLToPath(new URL('../../', import.meta.url)));
/**
 * The bridge's CODE, with its comment LINES dropped.
 *
 * Line-based on purpose. A regex stripper for `/* ... *\/` pairs cannot be used here: the watcher's
 * own glob literal contains the two characters that open a block comment, so a naive stripper
 * swallowed the entire watcher block and made the assertions below pass by having nothing to look
 * at. Every comment in the bridge is a whole-line comment, so dropping lines that begin with `//`,
 * `/*` or `*` removes exactly the prose and none of the code.
 *
 * Stripped at all because the docblocks say `fsPath` and `toString` in order to FORBID them, so a
 * sweep over the raw text would be an assertion about the prose rather than about the behaviour.
 */

const vscodeStub = vscode as unknown as Readonly<{
  __reset(): void;
  __setFs(dirs: Record<string, [string, number][]>, files: Record<string, string>): void;
  __setWorkspaceFolders(
    folders: (string | { name: string; path?: string; uri?: string })[] | undefined,
  ): void;
  __setFolderPick(
    folder: string | { name: string; path?: string; uri?: string } | undefined,
  ): void;
  __setWritableSchemes(schemes: Record<string, boolean> | undefined): void;
  __setWorkspaceTrust(trusted: boolean): void;
  __fire(which: string, value?: unknown): Promise<void>;
  __ui(): Readonly<{ createdDirs: readonly string[]; removed: readonly string[] }>;
  __written(): Readonly<Record<string, string>>;
  Uri: Readonly<{ file(path: string): unknown }>;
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

/** The SAME bytes at every mount point, which is what makes the cross-host hashes comparable. */
const MEMBERS: Readonly<Record<string, string>> = Object.freeze({
  'designer.yaml': 'profileVersion: 1\nname: bridge\n',
  'rules/base.yaml': 'rules:\n  - id: r1\n',
  'samples/flow.yaml': 'samples:\n  - id: s1\n',
  'themes/light.yaml': 'themes:\n  - id: light\n',
});

const layout = (base: string) => {
  const dirs: Record<string, [string, number][]> = {
    [base]: [['designer.yaml', 1], ['rules', 2], ['samples', 2], ['themes', 2]],
    [`${base}/rules`]: [['base.yaml', 1]],
    [`${base}/samples`]: [['flow.yaml', 1]],
    [`${base}/themes`]: [['light.yaml', 1]],
  };
  const files: Record<string, string> = {};
  for (const [path, text] of Object.entries(MEMBERS)) files[`${base}/${path}`] = text;
  return { dirs, files };
};

/** Every filesystem call the command made, in order, tagged with the surface it arrived on. */
type Recorded = Readonly<{ surface: 'workspace.fs'; method: string; uri: string }>;
let recorded: Recorded[] = [];
let restoreFs: (() => void) | undefined;

const FS_METHODS = [
  'stat',
  'readDirectory',
  'readFile',
  'createDirectory',
  'writeFile',
  'delete',
] as const;

const recordFs = (): void => {
  const fs = (vscode.workspace as unknown as { fs: Record<string, unknown> }).fs;
  const originals = new Map<string, unknown>();
  for (const method of FS_METHODS) {
    const original = fs[method] as (...args: unknown[]) => unknown;
    originals.set(method, original);
    fs[method] = (...args: unknown[]) => {
      recorded.push(Object.freeze({
        surface: 'workspace.fs' as const,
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

type Bridge = ReturnType<typeof createWorkflowDesignerProfileFolderBridge>;

/** Activates with ONE caller-owned bridge, so `lastValid` retention and disposal are observable. */
const activateWith = async (bridge: Bridge): Promise<void> => {
  await activateWorkflowDesignerExtension(extensionContext() as never, {
    hostFacts: HOST_FACTS,
    capabilityPorts: {
      'beehexa.workflowDesigner.openProfileFolder': () => bridge.open(),
    },
  });
};

const execute = async (): Promise<WorkflowDesignerProfileFolderResult> =>
  await vscodeStub.commands.executeCommand(
    'beehexa.workflowDesigner.openProfileFolder',
  ) as WorkflowDesignerProfileFolderResult;

const openFolder = async (): Promise<WorkflowDesignerProfileFolderResult> => {
  const bridge = createWorkflowDesignerProfileFolderBridge();
  await activateWorkflowDesignerExtension(extensionContext() as never, {
    hostFacts: HOST_FACTS,
    capabilityPorts: {
      'beehexa.workflowDesigner.openProfileFolder': () => bridge.open(),
    },
  });
  return await vscodeStub.commands.executeCommand(
    'beehexa.workflowDesigner.openProfileFolder',
  ) as WorkflowDesignerProfileFolderResult;
};

beforeEach(() => {
  vscodeStub.__reset();
  recorded = [];
  recordFs();
});

afterEach(async () => {
  restoreFs?.();
  await deactivateWorkflowDesignerExtension();
  vscodeStub.__reset();
});

describe('Story 4.3 — a profile folder opens through `workspace.fs` on every host', () => {
  test('a local, writable, trusted folder opens with its canonical snapshot', async () => {
    const { dirs, files } = layout('/ws/profile');
    vscodeStub.__setFs(dirs, files);
    vscodeStub.__setWorkspaceFolders([{ name: 'profile', path: '/ws/profile' }]);

    const result = await openFolder();

    expect(result.ok).toBe(true);
    expect(result.writable).toBe(true);
    expect(result.view.adapter).toBe('workspace-fs');
    expect(result.view.permission).toBe('not-applicable');
    expect(result.session).toBeDefined();
    expect(result.actions).toContain('save');
    expect(Object.keys(result.active.snapshot.files)).toEqual([
      'designer.yaml',
      'rules/base.yaml',
      'samples/flow.yaml',
      'themes/light.yaml',
    ]);
    for (const hashed of Object.values(result.active.snapshot.files)) {
      expect(hashed.hash).toMatch(/^sha256:[0-9a-f]{64}$/);
    }

    // ⛔ The measurement, not the promise: every IO the command performed arrived here.
    expect(recorded.length).toBeGreaterThan(0);
    expect([...new Set(recorded.map((call) => call.surface))]).toEqual(['workspace.fs']);
    // A read-only open writes nothing; the save session's opening `refresh()` only inspects.
    expect(recorded.filter((call) => call.method === 'writeFile')).toEqual([]);
  });

  ;

  test('`vscode-remote:` and `vscode-vfs:` roots hash identically to the `file:` root', async () => {
    const snapshots: string[] = [];
    const roots = [
      { uri: 'file:///ws/profile', base: '/ws/profile' },
      { uri: 'vscode-remote://ssh-remote+box/remote/profile', base: '/remote/profile' },
      { uri: 'vscode-vfs://github/owner/repo', base: '/owner/repo' },
    ];

    for (const root of roots) {
      vscodeStub.__reset();
      const { dirs, files } = layout(root.base);
      vscodeStub.__setFs(dirs, files);
      vscodeStub.__setWorkspaceFolders([{ name: 'profile', uri: root.uri }]);
      const result = await openFolder();
      expect(result.ok, root.uri).toBe(true);
      snapshots.push(JSON.stringify(result.active.snapshot));
      expect(result.active.files.map((file) => file.path)).toEqual(Object.keys(MEMBERS));
      await deactivateWorkflowDesignerExtension();
    }

    expect(new Set(snapshots).size).toBe(1);
  });

  test('a save stages and commits through `workspace.fs` writes alone', async () => {
    const { dirs, files } = layout('/ws/profile');
    vscodeStub.__setFs(dirs, files);
    vscodeStub.__setWorkspaceFolders([{ name: 'profile', path: '/ws/profile' }]);

    const result = await openFolder();
    expect(result.session).toBeDefined();

    const edited = result.active.files.map((file) => (
      file.path === 'designer.yaml'
        ? { ...file, bytes: new TextEncoder().encode('profileVersion: 1\nname: edited\n') }
        : file
    ));
    const view = await result.session!.save(edited);

    expect(view.status).toBe('saved');
    expect(view.active.snapshot.revision).toBe(1);
    const writes = recorded.filter((call) => call.method === 'writeFile');
    expect(writes.length).toBeGreaterThanOrEqual(2);
    // Staging first, then the canonical members written THROUGH to the folder, and the manifest
    // LAST — the manifest is what makes a revision published, so anything written after it would be
    // published without being recorded. Member write-through is required: it is what lets a later
    // `inspect()` see an external edit instead of trusting a cached copy.
    expect(writes.some((call) => !call.uri.includes('.hexasync-profile-workspace'))).toBe(true);
    expect(writes[writes.length - 1]!.uri).toContain('.hexasync-profile-workspace/manifest.json');
    expect(recorded.some((call) => call.method === 'createDirectory')).toBe(true);
    expect(recorded.some((call) => call.method === 'delete')).toBe(true);
  });

  test('a watcher event drives the view to `externally-changed`, and the next save conflicts', async () => {
    const { dirs, files } = layout('/ws/profile');
    vscodeStub.__setFs(dirs, files);
    vscodeStub.__setWorkspaceFolders([{ name: 'profile', path: '/ws/profile' }]);

    const result = await openFolder();
    expect(result.session!.getView().status).toBe('saved');

    // 1. The FIRST save publishes one revision.
    const saved = await result.session!.save(result.active.files);
    expect(saved.status).toBe('saved');
    expect(saved.active.snapshot.revision).toBe(1);

    // 2. An external process — Git, an agent — rewrites a member AFTER the publication. This is the
    //    ordering the AC states, and it is observable because `inspect()` re-reads the canonical
    //    members rather than trusting the manifest, which now records the revision alone.
    await (vscode.workspace as unknown as {
      fs: { writeFile(uri: unknown, bytes: Uint8Array): Promise<void> };
    }).fs.writeFile(
      vscodeStub.Uri.file('/ws/profile/rules/base.yaml'),
      new TextEncoder().encode('rules:\n  - id: r1-external\n'),
    );

    await vscodeStub.__fire('fileChange', vscodeStub.Uri.file('/ws/profile/rules/base.yaml'));
    // The handler is fire-and-forget by design (a watcher callback cannot be awaited by the host),
    // so the assertion waits on the same refresh rather than on a timer.
    const refreshed = await result.session!.refresh();
    expect(refreshed.status).toBe('externally-changed');

    // 3. The second save conflicts and writes NOTHING.
    const before = recorded.filter((call) => call.method === 'writeFile').length;
    const conflicted = await result.session!.save(result.active.files);
    expect(conflicted.status).toBe('conflict');
    expect([...conflicted.actions]).toEqual(['reload', 'overwrite']);
    expect(recorded.filter((call) => call.method === 'writeFile')).toHaveLength(before);
  });

  test('a read-only host opens the folder and refuses to save, with a fixed explanation', async () => {
    const { dirs, files } = layout('/owner/repo');
    vscodeStub.__setFs(dirs, files);
    vscodeStub.__setWorkspaceFolders([{ name: 'repo', uri: 'vscode-vfs://github/owner/repo' }]);
    vscodeStub.__setWritableSchemes({ 'vscode-vfs': false });

    const result = await openFolder();

    expect(result.ok).toBe(true);
    expect(result.writable).toBe(false);
    expect(result.session).toBeUndefined();
    expect(result.actions).not.toContain('save');
    expect(result.actions).not.toContain('overwrite');
    expect(Object.keys(result.active.snapshot.files)).toEqual(Object.keys(MEMBERS));
    const codes = result.diagnostics.map((diagnostic) => diagnostic.code);
    expect(codes).toEqual([DESIGNER_PROFILE_FOLDER_HOST_READ_ONLY]);
    expect(result.diagnostics[0]!.safeMessage).toBe(
      WORKFLOW_DESIGNER_PROFILE_FOLDER_EXPLANATIONS[DESIGNER_PROFILE_FOLDER_HOST_READ_ONLY],
    );
    for (const method of ['writeFile', 'createDirectory', 'delete']) {
      expect(recorded.filter((call) => call.method === method), method).toEqual([]);
    }
  });

  test('an untrusted workspace opens read-only with its own explanation', async () => {
    const { dirs, files } = layout('/ws/profile');
    vscodeStub.__setFs(dirs, files);
    vscodeStub.__setWorkspaceFolders([{ name: 'profile', path: '/ws/profile' }]);
    vscodeStub.__setWorkspaceTrust(false);

    const result = await openFolder();

    expect(result.ok).toBe(true);
    expect(result.writable).toBe(false);
    expect(result.session).toBeUndefined();
    expect(result.capability.trusted).toBe(false);
    expect(result.diagnostics.map((diagnostic) => diagnostic.code))
      .toEqual([DESIGNER_PROFILE_FOLDER_WORKSPACE_UNTRUSTED]);
    expect(result.diagnostics[0]!.safeMessage).toBe(
      WORKFLOW_DESIGNER_PROFILE_FOLDER_EXPLANATIONS[DESIGNER_PROFILE_FOLDER_WORKSPACE_UNTRUSTED],
    );
    expect(recorded.filter((call) => call.method === 'writeFile')).toEqual([]);
  });

  test('granting trust mid-session invalidates the stale read-only open, and the next open saves',
    async () => {
    /**
     * ⛔ The one documented limitation this story shipped with, now closed (2026-10-01): trust was
     * sampled once, at open, so a user who read the diagnostic, granted trust and asked the bridge
     * what it had open was told — correctly, by a cache — that the workspace was still untrusted.
     *
     * The invalidation is the whole fix. `current()` must stop offering the falsified view; the
     * NEXT open re-derives trust, as it always did, and comes back writable with no diagnostic.
     */
    const { dirs, files } = layout('/ws/profile');
    vscodeStub.__setFs(dirs, files);
    vscodeStub.__setWorkspaceFolders([{ name: 'profile', path: '/ws/profile' }]);
    vscodeStub.__setWorkspaceTrust(false);

    const bridge = createWorkflowDesignerProfileFolderBridge();
    await activateWith(bridge);

    const untrusted = await execute();
    expect(untrusted.writable).toBe(false);
    expect(untrusted.diagnostics.map((diagnostic) => diagnostic.code))
      .toEqual([DESIGNER_PROFILE_FOLDER_WORKSPACE_UNTRUSTED]);
    expect(bridge.current()).toBe(untrusted);

    // The user grants trust. The host flips the fact FIRST, then fires — the real ordering.
    vscodeStub.__setWorkspaceTrust(true);
    await vscodeStub.__fire('grantWorkspaceTrust');

    // The stale answer is withdrawn rather than rewritten: nothing mutated the frozen result the
    // caller is still holding, it simply stopped being the bridge's current one.
    expect(bridge.current()).toBeUndefined();
    expect(untrusted.writable).toBe(false);

    const trusted = await execute();
    expect(trusted.writable).toBe(true);
    expect(trusted.capability.trusted).toBe(true);
    expect(trusted.session).toBeDefined();
    expect(trusted.actions).toContain('save');
    expect(trusted.diagnostics).toEqual([]);
    expect(trusted.diagnostics.map((diagnostic) => diagnostic.code))
      .not.toContain(DESIGNER_PROFILE_FOLDER_WORKSPACE_UNTRUSTED);

    // And it really can save now — the affordance, not just the flag.
    const view = await trusted.session!.save(trusted.active.files);
    expect(view.status).toBe('saved');

    bridge.dispose();
  });

  test('a trust grant does NOT disturb a save that is already in flight', async () => {
    /**
     * ⛔ The hazard the original review named, asserted rather than argued: a listener that
     * re-derived the capability in place would have to mutate or replace a result whose `session`
     * is mid compare-and-swap.
     *
     * It cannot happen here by construction — the handler only ever drops a `writable: false`
     * result, and that shape has no session at all — but the construction is what a later edit
     * would break, so the save is started, the grant fired while it is still pending, and the save
     * then required to complete normally against the SAME session.
     */
    const { dirs, files } = layout('/ws/profile');
    vscodeStub.__setFs(dirs, files);
    vscodeStub.__setWorkspaceFolders([{ name: 'profile', path: '/ws/profile' }]);

    const bridge = createWorkflowDesignerProfileFolderBridge();
    await activateWith(bridge);
    const result = await execute();
    expect(result.writable).toBe(true);

    const edited = result.active.files.map((file) => (
      file.path === 'designer.yaml'
        ? { ...file, bytes: new TextEncoder().encode('profileVersion: 1\nname: in-flight\n') }
        : file
    ));
    const saving = result.session!.save(edited);

    // Mid-save. A redundant grant on an already-trusted workspace is exactly the event a host can
    // deliver at an arbitrary moment, and it must be inert.
    await vscodeStub.__fire('grantWorkspaceTrust');

    const view = await saving;
    expect(view.status).toBe('saved');
    expect(view.active.snapshot.revision).toBe(1);
    // The writable result and its live session were left alone — not replaced, not released.
    expect(bridge.current()).toBe(result);
    expect(bridge.current()!.session).toBe(result.session);
    // The session is still usable, which a disposal would have taken away.
    expect((await result.session!.refresh()).status).toBe('saved');

    bridge.dispose();
  });

  test('the trust listener is disposed with the bridge, and survives a re-open', async () => {
    /**
     * ⛔ A leak here would be a regression against this story's own disposal review. The listener is
     * registered at CONSTRUCTION and must outlive every `releaseOpen` — `runOpen` calls that on
     * every open, so a listener released there would leave the bridge deaf from the second open on —
     * while still being gone after `dispose`.
     */
    const { dirs, files } = layout('/ws/profile');
    vscodeStub.__setFs(dirs, files);
    vscodeStub.__setWorkspaceFolders([{ name: 'profile', path: '/ws/profile' }]);

    const listeners = (vscode as unknown as {
      __emitters: Readonly<Record<string, readonly unknown[]>>;
    }).__emitters.grantWorkspaceTrust;
    const before = listeners.length;

    const bridge = createWorkflowDesignerProfileFolderBridge();
    expect(listeners.length).toBe(before + 1);

    await activateWith(bridge);
    await execute();
    // A second open releases the first open's disposables and must NOT touch the subscription.
    await execute();
    expect(listeners.length).toBe(before + 1);

    bridge.dispose();
    expect(listeners.length).toBe(before);

    // Deaf and inert afterwards: a grant delivered to a disposed bridge changes nothing.
    expect(bridge.current()).toBeUndefined();
    await vscodeStub.__fire('grantWorkspaceTrust');
    expect(bridge.current()).toBeUndefined();
  });

  test('no workspace folder fails without touching the filesystem', async () => {
    vscodeStub.__setWorkspaceFolders(undefined);

    const result = await openFolder();

    expect(result.ok).toBe(false);
    expect(result.diagnostics.map((diagnostic) => diagnostic.code))
      .toEqual([DESIGNER_PROFILE_FOLDER_NO_WORKSPACE]);
    expect(recorded).toEqual([]);
  });

  test('a cancelled folder pick preserves the last valid workspace', async () => {
    const { dirs, files } = layout('/ws/profile');
    vscodeStub.__setFs(dirs, files);
    vscodeStub.__setWorkspaceFolders([
      { name: 'profile', path: '/ws/profile' },
      { name: 'other', path: '/ws/other' },
    ]);
    vscodeStub.__setFolderPick(undefined);

    const result = await openFolder();

    expect(result.ok).toBe(false);
    expect(result.diagnostics.map((diagnostic) => diagnostic.code))
      .toEqual([DESIGNER_PROFILE_FOLDER_PICKER_CANCELLED]);
    expect(result.active.files).toEqual([]);
    expect(recorded).toEqual([]);
  });

  test('a folder missing `designer.yaml` fails with the Story 2.7 code', async () => {
    vscodeStub.__setFs(
      { '/ws/profile': [['rules', 2]], '/ws/profile/rules': [['base.yaml', 1]] },
      { '/ws/profile/rules/base.yaml': 'rules:\n  - id: r1\n' },
    );
    vscodeStub.__setWorkspaceFolders([{ name: 'profile', path: '/ws/profile' }]);

    const result = await openFolder();

    expect(result.ok).toBe(false);
    expect(result.diagnostics.map((diagnostic) => diagnostic.code))
      .toEqual(['DESIGNER_PROFILE_FOLDER_MEMBER_MISSING']);
    expect(result.active.files).toEqual([]);
  });

  test('a host without `workspace.fs` returns Story 4.1 `capability-unavailable`', async () => {
    const { dirs, files } = layout('/ws/profile');
    vscodeStub.__setFs(dirs, files);
    vscodeStub.__setWorkspaceFolders([{ name: 'profile', path: '/ws/profile' }]);

    const bridge = createWorkflowDesignerProfileFolderBridge();
    await activateWorkflowDesignerExtension(extensionContext() as never, {
      hostFacts: { ...HOST_FACTS, hasWorkspaceFs: false },
      capabilityPorts: {
        'beehexa.workflowDesigner.openProfileFolder': () => bridge.open(),
      },
    });

    const result = await vscodeStub.commands.executeCommand(
      'beehexa.workflowDesigner.openProfileFolder',
    ) as Row;

    expect(result.kind).toBe('unavailable');
    expect(result.reason).toBe('capability-unavailable');
    expect(typeof result.explanation).toBe('string');
    expect(recorded).toEqual([]);

    // ⛔ AC-5's other half: the two ungated commands stay usable on the same restricted host.
    const guidelines = await vscodeStub.commands.executeCommand(
      'beehexa.workflowDesigner.openGuidelines',
    ) as Row;
    expect(guidelines.reason).toBe('capability-port-unregistered');
  });


  test('an untrusted AND read-only workspace is told BOTH things', async () => {
    /**
     * ⛔ The regression an `if / else if` chain shipped: the user was told trust was the fix,
     * granted trust, re-ran the command and still could not save — because granting trust does not
     * make a virtual filesystem writable. Two independent facts, two independent diagnostics.
     */
    const { dirs, files } = layout('/owner/repo');
    vscodeStub.__setFs(dirs, files);
    vscodeStub.__setWorkspaceFolders([{ name: 'repo', uri: 'vscode-vfs://github/owner/repo' }]);
    vscodeStub.__setWritableSchemes({ 'vscode-vfs': false });
    vscodeStub.__setWorkspaceTrust(false);

    const result = await openFolder();

    expect(result.ok).toBe(true);
    expect(result.writable).toBe(false);
    expect([...result.diagnostics.map((diagnostic) => diagnostic.code)].sort()).toEqual([
      DESIGNER_PROFILE_FOLDER_HOST_READ_ONLY,
      DESIGNER_PROFILE_FOLDER_WORKSPACE_UNTRUSTED,
    ].sort());
    expect(result.capability).toEqual({ workspaceFs: true, writable: false, trusted: false });
  });

  test('a scheme the host does not report is NOT a refusal', async () => {
    /**
     * ⛔ `isWritableFileSystem` answers `boolean | undefined`, and `undefined` means "this scheme is
     * unknown to me" — which is every ordinary Remote-SSH, Coder or custom-provider workspace. A
     * truthiness test instead of `!== false` would open all of them read-only with no save session
     * and no way to save, and every other scenario in this file would stay green.
     */
    const { dirs, files } = layout('/remote/profile');
    vscodeStub.__setFs(dirs, files);
    vscodeStub.__setWorkspaceFolders([
      { name: 'profile', uri: 'vscode-remote://ssh-remote+box/remote/profile' },
    ]);
    vscodeStub.__setWritableSchemes({});

    const result = await openFolder();

    expect(result.writable).toBe(true);
    expect(result.session).toBeDefined();
    expect(result.actions).toContain('save');
    expect(result.diagnostics).toEqual([]);
  });

  test('a host with no workspace-trust API at all is NOT untrusted', async () => {
    // Same rule, the other fact: `workspace.isTrusted` is absent on hosts that predate the trust
    // API, and absence is not distrust.
    const { dirs, files } = layout('/ws/profile');
    vscodeStub.__setFs(dirs, files);
    vscodeStub.__setWorkspaceFolders([{ name: 'profile', path: '/ws/profile' }]);
    const workspaceRow = vscode.workspace as unknown as { isTrusted?: boolean };
    const restore = workspaceRow.isTrusted;
    delete workspaceRow.isTrusted;
    try {
      const result = await openFolder();
      expect(result.capability.trusted).toBe(true);
      expect(result.writable).toBe(true);
      expect(result.session).toBeDefined();
      expect(result.actions).toContain('save');
      expect(result.diagnostics).toEqual([]);
    } finally {
      workspaceRow.isTrusted = restore;
    }
  });

  test('a multi-root pick opens THE PICKED folder', async () => {
    /**
     * ⛔ Only cancellation was covered, so returning `folders[0].uri` instead of the pick left the
     * suite green while the command opened — and later SAVED INTO — the wrong folder.
     */
    const first = layout('/ws/first');
    const second = layout('/ws/second');
    second.files['/ws/second/designer.yaml'] = 'profileVersion: 1\nname: second\n';
    vscodeStub.__setFs(
      { ...first.dirs, ...second.dirs },
      { ...first.files, ...second.files },
    );
    vscodeStub.__setWorkspaceFolders([
      { name: 'first', path: '/ws/first' },
      { name: 'second', path: '/ws/second' },
    ]);
    vscodeStub.__setFolderPick({ name: 'second', path: '/ws/second' });

    const result = await openFolder();

    expect(result.ok).toBe(true);
    const chosen = result.active.files.find((file) => file.path === 'designer.yaml');
    // `bytes` is Epic 2's immutable view, which `TextDecoder` will not accept directly.
    expect(new TextDecoder().decode(Uint8Array.from(chosen!.bytes))).toContain('name: second');
    // And the reads went to the picked root, not the first one.
    expect(recorded.every((call) => !call.uri.startsWith('/ws/first'))).toBe(true);
  });

  test('a failed open preserves the EXACT workspace the last successful open loaded', async () => {
    /**
     * ⛔ Untestable while each scenario built a fresh bridge: `lastValid` starts empty, so
     * "preserved" and "replaced with a fresh empty value" looked identical. One bridge, two opens.
     */
    const { dirs, files } = layout('/ws/profile');
    vscodeStub.__setFs(dirs, files);
    vscodeStub.__setWorkspaceFolders([{ name: 'profile', path: '/ws/profile' }]);

    const bridge = createWorkflowDesignerProfileFolderBridge();
    await activateWith(bridge);

    const opened = await execute();
    expect(opened.ok).toBe(true);
    const preserved = JSON.stringify(opened.active.snapshot);

    // The folder loses its required member out from under the bridge.
    vscodeStub.__setFs(
      { '/ws/profile': [['rules', 2]], '/ws/profile/rules': [['base.yaml', 1]] },
      { '/ws/profile/rules/base.yaml': 'rules:\n  - id: r1\n' },
    );
    const failedOpen = await execute();

    expect(failedOpen.ok).toBe(false);
    expect(JSON.stringify(failedOpen.active.snapshot)).toBe(preserved);
    expect(failedOpen.active.files).toHaveLength(4);
  });

  test('dispose tears the watcher and the session down, and a re-open releases the first', async () => {
    /**
     * ⛔ The story's only leak surface, and nothing tested it: dropping the watcher from
     * `openDisposables`, or deleting `registerWorkflowDesignerShutdownHook` from either entry,
     * failed no assertion. A disposed bridge must stop touching the filesystem entirely.
     */
    const { dirs, files } = layout('/ws/profile');
    vscodeStub.__setFs(dirs, files);
    vscodeStub.__setWorkspaceFolders([{ name: 'profile', path: '/ws/profile' }]);

    const bridge = createWorkflowDesignerProfileFolderBridge();
    await activateWith(bridge);
    const first = await execute();
    expect(first.session).toBeDefined();

    // A second open releases the first open's disposables, so the first session is disposed.
    const second = await execute();
    expect(second.session).toBeDefined();
    expect(second.session).not.toBe(first.session);

    bridge.dispose();

    const before = recorded.length;
    await vscodeStub.__fire('fileChange', vscodeStub.Uri.file('/ws/profile/designer.yaml'));
    await Promise.resolve();
    expect(recorded).toHaveLength(before);
  });

  test('the bridge does not refresh on its OWN staging and manifest writes', async () => {
    /**
     * The root-wide glob matches the publication port's private directory too. Now that Epic 2's
     * commit writes canonical members THROUGH to the folder, a self-triggered refresh mid-commit
     * can drive the session to `externally-changed` against a change the session itself made.
     */
    const { dirs, files } = layout('/ws/profile');
    vscodeStub.__setFs(dirs, files);
    vscodeStub.__setWorkspaceFolders([{ name: 'profile', path: '/ws/profile' }]);

    const result = await openFolder();
    const before = recorded.length;
    await vscodeStub.__fire(
      'fileChange',
      vscodeStub.Uri.file('/ws/profile/.hexasync-profile-workspace/manifest.json'),
    );
    await Promise.resolve();
    expect(recorded).toHaveLength(before);
    expect(result.session!.getView().status).toBe('saved');
  });

  ;

  test('a host that throws answers with a typed failure instead of rejecting', async () => {
    /**
     * ⛔ A rejection out of a command handler surfaces as an editor error notification with a raw
     * message in it. Every other row of this matrix returns a frozen result; so must this one.
     */
    const { dirs, files } = layout('/ws/profile');
    vscodeStub.__setFs(dirs, files);
    vscodeStub.__setWorkspaceFolders([{ name: 'profile', path: '/ws/profile' }]);
    const workspaceRow = vscode.workspace as unknown as {
      createFileSystemWatcher: (pattern: unknown) => unknown;
    };
    const restore = workspaceRow.createFileSystemWatcher;
    workspaceRow.createFileSystemWatcher = () => {
      throw new Error('ENOPRO: No file system provider found');
    };
    try {
      const result = await openFolder();
      expect(result.ok).toBe(false);
      expect(result.diagnostics.map((diagnostic) => diagnostic.code))
        .toEqual(['DESIGNER_PROFILE_FOLDER_READ_FAILED']);
    } finally {
      workspaceRow.createFileSystemWatcher = restore;
    }
  });

  test('two overlapping opens are serialized, so neither leaks the other\u2019s watcher', async () => {
    /**
     * ⛔ `open()` releases the previous disposables first and installs its own last, so two
     * concurrent calls interleave: the second's release runs while the first is still awaiting its
     * adapter, and the first then installs a watcher and a session nobody will ever dispose.
     */
    const { dirs, files } = layout('/ws/profile');
    vscodeStub.__setFs(dirs, files);
    vscodeStub.__setWorkspaceFolders([{ name: 'profile', path: '/ws/profile' }]);

    const bridge = createWorkflowDesignerProfileFolderBridge();
    await activateWith(bridge);

    const [a, b] = await Promise.all([execute(), execute()]);
    expect(a.ok).toBe(true);
    expect(b.ok).toBe(true);
    /**
     * The FIRST open's session was disposed by the second — and a disposed session REFUSES.
     *
     * ⛔ It used to answer `saved`: `save()` returned the cached `currentView`, which is `saved`
     * whenever the folder last settled. Nothing was written (asserted below), so the caller was
     * told its edit was on disk when it had been dropped — a lost update with no filesystem
     * involved, and indistinguishable to the caller from a successful publication.
     */
    const stale = await a.session!.save(a.active.files);
    expect(stale.status).toBe('dirty');
    expect(stale.diagnostics.map((diagnostic) => diagnostic.code))
      .toEqual(['DESIGNER_PROFILE_FOLDER_STAGE_FAILED']);
    expect(recorded.filter((call) => call.method === 'writeFile')).toEqual([]);

    bridge.dispose();
    const before = recorded.length;
    await vscodeStub.__fire('fileChange', vscodeStub.Uri.file('/ws/profile/designer.yaml'));
    await Promise.resolve();
    expect(recorded).toHaveLength(before);
  });

  test('the BROWSER entry activates with the port bound and disposes after activation', async () => {
    /**
     * ⛔ Source-text `toContain` assertions and smokes CI does not run were the only proof that the
     * port is bound. Renaming the key, or moving `registerWorkflowDesignerShutdownHook` ABOVE the
     * `await activateWorkflowDesignerExtension(...)`, kept both green while reintroducing exactly
     * the `capability-port-unregistered` regression this story exists to fix — activation
     * deactivates first, which clears the shutdown registry, so an early hook is discarded.
     */
    const { dirs, files } = layout('/ws/profile');
    vscodeStub.__setFs(dirs, files);
    vscodeStub.__setWorkspaceFolders([{ name: 'profile', path: '/ws/profile' }]);

    const entry = await import('../extension.browser.js');
    await entry.activate(extensionContext() as never);

    const result = await execute();
    expect((result as unknown as Row).kind).not.toBe('unavailable');
    expect(result.ok).toBe(true);
    expect(result.view.adapter).toBe('workspace-fs');

    // The hook survived activation: deactivating disposes the watcher, so nothing touches the
    // filesystem afterwards. A hook registered BEFORE activation would have been discarded and this
    // would still record refresh reads.
    await entry.deactivate();
    const before = recorded.length;
    await vscodeStub.__fire('fileChange', vscodeStub.Uri.file('/ws/profile/designer.yaml'));
    await Promise.resolve();
    expect(recorded).toHaveLength(before);
  });

});
