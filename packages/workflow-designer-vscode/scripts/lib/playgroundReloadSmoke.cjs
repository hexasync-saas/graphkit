/**
 * Story 4.7 — AC-3's `playgroundReload` fact, measured end to end through the RUNNING bridge.
 *
 * ⛔ WHAT A RELOAD ACTUALLY IS HERE. The playground does not poll the filesystem and cannot name a
 * path; it long-polls `/workspace/changes?since=<state>` and re-reads the manifest when the state
 * moves. The chain that has to work is four links long — `vscode.workspace.fs` writes the member,
 * Story 4.3's watcher fires `session.refresh()`, `playgroundWorkspaceLink.ts`'s 500 ms sampler sees
 * `externally-changed` and adopts it with `resolve({ action: 'reload' })`, and the new snapshot is
 * pushed to the bridge child over stdin. Every unit test in the suite exercises one of those links
 * against a double. This is the only place all four run at once, in a real host, against the bundle
 * that ships.
 *
 * ⛔ THE ASSERTION IS THAT THE STATE MOVED, not that a route answered. `/workspace/changes` answers
 * `200` immediately whenever `since` differs from the current state — including when `since` is
 * garbage — so a probe that only checked `changed === true` would pass against a bridge that never
 * saw the change at all. The probe therefore reads the CURRENT state first, queries the channel
 * on exactly that value, and requires a DIFFERENT reported state and the changed member bytes.
 * An edit adopted before the first member read must still exercise the actual change channel.
 */
const MANIFEST_READY_TIMEOUT_MS = 15_000;
const CHANGE_TIMEOUT_MS = 30_000;

const stateOf = (manifest) => `${manifest.revision ?? 'none'}:${manifest.hash ?? ''}`;

/**
 * @param {{ call: Function, session: string, folderRoot: unknown, member?: string }} input
 *   `call` is the smoke's own HTTP helper, already bound to the bridge port.
 */
async function probePlaygroundReload(vscode, { call, session, folderRoot, member = 'designer.yaml' }) {
  if (typeof session !== 'string' || session.length === 0) {
    throw new Error('probePlaygroundReload needs a bootstrapped bridge session cookie.');
  }
  if (folderRoot === undefined) {
    return { proven: false, limit: 'capability-unavailable', degraded: 'no-profile-folder-root' };
  }

  /**
   * ⛔ WAITED FOR, BOUNDED. The link publishes on its own 500 ms cadence, so a manifest read the
   * instant the bridge starts legitimately answers `409 workspace-unavailable`. A fixed sleep would
   * be a flake generator; a wait with no bound would be a hang.
   */
  const deadline = Date.now() + MANIFEST_READY_TIMEOUT_MS;
  let manifest;
  for (;;) {
    const answer = await call({ path: '/workspace/manifest', headers: { cookie: session } });
    if (answer.status === 200) { manifest = JSON.parse(answer.body); break; }
    if (answer.status !== 409) {
      throw new Error(`/workspace/manifest answered ${answer.status} ${answer.body}`);
    }
    if (Date.now() > deadline) {
      throw new Error(
        'The playground bridge never received a workspace snapshot, so an open profile folder never '
        + 'reached the playground.',
      );
    }
    await new Promise(settle => setTimeout(settle, 100));
  }
  if (!Array.isArray(manifest.members) || manifest.members.length === 0) {
    throw new Error(`The published workspace manifest carries no members: ${JSON.stringify(manifest)}`);
  }
  if (manifest.watch !== 'watcher') {
    throw new Error(
      `The manifest reports watch mode ${JSON.stringify(manifest.watch)}; without a watcher no `
      + 'external change can ever reach the playground.',
    );
  }
  const before = stateOf(manifest);

  // The change, made the way anything outside the playground makes one.
  const memberUri = vscode.Uri.joinPath(folderRoot, ...member.split('/'));
  const existing = await vscode.workspace.fs.readFile(memberUri);
  const stamp = Date.now();
  await vscode.workspace.fs.writeFile(memberUri, new TextEncoder().encode(
    `${new TextDecoder().decode(existing)}\n# reloaded at ${stamp}\n`,
  ));

  /**
   * ⛔ POLLED THROUGH THE CHANGE CHANNEL, bounded, requiring BOTH the state move and the BYTES.
   * The adoption can land in more than one step (the watcher's `refresh()` and the sampler's
   * `reload()` are two events). Neither an unrelated state move nor already-served bytes alone
   * prove that a client waiting on the original state can reload.
   */
  const marker = `# reloaded at ${stamp}`;
  const deadlineChange = Date.now() + CHANGE_TIMEOUT_MS;
  let currentState = before;
  let moves = 0;
  let memberBody;
  for (;;) {
    const served = await call({
      path: `/workspace/file?path=${encodeURIComponent(member)}`,
      headers: { cookie: session },
    });
    if (served.status !== 200) {
      throw new Error(`/workspace/file answered ${served.status} for ${member}.`);
    }
    if (served.body.includes(marker)) memberBody = served.body;
    if (Date.now() > deadlineChange) {
      throw new Error(
        `The reload did not produce both a distinct state and changed member bytes: ${moves} `
        + `state move(s) in ${CHANGE_TIMEOUT_MS} ms.`,
      );
    }
    const changes = await call({
      path: `/workspace/changes?since=${encodeURIComponent(currentState)}`,
      headers: { cookie: session },
    });
    if (changes.status !== 200) {
      throw new Error(`/workspace/changes answered ${changes.status} ${changes.body}`);
    }
    const reported = JSON.parse(changes.body);
    if (reported.changed === true && reported.state !== currentState) {
      currentState = reported.state;
      moves += 1;
    }
    if (memberBody !== undefined && moves > 0 && currentState !== before) break;
  }

  /** ⛔ AND THE MANIFEST AGREES with the state the change channel last reported. */
  const reloaded = JSON.parse(
    (await call({ path: '/workspace/manifest', headers: { cookie: session } })).body,
  );
  if (stateOf(reloaded) !== currentState) {
    throw new Error(
      `The manifest state ${stateOf(reloaded)} disagrees with the change channel's ${currentState}.`,
    );
  }

  return {
    proven: true,
    limit: null,
    beforeState: before,
    afterState: currentState,
    stateMoves: moves,
    beforeRevision: manifest.revision,
    afterRevision: reloaded.revision,
    reloadedMemberBytes: memberBody.length,
    watch: manifest.watch,
    members: manifest.members.length,
    degraded: null,
  };
}

module.exports = { probePlaygroundReload };
