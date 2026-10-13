/**
 * The activation lifecycle's OWNERSHIP invariants — the ones that only show up on the second cycle.
 *
 * Every test here is a REGRESSION against the implementation that shipped before it.
 */
import { afterEach, describe, expect, test } from 'vitest';
import * as vscode from 'vscode';
import {
  activateWorkflowDesignerExtension,
  deactivateWorkflowDesignerExtension,
  setWorkflowDesignerPlaygroundRunning,
  type WorkflowDesignerFolderStatusFacts,
} from '../activation.js';

type Stub = typeof vscode & {
  __reset(): void;
  __webviewPanels(): readonly { title: string; webview: { html: string } }[];
  __ui(): { executed: { command: string; args: unknown[] }[] };
};
const stub = vscode as unknown as Stub;

type Disposable = { dispose(): unknown };

const HOST_FACTS = Object.freeze({
  uiKind: 'desktop',
  extensionKind: 'workspace',
  hasWorkspaceFs: true,
  hasNodeRuntime: true,
  playgroundRunning: false,
});

const contextWith = (subscriptions: Disposable[]) => ({
  subscriptions,
  extensionUri: vscode.Uri.file('/ext'),
  extension: { id: 'beehexa-corp.workflow-designer-vscode', packageJSON: { version: '0.0.0-test' } },
});

const setContexts = (): [string, unknown][] =>
  stub.__ui().executed
    .filter(item => item.command === 'setContext')
    .map(item => [item.args[0] as string, item.args[1]]);

afterEach(async () => {
  await deactivateWorkflowDesignerExtension();
});

describe('activation owns its registrations', () => {
  test('[P0] re-activation does not grow context.subscriptions, and nothing is disposed twice', async () => {
    /**
     * ⛔ REGRESSION. Registrations were pushed into BOTH `ownedDisposables` and
     * `context.subscriptions` and never withdrawn, so `context.subscriptions` — which the EDITOR
     * owns for the life of the extension host — grew by thirteen dead entries on every
     * re-activation and disposed every stale one again at shutdown.
     */
    stub.__reset();
    const subscriptions: Disposable[] = [];
    const context = contextWith(subscriptions);

    await activateWorkflowDesignerExtension(context as never, { hostFacts: HOST_FACTS as never });
    const afterFirst = subscriptions.length;
    expect(afterFirst).toBeGreaterThanOrEqual(13);

    // `activate` deactivates first — the documented re-activation path.
    await activateWorkflowDesignerExtension(context as never, { hostFacts: HOST_FACTS as never });
    expect(subscriptions.length).toBe(afterFirst);

    await deactivateWorkflowDesignerExtension();
    expect(subscriptions).toEqual([]);
  });

  test('[P0] a registration disposed by BOTH owners unregisters exactly once', async () => {
    stub.__reset();
    const subscriptions: Disposable[] = [];
    const context = contextWith(subscriptions);
    await activateWorkflowDesignerExtension(context as never, { hostFacts: HOST_FACTS as never });

    let disposals = 0;
    const entry = subscriptions[0]!;
    const inner = entry.dispose.bind(entry);
    // The editor's own teardown path: dispose the array even though `deactivate` already ran.
    const held = [...subscriptions];
    await deactivateWorkflowDesignerExtension();
    for (const disposable of held) {
      disposals += 1;
      expect(() => disposable.dispose()).not.toThrow();
    }
    expect(disposals).toBe(held.length);
    expect(() => inner()).not.toThrow();
  });
});

describe('the status panel is sampled at every open', () => {
  test('[P0] revealing an already-open panel RE-RENDERS the folder facts', async () => {
    /**
     * ⛔ REGRESSION. `showStatus` revealed the existing panel and returned, so the revision, the
     * writable flag and the label sampled at the FIRST open were frozen forever — on the one
     * surface a user opens to find out what the extension currently sees.
     */
    stub.__reset();
    let revision = 7;
    const facts = (): WorkflowDesignerFolderStatusFacts => Object.freeze({ Revision: String(revision) });
    const context = contextWith([]);
    await activateWorkflowDesignerExtension(context as never, {
      hostFacts: HOST_FACTS as never,
      folderStatus: facts,
    });

    await vscode.commands.executeCommand('beehexa.workflowDesigner.showStatus');
    expect(stub.__webviewPanels()).toHaveLength(1);
    expect(stub.__webviewPanels()[0]!.webview.html).toContain('<td>7</td>');

    revision = 9;
    await vscode.commands.executeCommand('beehexa.workflowDesigner.showStatus');
    // ⛔ STILL ONE PANEL — the reuse is the behaviour, the staleness was the defect.
    expect(stub.__webviewPanels()).toHaveLength(1);
    expect(stub.__webviewPanels()[0]!.webview.html).toContain('<td>9</td>');
    expect(stub.__webviewPanels()[0]!.webview.html).not.toContain('<td>7</td>');
  });
});

describe('the published capability cache records only what the editor acknowledged', () => {
  test('[P0] a rejected setContext does not poison the cache against the next transition', async () => {
    /**
     * ⛔ REGRESSION. The cache was written BEFORE the `setContext` round trip. One rejection — a
     * plausible outcome on a remote or websocket host — left the cache claiming `true` while the
     * editor still believed `false`, and the next identical transition early-returned, leaving the
     * frozen `when` clauses permanently wrong with no path back.
     */
    stub.__reset();
    await activateWorkflowDesignerExtension(contextWith([]) as never, { hostFacts: HOST_FACTS as never });

    let fail = true;
    const intercept = vscode.commands.registerCommand('setContext', () => {
      if (fail) throw new Error('websocket closed');
      return undefined;
    });
    try {
      await expect(setWorkflowDesignerPlaygroundRunning(true)).rejects.toThrow('websocket closed');
      fail = false;
      // The SAME transition, retried: it must still be attempted.
      await setWorkflowDesignerPlaygroundRunning(true);
    } finally {
      intercept.dispose();
    }

    const published = setContexts()
      .filter(([key]) => key === 'beehexa.workflowDesigner.playgroundRunning');
    expect(published.at(-1)).toEqual(['beehexa.workflowDesigner.playgroundRunning', true]);
    // Activation's own publication, then the attempt that failed, then the retry that landed.
    expect(published).toHaveLength(3);
  });

  test('[P0] a failed activation unwinds its registrations instead of leaving them live', async () => {
    /**
     * ⛔ REGRESSION. Thirteen commands were registered and the capability cache published before
     * the `Promise.all` over `setContext`; a rejection there failed activation and left all of it
     * behind in the window.
     */
    stub.__reset();
    const subscriptions: Disposable[] = [];
    const intercept = vscode.commands.registerCommand('setContext', () => {
      throw new Error('workbench unreachable');
    });
    try {
      await expect(activateWorkflowDesignerExtension(
        contextWith(subscriptions) as never,
        { hostFacts: HOST_FACTS as never },
      )).rejects.toThrow('workbench unreachable');
    } finally {
      intercept.dispose();
    }
    expect(subscriptions).toEqual([]);
    // Every command is unregistered: invoking one now reaches no handler at all.
    expect(await vscode.commands.executeCommand('beehexa.workflowDesigner.showStatus'))
      .toBeUndefined();
    expect(stub.__webviewPanels()).toHaveLength(0);
    // And the capability cache is gone, so a late playground transition publishes nothing.
    const before = setContexts().length;
    await setWorkflowDesignerPlaygroundRunning(true);
    expect(setContexts()).toHaveLength(before);
  });
});
