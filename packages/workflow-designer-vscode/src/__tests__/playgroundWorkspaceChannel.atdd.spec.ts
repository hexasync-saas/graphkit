/**
 * Story 4.2 (v2) — the workspace channel, one scenario per I/O-matrix row.
 *
 * Three layers, for the same reason the shipped Story 4.2 spec has three:
 *
 *  1. **The pure framing** — chunking, capping, atomic reassembly and the map lookup, decided with
 *     no process and no socket, so a multi-megabyte member and a discarded partial run are both
 *     provable by calling a function.
 *  2. **A real child server over a real socket** — the same rows answered through
 *     `evaluateBridgeRequest` and real HTTP, so a transport that never consults the gate cannot pass
 *     by agreeing with it in a unit test.
 *  3. **The link over a fake Story 2.8 session** — the stale save, the documented overwrite and the
 *     refusal to write, proved against a publication port that COUNTS its writes.
 */
import { request as httpRequest } from 'node:http';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import {
  WORKFLOW_DESIGNER_PLAYGROUND_BIND_HOST,
  WORKFLOW_DESIGNER_PLAYGROUND_SESSION_COOKIE,
  evaluateBridgeRequest,
} from '../index.js';
import { startPlaygroundBridgeServer } from '../playgroundBridgeServer.node.js';
import {
  MAX_FRAME_CHUNK_BYTES,
  MAX_MEMBER_BYTES,
  MAX_SAVE_BODY_BYTES,
  type WorkflowDesignerPlaygroundWorkspaceMeta,
} from '../playgroundWorkspaceChannelContracts.js';
import {
  createWorkspaceFrameAssembler,
  decodeBase64,
  encodeBase64,
  encodeWorkspacePush,
  lookupMember,
  workspaceSnapshotTag,
} from '../playgroundWorkspaceSnapshot.js';
import { createPlaygroundWorkspaceLink } from '../playgroundWorkspaceLink.js';

const packageRoot = resolve(fileURLToPath(new URL('../../', import.meta.url)));
const ASSET_ROOT = resolve(packageRoot, 'src', 'playgroundApp');
const BOM_HASH = 'sha256:0000000000000000000000000000000000000000000000000000000000000042';
const encoder = new TextEncoder();

const META = (overrides: Partial<WorkflowDesignerPlaygroundWorkspaceMeta> = {}):
WorkflowDesignerPlaygroundWorkspaceMeta => Object.freeze({
  revision: 7,
  hash: 'snapshot:deadbeefdeadbeef',
  watch: 'watcher' as const,
  writable: true,
  bomHash: BOM_HASH,
  label: 'vscode-remote://ssh-remote+box/profiles/demo',
  ...overrides,
});

const file = (path: string, body: string | Uint8Array) => Object.freeze({
  path,
  bytes: typeof body === 'string' ? encoder.encode(body) : body,
  hash: `sha256:${path}` as const,
});

const rawRequest = async (
  port: number,
  options: Readonly<{ method?: string; path?: string; headers?: Record<string, string>; body?: string }>,
): Promise<Readonly<{
  status: number;
  body: string;
  bytes: Buffer;
  setCookie: string | undefined;
  headers: Readonly<Record<string, string | undefined>>;
}>> =>
  await new Promise((settle, reject) => {
    const call = httpRequest({
      host: WORKFLOW_DESIGNER_PLAYGROUND_BIND_HOST,
      port,
      method: options.method ?? 'GET',
      path: options.path ?? '/',
      headers: { host: `${WORKFLOW_DESIGNER_PLAYGROUND_BIND_HOST}:${port}`, ...options.headers },
    }, response => {
      const chunks: Buffer[] = [];
      response.on('data', chunk => void chunks.push(chunk as Buffer));
      response.on('end', () => {
        const bytes = Buffer.concat(chunks);
        settle({
          status: response.statusCode ?? 0,
          body: bytes.toString('utf8'),
          bytes,
          setCookie: response.headers['set-cookie']?.[0],
          headers: response.headers as Readonly<Record<string, string | undefined>>,
        });
      });
    });
    call.on('error', reject);
    if (options.body !== undefined) call.write(options.body);
    call.end();
  });

/** Mints a token and exchanges it, answering the session cookie a real browser would then hold. */
const establishSession = async (
  server: Readonly<{ port: number; mintToken(): string }>,
): Promise<string> => {
  const token = server.mintToken();
  const bootstrapped = await rawRequest(server.port, {
    method: 'POST',
    path: '/session/bootstrap',
    headers: {
      'content-type': 'application/json',
      origin: `http://${WORKFLOW_DESIGNER_PLAYGROUND_BIND_HOST}:${server.port}`,
    },
    body: JSON.stringify({ token }),
  });
  expect(bootstrapped.status).toBe(200);
  return bootstrapped.setCookie?.split(';')[0] ?? '';
};

describe('Story 4.2 v2 — framing, capping and atomic reassembly are pure decisions', () => {
  test('[P0] a multi-megabyte member chunks across frames and reassembles byte-identically', () => {
    // Deliberately over four chunks AND under the per-member cap, so this row exercises framing
    // rather than the oversize branch beneath it.
    const big = new Uint8Array(MAX_FRAME_CHUNK_BYTES * 4 + 17);
    for (let at = 0; at < big.length; at += 1) big[at] = (at * 31) & 255;
    const frames = encodeWorkspacePush({ files: [file('designer.yaml', big)] }, META());
    expect(frames.length).toBeGreaterThan(4);
    expect(frames.every(frame => decodeBase64(frame.chunk)!.byteLength <= MAX_FRAME_CHUNK_BYTES)).toBe(true);
    expect(frames.map(frame => frame.seq)).toEqual(frames.map((_, at) => at));

    const assembler = createWorkspaceFrameAssembler();
    for (const frame of frames.slice(0, -1)) expect(assembler.accept(frame)).toBe('partial');
    const completed = assembler.accept(frames[frames.length - 1]!);
    expect(completed).not.toBe('partial');
    const snapshot = (completed as { snapshot: ReturnType<typeof lookupMember> extends never ? never : never }) as unknown as
      Parameters<typeof lookupMember>[0] extends infer _ ? { snapshot: NonNullable<Parameters<typeof lookupMember>[0]> } : never;
    // ⛔ Compared as BYTES by hand rather than with `toEqual`: a structural deep-equal over 800 K
    // elements costs seconds and proves nothing extra.
    const roundTripped = lookupMember(snapshot.snapshot, 'designer.yaml')!;
    expect(roundTripped.byteLength).toBe(big.byteLength);
    expect(Buffer.from(roundTripped).equals(Buffer.from(big))).toBe(true);
    expect(snapshot.snapshot.meta.revision).toBe(7);
    expect(snapshot.snapshot.meta.watch).toBe('watcher');
  });

  test('[P0] a partial run is DISCARDED by a fresh seq:0 and never half-swapped', () => {
    const first = encodeWorkspacePush(
      { files: [file('designer.yaml', 'x'.repeat(MAX_FRAME_CHUNK_BYTES * 2))] },
      META({ revision: 1, hash: 'snapshot:one' }),
    );
    const second = encodeWorkspacePush(
      { files: [file('designer.yaml', 'second')] },
      META({ revision: 2, hash: 'snapshot:two' }),
    );
    const assembler = createWorkspaceFrameAssembler();
    expect(assembler.accept(first[0]!)).toBe('partial');
    // The parent restarted mid-run. The incomplete first run contributes NOTHING.
    const completed = assembler.accept(second[0]!) as { snapshot: { meta: { revision: number | null } } };
    expect(completed.snapshot.meta.revision).toBe(2);
    expect(new TextDecoder().decode(lookupMember(
      completed.snapshot as unknown as Parameters<typeof lookupMember>[0],
      'designer.yaml',
    ))).toBe('second');

    // And a frame out of order is refused rather than merged.
    const fresh = createWorkspaceFrameAssembler();
    expect(fresh.accept(first[1]!)).toBe('discarded');
    expect(fresh.accept({ type: 'workspace', seq: 0 })).toBe('discarded');
  });

  test('[P0] an oversize member is EXCLUDED and marked, never truncated', () => {
    const huge = new Uint8Array(MAX_MEMBER_BYTES + 1);
    const frames = encodeWorkspacePush(
      { files: [file('designer.yaml', 'ok'), file('samples/huge.yaml', huge)] },
      META(),
    );
    const assembler = createWorkspaceFrameAssembler();
    let settled: unknown = 'partial';
    for (const frame of frames) settled = assembler.accept(frame);
    const snapshot = (settled as { snapshot: Parameters<typeof lookupMember>[0] }).snapshot!;
    const oversize = snapshot.members.find(member => member.path === 'samples/huge.yaml')!;
    expect(oversize.oversize).toBe(true);
    expect(oversize.bytes).toBe(MAX_MEMBER_BYTES + 1);
    // ⛔ ABSENT from the data map rather than present and short: a truncated YAML document is a
    // syntactically valid prefix, which is the one failure worse than an honest absence.
    expect(lookupMember(snapshot, 'samples/huge.yaml')).toBeUndefined();
    expect(lookupMember(snapshot, 'designer.yaml')).toBeDefined();
  });

  test('[P0] a traversal string is a key that is not in the map — no arithmetic, no guard', () => {
    const frames = encodeWorkspacePush({ files: [file('designer.yaml', 'ok')] }, META());
    const assembler = createWorkspaceFrameAssembler();
    let settled: unknown;
    for (const frame of frames) settled = assembler.accept(frame);
    const snapshot = (settled as { snapshot: Parameters<typeof lookupMember>[0] }).snapshot!;
    for (const attempt of [
      '../../etc/passwd',
      '/etc/passwd',
      '..\\..\\windows\\win.ini',
      'designer.yaml/../designer.yaml',
      '%2e%2e%2fdesigner.yaml',
    ]) {
      expect(lookupMember(snapshot, attempt), attempt).toBeUndefined();
    }
  });

  test('[P0] the snapshot tag is deterministic over the canonical member table', () => {
    const members = [
      { path: 'samples/a.yaml', hash: 'sha256:a' },
      { path: 'designer.yaml', hash: 'sha256:d' },
    ];
    expect(workspaceSnapshotTag(3, members)).toBe(workspaceSnapshotTag(3, [...members].reverse()));
    expect(workspaceSnapshotTag(3, members)).not.toBe(workspaceSnapshotTag(4, members));
    expect(workspaceSnapshotTag(3, members))
      .not.toBe(workspaceSnapshotTag(3, [{ path: 'designer.yaml', hash: 'sha256:other' }]));
  });

  test('[P0] base64 survives every byte value, and malformed input is refused rather than guessed', () => {
    const every = new Uint8Array(256);
    for (let at = 0; at < 256; at += 1) every[at] = at;
    expect(decodeBase64(encodeBase64(every))).toEqual(every);
    expect(decodeBase64('!!!!')).toBeUndefined();
  });

  ;
});

describe('Story 4.2 v2 — the gate decides workspace routes BEFORE any snapshot is read', () => {
  test('[P0] a pre-session, foreign-Origin or bad-Host /workspace/* request is 403 with body {}', async () => {
    const server = await startPlaygroundBridgeServer({ assetRoot: ASSET_ROOT, bomHash: BOM_HASH });
    try {
      // The snapshot is PRESENT, so a route that read it before the gate would answer with data.
      for (const frame of encodeWorkspacePush({ files: [file('designer.yaml', 'secret')] }, META())) {
        server.acceptWorkspaceFrame(frame);
      }
      expect(server.workspaceSnapshot()).toBeDefined();

      for (const [row, options] of [
        ['session-missing', { path: '/workspace/manifest' }],
        ['session-missing', { path: '/workspace/file?path=designer.yaml' }],
        ['session-missing', { path: '/workspace/changes?since=none' }],
        ['session-missing', { method: 'POST', path: '/workspace/save', body: '{}' }],
        ['host-invalid', { path: '/workspace/manifest', headers: { host: 'evil.test' } }],
      ] as const) {
        const answered = await rawRequest(server.port, options as never);
        expect(answered.status, row).toBe(403);
        expect(answered.body, row).toBe('{}');
        expect(answered.body).not.toContain('secret');
      }

      const session = await establishSession(server);
      const foreign = await rawRequest(server.port, {
        path: '/workspace/manifest',
        headers: { cookie: session, origin: 'http://attacker.example' },
      });
      expect(foreign.status).toBe(403);
      expect(foreign.body).toBe('{}');
    } finally {
      await server.close();
    }
  });

  test('[P0] the gate ordering itself is unchanged — Host before Origin before session', () => {
    // Asserted against the PURE function, so the transport above cannot pass by re-implementing it.
    const base = {
      boundHost: '127.0.0.1:1234',
      method: 'GET',
      url: '/workspace/manifest',
      now: 0,
      tokens: [],
      sessions: [],
    };
    expect(evaluateBridgeRequest({ ...base, headers: { host: 'evil.test', origin: 'http://attacker.example' } }))
      .toMatchObject({ kind: 'rejected', status: 403, reason: 'host-invalid', body: '{}' });
    expect(evaluateBridgeRequest({ ...base, headers: { host: '127.0.0.1:1234', origin: 'http://attacker.example' } }))
      .toMatchObject({ reason: 'origin-invalid' });
    expect(evaluateBridgeRequest({ ...base, headers: { host: '127.0.0.1:1234' } }))
      .toMatchObject({ reason: 'session-missing' });
    // And with a session it is an ASSET decision, which is what the child then dispatches on.
    expect(evaluateBridgeRequest({
      ...base,
      headers: { host: '127.0.0.1:1234', cookie: `${WORKFLOW_DESIGNER_PLAYGROUND_SESSION_COOKIE}=live` },
      sessions: [{ value: 'live', issuedAt: 0, ttlMs: 1_000 }],
    })).toMatchObject({ kind: 'asset', assetPath: 'workspace/manifest' });
  });
});

describe('Story 4.2 v2 — the bridge serves the pushed workspace and nothing else', () => {
  test('[P0] manifest, member bytes, unknown key, traversal and no-folder, over a real socket', async () => {
    const server = await startPlaygroundBridgeServer({ assetRoot: ASSET_ROOT, bomHash: BOM_HASH });
    try {
      const session = await establishSession(server);

      // ⛔ No folder open yet: 409 with a BOUNDED reason, and no workspace data of any kind.
      const unavailable = await rawRequest(server.port, {
        path: '/workspace/manifest', headers: { cookie: session },
      });
      expect(unavailable.status).toBe(409);
      expect(JSON.parse(unavailable.body)).toEqual({ reason: 'workspace-unavailable' });

      const profile = 'schemaVersion: 1\n';
      for (const frame of encodeWorkspacePush(
        { files: [file('designer.yaml', profile), file('samples/order-sync.yaml', '{"id":"order-sync"}')] },
        META(),
      )) server.acceptWorkspaceFrame(frame);

      const manifest = await rawRequest(server.port, {
        path: '/workspace/manifest', headers: { cookie: session },
      });
      expect(manifest.status).toBe(200);
      const body = JSON.parse(manifest.body) as Record<string, unknown>;
      expect(body.revision).toBe(7);
      expect(body.watch).toBe('watcher');
      expect(body.bomHash).toBe(BOM_HASH);
      // ⛔ The opaque root, never an `fsPath`. A remote root has no local path at all.
      expect(body.label).toBe('vscode-remote://ssh-remote+box/profiles/demo');
      expect((body.members as readonly { path: string }[]).map(member => member.path))
        .toEqual(['designer.yaml', 'samples/order-sync.yaml']);

      const member = await rawRequest(server.port, {
        path: '/workspace/file?path=designer.yaml', headers: { cookie: session },
      });
      expect(member.status).toBe(200);
      expect(member.bytes.toString('utf8')).toBe(profile);
      expect(member.headers['content-type']).toBe('application/octet-stream');
      expect(member.headers['cache-control']).toBe('no-store');
      expect(member.headers['x-content-type-options']).toBe('nosniff');

      for (const attempt of [
        '../../etc/passwd',
        '%2E%2E%2F%2E%2E%2Fetc%2Fpasswd',
        'designer.yaml%00',
        'nothing-here.yaml',
      ]) {
        const refused = await rawRequest(server.port, {
          path: `/workspace/file?path=${attempt}`, headers: { cookie: session },
        });
        expect(refused.status, attempt).toBe(404);
        expect(refused.body, attempt).toBe('{}');
      }
    } finally {
      await server.close();
    }
  });

  test('[P0] the release reload probe observes a real state move when the edit is published before its first member read', async () => {
    const probe = createRequire(import.meta.url)(
      resolve(packageRoot, 'scripts/lib/playgroundReloadSmoke.cjs'),
    ).probePlaygroundReload as (vscode: unknown, options: unknown) => Promise<Record<string, unknown>>;
    const server = await startPlaygroundBridgeServer({ assetRoot: ASSET_ROOT, bomHash: BOM_HASH });
    try {
      const session = await establishSession(server);
      const publish = (revision: number, body: Uint8Array): void => {
        for (const frame of encodeWorkspacePush(
          { files: [file('designer.yaml', body)] },
          META({ revision, hash: `snapshot:${revision}` }),
        )) server.acceptWorkspaceFrame(frame);
      };
      let body: Uint8Array = encoder.encode('schemaVersion: 1\n');
      publish(7, body);
      const proof = await probe({
        Uri: { joinPath: (_root: unknown, ...parts: string[]) => parts.join('/') },
        workspace: { fs: {
          readFile: async () => body,
          writeFile: async (_uri: unknown, bytes: Uint8Array) => {
            body = bytes;
            // A real already-adopted snapshot, not a mocked change-channel response.
            publish(8, body);
          },
        } },
      }, {
        call: (options: Parameters<typeof rawRequest>[1]) => rawRequest(server.port, options),
        session,
        folderRoot: 'fixture-root',
      });
      expect(proof).toMatchObject({
        proven: true, beforeState: '7:snapshot:7', afterState: '8:snapshot:8',
        beforeRevision: 7, afterRevision: 8, stateMoves: 1,
      });
      const delivered = await rawRequest(server.port, {
        path: '/workspace/file?path=designer.yaml', headers: { cookie: session },
      });
      expect(delivered.status).toBe(200);
      expect(delivered.bytes.equals(Buffer.from(body))).toBe(true);
    } finally {
      await server.close();
    }
  });

  test('[P0] a watcher-driven refresh pushes a new revision that /workspace/changes returns', async () => {
    const server = await startPlaygroundBridgeServer({ assetRoot: ASSET_ROOT, bomHash: BOM_HASH });
    try {
      const session = await establishSession(server);
      const push = (revision: number, body: string): void => {
        for (const frame of encodeWorkspacePush(
          { files: [file('designer.yaml', body)] },
          META({ revision, hash: `snapshot:${revision}` }),
        )) server.acceptWorkspaceFrame(frame);
      };
      push(7, 'first');

      // The browser's long-poll, parked on the revision it is holding...
      const parked = rawRequest(server.port, {
        path: '/workspace/changes?since=7%3Asnapshot%3A7', headers: { cookie: session },
      });
      // ...and the watcher-driven push that releases it.
      await new Promise(settle => setTimeout(settle, 25));
      push(8, 'second');
      const answered = await parked;
      expect(answered.status).toBe(200);
      expect(JSON.parse(answered.body)).toMatchObject({ changed: true, revision: 8 });

      const refetched = await rawRequest(server.port, {
        path: '/workspace/file?path=designer.yaml', headers: { cookie: session },
      });
      expect(refetched.bytes.toString('utf8')).toBe('second');
    } finally {
      await server.close();
    }
  });
});

/**
 * A Story 2.8 save session double that COUNTS its writes.
 *
 * ⛔ Counting is the point. "Nothing is written through `workspace.fs`" is the acceptance criterion;
 * asserting the response status alone would pass over a bridge that answered 409 after committing.
 */
const fakeSession = (initialRevision: number) => {
  const writes: string[] = [];
  let published = initialRevision;
  let active = { snapshot: { revision: initialRevision }, files: [] as unknown[] };
  let conflict: string | undefined;
  let status = 'saved';
  return {
    writes,
    advancePublished: () => { published += 1; },
    getView: () => ({
      status,
      active,
      actions: status === 'conflict' ? ['reload', 'overwrite'] : [],
      ...(conflict === undefined ? {} : { confirmation: conflict }),
      diagnostics: status === 'conflict'
        ? [{
          code: 'DESIGNER_PROFILE_FOLDER_SNAPSHOT_STALE',
          safeMessage: 'The published profile folder changed before this save could be committed.',
          safeDetails: { expectedRevision: active.snapshot.revision, currentRevision: published },
        }]
        : [],
    }),
    save: async (candidate: readonly { path: string }[]) => {
      if (published !== active.snapshot.revision) {
        status = 'conflict';
        conflict = 'profile-folder-conflict-1-1';
        return fakeSession_view(status, active, conflict, published);
      }
      for (const member of candidate) writes.push(member.path);
      published += 1;
      active = { snapshot: { revision: published }, files: [] };
      status = 'saved';
      conflict = undefined;
      return fakeSession_view(status, active, conflict, published);
    },
    resolve: async (input: { action: string; confirmation?: string }) => {
      if (input.action === 'overwrite') {
        // ⛔ SINGLE USE. A replay after the token is spent is `CONFIRMATION_INVALID`, Epic 2's code.
        if (conflict === undefined || input.confirmation !== conflict) {
          status = 'conflict';
          return {
            status: 'conflict',
            active,
            actions: ['reload'],
            diagnostics: [{
              code: 'DESIGNER_PROFILE_FOLDER_CONFIRMATION_INVALID',
              safeMessage: 'The overwrite confirmation is invalid, expired, or already used.',
              safeDetails: {},
            }],
          };
        }
        conflict = undefined;
        writes.push('designer.yaml');
        published += 1;
        active = { snapshot: { revision: published }, files: [] };
        status = 'saved';
        return fakeSession_view(status, active, undefined, published);
      }
      active = { snapshot: { revision: published }, files: [] };
      status = 'saved';
      conflict = undefined;
      return fakeSession_view(status, active, undefined, published);
    },
    refresh: async () => fakeSession_view(status, active, conflict, published),
    dispose: () => undefined,
  };
};

const fakeSession_view = (
  status: string,
  active: { snapshot: { revision: number } },
  confirmation: string | undefined,
  published: number,
) => ({
  status,
  active,
  actions: status === 'conflict' ? ['reload', 'overwrite'] : [],
  ...(confirmation === undefined ? {} : { confirmation }),
  diagnostics: status === 'conflict'
    ? [{
      code: 'DESIGNER_PROFILE_FOLDER_SNAPSHOT_STALE',
      safeMessage: 'The published profile folder changed before this save could be committed.',
      safeDetails: { expectedRevision: active.snapshot.revision, currentRevision: published },
    }]
    : [],
});

const linkFor = (session: ReturnType<typeof fakeSession> | undefined, writable = true) => {
  const pushed: { meta: WorkflowDesignerPlaygroundWorkspaceMeta }[] = [];
  const result = {
    ok: true,
    root: { toString: () => 'vscode-vfs://host/profiles/demo' },
    writable,
    capability: { workspaceFs: true, writable, trusted: true },
    view: {},
    active: { files: [file('designer.yaml', 'body')], snapshot: { revision: 7, files: {} } },
    actions: [],
    ...(session === undefined ? {} : { session }),
    diagnostics: [],
  };
  const link = createPlaygroundWorkspaceLink({
    folderBridge: { current: () => result as never },
    pushWorkspace: async (_loaded, meta) => void pushed.push({ meta }),
    bomHash: BOM_HASH,
    setInterval: () => undefined,
    clearInterval: () => undefined,
  });
  return { link, pushed, result };
};

describe('Story 4.2 v2 — restart, body refusals and cookie scope', () => {
  test('[P0] a disposed link forgets what it published, so a RESTARTED child is pushed to', async () => {
    /**
     * ⛔ REGRESSION. `lastPublished` is a statement about what THIS CHILD has been told. `dispose()`
     * cleared only the timer, so after `stopPlayground` + `startPlayground` the de-duplication key
     * still named the identity pushed to the DEAD child: `publish()` early-returned, the new child
     * kept its empty snapshot, and every `/workspace/*` route answered `409 workspace-unavailable`
     * until the folder happened to change.
     */
    const { link, pushed } = linkFor(fakeSession(7));

    expect(await link.publish()).toBeDefined();
    expect(pushed).toHaveLength(1);
    // Unchanged folder, same child: correctly de-duplicated.
    await link.publish();
    expect(pushed).toHaveLength(1);

    link.dispose();

    // A NEW child, same unchanged folder: it has never been told anything, so it must be told.
    await link.publish();
    expect(pushed).toHaveLength(2);
    expect(pushed[1]!.meta).toEqual(pushed[0]!.meta);
  });

  test('[P0] a malformed save body inside the ceiling is NOT reported as oversize', async () => {
    /**
     * ⛔ REGRESSION. `readBody` collapsed "over the limit" and "not valid JSON" into one
     * `undefined`, so a 200-byte body that was simply not a save request came back as
     * `workspace-oversize` — a closed-enum reason naming the one cause it demonstrably did not
     * have.
     */
    const server = await startPlaygroundBridgeServer({
      assetRoot: ASSET_ROOT,
      bomHash: BOM_HASH,
      requestSave: async () => Object.freeze({
        type: 'workspaceSaveResult' as const, id: 1, status: 'saved' as const,
      }),
    });
    try {
      const session = await establishSession(server);
      for (const frame of encodeWorkspacePush(
        { files: [file('designer.yaml', 'schemaVersion: 1\n')] },
        META(),
      )) server.acceptWorkspaceFrame(frame);

      const headers = {
        cookie: session,
        'content-type': 'application/json',
        origin: `http://${WORKFLOW_DESIGNER_PLAYGROUND_BIND_HOST}:${server.port}`,
      };
      const malformed = await rawRequest(server.port, {
        method: 'POST', path: '/workspace/save', headers, body: 'not json at all',
      });
      expect(malformed.status).toBe(409);
      expect(JSON.parse(malformed.body)).toEqual({ reason: 'workspace-malformed' });

      // Well-formed JSON that is not a save request is the same answer, for the same reason.
      const shapeless = await rawRequest(server.port, {
        method: 'POST', path: '/workspace/save', headers, body: JSON.stringify({ members: 'no' }),
      });
      expect(shapeless.status).toBe(409);
      expect(JSON.parse(shapeless.body)).toEqual({ reason: 'workspace-malformed' });

      // ⛔ AND THE OVERSIZE BRANCH STILL ANSWERS OVERSIZE.
      const huge = await rawRequest(server.port, {
        method: 'POST',
        path: '/workspace/save',
        headers,
        body: JSON.stringify({ members: [{ path: 'designer.yaml', data: 'A'.repeat(MAX_SAVE_BODY_BYTES) }] }),
      });
      expect(huge.status).toBe(409);
      expect(JSON.parse(huge.body)).toEqual({ reason: 'workspace-oversize' });
    } finally {
      await server.close();
    }
  });

  test('[P0] the session cookie is Secure when the bridge was reached over HTTPS, and only then', async () => {
    /**
     * ⛔ `trustForwardedUri` admits `https://` authorities — Coder, Remote-SSH and vscode.dev
     * tunnels are the whole reason the forwarding path exists — and over those the session cookie
     * is a full-authority credential on a public name. Without `Secure` one downgraded request
     * leaks it in clear text. It stays absent on plain loopback, where a dropped cookie would look
     * exactly like a broken gate.
     */
    const server = await startPlaygroundBridgeServer({ assetRoot: ASSET_ROOT, bomHash: BOM_HASH });
    try {
      const loopback = await rawRequest(server.port, {
        method: 'POST',
        path: '/session/bootstrap',
        headers: {
          'content-type': 'application/json',
          origin: `http://${WORKFLOW_DESIGNER_PLAYGROUND_BIND_HOST}:${server.port}`,
        },
        body: JSON.stringify({ token: server.mintToken() }),
      });
      expect(loopback.status).toBe(200);
      expect(loopback.setCookie).toMatch(/HttpOnly/);
      expect(loopback.setCookie).toMatch(/SameSite=Strict/);
      expect(loopback.setCookie).not.toMatch(/Secure/);

      const forwarded = `https://playground.coder.example`;
      server.trustForwardedUri(forwarded);
      const tunnelled = await rawRequest(server.port, {
        method: 'POST',
        path: '/session/bootstrap',
        headers: {
          'content-type': 'application/json',
          origin: forwarded,
          'x-forwarded-proto': 'https',
        },
        body: JSON.stringify({ token: server.mintToken() }),
      });
      expect(tunnelled.status).toBe(200);
      expect(tunnelled.setCookie).toMatch(/Secure/);
      expect(tunnelled.setCookie).toMatch(/HttpOnly/);
    } finally {
      await server.close();
    }
  });
});

describe('Story 4.2 v2 — the save RPC keeps the compare-and-swap inside Epic 2', () => {
  test('[P0] a stale save answers conflict carrying SNAPSHOT_STALE and writes nothing', async () => {
    const session = fakeSession(7);
    const { link } = linkFor(session);
    // An AI client committed revision 8 first.
    session.advancePublished();

    const answered = await link.onSave({
      expectedRevision: 7,
      members: [{ path: 'designer.yaml', data: encodeBase64(encoder.encode('mine')) }],
    });

    expect(answered.status).toBe('conflict');
    expect(session.writes).toEqual([]);
    expect(answered.view?.actions).toEqual(['reload', 'overwrite']);
    expect(answered.view?.confirmation).toBe('profile-folder-conflict-1-1');
    const stale = answered.view?.diagnostics[0]!;
    expect(stale.code).toBe('DESIGNER_PROFILE_FOLDER_SNAPSHOT_STALE');
    // ⛔ The Epic 2 details, VERBATIM. Nothing here re-derives them.
    expect(stale.safeDetails).toMatchObject({ expectedRevision: 7, currentRevision: 8 });
  });

  test('[P0] the confirmed overwrite commits exactly one revision, and a replay is refused', async () => {
    const session = fakeSession(7);
    const { link } = linkFor(session);
    session.advancePublished();
    const conflicted = await link.onSave({
      expectedRevision: 7,
      members: [{ path: 'designer.yaml', data: encodeBase64(encoder.encode('mine')) }],
    });
    const confirmation = conflicted.view!.confirmation!;

    const committed = await link.onSave({ expectedRevision: 7, members: [], confirmation });
    expect(committed.status).toBe('saved');
    expect(session.writes).toEqual(['designer.yaml']);
    expect(committed.view?.revision).toBe(9);

    // ⛔ REPLAYED. The token is single-use, and the refusal is Epic 2's own code.
    const replayed = await link.onSave({ expectedRevision: 7, members: [], confirmation });
    expect(replayed.status).toBe('conflict');
    expect(replayed.view?.diagnostics[0]?.code).toBe('DESIGNER_PROFILE_FOLDER_CONFIRMATION_INVALID');
    expect(session.writes).toEqual(['designer.yaml']);
  });

  test('[P0] a read-only or untrusted host refuses the save STRUCTURALLY — there is no session', async () => {
    const { link } = linkFor(undefined, false);
    const answered = await link.onSave({ expectedRevision: 7, members: [] });
    expect(answered).toEqual({ status: 'refused', reason: 'workspace-read-only' });
    expect((await link.publish())?.watch).toBe('refresh-only');
  });

  test('[P0] a writable open with a live session reports watch:"watcher" and pushes the opaque root', async () => {
    const session = fakeSession(7);
    const { link, pushed } = linkFor(session);
    const meta = await link.publish();
    expect(meta?.watch).toBe('watcher');
    expect(meta?.writable).toBe(true);
    expect(meta?.label).toBe('vscode-vfs://host/profiles/demo');
    expect(meta?.bomHash).toBe(BOM_HASH);
    expect(pushed).toHaveLength(1);
    // ⛔ An unchanged workspace is not re-pushed: the sampler runs twice a second.
    await link.publish();
    expect(pushed).toHaveLength(1);
  });

  test('[P0] the bridge refuses a save when no folder is open, and never asks the host', async () => {
    const server = await startPlaygroundBridgeServer({ assetRoot: ASSET_ROOT, bomHash: BOM_HASH });
    try {
      const session = await establishSession(server);
      const refused = await rawRequest(server.port, {
        method: 'POST',
        path: '/workspace/save',
        headers: {
          cookie: session,
          'content-type': 'application/json',
          origin: `http://${WORKFLOW_DESIGNER_PLAYGROUND_BIND_HOST}:${server.port}`,
        },
        body: JSON.stringify({ expectedRevision: 1, members: [] }),
      });
      expect(refused.status).toBe(409);
      expect(JSON.parse(refused.body)).toEqual({ reason: 'workspace-unavailable' });
    } finally {
      await server.close();
    }
  });

  test('[P0] a read-only push makes POST /workspace/save a 409 workspace-read-only', async () => {
    let asked = 0;
    const server = await startPlaygroundBridgeServer({
      assetRoot: ASSET_ROOT,
      bomHash: BOM_HASH,
      requestSave: async () => {
        asked += 1;
        return { type: 'workspaceSaveResult', id: 0, status: 'saved' };
      },
    });
    try {
      const session = await establishSession(server);
      for (const frame of encodeWorkspacePush(
        { files: [file('designer.yaml', 'body')] },
        META({ writable: false, watch: 'refresh-only' }),
      )) server.acceptWorkspaceFrame(frame);

      const refused = await rawRequest(server.port, {
        method: 'POST',
        path: '/workspace/save',
        headers: {
          cookie: session,
          'content-type': 'application/json',
          origin: `http://${WORKFLOW_DESIGNER_PLAYGROUND_BIND_HOST}:${server.port}`,
        },
        body: JSON.stringify({ expectedRevision: 1, members: [] }),
      });
      expect(refused.status).toBe(409);
      expect(JSON.parse(refused.body)).toEqual({ reason: 'workspace-read-only' });
      // ⛔ The extension host was never asked. A refusal that still ran the RPC would be a write
      // decision taken on a host that has no session to take it with.
      expect(asked).toBe(0);
      // The manifest still serves — read-only is not unavailable.
      const manifest = await rawRequest(server.port, {
        path: '/workspace/manifest', headers: { cookie: session },
      });
      expect(manifest.status).toBe(200);
      expect(JSON.parse(manifest.body)).toMatchObject({ writable: false, watch: 'refresh-only' });
    } finally {
      await server.close();
    }
  });

  test('[P0] a conflict from the host travels to the browser as 409 with the view intact', async () => {
    const server = await startPlaygroundBridgeServer({
      assetRoot: ASSET_ROOT,
      bomHash: BOM_HASH,
      requestSave: async () => ({
        type: 'workspaceSaveResult' as const,
        id: 0,
        status: 'conflict' as const,
        view: {
          status: 'conflict',
          revision: 8,
          actions: ['reload', 'overwrite'],
          confirmation: 'profile-folder-conflict-1-1',
          diagnostics: [{
            code: 'DESIGNER_PROFILE_FOLDER_SNAPSHOT_STALE',
            safeMessage: 'The published profile folder changed before this save could be committed.',
            safeDetails: { expectedRevision: 7, currentRevision: 8 },
          }],
        },
      }),
    });
    try {
      const session = await establishSession(server);
      for (const frame of encodeWorkspacePush({ files: [file('designer.yaml', 'body')] }, META())) {
        server.acceptWorkspaceFrame(frame);
      }
      const answered = await rawRequest(server.port, {
        method: 'POST',
        path: '/workspace/save',
        headers: {
          cookie: session,
          'content-type': 'application/json',
          origin: `http://${WORKFLOW_DESIGNER_PLAYGROUND_BIND_HOST}:${server.port}`,
        },
        body: JSON.stringify({
          expectedRevision: 7,
          members: [{ path: 'designer.yaml', data: encodeBase64(encoder.encode('mine')) }],
        }),
      });
      expect(answered.status).toBe(409);
      const body = JSON.parse(answered.body) as Record<string, never>;
      expect(body).toMatchObject({
        status: 'conflict',
        view: {
          actions: ['reload', 'overwrite'],
          confirmation: 'profile-folder-conflict-1-1',
        },
      });
      expect(JSON.stringify(body)).toContain('DESIGNER_PROFILE_FOLDER_SNAPSHOT_STALE');
    } finally {
      await server.close();
    }
  });
});
