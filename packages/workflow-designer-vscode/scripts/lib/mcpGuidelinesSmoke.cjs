/**
 * Story 4.5 — the shared "are the last three ports actually bound?" probe, for every host smoke.
 *
 * ⛔ ONE COPY, not one per host, for exactly the reason `profileCommandSmoke.cjs` is one copy: two
 * probes drift the moment one host grows a case, and the evidence files they produce are meant to
 * be DIFFED against each other, which only works while one piece of code produces them.
 *
 * ⛔ THE ID LIST IS THE ONE `src/mcpCommandContracts.ts` EXPORTS, restated here because these
 * scripts are CJS bundled into a throwaway smoke extension and cannot import the package's
 * TypeScript entry. `mcpGuidelines.atdd.spec.ts` asserts both host smokes name all three ids, so a
 * divergence fails the unit suite rather than silently probing two commands.
 */
const MCP_COMMAND_IDS = Object.freeze([
  'beehexa.workflowDesigner.registerMcp',
  'beehexa.workflowDesigner.runMcpDoctor',
]);
const GUIDELINES_COMMAND_ID = 'beehexa.workflowDesigner.openGuidelines';

const diagnosticCodes = (answer) => (Array.isArray(answer && answer.diagnostics)
  ? answer.diagnostics.map(entry => (entry && typeof entry.code === 'string' ? entry.code : 'UNKNOWN')).sort()
  : ['UNREPORTED']);

/**
 * `registerMcp` and `runMcpDoctor` on a host that CAN run processes.
 *
 * ⛔ THE CLAIM IS BINDING, NOT SUCCESS. Before this story both were declared in the frozen contract
 * with no capability port behind either, so both replied `capability-port-unregistered` in every
 * host. A typed result carrying the command id is what proves the port is bound — and the
 * diagnostics are ALLOWLISTED, closed, so the recorded "today's matrix admits nothing" residual
 * cannot hide a regression that made every call answer something else.
 */
async function probeMcpCommands(vscode, { degraded, allowedDiagnostics, clientId, clientVersion, extensionPath }) {
  const commands = {};
  if (typeof extensionPath !== 'string' || extensionPath.length === 0) {
    throw new Error('probeMcpCommands needs the installed extension directory to verify MCP staging.');
  }
  let doctorEntrypoint = null;
  let stagedPackageVersion = null;
  let doctorReportSeen = false;
  const DOCTOR_COMMAND_ID = 'beehexa.workflowDesigner.runMcpDoctor';
  // ⛔ NO FOLDER MEANS NO TARGET, not a target at the filesystem ROOT. Interpolating an absent
  // folder produced the literal `/.vscode/mcp.json`, which is an absolute local path the doctor
  // would have accepted and gone looking for. A folderless host must record the FACT — the
  // allowlist admits `_NO_WORKSPACE` / `_NO_TARGET` — rather than aim a real operation at `/`.
  const folder = (vscode.workspace.workspaceFolders || [])[0];
  const target = folder && folder.uri ? `${folder.uri.fsPath}/.vscode/mcp.json` : undefined;
  for (const command of MCP_COMMAND_IDS) {
    let answer;
    try {
      answer = await vscode.commands.executeCommand(
        command,
        target === undefined ? { clientId, clientVersion } : { clientId, clientVersion, target },
      );
    } catch (error) {
      commands[command] = { ok: false, rejected: String(error && error.message ? error.message : error) };
      continue;
    }
    if (!answer || answer.kind === 'unavailable' || answer.command !== command) {
      throw new Error(`${command} is not bound to a capability port: ${JSON.stringify(answer)}`);
    }
    verifyStagedPackage(answer, extensionPath);
    const diagnostics = diagnosticCodes(answer);
    const unexpected = diagnostics.filter(code => !allowedDiagnostics.includes(code));
    if (unexpected.length !== 0) {
      throw new Error(`Unexpected ${command} diagnostics: ${JSON.stringify(diagnostics)}`);
    }
    commands[command] = {
      ok: answer.ok === true,
      status: (answer.registration && answer.registration.status) || null,
      // ⚠️ Doctor-only keys, and they say so: `registerMcp` can never carry a report, so recording
      // `reportStatus: null` under it read as a measurement that came back empty.
      ...(answer.report === undefined ? {} : {
        reportStatus: answer.report.status,
        checks: answer.report.checks.map(check => `${check.id}:${check.status}`),
        executableResolution: verifyExecutableResolution(command, answer.report, extensionPath),
      }),
      diagnostics,
    };
  }
  // ⛔ A refusal that never produced a report would otherwise skip the checks above entirely.
  if (!doctorReportSeen) {
    throw new Error('runMcpDoctor returned no report, so the staged MCP package was never exercised.');
  }
  if (stagedPackageVersion === null) {
    throw new Error('No MCP command reported a packageVersion, so the staged package never loaded.');
  }
  return { bound: true, degraded, commands, stagedPackageVersion, doctorEntrypoint };

  /**
   * ⛔ THE STAGED PACKAGE IS NOW A REQUIREMENT, NOT A HOPE (Story 4.6).
   *
   * Before this story the packaged VSIX carried neither `@beehexa/workflow-designer-mcp` nor its
   * `dist/stdio.js`, so both commands degraded to `DESIGNER_MCP_COMMAND_PACKAGE_UNAVAILABLE` and the
   * smoke recorded that as a named limitation. `scripts/build.mjs` stages the whole server now, so
   * that code is a REGRESSION and is no longer in any allowlist.
   *
   * ⚠️ `executable-resolution` is asserted NOT-FAIL rather than PASS, and the difference is the one
   * residual this story does not close. `runWorkflowDesignerMcpDoctor` only measures a TRUSTED
   * registration (`clientRegistration.ts:1013-1034`): trust requires `compatibleRegistration`, which
   * requires the client matrix to carry `evidence` for the client and platform — and every profile in
   * the canonical matrix still carries `evidence: []` until release-freeze (Story 3.5's recorded
   * residual). Until that lands, `could-not-measure` is the honest answer here and
   * `harness-matrix-has-no-client-evidence` is its recorded reason. What IS asserted unconditionally
   * is the thing the staging actually changed: `DESIGNER_MCP_DOCTOR_EXECUTABLE_NOT_FOUND` is a
   * failure, the report's `packageVersion` was read from the STAGED `dist/mcp/package.json` through
   * `import.meta.url`, and any launch descriptor the package resolved points inside the installed
   * extension directory rather than at a workspace copy.
   */
  function verifyExecutableResolution(commandId, report, root) {
    // ⛔ KEYED TO THE DOCTOR COMMAND. Set from ANY report, a `registerMcp` that happened to carry one
    // would satisfy the guard below while `runMcpDoctor` was skipped entirely — the staged-package
    // assertions would then never run.
    if (commandId === DOCTOR_COMMAND_ID) doctorReportSeen = true;
    const found = (report.checks || []).find(check => check.id === 'executable-resolution');
    if (!found) throw new Error('The MCP doctor report has no executable-resolution check.');
    if (found.status === 'fail') {
      throw new Error(`executable-resolution failed: ${JSON.stringify(found.diagnostics)}`);
    }
    const entrypoint = found.observed && found.observed.entrypoint;
    if (found.status === 'pass') {
      if (typeof entrypoint !== 'string' || entrypoint.length === 0) {
        throw new Error('A passing executable-resolution named no entrypoint.');
      }
      requireInsideExtension(entrypoint, root, 'The MCP doctor entrypoint');
    }
    doctorEntrypoint = typeof entrypoint === 'string' ? entrypoint : null;
    return { status: found.status, entrypoint: doctorEntrypoint, insideExtension: found.status === 'pass' };
  }

  /**
   * ⛔ THE STAGED MANIFEST WAS READ. `packageVersion` reaches the result only through
   * `clientRegistration.ts:142-145`, a top-level `await readFile(new URL('../package.json',
   * import.meta.url))`. In a packaged host that URL can only resolve to `dist/mcp/package.json`, so a
   * non-empty version here is proof the staged tree — manifest and all — is what loaded.
   */
  function verifyStagedPackage(answer, root) {
    const registration = answer.registration;
    if (!registration || typeof registration.packageVersion !== 'string' || registration.packageVersion.length === 0) {
      throw new Error(`The MCP package reported no version, so the staged manifest was not read: ${JSON.stringify(answer)}`);
    }
    if (stagedPackageVersion !== null && stagedPackageVersion !== registration.packageVersion) {
      throw new Error('Two MCP commands reported different staged package versions.');
    }
    stagedPackageVersion = registration.packageVersion;
    const launch = registration.launch;
    const entrypoint = launch && Array.isArray(launch.args) ? launch.args[0] : undefined;
    if (typeof entrypoint === 'string') {
      requireInsideExtension(entrypoint, root, 'The package-owned stdio entrypoint');
    }
  }

  /**
   * Normalised on both sides so a trailing separator or a `\\` host cannot decide this — and
   * case-INSENSITIVELY on Windows and macOS, whose filesystems are case-insensitive by default, where
   * a perfectly valid staged entrypoint differing only in the drive-letter or `/Users` casing would
   * otherwise be rejected.
   */
  function requireInsideExtension(candidate, root, what) {
    const caseInsensitive = process.platform === 'win32' || process.platform === 'darwin';
    const normalise = value => {
      const slashed = value.replace(/\\/g, '/').replace(/\/+$/, '');
      return caseInsensitive ? slashed.toLowerCase() : slashed;
    };
    if (!normalise(candidate).startsWith(`${normalise(root)}/`)) {
      throw new Error(`${what} ${candidate} is not inside the installed extension ${root}.`);
    }
  }
}

/** The same two commands on a host that CANNOT: the gate must answer before port presence. */
async function probeMcpCommandsUnavailable(vscode) {
  const commands = {};
  for (const command of MCP_COMMAND_IDS) {
    const answer = await vscode.commands.executeCommand(command);
    if (!answer || answer.kind !== 'unavailable') {
      throw new Error(`${command} answered a bound result in a host with no process capability: ${JSON.stringify(answer)}`);
    }
    // ⛔ NEVER `capability-port-unregistered`: `activation.ts` tests the capability BEFORE port
    // presence, so the honest answer for a host that cannot spawn is `capability-unavailable`.
    if (answer.reason !== 'capability-unavailable') {
      throw new Error(`${command} answered ${answer.reason}, not capability-unavailable.`);
    }
    commands[command] = { ok: false, reason: answer.reason };
  }
  return { bound: false, degraded: 'host-cannot-run-processes', commands };
}

/**
 * `openGuidelines`, which has NO `when` clause and must answer a full canonical result everywhere.
 */
async function probeGuidelines(vscode, { topicId }) {
  const whole = await vscode.commands.executeCommand(GUIDELINES_COMMAND_ID);
  if (!whole || whole.kind === 'unavailable' || typeof whole.content !== 'string' || whole.ok !== true) {
    throw new Error(`Open Guidelines is not bound: ${JSON.stringify(whole && whole.reason)}`);
  }
  if (typeof whole.canonicalHash !== 'string' || whole.canonicalHash === '') {
    throw new Error('Open Guidelines returned no canonical hash.');
  }
  const topic = await vscode.commands.executeCommand(GUIDELINES_COMMAND_ID, topicId);
  // Guarded rather than dereferenced: a command that answered `undefined` must produce this
  // message, not a TypeError from reading `.ok` of undefined.
  if (!topic || topic.ok !== true || topic.topicId !== topicId) {
    throw new Error(`Open Guidelines did not resolve the topic ${topicId}: ${JSON.stringify(topic)}`);
  }
  const unknown = await vscode.commands.executeCommand(GUIDELINES_COMMAND_ID, 'not-a-topic');
  if (!unknown || unknown.ok !== false || diagnosticCodes(unknown)[0] !== 'DESIGNER_GUIDELINE_TOPIC_NOT_FOUND') {
    throw new Error(`An unknown topic did not return the canonical diagnostic: ${JSON.stringify(unknown)}`);
  }
  return {
    bound: true,
    canonicalHash: whole.canonicalHash,
    contentBytes: whole.content.length,
    topicIds: whole.topicIds.length,
    topic: {
      id: topic.topicId,
      relatedTopicIds: topic.relatedTopicIds.length,
      relatedDiagnosticCodes: topic.relatedDiagnosticCodes.length,
    },
    unknownDiagnostics: diagnosticCodes(unknown),
    degraded: null,
  };
}

module.exports = {
  MCP_COMMAND_IDS,
  GUIDELINES_COMMAND_ID,
  probeMcpCommands,
  probeMcpCommandsUnavailable,
  probeGuidelines,
};
