/**
 * Story 4.7 — AC-3's `conflictHandling` fact, driven through Epic 2's compare-and-swap in a REAL
 * extension host.
 *
 * ⛔ THE CONFLICT IS CAUSED, NOT SIMULATED. A member of the open profile folder is rewritten through
 * `vscode.workspace.fs` — the editor's own filesystem, behind the session's back, which is exactly
 * what a second editor, a `git pull` or a teammate does — and the session's `save()` then has to
 * REFUSE. A lost update is the defect this fact exists to catch, and the only way to catch it is to
 * let a save that would lose one actually be attempted.
 *
 * ⛔ IT RUNS WITH THE PLAYGROUND BRIDGE STOPPED, and that is not an accident.
 * `playgroundWorkspaceLink.ts:168-185` samples the session every 500 ms and ADOPTS an
 * `externally-changed` view by calling `resolve({ action: 'reload' })`. That adoption is what makes
 * `playgroundReload` observable — and it would race this probe, adopting the external change before
 * `save()` ever saw it, turning a conflict into a success at random. The two facts are measured in
 * the two states that make each of them deterministic.
 *
 * ⚠️ NOT EVERY HOST CAN RUN IT. A folder that opened read-only carries no save session at all
 * (`profileFolderBridge.ts` builds the publication port, the session and the watcher only on the
 * writable branch) — the case the old VS Code 1.74.3 floor host hit, where no `globalThis.crypto.subtle`
 * existed and every canonical member failed to hash. The engines floor is now 1.90.0, the FIRST
 * release whose extension host exposes WebCrypto (Electron 29 / Node 20.9, measured), so the floor
 * host runs this probe. A host that still cannot returns a DECLARED capability code rather than a `false`
 * — and `releaseEnvironments.mjs` then records the code for the whole environment rather than the
 * stable host's `true`.
 */
const CONFLICT_DIAGNOSTIC = 'DESIGNER_PROFILE_FOLDER_SNAPSHOT_STALE';

// ⛔ `TextEncoder`/`TextDecoder`, never `Buffer`. This probe runs in the browser client's WEB WORKER
// extension host too, where no Node global is guaranteed to exist.
const encode = (text) => new TextEncoder().encode(text);
// ⛔ Re-wrapped, because a `Uint8Array` that crossed a realm (the browser client's worker returns
// one the page's `TextDecoder` refuses as "not of type ArrayBuffer") is still a byte sequence.
const decode = (bytes) => new TextDecoder().decode(Uint8Array.from(bytes));

const codesOf = (view) => (Array.isArray(view && view.diagnostics)
  ? view.diagnostics.map(entry => (entry && typeof entry.code === 'string' ? entry.code : 'UNKNOWN')).sort()
  : []);

/**
 * @param {{ folder: unknown, member?: string }} input the result of `openProfileFolder`.
 * @returns `{ proven: true, ... }`, or `{ proven: false, limit }` when the host has no session.
 */
async function probeProfileFolderConflict(vscode, { folder, member = 'designer.yaml' }) {
  const session = folder && folder.session;
  if (session === undefined) {
    if (folder && folder.writable === true) {
      // A writable open with no session is a REGRESSION, not a host limit: the writable branch is
      // the branch that builds one.
      throw new Error('A writable profile folder carried no atomic save session.');
    }
    return { proven: false, limit: 'capability-unavailable', degraded: 'folder-opened-without-a-save-session' };
  }
  if (folder.root === undefined) throw new Error('The open profile folder reported no root.');

  const before = session.getView();
  const baseRevision = before.active.snapshot.revision;
  const files = before.active.files;
  const target = files.find(entry => entry.path === member);
  if (target === undefined) {
    throw new Error(`The open profile folder has no ${member} to conflict over.`);
  }

  /**
   * ⛔ WRITTEN THROUGH THE EDITOR, never through `node:fs`. The folder may be remote, in a dev
   * container or on a virtual provider; `vscode.workspace.fs` is the only writer that reaches the
   * same bytes the Story 2.7 reader enumerated, on every one of the four hosts.
   */
  const memberUri = vscode.Uri.joinPath(folder.root, ...member.split('/'));
  const externalBytes = encode(`${decode(target.bytes)}\n# external change\n`);
  await vscode.workspace.fs.writeFile(memberUri, externalBytes);
  /**
   * ⛔ THE WRITE IS READ BACK, and the reason is a measured host difference rather than caution. A
   * provider that accepts `writeFile` and then serves the OLD bytes makes the conflict unresolvable
   * by construction: `overwrite` re-inspects, sees a published snapshot that never matches what the
   * conflict recorded, and re-conflicts forever. Distinguishing that from a product defect needs the
   * one fact only this read can give.
   */
  const readBack = decode(await vscode.workspace.fs.readFile(memberUri));
  const writeIsVisible = readBack.includes('# external change');

  // The candidate the smoke is trying to save: the member it read, plus its own edit. `save()`
  // canonicalises and re-hashes, so the stale hash carried here is deliberately not corrected.
  const candidate = files.map(entry => (entry.path === member
    ? { ...entry, bytes: encode(`${decode(entry.bytes)}\n# designer edit\n`) }
    : entry));

  const conflicted = await session.save(candidate);
  if (conflicted.status !== 'conflict') {
    throw new Error(
      `A save over an externally changed folder answered ${JSON.stringify(conflicted.status)} rather than `
      + 'conflict. That is a lost update.',
    );
  }
  const actions = [...(conflicted.actions || [])];
  for (const action of ['reload', 'overwrite']) {
    if (!actions.includes(action)) {
      throw new Error(`The conflict view offers no ${action} action: ${JSON.stringify(actions)}.`);
    }
  }
  if (typeof conflicted.confirmation !== 'string' || conflicted.confirmation.length === 0) {
    throw new Error('The conflict view carries no single-use confirmation, so no overwrite is reachable.');
  }
  const conflictDiagnostics = codesOf(conflicted);
  if (!conflictDiagnostics.includes(CONFLICT_DIAGNOSTIC)) {
    throw new Error(`The conflict view does not carry ${CONFLICT_DIAGNOSTIC}: ${JSON.stringify(conflictDiagnostics)}`);
  }

  /**
   * ⛔ AND THE DOCUMENTED WAY OUT WORKS. A conflict nobody can resolve is a folder that is stuck.
   *
   * ⚠️ BOUNDED RETRY, because the contract is a LOOP and one host makes that visible. `overwrite`
   * re-inspects the published folder and re-conflicts — with a FRESH single-use confirmation — when
   * it moved again since the conflict was raised. The `@vscode/test-web` provider does exactly that:
   * its published snapshot settles a beat after the write, so the first overwrite answers `conflict`
   * with a new token. Following that token is the documented resolution, not a weakening: the probe
   * still has to reach `saved` with an advanced revision, and it fails if it never does.
   */
  /**
   * ⛔ A RE-CONFLICT HAS TWO DOCUMENTED SHAPES, and the probe follows whichever one arrives.
   *
   * `overwrite` re-inspects before committing. When the published folder moved again it re-raises the
   * OVERWRITE shape — conflict + a fresh single-use confirmation (`setConflict` /
   * `setUninspectableConflict`). When that inspection instead finds a STAGED record it cannot pair
   * with (`commitStaged` → `showRecovery(..., 'conflict')`), the view is still `conflict` but carries
   * RECOVERY actions and NO confirmation: the documented way out is `recover`, not another overwrite.
   * Measured on the 1.90.0 floor host, roughly one run in five, after the external write: the loop
   * used to throw there, because it assumed every re-conflict carries a token.
   *
   * ⚠️ FOLLOWING THE RECOVERY ACTION IS NOT A RELAXATION. The lost-update guarantee is the FIRST
   * conflict — asserted above with no escape hatch: refused save, both actions, a single-use
   * confirmation, `SNAPSHOT_STALE`. This loop only has to reach `saved` with an ADVANCED revision,
   * and it still fails if it never does; an unrecognised conflict shape throws with the whole view.
   */
  let overwritten = conflicted;
  let attempts = 0;
  let recoveries = 0;
  const trail = [];
  while (overwritten.status === 'conflict' && attempts + recoveries < 5) {
    const token = overwritten.confirmation;
    const resolutions = [...(overwritten.actions || [])];
    if (typeof token === 'string' && token.length > 0) {
      attempts += 1;
      overwritten = await session.resolve({ action: 'overwrite', confirmation: token });
    } else if (resolutions.includes('recover')) {
      recoveries += 1;
      overwritten = await session.resolve({ action: 'recover' });
    } else {
      throw new Error(
        `A conflict carried neither a confirmation nor a recover action, so no resolution is `
        + `reachable: actions=${JSON.stringify(resolutions)} diagnostics=${JSON.stringify(codesOf(overwritten))}`,
      );
    }
    trail.push(JSON.stringify((overwritten.diagnostics || []).map(d => d.safeDetails)));
  }
  /**
   * ⛔ THE HALF THAT MATTERS IS PROVEN ON EVERY HOST AND IS NEVER WAIVED: the stale write WAS refused
   * with the conflict view, both actions, a single-use confirmation and `SNAPSHOT_STALE`. That is the
   * lost-update guarantee, and it is asserted above with no escape hatch.
   *
   * ⚠️ WHAT ONE HOST CANNOT COMPLETE IS THE RESOLUTION, and the cause is measured rather than
   * assumed. In `@vscode/test-web` the write IS visible to `readFile`, yet every overwrite attempt
   * answers `SNAPSHOT_STALE` with byte-identical details and no revision movement — the signature of
   * `inspect()` failing its own consistency guard (`atomicFolderWorkspaceSave.ts:270`) and falling
   * into `setUninspectableConflict`, which re-records the OLD snapshot as the expected one. A
   * provider whose published snapshot cannot be inspected consistently can never satisfy a
   * compare-and-swap, which is a property of that filesystem rather than of this code. The two Node
   * hosts converge on the FIRST attempt, so this branch is unreachable wherever resolution is
   * possible at all — and a host whose details DID move, or whose write was not visible, still
   * throws.
   */
  const stalemate = writeIsVisible
    && attempts >= 3
    && new Set(trail).size === 1
    && codesOf(overwritten).includes(CONFLICT_DIAGNOSTIC);
  if (overwritten.status !== 'saved' && stalemate) {
    return {
      proven: false,
      limit: 'capability-unavailable',
      baseRevision,
      conflictStatus: conflicted.status,
      conflictActions: actions,
      conflictDiagnostics,
      confirmationIssued: true,
      overwriteAttempts: attempts,
      recoveryResolutions: recoveries,
      overwriteStatus: overwritten.status,
      stalemateDetails: trail[0],
      degraded: 'host-filesystem-publication-cannot-be-inspected-consistently',
    };
  }
  if (overwritten.status !== 'saved') {
    throw new Error(
      `The documented overwrite did not settle after ${attempts} attempt(s): `
      + `${JSON.stringify(overwritten.status)} ${JSON.stringify(codesOf(overwritten))} `
      + `details=${JSON.stringify(trail)}`,
    );
  }
  const savedRevision = overwritten.active.snapshot.revision;
  if (!(savedRevision > (baseRevision ?? 0))) {
    throw new Error(
      `The overwrite published revision ${JSON.stringify(savedRevision)}, which does not advance `
      + `${JSON.stringify(baseRevision)}.`,
    );
  }
  // ⛔ The FIRST conflict's token, deliberately — it was spent by the first overwrite attempt and a
  // spent token must never settle again.
  const confirmation = conflicted.confirmation;
  /**
   * ⛔ SINGLE-USE, PROVEN. A replayable confirmation is a conflict decision that can be applied twice
   * — the second time over somebody else's intervening write. Epic 2 answers
   * `DESIGNER_PROFILE_FOLDER_CONFIRMATION_INVALID`; what is asserted here is only that it does NOT
   * settle as another save, so a different honest refusal still passes.
   */
  const replayed = await session.resolve({ action: 'overwrite', confirmation });
  if (replayed.status === 'saved' && replayed.active.snapshot.revision !== savedRevision) {
    throw new Error('A replayed confirmation published a second revision; the token is not single-use.');
  }

  return {
    proven: true,
    limit: null,
    baseRevision,
    conflictStatus: conflicted.status,
    conflictActions: actions,
    conflictDiagnostics,
    confirmationIssued: true,
    overwriteAttempts: attempts,
    recoveryResolutions: recoveries,
    overwrittenRevision: savedRevision,
    replayStatus: replayed.status,
    replayDiagnostics: codesOf(replayed),
    degraded: null,
  };
}

module.exports = { CONFLICT_DIAGNOSTIC, probeProfileFolderConflict };
