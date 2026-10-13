const vscode = require('vscode');
const { probeProfileCommands } = require('./lib/profileCommandSmoke.cjs');
const { probeGuidelines, probeMcpCommandsUnavailable } = require('./lib/mcpGuidelinesSmoke.cjs');
const { probeIntellisensePack } = require('./lib/intellisensePackSmoke.cjs');
const { probeProfileFolderConflict } = require('./lib/profileFolderConflictSmoke.cjs');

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
  if (!extension) throw new Error('The packaged dedicated extension was not installed in the web host.');

  /**
   * ⛔ THE BROWSER CLIENT HAD NO ACTIVATION MEASUREMENT AT ALL, so AD-38 §2's budget was enforced on
   * two of its three required environments and simply absent on the third. It is measured here the
   * SAME WAY the other two smokes measure it — one honest cold sample per host process, aggregated
   * into a real distribution by `scripts/lib/retainHostSmoke.mjs` across N launcher runs, and twenty
   * warm ones — and
   * `scripts/verify-vscode-web.mjs` enforces it the same way.
   *
   * ⚠️ ONE COLD SAMPLE, AND IT SAYS SO. An extension host activates a given extension exactly once;
   * `measured` is false when something beat the smoke to it, and the launcher treats an unmeasured
   * cold activation as a failure rather than a pass.
   */
  const coldMeasured = extension.isActive !== true;
  const coldStarted = globalThis.performance.now();
  const api = await extension.activate();
  const coldMilliseconds = Number((globalThis.performance.now() - coldStarted).toFixed(3));
  const warmSamples = [];
  for (let index = 0; index < 20; index += 1) {
    const warmStarted = globalThis.performance.now();
    await extension.activate();
    warmSamples.push(globalThis.performance.now() - warmStarted);
  }
  const percentile95 = (samples) => {
    const ordered = [...samples].sort((left, right) => left - right);
    return Number(ordered[Math.ceil(ordered.length * 0.95) - 1].toFixed(3));
  };
  const activationMilliseconds = {
    cold: { measured: coldMeasured, sampleCount: 1, milliseconds: coldMilliseconds, capMilliseconds: 300 },
    warm: { measured: true, sampleCount: warmSamples.length, p95: percentile95(warmSamples), capMilliseconds: 150 },
  };
  const registered = await vscode.commands.getCommands(true);
  const missing = expectedCommands.filter(command => !registered.includes(command));
  if (missing.length !== 0) throw new Error(`Missing registered commands: ${missing.join(', ')}`);
  if (api.versionStatus.status !== 'compatible'
    || api.capabilities['beehexa.workflowDesigner.canRunProcesses'] !== false
    || api.capabilities['beehexa.workflowDesigner.canUseWorkspaceFs'] !== true) {
    throw new Error(`Unexpected web-host status: ${JSON.stringify(api)}`);
  }
  const unavailable = await vscode.commands.executeCommand('beehexa.workflowDesigner.startPlayground');
  if (unavailable?.reason !== 'capability-unavailable') {
    throw new Error('Node-only command was not rejected by web-host capability gating.');
  }
  /**
   * Story 4.3 — AC-2's other half, in a real browser client.
   *
   * ⛔ Two claims, not one. First, that the command ANSWERS AS A FOLDER RESULT rather than with
   * Story 4.1's `unavailable`: before this story the browser entry passed no ports at all, so
   * `openProfileFolder` replied `capability-port-unregistered` in the one host the bridge was
   * designed to serve. Second — and this is what a shape check alone could not do — that any
   * failure is one of the KNOWN harness limitations. `@vscode/test-web` mounts the workspace
   * through a provider that answers `ENOPRO` for paths it does not serve, so an open here may
   * legitimately fail; a reader regression would fail too, and asserting only `typeof writable`
   * made the two indistinguishable. The allowed set is closed, so a new code fails this smoke.
   */
  const folder = await vscode.commands.executeCommand('beehexa.workflowDesigner.openProfileFolder');
  if (folder?.kind === 'unavailable' || typeof folder?.writable !== 'boolean') {
    throw new Error(`Open Profile Folder is not bound in the web host: ${JSON.stringify(folder)}`);
  }
  const folderCodes = (folder.diagnostics ?? []).map(entry => entry.code).sort();
  const HARNESS_LIMITATIONS = [
    'DESIGNER_PROFILE_FOLDER_READ_FAILED',
    'DESIGNER_PROFILE_FOLDER_MEMBER_MISSING',
    'DESIGNER_PROFILE_FOLDER_HOST_READ_ONLY',
  ];
  const unexpected = folderCodes.filter(code => !HARNESS_LIMITATIONS.includes(code));
  if (unexpected.length !== 0) {
    throw new Error(`Unexpected profile-folder diagnostics in the web host: ${JSON.stringify(folderCodes)}`);
  }
  if (folder.ok !== true && folderCodes.length === 0) {
    throw new Error('The profile folder failed to open without saying why.');
  }


  /**
   * Story 4.4 — the four profile commands ANSWER in a real browser client.
   *
   * ⛔ `NO_TARGET` for all four is the EXPECTED answer here and is recorded as such: this harness's
   * served folder is the Story 4.3 fixture rather than a complete canonical profile, so the
   * canonical refusals below are the validation path running for real. The closed allowlist is what
   * keeps that distinguishable from a regression.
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
      // ⛔ The served folder is now the same four-member fixture the desktop smoke opens, NOT a
      // complete canonical profile, so validate/export answer the canonical `DESIGNER_PROFILE_*`
      // refusal — the validation path running for real through `vscode.workspace.fs`. The allowlist
      // stays closed, so a command that started answering something else fails this smoke.
      'DESIGNER_PROFILE_MISSING_FIELD',
    ],
  });

  /**
   * Story 4.5 — in a browser client `openGuidelines` works FULLY while the two MCP commands are
   * honestly unavailable.
   *
   * ⛔ Two separate claims, and the second is the one that would rot silently. `openGuidelines` has
   * no `when` clause at all, so it is visible here and must answer the full canonical result — which
   * is only true because `guidelinesView.ts` reads the builtin-free canonical docs package rather
   * than the Node-only MCP one. `registerMcp` / `runMcpDoctor` must answer `capability-unavailable`
   * and NEVER `capability-port-unregistered`: the capability gate fires before port presence, which
   * is what makes leaving the two ports unbound in the browser entry the honest choice rather than
   * an omission.
   */
  const mcpCommands = await probeMcpCommandsUnavailable(vscode);
  const guidelines = await probeGuidelines(vscode, { topicId: 'onboarding' });

  /**
   * Story 4.7 / AC-3 — `intellisense`, attempted FOR REAL in the browser client.
   *
   * ⛔ IT IS NOT ASSUMED UNAVAILABLE. `installIntellisensePack` is the one of the four new facts a
   * web host could plausibly prove: the pack is written through `vscode.workspace.fs`, which the
   * browser host does have. What it used to be missing was the extension that CONTRIBUTES
   * `yaml.schemas`, without which the editor refuses the setting as unregistered — and that, not the
   * provider, is why this row read `capability-unavailable`.
   */
  /**
   * ⚠️ NO `extensionUri` HERE, and the omission is measured rather than lazy. The browser host serves
   * the extension's own resources over HTTP through a provider that answers
   * `EntryNotADirectory (FileSystemError): intellisense` to `readDirectory`, so the packaged-schema
   * enumeration the two Node hosts perform is not expressible here. The same claim about the same
   * bytes is made on the ARTEFACT instead, by `scripts/verify-packaged-node.mjs`, which asserts
   * `assets/intellisense/*.schema.json` inside the extracted VSIX.
   */
  /**
   * ⛔ AND IT IS NOW PROVED RATHER THAN ATTEMPTED. `verify-vscode-web.mjs` serves
   * `redhat.vscode-yaml` to BOTH browser hosts as an additional built-in — it is loadable here
   * because its manifest carries a `browser` entry — so `yaml.schemas` is registered in this host
   * too and the write must be accepted. `allowHostLimit` is gone with it.
   */
  const intellisense = await probeIntellisensePack(vscode, {
    allowHostLimit: false,
    requireYamlLanguageService: true,
  });

  /**
   * Story 4.7 / AC-3 — `conflictHandling`, MEASURED in the browser client too.
   *
   * ⛔ IT WAS GOING TO BE DECLARED, and the guard that would have declared it threw instead: the
   * `@vscode/test-web` provider DOES grant a writable save session, so Epic 2's compare-and-swap is
   * reachable here and declaring `capability-unavailable` would have claimed a limit this host does
   * not have. No bridge runs in a web host, so nothing samples the session and the probe is
   * deterministic for the same reason it is on the Node hosts.
   */
  const conflict = await probeProfileFolderConflict(vscode, { folder });

  await vscode.commands.executeCommand('beehexa.workflowDesigner.showStatus');
  console.log(JSON.stringify({
    marker: 'VSCODE_WEB_HOST_SMOKE_OK',
    environment: 'browserClient',
    /**
     * ⛔ AC-3's NINE FACTS, named, and six of them are CODES rather than `true`.
     *
     * A browser client cannot spawn a process, so the playground bridge and the two MCP commands are
     * honestly `capability-unavailable` here — that IS the fact this environment has to carry, and
     * recording it as a code rather than as `false` keeps "the gate fired correctly" apart from
     * "something failed". `scripts/collect-evidence.mjs` requires the five keys to be PRESENT; it does
     * not require them all to be `true`, because that would be a claim this host cannot make.
     */
    facts: {
      startup: unavailable.reason,
      forwarding: unavailable.reason,
      // ⛔ NOT `folder.ok || folderCodes.length > 0` — that was true even when the folder FAILED to
      // open, so the fact reported "the command answered" rather than "the folder opened". A genuine
      // open is `true`; the harness limitation this host has is the declared capability code, and the
      // codes themselves are recorded beside it in `profileFolder.diagnostics` for a reader.
      folderAccess: folder.ok === true ? true : 'capability-unavailable',
      // ⛔ ATTEMPTED, then declared — never declared without attempting. `intellisense.limit` is the
      // code the command's own diagnostics carried, so if the pack ever installs here the fact
      // becomes `true` with no edit to this file.
      intellisense: intellisense.installed === true ? true : intellisense.limit,
      /**
       * ⛔ THE THREE PROCESS-GATED FACTS, taken from the host's OWN refusal rather than from a
       * constant written beside them. The Knowledge Base is served by a spawned stdio server, the
       * playground reload needs the bridge child, and the conflict round trip needs a writable save
       * session the virtual workspace does not grant — `unavailable.reason` is what this host
       * actually answered when asked to start the bridge, and it is the value recorded for all three.
       */
      mcpKnowledgeBase: unavailable.reason,
      playgroundReload: unavailable.reason,
      conflictHandling: conflict.proven === true ? true : conflict.limit,
      mcp: mcpCommands.commands['beehexa.workflowDesigner.registerMcp'].reason,
      shutdown: unavailable.reason,
    },
    // ⚠️ The browser application ships from Story 4.2 v2, but a WEB host cannot run the bridge
    // child at all (`canRunProcesses: false`), so there is nothing here to serve it from. The value
    // states that, rather than claiming an absence the artefact no longer has.
    playgroundAssets: 'packaged-host-cannot-run-bridge',
    activationMilliseconds,
    // ⛔ `hostBaselineMilliseconds` is merged into this record by `lib/retainHostSmoke.mjs` from the
    // CONTROL RUN's marker line, and the launcher enforces the cap on `cold - hostBaseline`. Raw cold
    // stays here untouched so both halves of the subtraction remain auditable.
    vscodeVersion: vscode.version,
    extensionId: extension.id,
    extensionVersion: extension.packageJSON.version,
    registeredCommands: expectedCommands.length,
    releaseStatus: api.versionStatus.status,
    capabilities: api.capabilities,
    unavailableReason: unavailable.reason,
    // ⛔ THE SHARED EVIDENCE SHAPE — identical keys in all three host smokes, `null` for whatever
    // a given host cannot prove, so the three files can be diffed against each other.
    profileFolder: {
      bound: true,
      ok: folder.ok,
      writable: folder.writable,
      adapter: folder.view?.adapter ?? null,
      members: folder.ok === true ? Object.keys(folder.active.snapshot.files).length : null,
      revision: null,
      diagnostics: folderCodes,
      degraded: folder.ok === true ? null : 'harness-virtual-workspace',
    },
    profileCommands,
    mcpCommands,
    guidelines,
    intellisense,
    conflict,
  }));
}

module.exports = { run };
