// @vitest-environment jsdom
/**
 * Story 4.2 (v2) — the playground application, at the DOM.
 *
 * ⛔ THIS IS THE ONLY LAYER THAT CAN PROVE THE THREE DISPLAY ACCEPTANCE CRITERIA. "The browser
 * displays the compiled workflow scene rendered with the profile's own theme and layout" and "the
 * mounted DOM shows the updated theme, layout and content" are statements about rendered elements;
 * a test of the bridge can only show that bytes were served.
 *
 * The bridge is STUBBED — a map from request path to response — so the pipeline under test is
 * exactly the app's: fetch the manifest, fetch the members, run the canonical YAML import, compile,
 * project and mount. Nothing about HTTP is re-proved here; `playgroundWorkspaceChannel.atdd.spec.ts`
 * does that over a real socket.
 */
import { describe, expect, test } from 'vitest';
import { exportDesignerProfileYaml, type WorkflowDesignerFacade } from '@beehexa/workflow-designer-core';
import { startPlaygroundApp } from '../playgroundApp/index.js';
import { encodeBase64 } from '../playgroundWorkspaceSnapshot.js';

type Row = Readonly<Record<string, unknown>>;

const encoder = new TextEncoder();

/**
 * ⛔ A VALID PROFILE, built through the package's OWN canonical exporter, not hand-written YAML.
 * A fixture this spec typed by hand would be a second statement of the profile format, and the first
 * schema change would make this file fail for a reason that is not about the app.
 */
const profileBytes = (
  activeThemeId: 'light' | 'dark',
  overrides: Row = {},
): Uint8Array => exportDesignerProfileYaml({
  schemaVersion: 1,
  metadata: { id: 'playground-app-atdd', name: 'Playground app ATDD' },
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

/** The same canonical-JSON sample encoding `profileBundleCodec.ts` writes and `profileCommands.ts` reads. */
const sampleBytes = (id: string, stepName: string): Uint8Array => encoder.encode(JSON.stringify({
  id,
  workflow: {
    id,
    name: id,
    steps: [{ id: 'start', rootStep: true, name: stepName }],
  },
  design: { schemaVersion: 1, workflowPath: [id], nodes: {}, edges: {} },
}));

type Workspace = Readonly<{
  revision: number | null;
  writable?: boolean;
  members: ReadonlyMap<string, Uint8Array>;
}>;

/** A bridge stub whose `members` can be swapped between loads, like a watcher-driven refresh does. */
const stubBridge = (initial: Workspace) => {
  let current = initial;
  const saves: unknown[] = [];
  let saveAnswer: Readonly<{ status: number; body: unknown }> = { status: 200, body: { status: 'saved' } };
  return {
    swap: (next: Workspace) => { current = next; },
    saves,
    answerSaveWith: (answer: Readonly<{ status: number; body: unknown }>) => { saveAnswer = answer; },
    request: async (path: string): Promise<Response> => {
      if (path === '/workspace/manifest') {
        return new Response(JSON.stringify({
          revision: current.revision,
          hash: `snapshot:${current.revision ?? 'none'}`,
          watch: 'watcher',
          writable: current.writable ?? true,
          bomHash: 'sha256:fixture',
          label: 'vscode-vfs://host/profiles/demo',
          members: [...current.members.entries()].map(([memberPath, bytes]) => ({
            path: memberPath, hash: `sha256:${memberPath}`, bytes: bytes.byteLength,
          })),
        }), { status: 200 });
      }
      if (path.startsWith('/workspace/file?path=')) {
        const requested = decodeURIComponent(path.slice('/workspace/file?path='.length));
        const bytes = current.members.get(requested);
        // ⛔ The stub answers 404 for a key it does not hold, exactly as the bridge's `Map.get` does.
        if (bytes === undefined) return new Response('{}', { status: 404 });
        return new Response(bytes.slice().buffer as ArrayBuffer, { status: 200 });
      }
      return new Response('{}', { status: 404 });
    },
    save: async (body: unknown): Promise<Response> => {
      saves.push(body);
      return new Response(JSON.stringify(saveAnswer.body), { status: saveAnswer.status });
    },
  };
};

const mountApp = async (bridge: ReturnType<typeof stubBridge>) => {
  const root = document.createElement('div');
  document.body.replaceChildren(root);
  // `poll: false`: the long-poll is a transport concern proved over a real socket elsewhere, and a
  // loop against a stub would spin forever inside the test runner.
  const app = startPlaygroundApp({ root, request: bridge.request, save: bridge.save, poll: false });
  await app.ready;
  return { root, app };
};

const mountedScene = (root: HTMLElement): Element => {
  const stage = root.querySelector('[data-playground-stage]')!;
  expect(stage, 'the app must mount a stage').not.toBeNull();
  return stage;
};

const field = (root: HTMLElement, name: string): string =>
  root.querySelector(`[data-field="${name}"]`)?.textContent ?? '';

describe('Story 4.2 v2 — the app renders a compiled scene end to end', () => {
  test('[P0] mounts the compiled workflow scene with the profile’s own theme and layout', async () => {
    const bridge = stubBridge({
      revision: 3,
      members: new Map([
        ['designer.yaml', profileBytes('light')],
        ['samples/order-sync.yaml', sampleBytes('order-sync', 'Receive order')],
      ]),
    });
    const { root, app } = await mountApp(bridge);
    try {
      const stage = mountedScene(root);
      // ⛔ A RENDERED SCENE, not a placeholder: the vanilla renderer produced real elements, and the
      // step the sample declares is visible in them.
      expect(stage.children.length).toBeGreaterThan(0);
      expect(stage.textContent).toContain('Receive order');
      // The theme is the PROFILE'S, applied as style by the renderer — the app declares no colour.
      expect(stage.innerHTML).toMatch(/style=/);

      // The status strip states the four facts the acceptance criterion names.
      expect(field(root, 'label')).toContain('vscode-vfs://host/profiles/demo');
      expect(field(root, 'revision')).toContain('3');
      expect(field(root, 'bomHash')).toContain('sha256:fixture');
      expect(field(root, 'watch')).toContain('watcher');
      // Several samples are offered as a plain list; the FIRST in canonical order is shown.
      expect(root.querySelector('[data-sample="order-sync"]')?.getAttribute('aria-current')).toBe('true');
    } finally {
      app.dispose();
    }
  });

  test('[P0] an edited theme and layout change the mounted output WITHOUT a remount', async () => {
    const bridge = stubBridge({
      revision: 3,
      members: new Map([
        ['designer.yaml', profileBytes('light')],
        ['samples/order-sync.yaml', sampleBytes('order-sync', 'Receive order')],
      ]),
    });
    const { root, app } = await mountApp(bridge);
    try {
      const stage = mountedScene(root);
      const before = stage.innerHTML;
      expect(before).toContain('Receive order');

      // The AI client edits the profile's theme AND the sample's content on disk; the watcher fires
      // and the extension host pushes a new revision.
      bridge.swap({
        revision: 4,
        members: new Map([
          ['designer.yaml', profileBytes('dark')],
          ['samples/order-sync.yaml', sampleBytes('order-sync', 'Validate order')],
        ]),
      });
      (root.querySelector('[data-action="refresh"]') as HTMLElement).click();
      await new Promise(settle => setTimeout(settle, 0));
      await new Promise(settle => setTimeout(settle, 0));
      await new Promise(settle => setTimeout(settle, 0));

      // ⛔ THE SAME STAGE ELEMENT. `update()` replaces the renderer's own generation in place; a
      // remount would have given `root` a different `[data-playground-stage]` node.
      expect(root.querySelector('[data-playground-stage]')).toBe(stage);
      expect(stage.innerHTML).not.toBe(before);
      expect(stage.textContent).toContain('Validate order');
      expect(field(root, 'revision')).toContain('4');
    } finally {
      app.dispose();
    }
  });

  test('[P0] an invalid profile leaves the LAST VALID scene mounted and lists diagnostics', async () => {
    const bridge = stubBridge({
      revision: 3,
      members: new Map([
        ['designer.yaml', profileBytes('light')],
        ['samples/order-sync.yaml', sampleBytes('order-sync', 'Receive order')],
      ]),
    });
    const { root, app } = await mountApp(bridge);
    try {
      const stage = mountedScene(root);
      const valid = stage.innerHTML;
      expect(valid).toContain('Receive order');

      bridge.swap({
        revision: 4,
        members: new Map([
          ['designer.yaml', encoder.encode('this: is: not: valid: designer yaml\n\t\tbroken')],
          ['samples/order-sync.yaml', sampleBytes('order-sync', 'Receive order')],
        ]),
      });
      (root.querySelector('[data-action="refresh"]') as HTMLElement).click();
      await new Promise(settle => setTimeout(settle, 0));
      await new Promise(settle => setTimeout(settle, 0));
      await new Promise(settle => setTimeout(settle, 0));

      // ⛔ THE SCENE IS STILL ON SCREEN. A blank canvas beside an error is the one outcome that
      // makes an author believe they have lost their work.
      expect(root.querySelector('[data-playground-stage]')).toBe(stage);
      expect(stage.innerHTML).toBe(valid);
      expect(stage.textContent).toContain('Receive order');

      const problems = root.querySelector('[data-playground-diagnostics]')!;
      expect(problems.textContent).not.toBe('');
      expect(problems.querySelectorAll('[data-diagnostic]').length).toBeGreaterThan(0);
      // The revision still advanced — the bridge kept serving.
      expect(field(root, 'revision')).toContain('4');
    } finally {
      app.dispose();
    }
  });

  test('[P0] a 409 conflict offers exactly the session’s actions, and overwrite replays its token', async () => {
    const bridge = stubBridge({
      revision: 3,
      members: new Map([
        ['designer.yaml', profileBytes('light')],
        ['samples/order-sync.yaml', sampleBytes('order-sync', 'Receive order')],
      ]),
    });
    bridge.answerSaveWith({
      status: 409,
      body: {
        status: 'conflict',
        view: {
          status: 'conflict',
          revision: 4,
          actions: ['reload', 'overwrite'],
          confirmation: 'profile-folder-conflict-1-1',
          diagnostics: [{
            code: 'DESIGNER_PROFILE_FOLDER_SNAPSHOT_STALE',
            safeMessage: 'The published profile folder changed before this save could be committed.',
            safeDetails: { expectedRevision: 3, currentRevision: 4 },
          }],
        },
      },
    });
    const { root, app } = await mountApp(bridge);
    try {
      (root.querySelector('[data-action="save"]') as HTMLElement).click();
      await new Promise(settle => setTimeout(settle, 0));
      await new Promise(settle => setTimeout(settle, 0));

      const problems = root.querySelector('[data-playground-diagnostics]')!;
      expect(problems.querySelector('[data-diagnostic="DESIGNER_PROFILE_FOLDER_SNAPSHOT_STALE"]'))
        .not.toBeNull();
      // ⛔ A PROJECTION of `view.actions`, never a fixed pair.
      expect(problems.querySelector('[data-action="reload"]')).not.toBeNull();
      expect(problems.querySelector('[data-action="overwrite"]')).not.toBeNull();
      expect(problems.querySelector('[data-action="recover"]')).toBeNull();

      (problems.querySelector('[data-action="overwrite"]') as HTMLElement).click();
      await new Promise(settle => setTimeout(settle, 0));
      await new Promise(settle => setTimeout(settle, 0));

      expect(bridge.saves).toHaveLength(2);
      // The first save carried the revision the browser was holding and NO confirmation; the replay
      // carried the session's own single-use token, verbatim.
      expect(bridge.saves[0]).toMatchObject({ expectedRevision: 3 });
      expect(bridge.saves[0]).not.toHaveProperty('confirmation');
      expect(bridge.saves[1]).toMatchObject({ confirmation: 'profile-folder-conflict-1-1' });
    } finally {
      app.dispose();
    }
  });

  test('[P0] a read-only host hides the save affordance entirely', async () => {
    const bridge = stubBridge({
      revision: 3,
      writable: false,
      members: new Map([
        ['designer.yaml', profileBytes('light')],
        ['samples/order-sync.yaml', sampleBytes('order-sync', 'Receive order')],
      ]),
    });
    const { root, app } = await mountApp(bridge);
    try {
      // HIDDEN, not disabled: there is no save session behind it on a read-only or untrusted host,
      // so offering it would be offering a refusal.
      expect(root.querySelector('[data-action="save"]')).toBeNull();
      expect(root.querySelector('[data-action="refresh"]')).not.toBeNull();
      expect(mountedScene(root).textContent).toContain('Receive order');
    } finally {
      app.dispose();
    }
  });

  test('[P0] a 200 manifest with a body that is not JSON is REPORTED, not thrown', async () => {
    /**
     * ⛔ REGRESSION. `await response.json()` on a 200 with a truncated or proxy-rewritten body
     * rejected, and because `load()` is only ever called as `void load()` — from Refresh, from the
     * long poll, from the save path — that rejection was unhandled: refresh and save both died
     * silently with no diagnostic anywhere on the surface.
     */
    const root = document.createElement('div');
    document.body.replaceChildren(root);
    const app = startPlaygroundApp({
      root,
      request: async () => new Response('<html>proxy sign-in</html>', { status: 200 }),
      save: async () => new Response('{}', { status: 200 }),
      poll: false,
    });
    try {
      await expect(app.ready).resolves.toBeUndefined();
      expect(root.querySelector('[data-diagnostic="DESIGNER_PROFILE_FOLDER_NO_WORKSPACE"]'))
        .not.toBeNull();
      // The surface is still live: Refresh is present and clicking it does not throw either.
      const refresh = root.querySelector('[data-action="refresh"]') as HTMLElement | null;
      expect(refresh).not.toBeNull();
      expect(() => refresh!.click()).not.toThrow();
    } finally {
      app.dispose();
    }
  });

  test('[P0] a manifest request that REJECTS is reported rather than escaping load()', async () => {
    const root = document.createElement('div');
    document.body.replaceChildren(root);
    const app = startPlaygroundApp({
      root,
      request: async () => { throw new TypeError('NetworkError'); },
      save: async () => new Response('{}', { status: 200 }),
      poll: false,
    });
    try {
      await expect(app.ready).resolves.toBeUndefined();
      expect(root.querySelector('[data-diagnostic="DESIGNER_PROFILE_FOLDER_NO_WORKSPACE"]'))
        .not.toBeNull();
    } finally {
      app.dispose();
    }
  });

  test('[P0] the app never constructs a member path of its own', async () => {
    const requested: string[] = [];
    const bridge = stubBridge({
      revision: 3,
      members: new Map([
        ['designer.yaml', profileBytes('light')],
        ['samples/order-sync.yaml', sampleBytes('order-sync', 'Receive order')],
      ]),
    });
    const spying = {
      ...bridge,
      request: async (path: string) => {
        requested.push(path);
        return await bridge.request(path);
      },
    };
    const { app } = await mountApp(spying as ReturnType<typeof stubBridge>);
    try {
      const members = requested
        .filter(path => path.startsWith('/workspace/file?path='))
        .map(path => decodeURIComponent(path.slice('/workspace/file?path='.length)));
      // ⛔ EXACTLY the manifest's own keys. The app does not join, guess or probe — which is what
      // makes `encodeBase64` below the only transformation any workspace byte undergoes.
      expect(members).toEqual(['designer.yaml', 'samples/order-sync.yaml']);
      expect(encodeBase64(encoder.encode('x'))).toBe('eA==');
    } finally {
      app.dispose();
    }
  });
});

describe('Story 9.4 — a read-only surface says so where the user reaches, and never throws', () => {
  const settle = async (): Promise<void> => {
    for (let turn = 0; turn < 4; turn += 1) {
      const tick = Promise.withResolvers<void>();
      setTimeout(tick.resolve, 0);
      await tick.promise;
    }
  };

  test('[P0] a read-only host states why Save is absent, next to where Save would be (AC-2)', async () => {
    const bridge = stubBridge({
      revision: 3,
      writable: false,
      members: new Map([
        ['designer.yaml', profileBytes('light')],
        ['samples/order-sync.yaml', sampleBytes('order-sync', 'Receive order')],
      ]),
    });
    const { root, app } = await mountApp(bridge);
    try {
      expect(root.querySelector('[data-action="save"]')).toBeNull();
      const status = root.querySelector('[data-playground-status]')!;
      const reason = status.querySelector('[data-readonly-reason="save"]');
      expect(reason, 'the status strip states the read-only reason where Save would be').not.toBeNull();
      expect(reason!.textContent).toMatch(/read-only/i);
      expect(reason!.textContent).toMatch(/save/i);
    } finally {
      app.dispose();
    }
  });

  test('[P0] the canvas states that it is read-only and is described by that statement (AC-2)', async () => {
    const bridge = stubBridge({
      revision: 3,
      members: new Map([
        ['designer.yaml', profileBytes('light')],
        ['samples/order-sync.yaml', sampleBytes('order-sync', 'Receive order')],
      ]),
    });
    const { root, app } = await mountApp(bridge);
    try {
      const reason = root.querySelector<HTMLElement>('[data-readonly-reason="canvas"]');
      expect(reason, 'the canvas carries a visible read-only statement').not.toBeNull();
      expect(reason!.hidden).toBe(false);
      expect(reason!.textContent).toMatch(/read-only/i);
      const stage = mountedScene(root);
      expect(reason!.id).not.toBe('');
      expect(stage.getAttribute('aria-describedby')).toBe(reason!.id);
      // A writable host does not hide it: workflow editing is not offered by this surface at all.
      expect(root.querySelector('[data-action="save"]')).not.toBeNull();
    } finally {
      app.dispose();
    }
  });

  test('[P0] no user-reachable path throws to communicate read-only status (AC-2)', async () => {
    const bridge = stubBridge({
      revision: 3,
      writable: false,
      members: new Map([
        ['designer.yaml', profileBytes('light')],
        ['samples/order-sync.yaml', sampleBytes('order-sync', 'Receive order')],
        ['samples/refund.yaml', sampleBytes('refund', 'Issue refund')],
      ]),
    });
    const { root, app } = await mountApp(bridge);
    try {
      expect(root.querySelector('[data-readonly-reason="canvas"]')).not.toBeNull();
      // Every affordance the surface renders is usable without an exception.
      for (const button of Array.from(root.querySelectorAll<HTMLElement>('button'))) {
        expect(() => button.click()).not.toThrow();
        await settle();
      }
      expect(mountedScene(root).textContent).toMatch(/Receive order|Issue refund/);

      // The facade the canvas is mounted with answers every call instead of throwing.
      const handle = app as typeof app & Readonly<{ getDesigner?: () => WorkflowDesignerFacade | undefined }>;
      expect(typeof handle.getDesigner, 'the app exposes the facade its canvas is mounted with').toBe('function');
      const designer = handle.getDesigner!();
      expect(designer).toBeDefined();
      const workflowPath = designer!.getCurrentDesign().workflowPath;
      const target = { kind: 'node' as const, workflowPath, id: 'start' };
      expect(() => designer!.relayout()).not.toThrow();
      expect(designer!.focus(target).status).toBe('computed');
      expect(designer!.navigate({ command: 'next', current: target }).status).toBe('computed');
      expect(designer!.getInteractionAvailability().nodeDrag.enabled).toBe(false);
      expect(designer!.getInteractionAvailability().nodeResize.enabled).toBe(false);
    } finally {
      app.dispose();
    }
  });
});
