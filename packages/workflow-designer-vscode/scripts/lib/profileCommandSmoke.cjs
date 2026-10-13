/**
 * Story 4.4 — the shared "are the four profile ports actually bound?" probe, for every host smoke.
 *
 * ⛔ ONE COPY, not one per host. It was written twice, byte-identically, in the web and desktop
 * smokes; two copies of a probe drift the moment one host grows a case, and the evidence files they
 * produce are meant to be DIFFED against each other, which only works while they are produced by the
 * same code.
 *
 * ⛔ THE ID LIST IS THE ONE `src/profileCommandContracts.ts` EXPORTS, restated here because these
 * scripts are CJS bundled into a throwaway smoke extension and cannot import the package's TypeScript
 * entry. `profileCommands.atdd.spec.ts` asserts the two lists are equal, so a divergence fails the
 * unit suite rather than silently probing three commands.
 */
const PROFILE_COMMAND_IDS = Object.freeze([
  'beehexa.workflowDesigner.validateProfile',
  'beehexa.workflowDesigner.importProfile',
  'beehexa.workflowDesigner.exportProfile',
  'beehexa.workflowDesigner.reloadProfile',
]);

/**
 * ⛔ EVERY INVOCATION CARRIES AN ARGUMENT, so no smoke can ever block on a modal file dialog.
 *
 * `importProfile` and `exportProfile` opened a file picker once they were made usable from the
 * Command Palette (the Story 4.4 "no file picker" boundary, revisited 2026-10-03). The picker is the
 * NO-ARGUMENT path only, and that is exactly what a smoke used to do: it executed all four bare. A
 * dialog in a headless host is not a failure, it is a HANG — the run would sit at the six-minute
 * timeout with no evidence and no reason.
 *
 *   - `importProfile` is given the fixture folder's canonical member as an explicit source. It is a
 *     profile, not a bundle, so the import refuses for a canonical reason and writes nothing — twice
 *     over, because the harness fixture is not a complete profile either. Both refusals are in the
 *     callers' closed allowlists.
 *   - `exportProfile` is given an EMPTY REQUEST OBJECT, which is the in-memory export the smokes have
 *     always measured: an explicit argument, so no save dialog.
 *
 * ⛔ The ids are read out of `PROFILE_COMMAND_IDS` rather than written again: `profileCommands.atdd.spec.ts`
 * asserts the quoted ids in this file are EXACTLY the four the package exports, and a second literal
 * copy would fail that gate — which is the gate working, not a nuisance.
 */
function pickerFreeArguments(vscode, folderRoot) {
  const [, importProfile, exportProfile] = PROFILE_COMMAND_IDS;
  // No root means no folder is open, and a folderless import refuses before it would ask for a file.
  const source = folderRoot === undefined || folderRoot === null
    ? undefined
    : vscode.Uri.joinPath(folderRoot, 'designer.yaml');
  return {
    [importProfile]: source === undefined ? [] : [source],
    [exportProfile]: [{}],
  };
}

/**
 * Executes all four and returns the shared evidence shape.
 *
 * ⛔ THE CLAIM IS BINDING, NOT SUCCESS. Before Story 4.4 all four were declared in the frozen
 * contract with no capability port behind any of them, so every one replied with Story 4.1's
 * `capability-port-unregistered` in EVERY host. A typed result carrying the command id is what
 * proves the port is bound.
 *
 * ⛔ AND THE FAILURES ARE ALLOWLISTED. `degraded` names WHY a harness cannot get further, exactly as
 * the `profileFolder` block already does, and `allowedDiagnostics` is a CLOSED set: without it a
 * regression that made every command answer `NO_TARGET` would be indistinguishable from this
 * harness's own limitation, and the evidence would still read green.
 */
async function probeProfileCommands(vscode, { degraded, allowedDiagnostics, folderRoot }) {
  const commands = {};
  const argumentsFor = pickerFreeArguments(vscode, folderRoot);
  for (const command of PROFILE_COMMAND_IDS) {
    let answer;
    try {
      answer = await vscode.commands.executeCommand(command, ...(argumentsFor[command] || []));
    } catch (error) {
      // A rejecting command is a HOST FACT worth recording; it is not a reason to abort the run and
      // lose the other three answers.
      commands[command] = { ok: false, rejected: String(error && error.message ? error.message : error) };
      continue;
    }
    if (!answer || answer.kind === 'unavailable' || answer.command !== command) {
      throw new Error(`${command} is not bound to a capability port: ${JSON.stringify(answer)}`);
    }
    const diagnostics = Array.isArray(answer.diagnostics)
      ? answer.diagnostics.map(entry => (entry && typeof entry.code === 'string' ? entry.code : 'UNKNOWN')).sort()
      : ['UNREPORTED'];
    const unexpected = diagnostics.filter(code => !allowedDiagnostics.includes(code));
    if (unexpected.length !== 0) {
      throw new Error(`Unexpected ${command} diagnostics: ${JSON.stringify(diagnostics)}`);
    }
    commands[command] = { ok: answer.ok === true, diagnostics };
  }
  return { bound: true, degraded, commands };
}

module.exports = { PROFILE_COMMAND_IDS, probeProfileCommands };
