import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { describe, expect, test } from 'vitest';

type Row = Readonly<Record<string, unknown>>;
type Disposable = Readonly<{ dispose(): unknown }>;
type CommandId = string;
type CapabilityKey =
  | 'beehexa.workflowDesigner.canRunProcesses'
  | 'beehexa.workflowDesigner.canUseWorkspaceFs'
  | 'beehexa.workflowDesigner.playgroundRunning';
type HostCapabilities = Readonly<Record<CapabilityKey, boolean>>;
type ReleaseCohort = Readonly<{
  components: Readonly<{
    profile: string;
    compiler: string;
    rendererVue: string;
    rendererReact: string;
    rendererVanilla: string;
    docs: string;
    mcp: string;
    intellisense: string;
    extension: string;
  }>;
  protocols: Readonly<{
    profileSchema: string;
    compiler: string;
    diagnostics: string;
    mcp: string;
  }>;
  bomHash: string;
}>;
type VersionStatus = Readonly<{
  status: 'compatible' | 'incompatible';
  expected: ReleaseCohort;
  actual: ReleaseCohort;
  diagnostics: readonly Readonly<{
    code: string;
    severity: 'error';
    phase: 'compatibility';
    safeDetails: Row;
  }>[];
}>;
type CommandDescriptor = Readonly<{
  id: CommandId;
  title: string;
  when?: string;
}>;
type ExtensionContract = Readonly<{
  apiVersion: 1;
  extensionId: 'beehexa-corp.workflow-designer-vscode';
  commands: readonly CommandDescriptor[];
  capabilityKeys: readonly CapabilityKey[];
  incompatibleCohortDiagnostic: 'DESIGNER_RELEASE_COHORT_INCOMPATIBLE';
}>;
type Activation = Readonly<{
  apiVersion: 1;
  commandIds: readonly CommandId[];
  capabilities: HostCapabilities;
  versionStatus: VersionStatus;
}>;
type Story41Api = Readonly<{
  workflowDesignerExtensionContract: ExtensionContract;
  resolveWorkflowDesignerHostCapabilities(input: Readonly<{
    uiKind: 'desktop' | 'web';
    extensionKind: 'workspace';
    hasWorkspaceFs: boolean;
    hasNodeRuntime: boolean;
    playgroundRunning: boolean;
  }>): HostCapabilities;
  evaluateWorkflowDesignerReleaseCohort(input: Readonly<{
    expected: ReleaseCohort;
    actual: ReleaseCohort;
  }>): VersionStatus;
  activate(context: Row): Promise<Activation>;
  deactivate(): Promise<void>;
  activateWorkflowDesignerExtension(
    context: Row,
    options: Readonly<{
      hostFacts: Readonly<{
        uiKind: 'desktop' | 'web';
        extensionKind: 'workspace';
        hasWorkspaceFs: boolean;
        hasNodeRuntime: boolean;
        playgroundRunning: boolean;
      }>;
      actualCohort?: ReleaseCohort;
      capabilityPorts?: Readonly<Record<string, (...args: readonly unknown[]) => unknown>>;
    }>,
  ): Promise<Activation>;
  observeWorkflowDesignerHostFacts(runtime: 'node' | 'browser'): Readonly<{
    uiKind: 'desktop' | 'web';
    extensionKind: 'workspace';
    hasWorkspaceFs: boolean;
    hasNodeRuntime: boolean;
    playgroundRunning: boolean;
  }>;
}>;
type VscodeStub = Readonly<{
  __reset(): void;
  __ui(): Readonly<{ executed: readonly Readonly<{ command: string; args: readonly unknown[] }>[] }>;
  __webviewPanels(): readonly Readonly<{ title: string; webview: Readonly<{ html: string }> }>[];
  commands: Readonly<{ executeCommand(command: string, ...args: unknown[]): Promise<unknown> }>;
  Uri: Readonly<{ file(path: string): unknown }>;
  UIKind: Readonly<{ Desktop: number; Web: number }>;
  __setUiKind(kind: number): void;
  __setFs(files: Readonly<Record<string, string>>, directories: Readonly<Record<string, unknown>>): void;
}>;

const PACKAGE_SPECIFIER = '@beehexa/workflow-designer-vscode';
const VSCODE_SPECIFIER = 'vscode';
const MISSING_PUBLIC_CONTRACT =
  'Missing public Story 4.1 contract: dedicated Workflow Designer extension installation and status';
const packageRoot = resolve(fileURLToPath(new URL('../../', import.meta.url)));
const manifestPath = resolve(packageRoot, 'package.json');

const EXPECTED_CAPABILITY_KEYS = Object.freeze([
  'beehexa.workflowDesigner.canRunProcesses',
  'beehexa.workflowDesigner.canUseWorkspaceFs',
  'beehexa.workflowDesigner.playgroundRunning',
] as const satisfies readonly CapabilityKey[]);

// ATDD exception: the extension package does not exist before Story 4.1 implementation.
// Runtime loading lets the skipped scaffold collect and fail through one focused guard.
const loadApi = async (): Promise<Story41Api> =>
  (await import(/* @vite-ignore */ PACKAGE_SPECIFIER)) as unknown as Story41Api;
const loadVscode = async (): Promise<VscodeStub> =>
  (await import(/* @vite-ignore */ VSCODE_SPECIFIER)) as unknown as VscodeStub;

const requireStory41 = async (): Promise<Story41Api> => {
  let api: Story41Api;
  try {
    api = await loadApi();
  } catch {
    throw new Error(MISSING_PUBLIC_CONTRACT);
  }
  const contract = api.workflowDesignerExtensionContract;
  const complete = contract?.apiVersion === 1
    && contract.extensionId === 'beehexa-corp.workflow-designer-vscode'
    && Array.isArray(contract.commands)
    && typeof api.resolveWorkflowDesignerHostCapabilities === 'function'
    && typeof api.evaluateWorkflowDesignerReleaseCohort === 'function'
    && typeof api.activate === 'function'
    && typeof api.deactivate === 'function';
  if (!complete) throw new Error(MISSING_PUBLIC_CONTRACT);
  return api;
};

const readManifest = (): Row => JSON.parse(readFileSync(manifestPath, 'utf8')) as Row;
const cohort = (
  overrides: Partial<ReleaseCohort['components']> = {},
  bomHash = 'sha256:9f4db19e9388367068b5f2188ae7bdaf24ad2d50d1367742b21465cc894885cf',
): ReleaseCohort => Object.freeze({
  components: Object.freeze({
    profile: '2608.20.17',
    compiler: '2608.20.17',
    core: '2608.20.17',
    rendererVue: '2608.20.17',
    rendererReact: '2608.20.17',
    rendererVanilla: '2608.20.17',
    docs: '2608.20.17',
    mcp: '2608.20.17',
    intellisense: '0.0.0-unreleased',
    playground: '2608.20.17',
    extension: '2608.20.17',
    parityCorpus: 'sha256:0000000000000000000000000000000000000000000000000000000000000000',
    ...overrides,
  }),
  protocols: Object.freeze({
    profileSchema: '1',
    compiler: '1',
    diagnostics: '1',
    mcp: '2025-06-18',
  }),
  bomHash,
});
const expectDeeplyFrozen = (value: unknown, seen = new Set<object>()): void => {
  if (value === null || typeof value !== 'object' || seen.has(value)) return;
  seen.add(value);
  expect(Object.isFrozen(value)).toBe(true);
  for (const nested of Object.values(value as Record<string, unknown>)) expectDeeplyFrozen(nested, seen);
};
const context = (vscode: VscodeStub): Row => ({
  subscriptions: [] as Disposable[],
  extensionUri: vscode.Uri.file(packageRoot),
  extension: {
    id: 'beehexa-corp.workflow-designer-vscode',
    packageJSON: readManifest(),
  },
});

describe('Story 4.1 — dedicated Workflow Designer extension installation (ATDD RED)', () => {

  test('[P0] exposes an immutable activation contract', async () => {
    const { workflowDesignerExtensionContract: contract } = await requireStory41();

    expectDeeplyFrozen(contract);
  });

  test('[P0] distinguishes Node workspace and web workspace capabilities without hiding command registration', async () => {
    const api = await requireStory41();
    const node = api.resolveWorkflowDesignerHostCapabilities({
      uiKind: 'desktop', extensionKind: 'workspace', hasWorkspaceFs: true, hasNodeRuntime: true,
      playgroundRunning: false,
    });
    const web = api.resolveWorkflowDesignerHostCapabilities({
      uiKind: 'web', extensionKind: 'workspace', hasWorkspaceFs: true, hasNodeRuntime: false,
      playgroundRunning: false,
    });

    expect(node).toEqual({
      'beehexa.workflowDesigner.canRunProcesses': true,
      'beehexa.workflowDesigner.canUseWorkspaceFs': true,
      'beehexa.workflowDesigner.playgroundRunning': false,
    });
    expect(web).toEqual({
      'beehexa.workflowDesigner.canRunProcesses': false,
      'beehexa.workflowDesigner.canUseWorkspaceFs': true,
      'beehexa.workflowDesigner.playgroundRunning': false,
    });
    /**
     * ⛔ THE REMOTE HOST: a BROWSER UI in front of a NODE workspace extension host — serve-web,
     * Coder, vscode.dev over a tunnel — which is AC-3's `remoteDesktop` environment.
     *
     * Both fixtures above vary `uiKind` and `hasNodeRuntime` TOGETHER, so neither of them could
     * tell which of the two decided the answer. This combination can, and it is the one Story 4.6's
     * real remote host smoke measured `startPlayground` answering `capability-unavailable` on while
     * a Node runtime was sitting right there.
     */
    const remote = api.resolveWorkflowDesignerHostCapabilities({
      uiKind: 'web', extensionKind: 'workspace', hasWorkspaceFs: true, hasNodeRuntime: true,
      playgroundRunning: false,
    });
    expect(remote).toEqual({
      'beehexa.workflowDesigner.canRunProcesses': true,
      'beehexa.workflowDesigner.canUseWorkspaceFs': true,
      'beehexa.workflowDesigner.playgroundRunning': false,
    });
    expectDeeplyFrozen(node);
    expectDeeplyFrozen(web);
  });

  test('[P0] accepts one exact release cohort and reports every component, protocol, and BOM version', async () => {
    const api = await requireStory41();
    const expected = cohort();
    const first = api.evaluateWorkflowDesignerReleaseCohort({ expected, actual: cohort() });
    const second = api.evaluateWorkflowDesignerReleaseCohort({ expected, actual: cohort() });

    expect(first).toEqual({ status: 'compatible', expected, actual: expected, diagnostics: [] });
    expect(JSON.stringify(second)).toBe(JSON.stringify(first));
    expect(Object.keys(first.actual.components)).toEqual([
      'profile', 'compiler', 'core', 'rendererVue', 'rendererReact', 'rendererVanilla',
      'docs', 'mcp', 'intellisense', 'playground', 'extension', 'parityCorpus',
    ]);
    expect(Object.keys(first.actual.protocols)).toEqual([
      'profileSchema', 'compiler', 'diagnostics', 'mcp',
    ]);
    expect(first.actual.bomHash).toMatch(/^sha256:[a-f0-9]{64}$/);
    expectDeeplyFrozen(first);
  });

  test('[P0] rejects an incompatible component cohort with one stable safe diagnostic', async () => {
    const api = await requireStory41();
    const expected = cohort();
    const actual = cohort(
      { mcp: '2608.20.18' },
      'sha256:1028f77603a5c3d2c648474698c2669460c6299e98615d86842003b4b9f9eb34',
    );
    const first = api.evaluateWorkflowDesignerReleaseCohort({ expected, actual });
    const second = api.evaluateWorkflowDesignerReleaseCohort({ expected, actual });

    expect(first.status).toBe('incompatible');
    // Both divergences are reported, in stable component order: the mismatched component, then the
    // BOM it rolls up into. A BOM divergence used to be dropped whenever anything else also differed.
    expect(first.diagnostics).toEqual([
      expect.objectContaining({
        code: 'DESIGNER_RELEASE_COHORT_INCOMPATIBLE',
        severity: 'error',
        phase: 'compatibility',
        safeDetails: expect.objectContaining({
          component: 'mcp',
          expectedVersion: '2608.20.17',
          actualVersion: '2608.20.18',
          expectedBomHash: expected.bomHash,
          actualBomHash: actual.bomHash,
        }),
      }),
      expect.objectContaining({
        code: 'DESIGNER_RELEASE_COHORT_INCOMPATIBLE',
        safeDetails: expect.objectContaining({
          component: 'bomHash',
          expectedVersion: expected.bomHash,
          actualVersion: actual.bomHash,
        }),
      }),
    ]);
    expect(JSON.stringify(second)).toBe(JSON.stringify(first));
    expect(JSON.stringify(first)).not.toContain('undefined');
    expectDeeplyFrozen(first);
  });

  test('[P1] activation publishes actual host capability contexts', async () => {
    const api = await requireStory41();
    const vscode = await loadVscode();
    vscode.__reset();
    const extensionContext = context(vscode);

    try {
      const activated = await api.activate(extensionContext);
      expect(activated.apiVersion).toBe(1);

      const setContexts = vscode.__ui().executed
        .filter(item => item.command === 'setContext')
        .map(item => [item.args[0], item.args[1]]);
      expect(setContexts).toEqual(EXPECTED_CAPABILITY_KEYS.map(key => [key, activated.capabilities[key]]));
      expect(activated.versionStatus.status).toBe('compatible');
      expectDeeplyFrozen(activated);
    } finally {
      await api.deactivate();
      for (const disposable of extensionContext.subscriptions as readonly Disposable[]) disposable.dispose();
    }
  });

  test('[P1] Show Status opens the extension surface with all bundled version facts', async () => {
    const api = await requireStory41();
    const vscode = await loadVscode();
    vscode.__reset();
    const extensionContext = context(vscode);

    try {
      const activated = await api.activate(extensionContext);
      await vscode.commands.executeCommand('beehexa.workflowDesigner.showStatus');
      const panels = vscode.__webviewPanels();
      expect(panels).toHaveLength(1);
      expect(panels[0]?.title).toBe('Beehexa Workflow Designer Status');
      const html = panels[0]?.webview.html ?? '';
      for (const value of [
        ...Object.values(activated.versionStatus.actual.components),
        ...Object.values(activated.versionStatus.actual.protocols),
        activated.versionStatus.actual.bomHash,
      ]) expect(html).toContain(value);
      expect(html).toContain(activated.versionStatus.status);
      expect(html).not.toMatch(/<script(?:\s|>)/i);
    } finally {
      await api.deactivate();
      for (const disposable of extensionContext.subscriptions as readonly Disposable[]) disposable.dispose();
    }
  });
  test('[P0] an incompatible cohort publishes every capability false and refuses gated commands', async () => {
    const api = await requireStory41();
    const vscode = await loadVscode();
    vscode.__reset();
    const extensionContext = context(vscode);

    try {
      const activated = await api.activateWorkflowDesignerExtension(extensionContext, {
        hostFacts: {
          uiKind: 'desktop', extensionKind: 'workspace', hasWorkspaceFs: true, hasNodeRuntime: true,
          playgroundRunning: false,
        },
        actualCohort: cohort(
          { mcp: '2608.20.18' },
          'sha256:1028f77603a5c3d2c648474698c2669460c6299e98615d86842003b4b9f9eb34',
        ),
        capabilityPorts: {
          'beehexa.workflowDesigner.startPlayground': () => ({ ok: true }),
          'beehexa.workflowDesigner.openGuidelines': () => ({ ok: true }),
        },
      });

      expect(activated.versionStatus.status).toBe('incompatible');
      const setContexts = vscode.__ui().executed
        .filter(item => item.command === 'setContext')
        .map(item => [item.args[0], item.args[1]]);
      expect(setContexts).toEqual(EXPECTED_CAPABILITY_KEYS.map(key => [key, false]));

      // Every command stays registered; none of them does the work.
      for (const commandId of [
        'beehexa.workflowDesigner.startPlayground',
        'beehexa.workflowDesigner.openGuidelines',
        'beehexa.workflowDesigner.validateProfile',
      ] as const) {
        const result = await vscode.commands.executeCommand(commandId) as Row;
        expect(result).toEqual(expect.objectContaining({
          ok: false,
          commandId,
          reason: 'release-cohort-incompatible',
        }));
      }
    } finally {
      await api.deactivate();
      for (const disposable of extensionContext.subscriptions as readonly Disposable[]) disposable.dispose();
    }
  });

  test('[P0] a command handler names the reason it cannot act: host capability versus undelivered port', async () => {
    const api = await requireStory41();
    const vscode = await loadVscode();

    vscode.__reset();
    const webContext = context(vscode);
    try {
      await api.activateWorkflowDesignerExtension(webContext, {
        hostFacts: {
          uiKind: 'web', extensionKind: 'workspace', hasWorkspaceFs: true, hasNodeRuntime: false,
          playgroundRunning: false,
        },
      });
      const web = await vscode.commands.executeCommand(
        'beehexa.workflowDesigner.startPlayground',
      ) as Row;
      expect(web).toEqual(expect.objectContaining({
        ok: false,
        commandId: 'beehexa.workflowDesigner.startPlayground',
        reason: 'capability-unavailable',
      }));
      // A filesystem command is still usable on the same web host, so the mapping is per command.
      const webFs = await vscode.commands.executeCommand(
        'beehexa.workflowDesigner.validateProfile',
      ) as Row;
      expect(webFs).toEqual(expect.objectContaining({ reason: 'capability-port-unregistered' }));
    } finally {
      await api.deactivate();
      for (const disposable of webContext.subscriptions as readonly Disposable[]) disposable.dispose();
    }

    vscode.__reset();
    const desktopContext = context(vscode);
    try {
      await api.activateWorkflowDesignerExtension(desktopContext, {
        hostFacts: {
          uiKind: 'desktop', extensionKind: 'workspace', hasWorkspaceFs: true, hasNodeRuntime: true,
          playgroundRunning: false,
        },
        // One port registered, and it answers `undefined` — a real answer, not an absence.
        capabilityPorts: { 'beehexa.workflowDesigner.openGuidelines': () => undefined },
      });
      const desktop = await vscode.commands.executeCommand(
        'beehexa.workflowDesigner.startPlayground',
      ) as Row;
      expect(desktop).toEqual(expect.objectContaining({
        ok: false,
        commandId: 'beehexa.workflowDesigner.startPlayground',
        reason: 'capability-port-unregistered',
      }));
      expect(await vscode.commands.executeCommand('beehexa.workflowDesigner.openGuidelines'))
        .toBeUndefined();
    } finally {
      await api.deactivate();
      for (const disposable of desktopContext.subscriptions as readonly Disposable[]) disposable.dispose();
    }
  });


  /**
   * ⛔ REGISTERED AND SAFELY UNAVAILABLE, WHICH IS NOT THE SAME AS MISSING — the whole Story 4.1
   * contract. Story 4.5 supplies the IntelliSense Pack port; until it does, the command must still
   * exist in the palette and answer the TYPED `capability-port-unregistered` result. A command that
   * simply was not registered would reject with `command not found`, which no caller can handle.
   */
  test('[P0] Install IntelliSense Pack is registered with no port and answers capability-port-unregistered', async () => {
    const api = await requireStory41();
    const vscode = await loadVscode();
    vscode.__reset();
    const extensionContext = context(vscode);

    try {
      const activated = await api.activateWorkflowDesignerExtension(extensionContext, {
        hostFacts: {
          uiKind: 'desktop', extensionKind: 'workspace', hasWorkspaceFs: true, hasNodeRuntime: true,
          playgroundRunning: false,
        },
      });
      expect(activated.commandIds).toContain('beehexa.workflowDesigner.installIntellisensePack');
      const answer = await vscode.commands.executeCommand(
        'beehexa.workflowDesigner.installIntellisensePack',
      ) as Row;
      expect(answer).toEqual(expect.objectContaining({
        ok: false,
        kind: 'unavailable',
        commandId: 'beehexa.workflowDesigner.installIntellisensePack',
        reason: 'capability-port-unregistered',
      }));
    } finally {
      await api.deactivate();
      for (const disposable of extensionContext.subscriptions as readonly Disposable[]) disposable.dispose();
    }

    // ⛔ AND IT IS A WORKSPACE-FS COMMAND, NOT A PROCESS ONE. On a browser host with no Node runtime
    // it must still reach the port gate rather than being refused for a capability it never needs.
    vscode.__reset();
    const webContext = context(vscode);
    try {
      await api.activateWorkflowDesignerExtension(webContext, {
        hostFacts: {
          uiKind: 'web', extensionKind: 'workspace', hasWorkspaceFs: true, hasNodeRuntime: false,
          playgroundRunning: false,
        },
      });
      expect(await vscode.commands.executeCommand(
        'beehexa.workflowDesigner.installIntellisensePack',
      )).toEqual(expect.objectContaining({ reason: 'capability-port-unregistered' }));
    } finally {
      await api.deactivate();
      for (const disposable of webContext.subscriptions as readonly Disposable[]) disposable.dispose();
    }
  });

  test('[P0] host facts are observed from the editor, not assumed by the entry point', async () => {
    const api = await requireStory41();
    const vscode = await loadVscode();
    vscode.__reset();

    const desktopNode = api.observeWorkflowDesignerHostFacts('node');
    expect(desktopNode).toEqual({
      uiKind: 'desktop',
      extensionKind: 'workspace',
      hasWorkspaceFs: true,
      hasNodeRuntime: true,
      playgroundRunning: false,
    });
    // The browser entry never claims a Node runtime, even in a desktop window.
    expect(api.observeWorkflowDesignerHostFacts('browser').hasNodeRuntime).toBe(false);

    vscode.__setUiKind(vscode.UIKind.Web);
    expect(api.observeWorkflowDesignerHostFacts('node').uiKind).toBe('web');
    expect(api.resolveWorkflowDesignerHostCapabilities(api.observeWorkflowDesignerHostFacts('browser')))
      .toEqual({
        'beehexa.workflowDesigner.canRunProcesses': false,
        'beehexa.workflowDesigner.canUseWorkspaceFs': true,
        'beehexa.workflowDesigner.playgroundRunning': false,
      });
    vscode.__setUiKind(vscode.UIKind.Desktop);
  });
});
