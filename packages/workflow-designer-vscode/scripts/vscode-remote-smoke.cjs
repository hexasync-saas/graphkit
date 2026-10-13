/**
 * Story 4.6 — the remoteDesktop host smoke, run INSIDE a real REMOTE Node extension host.
 *
 * ⛔ THIS IS A COPY OF `vscode-desktop-smoke.cjs`'s SHAPE, ON PURPOSE. The evidence rows are meant to
 * be diffed against each other, so the probes (`lib/profileCommandSmoke.cjs`,
 * `lib/mcpGuidelinesSmoke.cjs`) and the bridge/folder assertions are the SAME code; only the marker,
 * the environment name and the recorded host facts differ.
 *
 * ⛔ THE EXTENSION UNDER TEST IS THE INSTALLED VSIX, not a `--extensionDevelopmentPath` copy. The
 * launcher installs the packaged artefact into the server's extensions directory and loads a
 * throwaway harness extension as the development path only because a BUILT VS Code server ignores
 * `extensionTestsPath` unless the window is an extension-development window. `remoteExtensionHost`
 * below records where the loaded extension actually came from, so "we tested the installed artefact"
 * is a measured fact rather than a claim.
 */
const vscode = require('vscode');
const { request: httpRequest } = require('node:http');
const { performance } = require('node:perf_hooks');
const { probeProfileCommands } = require('./lib/profileCommandSmoke.cjs');
const { probeGuidelines, probeMcpCommands } = require('./lib/mcpGuidelinesSmoke.cjs');
const { probeIntellisensePack } = require('./lib/intellisensePackSmoke.cjs');
const { probeMcpKnowledgeBase } = require('./lib/mcpKnowledgeBaseSmoke.cjs');
const { probeProfileFolderConflict } = require('./lib/profileFolderConflictSmoke.cjs');
const { probePlaygroundReload } = require('./lib/playgroundReloadSmoke.cjs');

const expectedCommands = [
  'beehexa.workflowDesigner.startPlayground',
  'beehexa.workflowDesigner.stopPlayground',
  'beehexa.workflowDesigner.openPlayground',
  'beehexa.workflowDesigner.validateProfile',
  'beehexa.workflowDesigner.importProfile',
  'beehexa.workflowDesigner.exportProfile',
  'beehexa.workflowDesigner.reloadProfile',
  'beehexa.workflowDesigner.openProfileFolder',
  'beehexa.workflowDesigner.installIntellisensePack',
  'beehexa.workflowDesigner.registerMcp',
  'beehexa.workflowDesigner.runMcpDoctor',
  'beehexa.workflowDesigner.openGuidelines',
  'beehexa.workflowDesigner.showStatus',
];

async function run() {
  /**
   * ⛔ THE HOST BOOTSTRAP BASELINE IS NOT MEASURED HERE, AND THAT IS THE POINT.
   *
   * AD-38 §2's cold cap is enforced on `cold - hostBaseline`, but the baseline comes from a SEPARATE
   * host launch with this extension absent — `scripts/vscode-baseline-smoke.cjs` is that run, and it
   * records the measurement showing why an in-run probe cannot work: `await probe.activate()` yields
   * the event loop, the host finishes loading THIS extension's module during the await, and a 2.35 MB
   * regression comes out as a FASTER cold activation. Cold is therefore measured here exactly as it
   * always was, against nothing of ours having been given a head start.
   */
  const extension = vscode.extensions.getExtension('beehexa-corp.workflow-designer-vscode');
  if (!extension) throw new Error('The packaged dedicated extension is not installed in the remote extensions directory.');

  /**
   * AD-38 §2's activation budget, measured where it MEANS something (Story 4.6).
   *
   * ⛔ THIS IS THE ONLY HONEST PLACE. `scripts/verify-packaged-node.mjs` times `require()` of a
   * bundle against a stub `vscode` module in a temp directory; that number is a module-load figure
   * and it is now reported as `moduleLoadP95` and enforces nothing. Cold and warm activation are
   * properties of a REAL extension host, so they are measured here and enforced by
   * `scripts/verify-vscode-desktop.mjs`, which owns this script's exit code.
   *
   * ⚠️ ONE COLD SAMPLE, AND IT SAYS SO. An extension host activates a given extension exactly once;
   * a second cold sample needs a second host PROCESS. Fabricating nineteen more by re-calling
   * `activate()` would measure the warm path and label it cold.
   *
   * ⛔ SO THIS SMOKE STILL REPORTS EXACTLY ONE COLD SAMPLE, AND IT IS NO LONGER CALLED A `p95`.
   * It used to be: `{ sampleCount: 1, p95: <that one sample> }`, which is a sample wearing a
   * statistic's name, and the release gate was decided by it. The distribution is assembled one
   * level up — `scripts/lib/retainHostSmoke.mjs` runs this whole launcher N times, each run a fresh
   * host process paired with its own isolated control run, and `scripts/lib/coldActivationSamples.mjs`
   * aggregates the samples into the p95 that enforces. `coldMeasured` is false when
   * `onStartupFinished` beat the smoke to it, and an unmeasured sample is a failure, not a pass.
   */
  const coldMeasured = extension.isActive !== true;
  const coldStarted = performance.now();
  const api = await extension.activate();
  const coldMilliseconds = Number((performance.now() - coldStarted).toFixed(3));
  const warmSamples = [];
  for (let index = 0; index < 20; index += 1) {
    const warmStarted = performance.now();
    await extension.activate();
    warmSamples.push(performance.now() - warmStarted);
  }
  const percentile95 = (samples) => {
    const ordered = [...samples].sort((left, right) => left - right);
    return Number(ordered[Math.ceil(ordered.length * 0.95) - 1].toFixed(3));
  };
  const activationMilliseconds = {
    cold: { measured: coldMeasured, sampleCount: 1, milliseconds: coldMilliseconds, capMilliseconds: 300 },
    warm: { measured: true, sampleCount: warmSamples.length, p95: percentile95(warmSamples), capMilliseconds: 150 },
  };
  if (api.versionStatus.status !== 'compatible') throw new Error('The embedded release cohort is incompatible.');
  const registered = await vscode.commands.getCommands(true);
  const missing = expectedCommands.filter(command => !registered.includes(command));
  if (missing.length !== 0) throw new Error(`Missing registered commands: ${missing.join(', ')}`);
  // Story 4.2: a real remote host starts, re-opens and stops the bridge. ⛔ Asserted through the
  // COMMANDS, not the exported API, because the commands are what a user reaches and what the
  // frozen `when` clauses gate.
  const started = await vscode.commands.executeCommand('beehexa.workflowDesigner.startPlayground');
  if (started?.ok !== true || started.kind !== 'ready' || !(started.port > 0)) {
    throw new Error(`Playground bridge did not start in the remote host: ${JSON.stringify(started)}`);
  }
  const reopened = await vscode.commands.executeCommand('beehexa.workflowDesigner.openPlayground');
  if (reopened?.ok !== true || reopened.kind !== 'opened') {
    throw new Error('Open Playground did not forward a fresh bootstrap token.');
  }
  /**
   * ⛔ `/app.js` MUST 404, and that is a declared state rather than a defect.
   *
   * ⚠️ RESTATED BY STORY 4.2 v2. `assets/playground` used to be EMPTY — the browser application was
   * assigned to Epic 7 by Story 4.2's review — so the bridge served no script asset and the smoke
   * asserted a 404. The application now ships inside the VSIX, so the assertions below are that it
   * is SERVED to a session, REFUSED without one, and that an asset nobody packaged is still a 404
   * with an empty JSON body (the bootstrap fallback belongs to the DOCUMENT route alone). The
   * workspace routes are asserted beside it with NO folder open, which is the only state this smoke
   * can create: a bounded `409 workspace-unavailable` behind the unchanged gate.
   */
  // ⚠️ The fragment is read by SPLITTING ON `#`, never by searching for the literal `#t=`. A real
  // remote host round-trips the URI through `vscode.Uri`, which percent-encodes the `=` — the
  // forwarded value arrives as `#t%3D<token>` — so a `indexOf('#t=')` probe silently returns -1 and
  // hands the bridge a token made of the tail of its own URL.
  let fragment = reopened.openedUri.slice(reopened.openedUri.indexOf('#') + 1);
  if (!fragment.startsWith('t=')) fragment = decodeURIComponent(fragment);
  const bootstrapToken = decodeURIComponent(fragment.replace(/^t=/, ''));
  // ⛔ A FACTORY, because Story 4.7 starts the bridge a SECOND time over an open profile folder and
  // a helper closed over the first port would have silently talked to a dead one.
  const callOn = (port) => (options) => new Promise((resolvePromise, rejectPromise) => {
    const outgoing = httpRequest({
      host: '127.0.0.1',
      port,
      method: options.method || 'GET',
      path: options.path || '/',
      headers: Object.assign({ host: `127.0.0.1:${port}` }, options.headers || {}),
    }, response => {
      let body = '';
      response.setEncoding('utf8');
      response.on('data', chunk => { body += chunk; });
      response.on('end', () => resolvePromise({
        status: response.statusCode,
        body,
        setCookie: (response.headers['set-cookie'] || [])[0],
      }));
    });
    outgoing.on('error', rejectPromise);
    if (options.body !== undefined) outgoing.write(options.body);
    outgoing.end();
  });
  const call = callOn(started.port);
  const bootstrapped = await call({
    method: 'POST',
    path: '/session/bootstrap',
    headers: { 'content-type': 'application/json', origin: `http://127.0.0.1:${started.port}` },
    body: JSON.stringify({ token: bootstrapToken }),
  });
  if (bootstrapped.status !== 200) {
    throw new Error(`The remote bridge refused the bootstrap exchange: ${JSON.stringify(bootstrapped)}`);
  }
  const session = (bootstrapped.setCookie || '').split(';')[0];
  /**
   * ⛔ RESTATED FOR STORY 4.2 v2, and the restatement is the finding.
   *
   * `/app.js` used to be a declared 404: Story 4.2 shipped the bridge and `assets/playground/` was
   * EMPTY. The playground web application now lives there, so the honest assertions in a real host
   * are that it is SERVED, that it is served only to a session, and that an asset nobody packaged
   * is still a 404 with an empty body rather than the bootstrap document under a `<script>` request.
   */
  const appScript = await call({ path: '/app.js', headers: { cookie: session } });
  if (appScript.status !== 200 || !appScript.body.includes('bwd-root')) {
    throw new Error(`/app.js answered ${appScript.status}; the packaged playground app was not served.`);
  }
  const unsessionedApp = await call({ path: '/app.js' });
  if (unsessionedApp.status !== 403 || unsessionedApp.body !== '{}') {
    throw new Error(`/app.js without a session answered ${unsessionedApp.status} ${unsessionedApp.body}`);
  }
  const absentAsset = await call({ path: '/not-a-packaged-asset.js', headers: { cookie: session } });
  if (absentAsset.status !== 404 || absentAsset.body !== '{}') {
    throw new Error(`An absent asset answered ${absentAsset.status} ${absentAsset.body}, not 404 {}.`);
  }
  /**
   * Story 4.2 v2 — the workspace channel, in a REAL host, before a profile folder is open.
   *
   * ⛔ A BOUNDED `409`, and the gate still decides first: the unsessioned request below must be
   * `403` with body `{}` and must never reach a snapshot read.
   */
  const workspaceUnsessioned = await call({ path: '/workspace/manifest' });
  if (workspaceUnsessioned.status !== 403 || workspaceUnsessioned.body !== '{}') {
    throw new Error(
      `Unsessioned /workspace/manifest answered ${workspaceUnsessioned.status} ${workspaceUnsessioned.body}`,
    );
  }
  const workspaceManifest = await call({ path: '/workspace/manifest', headers: { cookie: session } });
  if (workspaceManifest.status !== 409
    || JSON.parse(workspaceManifest.body).reason !== 'workspace-unavailable') {
    throw new Error(
      `/workspace/manifest with no folder open answered ${workspaceManifest.status} ${workspaceManifest.body}`,
    );
  }

  const stopped = await vscode.commands.executeCommand('beehexa.workflowDesigner.stopPlayground');
  if (stopped?.ok !== true || stopped.kind !== 'stopped') {
    throw new Error('Stop Playground did not terminate the bridge.');
  }
  /**
   * Story 4.3 — the profile folder, opened and saved in a REAL remote host.
   *
   * ⛔ Asserted through the COMMAND, for the same reason the bridge above is: the command is what a
   * user reaches and what the frozen `when` clause gates, and an unbound port answers
   * `capability-port-unregistered` here while every unit test passes.
   */
  const folder = await vscode.commands.executeCommand('beehexa.workflowDesigner.openProfileFolder');
  if (folder?.kind === 'unavailable' || typeof folder?.writable !== 'boolean') {
    throw new Error(`Open Profile Folder is not bound in the remote host: ${JSON.stringify(folder)}`);
  }

  /**
   * ⛔ WEBCRYPTO IS AN EPIC 2 HOST REQUIREMENT, and `engines.vscode` now states it.
   *
   * `defaultProfileFolderDigest()` (Story 2.7) returns `undefined` when `globalThis.crypto.subtle` is
   * absent, and every canonical member is content-hashed, so such a host degrades to
   * `DESIGNER_PROFILE_FOLDER_HASH_FAILED`. The old 1.74.3 floor was exactly that host (Electron 19 /
   * Node 16, no global `crypto`). MEASURED across hosts: 1.74.3 none, 1.86.2 (Electron 27 / Node
   * 18.17) none, 1.89.1 (Electron 28 / Node 18.18) none, 1.90.0 (Electron 29 / Node 20.9) PRESENT.
   * The engines floor was raised to `^1.90.0` — the first release that meets the requirement — so
   * every supported host takes the writable branch below. The degraded branch is KEPT, not deleted:
   * it is what makes an out-of-contract host record the honest failure instead of a silent pass.
   */
  const hasWebCrypto = typeof globalThis.crypto?.subtle?.digest === 'function';
  let profileFolder;
  if (!hasWebCrypto) {
    const codes = (folder.diagnostics ?? []).map(entry => entry.code);
    if (folder.ok !== false || !codes.includes('DESIGNER_PROFILE_FOLDER_HASH_FAILED')) {
      throw new Error(`Expected an honest hash failure without WebCrypto: ${JSON.stringify(folder)}`);
    }
    profileFolder = {
      bound: true,
      ok: folder.ok,
      writable: folder.writable,
      adapter: folder.view?.adapter ?? null,
      members: null,
      revision: null,
      diagnostics: codes,
      degraded: 'webcrypto-unavailable',
    };
  } else {
    if (folder.ok !== true || folder.writable !== true || folder.view?.adapter !== 'workspace-fs') {
      throw new Error(`Profile folder did not open writable in the remote host: ${JSON.stringify(folder.diagnostics ?? folder)}`);
    }
    const members = Object.keys(folder.active.snapshot.files);
    if (!members.includes('designer.yaml') || members.length !== 4) {
      throw new Error(`Unexpected canonical members: ${JSON.stringify(members)}`);
    }
    const saved = await folder.session.save(folder.active.files);
    if (saved.status !== 'saved' || saved.active.snapshot.revision !== 1) {
      throw new Error(`Atomic save did not publish one revision: ${JSON.stringify(saved.status)}`);
    }
    const reloaded = await folder.session.resolve({ action: 'reload' });
    if (reloaded.status !== 'saved') {
      throw new Error(`Reload did not settle: ${JSON.stringify(reloaded.status)}`);
    }
    // ⛔ THE SHARED EVIDENCE SHAPE — identical keys in every host smoke, `null` for whatever a given
    // host cannot prove, so the three evidence files can be diffed against each other.
    profileFolder = {
      bound: true,
      ok: folder.ok,
      writable: folder.writable,
      adapter: folder.view.adapter,
      members: members.length,
      revision: saved.active.snapshot.revision,
      diagnostics: (folder.diagnostics ?? []).map(entry => entry.code),
      degraded: null,
    };
  }

  /**
   * Story 4.7 / AC-3 — `conflictHandling`, WITH THE BRIDGE STOPPED. The order is load-bearing; the
   * reason is in `lib/profileFolderConflictSmoke.cjs`.
   */
  const conflict = await probeProfileFolderConflict(vscode, { folder });

  /**
   * Story 4.7 / AC-3 — `playgroundReload`, which needs a bridge AND an open folder at the same time.
   * A SECOND start/stop cycle rather than a re-order, so Story 4.2 v2's no-folder assertions above
   * keep the state they are only reachable in — and so a bridge that cannot RESTART fails here.
   */
  const workspaceLinkAvailable = folder.ok === true && folder.session !== undefined;
  let playgroundReload = {
    proven: false, limit: 'capability-unavailable', degraded: 'folder-opened-without-a-save-session',
  };
  let restartedStop;
  if (workspaceLinkAvailable) {
    const restarted = await vscode.commands.executeCommand('beehexa.workflowDesigner.startPlayground');
    if (restarted?.ok !== true || restarted.kind !== 'ready' || !(restarted.port > 0)) {
      throw new Error(`The playground bridge did not restart over an open folder: ${JSON.stringify(restarted)}`);
    }
    const reforwarded = await vscode.commands.executeCommand('beehexa.workflowDesigner.openPlayground');
    if (reforwarded?.ok !== true || reforwarded.kind !== 'opened') {
      throw new Error('Open Playground did not forward a bootstrap token after the restart.');
    }
    const callRestarted = callOn(restarted.port);
    let restartedFragment = reforwarded.openedUri.slice(reforwarded.openedUri.indexOf('#') + 1);
    if (!restartedFragment.startsWith('t=')) restartedFragment = decodeURIComponent(restartedFragment);
    const restartedBootstrap = await callRestarted({
      method: 'POST',
      path: '/session/bootstrap',
      headers: { 'content-type': 'application/json', origin: `http://127.0.0.1:${restarted.port}` },
      body: JSON.stringify({ token: decodeURIComponent(restartedFragment.replace(/^t=/, '')) }),
    });
    if (restartedBootstrap.status !== 200) {
      throw new Error(`The restarted bridge refused the bootstrap exchange: ${restartedBootstrap.status}`);
    }
    playgroundReload = await probePlaygroundReload(vscode, {
      call: callRestarted,
      session: (restartedBootstrap.setCookie || '').split(';')[0],
      folderRoot: folder.root,
    });
    restartedStop = await vscode.commands.executeCommand('beehexa.workflowDesigner.stopPlayground');
    if (restartedStop?.ok !== true || restartedStop.kind !== 'stopped') {
      throw new Error('The restarted playground bridge did not terminate.');
    }
  }

  /**
   * Story 4.4 — the four profile commands ANSWER in a real remote host.
   *
   * ⛔ The fixture folder's `designer.yaml` is Story 4.3's minimal member, NOT a complete canonical
   * profile, so `validateProfile` and `exportProfile` answer the CANONICAL `DESIGNER_PROFILE_*`
   * refusal — which is the validation path running for real through `vscode.workspace.fs`, and is
   * recorded as `harness-fixture-profile` rather than mistaken for a defect. The allowlist is closed,
   * so a command that started answering something else fails this smoke.
   */
  const profileCommands = await probeProfileCommands(vscode, {
    degraded: 'harness-fixture-profile',
    // ⛔ THE FOLDER'S ROOT, so `importProfile` is given an explicit source and the file dialog the
    // palette path now opens is never reached. A smoke that blocked on a modal would hang, not fail.
    folderRoot: folder.root,
    allowedDiagnostics: [
      'DESIGNER_PROFILE_COMMAND_NO_TARGET',
      // ⛔ REACHABLE ONLY SINCE THE IMPORT CARRIES AN EXPLICIT SOURCE (2026-10-03). Bare, it refused
      // with `NO_TARGET` before it ever looked at the folder; with a source it gets as far as the
      // save session, so a host whose fixture folder opened read-only answers `NO_SESSION` and a
      // source that is a profile rather than a bundle answers the canonical bundle refusal. Both are
      // this harness's own facts, and the set stays CLOSED.
      'DESIGNER_PROFILE_COMMAND_NO_SESSION',
      'DESIGNER_BUNDLE_MALFORMED',
      'DESIGNER_PROFILE_MISSING_FIELD',
    ],
  });

  /**
   * Story 4.5 — the last three ports ANSWER in a real remote host.
   *
   * ⛔ `DESIGNER_MCP_CLIENT_UNSUPPORTED` / `_VERSION_UNTESTED` / `_CONFIG_INVALID` are the EXPECTED
   * answers today and are recorded as such: every profile in the canonical matrix carries
   * `evidence: []` until release-freeze (Story 3.5's recorded residual, Story 4.6's work), so the
   * generator admits nothing and the doctor reports an untrusted registration honestly. The
   * allowlist is closed, so a command that started answering something else fails this smoke — and
   * `install` is never requested here, because nothing the matrix rejects may be installed.
   */
  const mcpCommands = await probeMcpCommands(vscode, {
    // ⛔ NARROWED BY STORY 4.6. The old reason bundled two unrelated facts — "the client matrix has no
    // evidence" and "the MCP package is not staged" — and the second is now a REGRESSION rather than a
    // limitation: `build.mjs` ships the server inside the VSIX and `probeMcpCommands` requires Doctor's
    // `executable-resolution` to pass from inside the installed extension directory. What remains is
    // only the client-matrix gap.
    degraded: 'harness-matrix-has-no-client-evidence',
    clientId: 'cursor',
    clientVersion: '1.0.0',
    extensionPath: extension.extensionPath,
    allowedDiagnostics: [
      // Story 4.6 made the manual branch generate config text and emit this info
      // diagnostic. Every client on a CI/dev host is manual, so this is expected.
      'DESIGNER_MCP_CLIENT_MANUAL_CONFIGURATION_REQUIRED',
      'DESIGNER_MCP_CLIENT_UNSUPPORTED',
      'DESIGNER_MCP_CLIENT_VERSION_UNTESTED',
      'DESIGNER_MCP_CLIENT_CONFIG_INVALID',
      // ⛔ AND THE FOLDERLESS / TARGETLESS FACTS, so a host the harness could not give a workspace
      // records why instead of throwing.
      'DESIGNER_MCP_COMMAND_NO_WORKSPACE',
      'DESIGNER_MCP_COMMAND_NO_TARGET',
      // ⛔ THE DOCTOR MEASURES FOR REAL NOW, against a fixture config with no registration in it, so
      // these are its honest answers. `DESIGNER_MCP_DOCTOR_EXECUTABLE_NOT_FOUND` is deliberately NOT
      // here: the staged package makes it a regression, and `probeMcpCommands` fails on it directly.
      'DESIGNER_MCP_DOCTOR_VERSION_MISMATCH',
      'DESIGNER_MCP_DOCTOR_PROTOCOL_NEGOTIATION_FAILED',
      'DESIGNER_MCP_DOCTOR_WORKSPACE_INACCESSIBLE',
      'DESIGNER_MCP_DOCTOR_BASELINE_CALL_FAILED',
      'DESIGNER_MCP_DOCTOR_UNCLEAN_SHUTDOWN',
    ],
  });
  const guidelines = await probeGuidelines(vscode, { topicId: 'onboarding' });

  /** Story 4.7 / AC-3 — `intellisense`, read back off the remote workspace filesystem. */
  const intellisense = await probeIntellisensePack(vscode, {
    // ⛔ The packaged pack is verified on EVERY host.
    extensionUri: extension.extensionUri,
    /**
     * ⛔ MEASURED, NOT DECLARED. `verify-vscode-remote.mjs` copies `redhat.vscode-yaml` into the
     * control host's extensions directory AND the measurement host's before the server installs the
     * VSIX, so the remote editor registers `yaml.schemas` and must accept the write.
     */
    allowHostLimit: false,
    requireYamlLanguageService: true,
  });

  /**
   * Story 4.7 / AC-3 — `mcpKnowledgeBase`, spoken to the server STAGED IN THE VSIX. The Guidelines
   * byte count is passed so the probe can prove the renderer and the Knowledge Base serve ONE
   * cohort's canonical document.
   */
  const mcpKnowledgeBase = await probeMcpKnowledgeBase({
    extensionPath: extension.extensionPath,
    protocolVersion: api.versionStatus.actual.protocols.mcp,
    packageVersion: api.versionStatus.actual.components.mcp,
    guidelinesBytes: guidelines.contentBytes,
  });

  /**
   * ⛔ THE PLACEMENT IS MEASURED, not assumed. AC-3's remoteDesktop environment means the extension
   * ran as a `workspace` extension on a REMOTE server while the UI lived elsewhere. `remoteName` is
   * the server authority, `uiKind` 2 is `UIKind.Web`, and `process.version` is the SERVER's Node —
   * none of which are true of the local desktop host. A run that lost the remote authority would
   * record a `localDesktop`-shaped host under a `remoteDesktop` name, and this is what stops it.
   */
  if (!vscode.env.remoteName) {
    throw new Error('This smoke did not run in a remote extension host: env.remoteName is unset.');
  }
  if (typeof process === 'undefined' || process.versions?.node === undefined) {
    throw new Error('This smoke did not run in a Node extension host.');
  }
  const remoteExtensionHost = {
    remoteName: vscode.env.remoteName,
    uiKind: vscode.env.uiKind,
    appHost: vscode.env.appHost,
    nodeVersion: process.version,
    extensionPath: extension.extensionPath,
    extensionKind: extension.extensionKind,
    loadedFromInstall: !extension.extensionPath.includes('extensionDevelopmentPath'),
  };

  await vscode.commands.executeCommand('beehexa.workflowDesigner.showStatus');
  console.log(JSON.stringify({
    marker: 'VSCODE_REMOTE_HOST_SMOKE_OK',
    environment: 'remoteDesktop',
    /**
     * ⛔ AC-3's NINE FACTS, named, per environment, so `scripts/collect-evidence.mjs` can require them
     * rather than infer them from whatever keys a given smoke happened to print. Each is derived from
     * a measurement that could have failed; the four Story 4.7 added come from probes that THROW on
     * the failing path, so a regression is a non-zero exit rather than a `false` in a file.
     */
    facts: {
      startup: started.ok === true && started.kind === 'ready' && started.port > 0,
      forwarding: reopened.ok === true && reopened.kind === 'opened',
      folderAccess: profileFolder.bound === true,
      intellisense: intellisense.installed === true ? true : intellisense.limit,
      mcpKnowledgeBase: mcpKnowledgeBase.bound === true ? true : mcpKnowledgeBase.limit,
      playgroundReload: playgroundReload.proven === true ? true : playgroundReload.limit,
      conflictHandling: conflict.proven === true ? true : conflict.limit,
      // ⛔ MEASURED, not declared. This used to AND a `mcpPackageStaged: true` the probe hardcoded,
      // so the fact was tautological and could never report a regression. `stagedPackageVersion` can
      // only reach the result through `clientRegistration.ts:142-145`'s top-level read of
      // `new URL('../package.json', import.meta.url)` — in a packaged host, the STAGED
      // `dist/mcp/package.json` — and it has to be the version the release cohort says shipped.
      mcp: mcpCommands.bound === true
        && mcpCommands.stagedPackageVersion === api.versionStatus.actual.components.mcp,
      // ⛔ BOTH STOPS. A shutdown that only worked the first time is a leaked child process.
      shutdown: stopped.ok === true && stopped.kind === 'stopped'
        && (!workspaceLinkAvailable || (restartedStop?.ok === true && restartedStop.kind === 'stopped')),
    },
    playgroundAssets: 'packaged',
    playgroundAppScriptStatus: appScript.status,
    playgroundAppScriptUnsessionedStatus: unsessionedApp.status,
    playgroundWorkspace: {
      unsessionedManifestStatus: workspaceUnsessioned.status,
      noFolderManifestStatus: workspaceManifest.status,
      noFolderManifestReason: JSON.parse(workspaceManifest.body).reason,
    },
    activationMilliseconds,
    // ⛔ `hostBaselineMilliseconds` is merged into this record by `lib/retainHostSmoke.mjs` from the
    // CONTROL RUN's marker line, and the launcher enforces the cap on `cold - hostBaseline`. Raw cold
    // stays here untouched so both halves of the subtraction remain auditable.
    vscodeVersion: vscode.version,
    remoteExtensionHost,
    extensionId: extension.id,
    extensionVersion: extension.packageJSON.version,
    registeredCommands: expectedCommands.length,
    releaseStatus: api.versionStatus.status,
    capabilities: api.capabilities,
    playgroundBridge: { port: started.port, pid: started.pid, stopped: stopped.terminatedPids.length },
    profileFolder,
    profileCommands,
    mcpCommands,
    guidelines,
    intellisense,
    mcpKnowledgeBase,
    playgroundReload,
    conflict,
  }));
}

module.exports = { run };
