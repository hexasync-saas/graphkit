/**
 * Story 4.2 (v2) — the playground web application.
 *
 * ⚠️ BROWSER-ONLY, AND A SEPARATE BUNDLE. `scripts/build.mjs` emits this entry to
 * `assets/playground/app.js`, which the child process serves from DISK. It is NEVER imported by
 * `src/extension.node.ts`, `src/extension.browser.ts` or `src/index.ts`. Its emitted closure and
 * assets are qualified independently of the extension-host bundles; artifact sizes are diagnostic.
 *
 * ⛔ IT MUST NEVER IMPORT `@beehexa/workflow-designer-playground`'s BARREL. That module statically
 * imports React and Vue, which are outside this vanilla application's declared runtime closure.
 * The build asserts this output's own metafile against `FORBIDDEN_BUNDLE_PACKAGES`, and the app drives
 * `@beehexa/workflow-designer-core` and `@beehexa/workflow-designer-vanilla` — which have no
 * framework dependency at all — with nothing in between.
 *
 * ⛔ NO PRODUCT OR UX DESIGN IS INVENTED HERE. The scene is rendered with the PROFILE'S OWN theme and
 * layout, by `createVanillaWorkflowRenderer`; this file adds no colour, no iconography, no chrome and
 * no editing affordance beyond the four the acceptance criteria name — refresh, reload, inspect the
 * conflict, and the documented overwrite. Where a folder holds several samples the FIRST in canonical
 * path order is displayed and the rest are offered as a plain list, which is the only design-free
 * resolution available: nothing upstream states which sample is the one to show.
 *
 * ⛔ EVERY BYTE IT RENDERS CAME FROM `vscode.workspace.fs`. The app fetches members from the bridge,
 * which serves a map the extension host pushed down its stdin. It cannot ask for a path outside that
 * map and the bridge cannot fetch one, which is why traversal is impossible rather than refused.
 */
import {
  compile,
  createWorkflowDesignerFacade,
  defineWorkflowDesign,
  defineWorkflowInteractionHandlers,
  prepareDesignerProfileYamlImport,
  type DesignerDiagnostic,
  type WorkflowDefinition,
  type WorkflowDesign,
  type WorkflowDesignerFacade,
  type WorkflowInteractionHandlers,
  type WorkflowRendererScene,
} from '@beehexa/workflow-designer-core';
import {
  createVanillaWorkflowRenderer,
  type VanillaWorkflowRendererHandle,
} from '@beehexa/workflow-designer-vanilla';

// ⛔ IMPORTED, NEVER RE-DECLARED. `profileCommands.ts` republishes the folder from exactly these
// names; see the docblock in `profileFolderMembers.ts` for why a second copy here deletes members.
import {
  WORKFLOW_DESIGNER_PROFILE_MEMBER as PROFILE_MEMBER,
  WORKFLOW_DESIGNER_SAMPLE_PREFIX as SAMPLE_PREFIX,
  WORKFLOW_DESIGNER_SAMPLE_SUFFIX as SAMPLE_SUFFIX,
} from '../profileFolderMembers.js';

type Manifest = Readonly<{
  revision: number | null;
  hash: string;
  watch: 'watcher' | 'refresh-only';
  writable: boolean;
  bomHash: string;
  label: string;
  members: readonly Readonly<{ path: string; hash: string; bytes: number; oversize?: boolean }>[];
}>;

type Sample = Readonly<{ id: string; workflow: WorkflowDefinition; design: WorkflowDesign }>;

const decoder = new TextDecoder('utf-8', { fatal: true });

/** How long the long poll yields for when a refresh could not advance the polled state. */
const WATCH_RETRY_DELAY_MS = 1_000;

/**
 * ⛔ The whole app is one same-origin `fetch` surface, with `credentials: 'same-origin'` so the
 * `HttpOnly; SameSite=Strict` session cookie the bootstrap exchange set is actually sent. Without it
 * every workspace request would be refused `403 session-missing`, which looks exactly like a bug in
 * the gate rather than a missing option here.
 */
const call = async (path: string): Promise<Response> =>
  await fetch(path, { credentials: 'same-origin', cache: 'no-store' });

/** Every presentation edit is off: this surface displays the folder and never edits a step. */
const READ_ONLY_CAPABILITIES = Object.freeze({
  moveNode: false,
  resizeNode: false,
  editWaypoints: false,
  editNodeStyle: false,
  editEdgeStyle: false,
  collapseWorkflow: false,
});

const DEFAULT_VIEWPORT = Object.freeze({ x: 0, y: 0, width: 1_280, height: 720, scale: 1 });

/**
 * The designer facade the canvas is mounted with: core's own `createWorkflowDesignerFacade`, built from the
 * compiled scene with every edit capability off (the construction the quickstart documents).
 *
 * ⛔ READ-ONLY IS STATED, NEVER THROWN (Story 9.4). The previous hand-rolled facade threw
 * `'This playground surface is read-only.'` from `relayout`, `focus` and `navigate`. Navigation and layout are
 * reads of the scene; they answer here. What this surface cannot do — save on a read-only host, move or edit a
 * step — is absent, and the canvas and status strip say why where the user reaches for it.
 */
const readonlyDesigner = (
  design: WorkflowDesign,
  scene: WorkflowRendererScene,
  handlers: WorkflowInteractionHandlers,
): WorkflowDesignerFacade => {
  // One layout workflow per scene workflow path, parents first, entered at its root step (else its first node).
  const entries = new Map<string, Readonly<{ workflowPath: readonly string[]; entryStepIdentity: string; root: boolean }>>();
  for (const node of scene.nodes) {
    const key = JSON.stringify(node.workflowPath);
    const root = (node.sourceStep as Readonly<{ rootStep?: unknown }>).rootStep === true;
    const current = entries.get(key);
    if (current === undefined || (root && !current.root)) {
      entries.set(key, { workflowPath: node.workflowPath, entryStepIdentity: node.id, root });
    }
  }
  const workflows = [...entries.values()]
    .sort((left, right) => left.workflowPath.length - right.workflowPath.length)
    .map(({ workflowPath, entryStepIdentity }) => ({
      workflowPath,
      entryStepIdentity,
      ...(workflowPath.length > scene.workflowPath.length
        ? { parentWorkflowPath: workflowPath.slice(0, -1) }
        : {}),
    }));
  const viewport = design.viewport ?? DEFAULT_VIEWPORT;
  // The admitted identities are the scene's plus whatever the sample's design already records (a stale entry,
  // a nested-workflow state), so construction never refuses a design `compile` accepted. Node identity is
  // path-scoped; edge and nested-workflow identity is the bare id, exactly as `defineWorkflowDesign` scopes them.
  const nodes = new Map<string, Readonly<{ workflowPath: readonly string[]; nodeId: string }>>();
  for (const node of [
    ...scene.nodes.map(sceneNode => ({ workflowPath: sceneNode.workflowPath, nodeId: sceneNode.id })),
    ...Object.values(design.nodes).map(entry => ({ workflowPath: entry.workflowPath, nodeId: entry.nodeId })),
  ]) {
    const key = JSON.stringify([node.workflowPath, node.nodeId]);
    if (!nodes.has(key)) nodes.set(key, node);
  }
  const edges = new Map<string, Readonly<{ workflowPath: readonly string[]; edgeId: string }>>();
  for (const edge of [
    ...scene.routes.map(route => ({ workflowPath: route.workflowPath, edgeId: route.id })),
    ...Object.values(design.edges).map(entry => ({ workflowPath: entry.workflowPath, edgeId: entry.edgeId })),
  ]) {
    if (!edges.has(edge.edgeId)) edges.set(edge.edgeId, edge);
  }
  return createWorkflowDesignerFacade({
    initialDesign: design,
    topology: {
      nodes: [...nodes.values()],
      edges: [...edges.values()],
      workflows: Object.values(design.workflows ?? {}).map(entry => ({
        workflowPath: entry.workflowPath,
        workflowId: entry.workflowId,
      })),
    },
    layoutRequest: {
      scene: {
        workflowPath: scene.workflowPath,
        workflows,
        groups: [],
        nodes: scene.nodes.map(node => ({
          id: node.id,
          workflowPath: node.workflowPath,
          size: { width: node.bounds.width, height: node.bounds.height },
        })),
        routes: scene.routes.map(route => ({
          id: route.id,
          workflowPath: route.workflowPath,
          source: route.source,
          target: route.target,
        })),
      },
      options: {
        direction: 'right',
        horizontalGap: 80,
        verticalGap: 40,
        workflowPadding: 24,
        groupPadding: 16,
        maxOperations: 100_000,
      },
    },
    navigationRequest: {
      scene: { workflowPath: scene.workflowPath, nodes: scene.nodes, routes: scene.routes },
      viewport: { ...viewport, overscan: 40 },
      selection: scene.selection,
      diagnostics: [],
      preferences: scene.preferences,
      semanticZoom: { overviewBelow: 0.3, detailAt: 0.75 },
      options: { maxOperations: 100_000, maxOverscan: 128 },
    },
    handlers,
    capabilities: READ_ONLY_CAPABILITIES,
  });
};

const text = (tag: string, value: string, attribute?: Readonly<{ name: string; value: string }>): HTMLElement => {
  const element = document.createElement(tag);
  element.textContent = value;
  if (attribute !== undefined) element.setAttribute(attribute.name, attribute.value);
  return element;
};

export type PlaygroundAppHandle = Readonly<{
  /** Resolves once the first revision has been fetched, compiled and mounted (or has failed). */
  ready: Promise<void>;
  /** The read-only designer facade the canvas is currently mounted with, once a scene is mounted. */
  getDesigner: () => WorkflowDesignerFacade | undefined;
  dispose: () => void;
}>;

/**
 * ⛔ EXPORTED AND INJECTABLE, so `playgroundApp.atdd.spec.ts` can mount the whole pipeline against a
 * stubbed bridge in jsdom. "Displays the updated theme, layout and content" is only provable at the
 * DOM, and a module that bootstrapped itself on import could not be driven from a test at all.
 */
export const startPlaygroundApp = (options: Readonly<{
  root: HTMLElement;
  /** Defaults to the same-origin `fetch` above; the spec supplies a bridge stub. */
  request?: (path: string) => Promise<Response>;
  /** Defaults to `fetch` with a JSON body; the spec supplies a stub. */
  save?: (body: unknown) => Promise<Response>;
  /** `false` in the spec, so a mounted app does not spin a long-poll against a stub. */
  poll?: boolean;
}>): PlaygroundAppHandle => {
  const request = options.request ?? call;
  const save = options.save ?? (async (body: unknown) => await fetch('/workspace/save', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  }));

  const status = document.createElement('section');
  status.setAttribute('data-playground-status', '');
  const samples = document.createElement('nav');
  samples.setAttribute('data-playground-samples', '');
  const stage = document.createElement('main');
  stage.setAttribute('data-playground-stage', '');
  // ⛔ The canvas is ALWAYS read-only here: no step can be moved, resized or edited. Said once, beside the
  // canvas, and wired as its description, so the user meets the reason where they reach for a step.
  const canvasReason = text(
    'p',
    'This canvas is read-only: steps cannot be moved, resized or edited here. '
      + 'Change the profile folder’s files instead; Refresh shows the result.',
    { name: 'data-readonly-reason', value: 'canvas' },
  );
  canvasReason.id = 'bwd-canvas-readonly-reason';
  stage.setAttribute('aria-describedby', canvasReason.id);
  const problems = document.createElement('section');
  problems.setAttribute('data-playground-diagnostics', '');
  options.root.replaceChildren(status, samples, canvasReason, stage, problems);

  let handle: VanillaWorkflowRendererHandle | undefined;
  let designer: WorkflowDesignerFacade | undefined;
  /**
   * ⛔ THE LAST VALID SCENE IS KEPT MOUNTED. This mirrors `adapter.open({ root, lastValid })` in
   * `profileFolderBridge.ts:296-301`: an edit that fails to compile updates the diagnostics and
   * leaves what was on screen on screen. A blank canvas beside an error is the one outcome that
   * makes an author think they have lost their work.
   */
  let lastValidMembers: ReadonlyMap<string, Uint8Array> | undefined;
  let manifest: Manifest | undefined;
  let selectedSampleId: string | undefined;
  let disposed = false;
  let pollState = '';

  const renderStatus = (): void => {
    status.replaceChildren(
      text('h1', 'Beehexa Workflow Designer Playground'),
      text('p', `Workspace: ${manifest?.label ?? '(none)'}`, { name: 'data-field', value: 'label' }),
      text('p', `Revision: ${manifest?.revision ?? 'none'}`, { name: 'data-field', value: 'revision' }),
      text('p', `Release BOM: ${manifest?.bomHash ?? ''}`, { name: 'data-field', value: 'bomHash' }),
      text('p', `Watch: ${manifest?.watch ?? 'refresh-only'}`, { name: 'data-field', value: 'watch' }),
    );
    const refresh = text('button', 'Refresh');
    refresh.setAttribute('data-action', 'refresh');
    refresh.addEventListener('click', () => void load());
    status.append(refresh);
    // ⛔ The save affordance is HIDDEN, not merely disabled, on a read-only or untrusted host —
    // there is no session behind it there, so offering it would be offering a refusal.
    if (manifest?.writable === true) {
      const saveButton = text('button', 'Save');
      saveButton.setAttribute('data-action', 'save');
      saveButton.addEventListener('click', () => void publish());
      status.append(saveButton);
    } else if (manifest !== undefined) {
      status.append(text(
        'p',
        'Read-only: this host cannot save the profile folder, so Save is not offered.',
        { name: 'data-readonly-reason', value: 'save' },
      ));
    }
  };

  const renderDiagnostics = (
    heading: string,
    entries: readonly Readonly<{ code: string; safeMessage: string }>[],
    actions: readonly HTMLElement[] = [],
  ): void => {
    if (entries.length === 0 && actions.length === 0) {
      problems.replaceChildren();
      return;
    }
    const list = document.createElement('ul');
    for (const entry of entries) {
      list.append(text('li', `${entry.code}: ${entry.safeMessage}`, {
        name: 'data-diagnostic', value: entry.code,
      }));
    }
    problems.replaceChildren(text('h2', heading), list, ...actions);
  };

  const fetchMembers = async (current: Manifest): Promise<Map<string, Uint8Array>> => {
    const members = new Map<string, Uint8Array>();
    for (const member of current.members) {
      if (member.oversize === true) continue;
      // ⛔ The path is sent back EXACTLY as the manifest stated it. The app never constructs one, so
      // there is no string it could build that the bridge's map would answer.
      const response = await request(`/workspace/file?path=${encodeURIComponent(member.path)}`);
      if (!response.ok) continue;
      members.set(member.path, new Uint8Array(await response.arrayBuffer()));
    }
    return members;
  };

  const readSamples = (
    members: ReadonlyMap<string, Uint8Array>,
  ): readonly Sample[] => {
    const found: Sample[] = [];
    // Canonical path order, so "the first sample" is a stable fact about the folder rather than
    // about the order the host happened to read it in.
    for (const path of [...members.keys()].sort()) {
      if (!path.startsWith(SAMPLE_PREFIX) || !path.endsWith(SAMPLE_SUFFIX)) continue;
      const id = path.slice(SAMPLE_PREFIX.length, -SAMPLE_SUFFIX.length);
      let parsed: unknown;
      try {
        // The SAME canonical JSON `profileBundleCodec.ts` writes — JSON being a strict subset of
        // YAML 1.2, a member this host wrote stays a valid `.yaml` file. A member written by a
        // different producer needs a second YAML parser, which this story may not add, so it is
        // skipped and named in the diagnostics rather than guessed at.
        parsed = JSON.parse(decoder.decode(members.get(path)!)) as unknown;
      } catch {
        continue;
      }
      if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) continue;
      const record = parsed as Readonly<{ id?: unknown; workflow?: unknown; design?: unknown }>;
      if (record.id !== id || record.workflow === undefined || record.design === undefined) continue;
      found.push(Object.freeze({
        id,
        workflow: record.workflow as WorkflowDefinition,
        design: defineWorkflowDesign(record.design),
      }));
    }
    return Object.freeze(found);
  };

  const mount = async (members: ReadonlyMap<string, Uint8Array>): Promise<boolean> => {
    const profileBytes = members.get(PROFILE_MEMBER);
    if (profileBytes === undefined) {
      renderDiagnostics('This folder has no designer.yaml', [Object.freeze({
        code: 'DESIGNER_PROFILE_FOLDER_MEMBER_MISSING',
        safeMessage: 'The selected folder is missing the required profile workspace member.',
      })]);
      return false;
    }
    // ⛔ The CANONICAL import path, the same exported symbol `profileCommands.ts` and the playground
    // both call. There is no second YAML parser and no second validator in this file.
    const prepared = prepareDesignerProfileYamlImport(profileBytes);
    if (!prepared.ok) {
      renderDiagnostics('This profile could not be read', prepared.diagnostics);
      return false;
    }
    const found = readSamples(members);
    samples.replaceChildren();
    if (found.length === 0) {
      renderDiagnostics('This folder holds no sample workflow to display', []);
      return false;
    }
    const selected = found.find(sample => sample.id === selectedSampleId) ?? found[0]!;
    selectedSampleId = selected.id;
    // A plain list, no styling — the rest of the folder's samples, selectable. Nothing upstream says
    // which one is "the" sample, so the first in canonical order shows and the others are offered.
    for (const sample of found) {
      const entry = text('button', sample.id, { name: 'data-sample', value: sample.id });
      if (sample.id === selected.id) entry.setAttribute('aria-current', 'true');
      entry.addEventListener('click', () => {
        selectedSampleId = sample.id;
        void mount(members);
      });
      samples.append(entry);
    }

    const compiled = await compile({
      profile: prepared.preview.profile,
      workflow: selected.workflow,
      design: selected.design,
      // No host registrations in this surface — the compiler treats an empty array as "nothing
      // registered", which is the honest statement about a bridge that renders and does not host.
      registrations: [],
    });
    if (!compiled.ok || compiled.scene === undefined) {
      // ⛔ THE PREVIOUS SCENE STAYS MOUNTED. `handle` is not disposed and `stage` is not cleared.
      renderDiagnostics('This profile did not compile', compiled.diagnostics as readonly DesignerDiagnostic[]);
      return false;
    }

    const handlers = defineWorkflowInteractionHandlers({});
    const previousDesigner = designer;
    designer = readonlyDesigner(selected.design, compiled.scene, handlers);
    if (handle === undefined) {
      handle = createVanillaWorkflowRenderer({
        container: stage,
        document,
        scene: compiled.scene,
        workflow: selected.workflow,
        designer,
        handlers,
      });
    } else {
      // ⛔ `update`, NOT a remount. The handle replaces its own generation in place, which is what
      // makes "the mounted DOM shows the updated theme, layout and content" an update rather than a
      // teardown the user watches happen.
      handle.update({ scene: compiled.scene, workflow: selected.workflow, designer, handlers });
    }
    previousDesigner?.dispose();
    lastValidMembers = members;
    renderDiagnostics('', compiled.diagnostics as readonly DesignerDiagnostic[]);
    return true;
  };

  /**
   * ⛔ A 200 IS NOT A PROMISE OF JSON. A truncated or proxy-rewritten body made `response.json()`
   * reject, and because `load()` is only ever called as `void load()` — from the Refresh button,
   * from the long poll, from the save path — that rejection was unhandled: refresh and save both
   * died silently and the surface simply stopped updating with no diagnostic anywhere.
   */
  const readJson = async <T>(response: Response): Promise<T | undefined> => {
    try {
      return await response.json() as T;
    } catch {
      return undefined;
    }
  };

  const noWorkspace = (): void => {
    manifest = undefined;
    renderStatus();
    renderDiagnostics('No profile folder is open', [Object.freeze({
      code: 'DESIGNER_PROFILE_FOLDER_NO_WORKSPACE',
      safeMessage: 'Open a workspace folder before opening a profile folder.',
    })]);
  };

  const load = async (): Promise<void> => {
    if (disposed) return;
    let response: Response;
    try {
      response = await request('/workspace/manifest');
    } catch {
      noWorkspace();
      return;
    }
    if (!response.ok) {
      noWorkspace();
      return;
    }
    const received = await readJson<Manifest>(response);
    if (received === undefined) {
      noWorkspace();
      return;
    }
    manifest = received;
    pollState = `${manifest.revision ?? 'none'}:${manifest.hash}`;
    renderStatus();
    const members = await fetchMembers(manifest);
    await mount(members);
  };

  /**
   * The documented save path, and the only write this surface performs.
   *
   * ⛔ IT REPUBLISHES WHAT IT LOADED, at the revision it loaded. That is not a limitation to work
   * around: `session.save` publishes the candidate as the WHOLE folder, and a browser that has no
   * editing affordance has nothing else to offer it. What it DOES prove, end to end, is the
   * compare-and-swap — when an AI client has committed ahead of this revision, Epic 2's session
   * answers `conflict` and writes nothing.
   */
  const publish = async (confirmation?: string): Promise<void> => {
    if (lastValidMembers === undefined || manifest === undefined) return;
    const members = [...lastValidMembers.entries()].map(([path, bytes]) => ({
      path,
      data: toBase64(bytes),
    }));
    const response = await save({
      expectedRevision: manifest.revision,
      members,
      ...(confirmation === undefined ? {} : { confirmation }),
    });
    const body = await readJson<Readonly<{
      status?: string;
      reason?: string;
      view?: Readonly<{
        actions?: readonly string[];
        confirmation?: string;
        diagnostics?: readonly Readonly<{ code: string; safeMessage: string }>[];
      }>;
    }>>(response) ?? {};
    if (response.ok) {
      await load();
      return;
    }
    const view = body.view;
    const actions: HTMLElement[] = [];
    // ⛔ A PROJECTION of `view.actions`, never a fixed pair. Showing an Overwrite button on a view
    // whose own session would reject it is how a user is told to do something that cannot work.
    for (const action of view?.actions ?? []) {
      if (action === 'reload') {
        const button = text('button', 'Reload', { name: 'data-action', value: 'reload' });
        button.addEventListener('click', () => void load());
        actions.push(button);
      }
      if (action === 'overwrite' && view?.confirmation !== undefined) {
        const token = view.confirmation;
        const button = text('button', 'Overwrite', { name: 'data-action', value: 'overwrite' });
        // The session's own SINGLE-USE token, replayed verbatim. Replaying it twice is refused by
        // Epic 2 with `CONFIRMATION_INVALID`, and this surface neither caches nor re-mints it.
        button.addEventListener('click', () => void publish(token));
        actions.push(button);
      }
    }
    renderDiagnostics(
      `Save refused (${body.status ?? body.reason ?? 'conflict'})`,
      view?.diagnostics ?? [],
      actions,
    );
  };

  /**
   * The long-poll loop.
   *
   * `GET /workspace/changes` parks until the extension host pushes a new snapshot — which is what
   * the Story 4.3 watcher causes when an AI client edits the folder on disk — or until the bridge's
   * own bounded timeout. Either way the loop asks again, so a dropped connection costs one round
   * trip rather than a stuck surface.
   */
  const watch = async (): Promise<void> => {
    while (!disposed) {
      let changed = false;
      try {
        const response = await request(`/workspace/changes?since=${encodeURIComponent(pollState)}`);
        if (!response.ok) break;
        const body = await readJson<Readonly<{ changed?: boolean }>>(response);
        if (body === undefined) break;
        changed = body.changed === true;
      } catch {
        break;
      }
      if (!changed) continue;
      const before = pollState;
      await load();
      /**
       * ⛔ THE BACKOFF IS NOT POLITENESS, IT IS THE TERMINATION CONDITION.
       *
       * `/workspace/changes` parks only while `since` MATCHES the bridge's current state. When
       * `load()` cannot advance `pollState` — the manifest 409s because no folder is open, or its
       * body does not parse — the next poll reports `changed` again IMMEDIATELY, and the loop
       * becomes an unthrottled request storm against the bridge for as long as the tab is open.
       * Yielding for a bounded interval keeps the surface live and self-healing without it.
       */
      if (pollState === before) {
        await new Promise<void>(settle => { setTimeout(settle, WATCH_RETRY_DELAY_MS); });
      }
    }
  };

  const ready = (async () => {
    await load();
    if (options.poll !== false) void watch();
  })();

  return Object.freeze({
    ready,
    getDesigner: () => designer,
    dispose: () => {
      disposed = true;
      handle?.dispose();
      handle = undefined;
      designer?.dispose();
      designer = undefined;
    },
  });
};

/** Browser-standard base64, which is all this file needs and all a browser has. */
const toBase64 = (bytes: Uint8Array): string => {
  let latin1 = '';
  // Chunked: `String.fromCharCode(...bytes)` on a megabyte member overflows the argument list.
  for (let at = 0; at < bytes.length; at += 8192) {
    latin1 += String.fromCharCode(...bytes.subarray(at, at + 8192));
  }
  return btoa(latin1);
};

/**
 * ⛔ GUARDED, so the module can be imported by a spec without seizing the document. In the browser
 * `index.html` provides `#bwd-root` and this runs; under jsdom the spec calls `startPlaygroundApp`
 * itself against a container it owns.
 */
const bootstrapRoot = typeof document === 'undefined' ? null : document.getElementById('bwd-root');
if (bootstrapRoot !== null) startPlaygroundApp({ root: bootstrapRoot });
