/**
 * Story 4.2 — the playground bridge, start to reap.
 *
 * Three layers, deliberately, because each one can be wrong on its own:
 *
 *  1. **The policy**, pure — every row of the I/O matrix decided without a socket.
 *  2. **A real child server**, bound on `127.0.0.1:0` — the same rows answered over real HTTP, so a
 *     transport that never consults the policy cannot pass by agreeing with it in unit tests.
 *  3. **The lifecycle and the command surface**, over deterministic clock/entropy/spawn ports —
 *     AD-38 §3's timings proved without a single `setTimeout`, and the `asExternalUri` →
 *     `openExternal` hand-off proved against a stub whose forwarded authority is NOT loopback.
 */
import { request as httpRequest } from 'node:http';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import {
  WORKFLOW_DESIGNER_PLAYGROUND_BIND_HOST,
  WORKFLOW_DESIGNER_PLAYGROUND_RESTART_DELAYS_MS,
  WORKFLOW_DESIGNER_PLAYGROUND_SESSION_COOKIE,
  WORKFLOW_DESIGNER_PLAYGROUND_SHUTDOWN_LADDER,
  WORKFLOW_DESIGNER_PLAYGROUND_START_TIMEOUT_MS,
  WORKFLOW_DESIGNER_PLAYGROUND_TOKEN_TTL_MS,
  activateWorkflowDesignerExtension,
  buildBootstrapUri,
  createWorkflowDesignerPlaygroundLifecycle,
  deactivateWorkflowDesignerExtension,
  evaluateBridgeRequest,
  jitteredRestartDelay,
  registerWorkflowDesignerShutdownHook,
  setWorkflowDesignerPlaygroundRunning,
  type WorkflowDesignerPlaygroundChild,
  type WorkflowDesignerPlaygroundReadiness,
  type WorkflowDesignerPlaygroundTokenRecord,
} from '../index.js';
import { startPlaygroundBridgeServer } from '../playgroundBridgeServer.node.js';
import * as vscode from 'vscode';

type Row = Readonly<Record<string, unknown>>;
type Disposable = Readonly<{ dispose(): unknown }>;

const packageRoot = resolve(fileURLToPath(new URL('../../', import.meta.url)));
const BOM_HASH = 'sha256:0000000000000000000000000000000000000000000000000000000000000042';

const vscodeStub = vscode as unknown as Readonly<{
  __reset(): void;
  __ui(): Readonly<{
    executed: readonly Readonly<{ command: string; args: readonly unknown[] }>[];
    opened: readonly string[];
    externalised: readonly string[];
  }>;
  Uri: Readonly<{ file(path: string): unknown }>;
  commands: Readonly<{ executeCommand(command: string, ...args: unknown[]): Promise<unknown> }>;
}>;

const extensionContext = (): Row => ({
  subscriptions: [] as Disposable[],
  extensionUri: vscodeStub.Uri.file(packageRoot),
  extension: {
    id: 'beehexa-corp.workflow-designer-vscode',
    packageJSON: JSON.parse(readFileSync(resolve(packageRoot, 'package.json'), 'utf8')) as Row,
  },
});

const tokenRecord = (
  overrides: Partial<WorkflowDesignerPlaygroundTokenRecord> = {},
): WorkflowDesignerPlaygroundTokenRecord => Object.freeze({
  tokenId: 'token-1',
  token: 'a-minted-single-use-token',
  issuedAt: 1_000,
  ttlMs: WORKFLOW_DESIGNER_PLAYGROUND_TOKEN_TTL_MS,
  spent: false,
  ...overrides,
});

const BOUND_HOST = '127.0.0.1:41234';
const bootstrapFacts = (overrides: Row = {}) => ({
  boundHost: BOUND_HOST,
  method: 'POST',
  url: '/session/bootstrap',
  headers: { host: BOUND_HOST, origin: `http://${BOUND_HOST}` },
  now: 1_000,
  tokens: [tokenRecord()],
  sessions: [],
  body: { token: 'a-minted-single-use-token' },
  ...overrides,
});

describe('Story 4.2 — the playground bridge decides every request before it touches a socket', () => {
  test('[P0] a valid same-origin bootstrap is accepted exactly once', () => {
    const decision = evaluateBridgeRequest(bootstrapFacts());

    expect(decision).toEqual({ kind: 'bootstrap', status: 200, tokenId: 'token-1' });
  });

  test('[P0] every rejection row answers 403 with an empty body and one bounded reason', () => {
    const rows: readonly (readonly [string, Row])[] = [
      ['host-invalid', bootstrapFacts({ headers: { host: 'evil.test', origin: `http://${BOUND_HOST}` } })],
      ['origin-invalid', bootstrapFacts({ headers: { host: BOUND_HOST, origin: 'http://attacker.example' } })],
      ['token-expired', bootstrapFacts({ now: 1_000 + WORKFLOW_DESIGNER_PLAYGROUND_TOKEN_TTL_MS })],
      ['token-reused', bootstrapFacts({ tokens: [tokenRecord({ spent: true })] })],
      ['token-unknown', bootstrapFacts({ body: { token: 'never-minted-here' } })],
      ['session-missing', bootstrapFacts({ method: 'GET', url: '/', body: undefined })],
    ];

    for (const [reason, facts] of rows) {
      const decision = evaluateBridgeRequest(facts as never);
      expect(decision, reason).toEqual(expect.objectContaining({
        kind: 'rejected',
        status: 403,
        code: 'DESIGNER_PLAYGROUND_BRIDGE_REQUEST_REJECTED',
        reason,
        body: '{}',
      }));
      const serialised = JSON.stringify(decision);
      // ⛔ The whole rejection, diagnostic included, is swept for the inputs it saw. A reason is a
      // closed enum precisely so there is no field into which a header, a path or a token could go.
      for (const secret of [
        'a-minted-single-use-token', 'never-minted-here', 'evil.test', 'attacker.example', packageRoot,
      ]) expect(serialised, `${reason} leaked ${secret}`).not.toContain(secret);
      expect(serialised).not.toContain('Error');
    }
  });

  test('[P0] Host is checked BEFORE the token, so a rebinding request never reaches a comparison', () => {
    // Both wrong. The answer must name the host, because a token verdict for an off-origin request
    // is an oracle telling an attacker whether the token they guessed exists.
    const decision = evaluateBridgeRequest(bootstrapFacts({
      headers: { host: 'evil.test' },
      body: { token: 'never-minted-here' },
    }));

    expect(decision).toEqual(expect.objectContaining({ reason: 'host-invalid' }));
  });

  test('[P0] a session request serves an asset and a traversal is refused rather than normalised', () => {
    const session = 'session-value';
    const withSession = (url: string) => evaluateBridgeRequest(bootstrapFacts({
      method: 'GET',
      url,
      body: undefined,
      sessions: [{ value: session, issuedAt: 1_000, ttlMs: 60_000 }],
      headers: {
        host: BOUND_HOST,
        cookie: `${WORKFLOW_DESIGNER_PLAYGROUND_SESSION_COOKIE}=${session}`,
      },
    }) as never);

    expect(withSession('/')).toEqual({ kind: 'asset', status: 200, assetPath: 'index.html' });
    expect(withSession('/main.js')).toEqual({ kind: 'asset', status: 200, assetPath: 'main.js' });
    for (const escape of ['/../package.json', '/assets/../../package.json', '/%2e%2e/package.json']) {
      expect(withSession(escape), escape).toEqual(expect.objectContaining({ reason: 'path-invalid' }));
    }
  });

  test('[P0] the top-level navigation to /bootstrap is served WITHOUT a session (AC-1)', () => {
    // ⛔ This is the request a real user actually makes first, and it cannot have a cookie: the
    // document that obtains one is the thing being fetched. Routing it through the session gate
    // answered a blank 403, burned the one-time token into history, and was invisible to every test
    // that POSTed `/session/bootstrap` directly.
    const navigated = evaluateBridgeRequest(bootstrapFacts({
      method: 'GET',
      url: '/bootstrap',
      body: undefined,
      headers: { host: BOUND_HOST },
    }));

    expect(navigated).toEqual({ kind: 'document', status: 200 });
  });

  test('[P0] the forwarded authority VS Code answered with is accepted; an unknown one is not', () => {
    const forwarded = 'https://opaque-9f21.forwarded.test';
    const throughForwarding = (headers: Row) => evaluateBridgeRequest(bootstrapFacts({
      headers,
      forwardedAuthorities: [forwarded],
    }));

    // The Coder / Remote-SSH case: the browser loads from the public authority, so its `Host` and
    // its own same-origin `fetch` `Origin` are both that authority, not loopback.
    expect(throughForwarding({ host: 'opaque-9f21.forwarded.test', origin: forwarded }))
      .toEqual({ kind: 'bootstrap', status: 200, tokenId: 'token-1' });
    // Loopback keeps working alongside it.
    expect(throughForwarding({ host: BOUND_HOST, origin: `http://${BOUND_HOST}` }))
      .toEqual({ kind: 'bootstrap', status: 200, tokenId: 'token-1' });
    // ⛔ And an authority nobody forwarded to is still refused — this is an ALLOWLIST, not `*`, so
    // the DNS-rebinding resistance survives the relaxation.
    expect(throughForwarding({ host: 'evil.test', origin: 'https://evil.test' }))
      .toEqual(expect.objectContaining({ reason: 'host-invalid' }));
  });

  test('[P0] an expired session is refused exactly like an absent one', () => {
    const expired = evaluateBridgeRequest(bootstrapFacts({
      method: 'GET',
      url: '/',
      body: undefined,
      now: 1_000 + 60_000,
      sessions: [{ value: 'stale', issuedAt: 1_000, ttlMs: 60_000 }],
      headers: { host: BOUND_HOST, cookie: `${WORKFLOW_DESIGNER_PLAYGROUND_SESSION_COOKIE}=stale` },
    }));

    expect(expired).toEqual(expect.objectContaining({ reason: 'session-missing' }));
  });

  test('[P0] the bootstrap token travels in the fragment and nowhere else', () => {
    const uri = buildBootstrapUri('http://127.0.0.1:41234', 'the-token');

    expect(uri).toBe('http://127.0.0.1:41234/bootstrap#t=the-token');
    // Never the query and never the path: both reach the request line, which reaches access logs,
    // proxies and `Referer` — AD-37's "without persisting it in URL/history".
    expect(uri.split('#')[0]).not.toContain('the-token');
  });
});

/** One helper, because `fetch` will not let a test send a hostile `Host`. */
const rawRequest = async (
  port: number,
  options: Readonly<{ method?: string; path?: string; headers?: Record<string, string>; body?: string }>,
): Promise<Readonly<{
  status: number;
  body: string;
  setCookie: string | undefined;
  headers: Readonly<Record<string, string | undefined>>;
}>> =>
  new Promise((resolvePromise, rejectPromise) => {
    const call = httpRequest({
      host: WORKFLOW_DESIGNER_PLAYGROUND_BIND_HOST,
      port,
      method: options.method ?? 'GET',
      path: options.path ?? '/',
      headers: { host: `${WORKFLOW_DESIGNER_PLAYGROUND_BIND_HOST}:${port}`, ...options.headers },
    }, response => {
      let body = '';
      response.setEncoding('utf8');
      response.on('data', chunk => { body += chunk as string; });
      response.on('end', () => resolvePromise({
        status: response.statusCode ?? 0,
        body,
        setCookie: response.headers['set-cookie']?.[0],
        headers: response.headers as Readonly<Record<string, string | undefined>>,
      }));
    });
    call.on('error', rejectPromise);
    if (options.body !== undefined) call.write(options.body);
    call.end();
  });

describe('Story 4.2 — the real bridge server answers the same way over a real socket', () => {
  test('[P0] binds loopback on an OS-assigned port and completes one single-use exchange', async () => {
    const server = await startPlaygroundBridgeServer({
      // ⛔ `src/playgroundApp`, NOT `assets/playground`, and the difference is a BUILD DEPENDENCY.
      // `assets/playground/index.html` is COPIED there by `scripts/build.mjs`, so a spec that read it
      // would pass or fail on whether anybody had run a build — green on a developer's machine, and
      // on CI an assertion about an empty directory. The committed source of that copy is read
      // instead, so this scenario states the same fact from a file that always exists.
      assetRoot: resolve(packageRoot, 'src', 'playgroundApp'),
      bomHash: BOM_HASH,
    });
    try {
      // ⛔ Ephemeral, never a fixed port: AD-38 §4 forbids hard-coded parallel-test ports, and a
      // predictable port is a predictable target for the loopback attacker this bridge assumes.
      expect(server.port).toBeGreaterThan(0);

      const token = server.mintToken();
      const accepted = await rawRequest(server.port, {
        method: 'POST',
        path: '/session/bootstrap',
        headers: {
          'content-type': 'application/json',
          origin: `http://${WORKFLOW_DESIGNER_PLAYGROUND_BIND_HOST}:${server.port}`,
        },
        body: JSON.stringify({ token }),
      });
      expect(accepted.status).toBe(200);
      expect(accepted.setCookie).toMatch(/HttpOnly/);
      expect(accepted.setCookie).toMatch(/SameSite=Strict/);
      expect(accepted.setCookie).toMatch(/Path=\//);
      const session = accepted.setCookie?.split(';')[0] ?? '';

      // ⛔ The NAVIGATION, exactly as a browser makes it: no cookie, no Origin, the path the opened
      // URI actually points at. This is the request the bridge was unreachable through.
      const navigated = await rawRequest(server.port, { path: '/bootstrap' });
      expect(navigated.status).toBe(200);
      expect(navigated.body).toContain('location.hash');
      expect(navigated.body).toContain('Content-Security-Policy');

      // The session, not the token, is what serves content afterwards.
      //
      // ⚠️ RESTATED FOR STORY 4.2 v2, and the restatement is the point. `/` used to fall back to the
      // inline bootstrap document because `assets/playground/` was EMPTY — the story shipped the
      // bridge and no application. It now holds the packaged app, so `/` serves `index.html` and the
      // document that reads `location.hash` is only ever served at `/bootstrap`, which the assertion
      // above already covers. The security facts here are unchanged: a session is required, and the
      // asset is served under `nosniff` + `no-store`.
      const served = await rawRequest(server.port, { headers: { cookie: session } });
      expect(served.status).toBe(200);
      expect(served.body).toContain('id="bwd-root"');
      expect(served.headers['x-content-type-options']).toBe('nosniff');
      expect(served.headers['cache-control']).toBe('no-store');

      // A missing asset is a 404 with an empty body — NOT the bootstrap document under a
      // `<script>` request, which is a content-type confusion rather than a graceful degradation.
      const missing = await rawRequest(server.port, {
        path: '/not-a-packaged-asset.js', headers: { cookie: session },
      });
      expect(missing.status).toBe(404);
      expect(missing.body).toBe('{}');
      expect(missing.headers['x-content-type-options']).toBe('nosniff');

      for (const [reason, options] of [
        ['host-invalid', { headers: { host: 'evil.test' } }],
        ['origin-invalid', { headers: { cookie: session, origin: 'http://attacker.example' } }],
        ['session-missing', {}],
        ['token-reused', {
          method: 'POST',
          path: '/session/bootstrap',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ token }),
        }],
        ['token-unknown', {
          method: 'POST',
          path: '/session/bootstrap',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ token: 'never-minted' }),
        }],
        ['path-invalid', { headers: { cookie: session }, path: '/../package.json' }],
      ] as const) {
        const rejected = await rawRequest(server.port, options as never);
        expect(rejected.status, reason).toBe(403);
        // ⛔ Empty JSON object, for every reason. No path, no header echo, no token, no stack.
        expect(rejected.body, reason).toBe('{}');
      }
    } finally {
      await server.close();
    }
  });

  test('[P0] a request from the FORWARDED authority is accepted once it has been trusted', async () => {
    const server = await startPlaygroundBridgeServer({
      assetRoot: resolve(packageRoot, 'assets', 'playground'),
      bomHash: BOM_HASH,
    });
    try {
      const forwardedAuthority = 'opaque-9f21.forwarded.test';
      const post = async (token: string, headers: Record<string, string>) => rawRequest(server.port, {
        method: 'POST',
        path: '/session/bootstrap',
        headers: { 'content-type': 'application/json', ...headers },
        body: JSON.stringify({ token }),
      });

      // Before trusting: the Coder browser's own same-origin fetch is refused, which is what made
      // the bridge unusable in the only host this story exists for.
      expect((await post(server.mintToken(), {
        host: forwardedAuthority, origin: `https://${forwardedAuthority}`,
      })).status).toBe(403);

      server.trustForwardedUri(`https://${forwardedAuthority}/bootstrap#t=ignored`);
      expect((await post(server.mintToken(), {
        host: forwardedAuthority, origin: `https://${forwardedAuthority}`,
      })).status).toBe(200);
      // ⛔ Still an allowlist: a different authority is refused after trusting one.
      expect((await post(server.mintToken(), { host: 'evil.test', origin: 'https://evil.test' })).status)
        .toBe(403);
    } finally {
      await server.close();
    }
  });

  test('[P0] minting a new token makes the previous one unusable immediately (AC-6)', async () => {
    const server = await startPlaygroundBridgeServer({
      assetRoot: resolve(packageRoot, 'assets', 'playground'),
      bomHash: BOM_HASH,
    });
    try {
      const first = server.mintToken();
      const second = server.mintToken();
      expect(second).not.toBe(first);

      const post = async (token: string) => rawRequest(server.port, {
        method: 'POST',
        path: '/session/bootstrap',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ token }),
      });
      // ⛔ The first token does not merely expire later — it is spent the moment the second exists,
      // so `openPlayground` cannot leave two live credentials behind it.
      expect((await post(first)).status).toBe(403);
      expect((await post(second)).status).toBe(200);
    } finally {
      await server.close();
    }
  });
});

type FakeChild = WorkflowDesignerPlaygroundChild & Readonly<{
  terminations: readonly number[];
  tokens: readonly string[];
  trusted: readonly string[];
  fireExit(): void;
}>;

const readiness = (
  overrides: Partial<WorkflowDesignerPlaygroundReadiness> = {},
): WorkflowDesignerPlaygroundReadiness => Object.freeze({
  port: 41_234,
  basePath: '/',
  pid: 4_242,
  tokenHandle: 'handle-1',
  bomHash: BOM_HASH,
  ...overrides,
});

const fakeChild = (
  options: Readonly<{ reports?: WorkflowDesignerPlaygroundReadiness | undefined; pid?: number }> = {},
): FakeChild => {
  const terminations: number[] = [];
  const tokens: string[] = [];
  const trusted: string[] = [];
  const exitListeners: (() => void)[] = [];
  let alive = true;
  let minted = 0;
  const pid = options.pid ?? 4_242;
  const child = {
    pid,
    terminations,
    tokens,
    trusted,
    isAlive: () => alive,
    onExit: (listener: () => void) => void exitListeners.push(listener),
    waitForReady: async () =>
      ('reports' in options ? options.reports : readiness({ pid })),
    trustForwardedUri: async (uri: string) => void trusted.push(uri),
    mintToken: async () => {
      minted += 1;
      const token = `token-${pid}-${minted}`;
      tokens.push(token);
      return token;
    },
    terminate: async (ladder: typeof WORKFLOW_DESIGNER_PLAYGROUND_SHUTDOWN_LADDER) => {
      expect(ladder).toEqual(WORKFLOW_DESIGNER_PLAYGROUND_SHUTDOWN_LADDER);
      alive = false;
      terminations.push(pid);
      return Object.freeze([pid]);
    },
    fireExit: () => {
      alive = false;
      for (const listener of [...exitListeners]) listener();
    },
  };
  return child as unknown as FakeChild;
};

/** A clock nobody waits on: `sleep` records the request and advances the reading. */
const fakeClock = () => {
  const slept: number[] = [];
  let now = 0;
  return {
    slept,
    port: Object.freeze({
      now: () => now,
      sleep: async (milliseconds: number) => {
        slept.push(milliseconds);
        now += milliseconds;
      },
    }),
  };
};

const lifecycleHarness = (
  children: readonly FakeChild[],
  overrides: Row = {},
) => {
  const clock = fakeClock();
  const spawned: FakeChild[] = [];
  const opened: string[] = [];
  const externalised: string[] = [];
  const running: boolean[] = [];
  let index = 0;
  const lifecycle = createWorkflowDesignerPlaygroundLifecycle({
    clock: clock.port,
    // Mid-interval: a jitter port that always answered 0 or 1 would assert an endpoint of the band
    // rather than the band itself.
    entropy: Object.freeze({ nextUnitInterval: () => 0.5 }),
    expectedBomHash: BOM_HASH,
    spawn: async () => {
      const child = children[index] ?? children[children.length - 1]!;
      index += 1;
      spawned.push(child);
      return child;
    },
    resolveExternalUri: async (uri: string) => {
      externalised.push(uri);
      return `https://opaque-9f21.forwarded.test${uri.slice(uri.indexOf('/', 'http://'.length))}`;
    },
    openExternal: async (uri: string) => {
      opened.push(uri);
      return true;
    },
    onStateChange: (_state: string, playgroundRunning: boolean) => void running.push(playgroundRunning),
    ...overrides,
  } as never);
  return { lifecycle, clock, spawned, opened, externalised, running };
};

describe('Story 4.2 — the lifecycle obeys AD-38 §3 without waiting for a real second', () => {
  test('[P0] a ready start forwards an opaque URI and opens exactly what forwarding returned', async () => {
    const child = fakeChild();
    const harness = lifecycleHarness([child]);

    const started = await harness.lifecycle.start();

    expect(started).toEqual(expect.objectContaining({ ok: true, kind: 'ready', port: 41_234, pid: 4_242 }));
    expect(harness.externalised).toEqual(['http://127.0.0.1:41234/bootstrap#t=token-4242-1']);
    // ⛔ Opened UNCHANGED. Not rebuilt from the port, not compared to loopback — the forwarded
    // authority in a Coder workspace is a public hostname.
    expect(harness.opened).toEqual([
      'https://opaque-9f21.forwarded.test/bootstrap#t=token-4242-1',
    ]);
    expect(harness.opened[0]).not.toContain('127.0.0.1');
    expect(harness.running).toEqual([false, true]);
  });

  test('[P0] a child that never reports readiness is reaped and named a start timeout', async () => {
    const child = fakeChild({ reports: undefined });
    const harness = lifecycleHarness([child]);

    const started = await harness.lifecycle.start();

    expect(started.ok).toBe(false);
    expect(started).toEqual(expect.objectContaining({ kind: 'failed', state: 'failed' }));
    expect((started as { diagnostics: readonly Row[] }).diagnostics[0]).toEqual(expect.objectContaining({
      code: 'DESIGNER_PLAYGROUND_BRIDGE_START_TIMEOUT',
      safeDetails: { timeoutMs: WORKFLOW_DESIGNER_PLAYGROUND_START_TIMEOUT_MS },
    }));
    // ⛔ Reaped BEFORE any retry (AD-38 §3): a silent child may still hold the socket it bound.
    expect(child.terminations).toEqual([4_242]);
    expect(harness.opened).toEqual([]);
  });

  test('[P0] an unexpected exit restarts three times on the jittered ladder, then fails closed', async () => {
    const first = fakeChild({ pid: 1 });
    const harness = lifecycleHarness([
      first,
      fakeChild({ pid: 2, reports: undefined }),
      fakeChild({ pid: 3, reports: undefined }),
      fakeChild({ pid: 4, reports: undefined }),
    ]);
    await harness.lifecycle.start();

    first.fireExit();
    await harness.lifecycle.settled();

    expect(harness.clock.slept).toEqual([...WORKFLOW_DESIGNER_PLAYGROUND_RESTART_DELAYS_MS]);
    expect(harness.lifecycle.state()).toBe('failed');
    expect(harness.lifecycle.diagnostics()[0]).toEqual(expect.objectContaining({
      code: 'DESIGNER_PLAYGROUND_BRIDGE_PROCESS_FAILED',
      safeDetails: { state: 'failed', attempts: 3 },
    }));
    // The context key goes false and STAYS false: nothing may report a running playground here.
    expect(harness.running.at(-1)).toBe(false);
  });

  test('[P1] a restart that succeeds returns to ready without a further attempt', async () => {
    const first = fakeChild({ pid: 1 });
    const second = fakeChild({ pid: 2 });
    const harness = lifecycleHarness([first, second]);
    await harness.lifecycle.start();

    first.fireExit();
    await harness.lifecycle.settled();

    expect(harness.clock.slept).toEqual([250]);
    expect(harness.lifecycle.state()).toBe('ready');
    expect(harness.lifecycle.readiness()?.pid).toBe(2);
  });

  test('[P1] restart delays carry ±20% jitter around 250/500/1000 ms', () => {
    for (const base of WORKFLOW_DESIGNER_PLAYGROUND_RESTART_DELAYS_MS) {
      expect(jitteredRestartDelay(base, 0)).toBe(Math.round(base * 0.8));
      expect(jitteredRestartDelay(base, 1)).toBe(Math.round(base * 1.2));
      expect(jitteredRestartDelay(base, 0.5)).toBe(base);
    }
  });

  test('[P0] stop reaps the tree, republishes false, and a fresh start gets a fresh port and token', async () => {
    const first = fakeChild({ pid: 1 });
    const second = fakeChild({ pid: 2 });
    const harness = lifecycleHarness([first, second]);
    await harness.lifecycle.start();

    const stopped = await harness.lifecycle.stop();
    expect(stopped).toEqual({ ok: true, kind: 'stopped', state: 'stopped', terminatedPids: [1] });
    expect(harness.running.at(-1)).toBe(false);

    const restarted = await harness.lifecycle.start();
    expect(restarted).toEqual(expect.objectContaining({ ok: true, pid: 2 }));
    // A different child, so a different port and a token that has nothing to do with the last run.
    expect(first.tokens).toEqual(['token-1-1']);
    expect(second.tokens).toEqual(['token-2-1']);
    expect(harness.running.at(-1)).toBe(true);
  });

  test('[P0] a child that survives the kill ladder is reported as a failure, not a stop', async () => {
    const survivor = fakeChild({ pid: 9 });
    // The adapter answers an empty list when the force-kill rung did not reap the tree.
    (survivor as unknown as { terminate: () => Promise<readonly number[]> }).terminate =
      async () => Object.freeze([]);
    const harness = lifecycleHarness([survivor]);
    await harness.lifecycle.start();

    const stopped = await harness.lifecycle.stop();

    expect(stopped).toEqual(expect.objectContaining({ ok: false, kind: 'failed' }));
    expect((stopped as { diagnostics: readonly Row[] }).diagnostics[0]).toEqual(
      expect.objectContaining({ code: 'DESIGNER_PLAYGROUND_BRIDGE_PROCESS_FAILED' }),
    );
  });

  test('[P0] the forwarded URI is handed to the child before it is opened', async () => {
    const child = fakeChild();
    const harness = lifecycleHarness([child]);

    await harness.lifecycle.start();

    // Without this the child refuses the browser that VS Code just sent to it.
    expect(child.trusted).toEqual(['https://opaque-9f21.forwarded.test/bootstrap#t=token-4242-1']);
  });

  test('[P0] a start over a live child reconnects only when the reported BOM matches', async () => {
    const matching = fakeChild({ pid: 1 });
    const harness = lifecycleHarness([matching]);
    await harness.lifecycle.start();
    await harness.lifecycle.start();

    // Reconnected: one spawn, two openings, and a NEW token for the second.
    expect(harness.spawned).toHaveLength(1);
    expect(matching.tokens).toEqual(['token-1-1', 'token-1-2']);

    const stale = fakeChild({ pid: 7, reports: readiness({ pid: 7, bomHash: 'sha256:stale' }) });
    const replacement = fakeChild({ pid: 8 });
    const second = lifecycleHarness([stale, replacement]);
    await second.lifecycle.start();
    await second.lifecycle.start();

    // ⛔ A cohort that is not ours is torn down rather than reconnected to (AD-33/AD-37).
    expect(stale.terminations).toEqual([7]);
    expect(second.lifecycle.readiness()?.pid).toBe(8);
  });

  test('[P0] openPlayground mints a NEW single-use token every time', async () => {
    const child = fakeChild({ pid: 5 });
    const harness = lifecycleHarness([child]);
    await harness.lifecycle.start();

    const opened = await harness.lifecycle.open();

    expect(opened).toEqual(expect.objectContaining({ ok: true, kind: 'opened' }));
    expect(child.tokens).toEqual(['token-5-1', 'token-5-2']);
    expect(harness.opened.at(-1)).toContain('#t=token-5-2');
    expect(harness.opened.at(-1)).not.toContain('token-5-1');
  });

  test('[P1] open on a stopped bridge fails rather than opening a dead port', async () => {
    const harness = lifecycleHarness([fakeChild()]);

    const opened = await harness.lifecycle.open();

    expect(opened).toEqual(expect.objectContaining({ ok: false, kind: 'failed' }));
    expect(harness.opened).toEqual([]);
  });
});

describe('Story 4.2 — the command surface reports the bridge through the Story 4.1 seam', () => {
  const activateWithBridge = async (
    hostFacts: Row,
    children: readonly FakeChild[],
  ) => {
    const harness = lifecycleHarness(children, {
      resolveExternalUri: async (uri: string) =>
        (await vscode.env.asExternalUri(vscode.Uri.parse(uri))).toString(),
      openExternal: async (uri: string) => vscode.env.openExternal(vscode.Uri.parse(uri)),
      onStateChange: async (_state: string, running: boolean) => {
        await setWorkflowDesignerPlaygroundRunning(running);
      },
    });
    const context = extensionContext();
    const api = await activateWorkflowDesignerExtension(context as never, {
      hostFacts: hostFacts as never,
      capabilityPorts: {
        'beehexa.workflowDesigner.startPlayground': () => harness.lifecycle.start(),
        'beehexa.workflowDesigner.stopPlayground': () => harness.lifecycle.stop(),
        'beehexa.workflowDesigner.openPlayground': () => harness.lifecycle.open(),
      },
    });
    registerWorkflowDesignerShutdownHook(async () => {
      await harness.lifecycle.stop();
    });
    return { api, context, harness };
  };

  const DESKTOP = {
    uiKind: 'desktop', extensionKind: 'workspace', hasWorkspaceFs: true, hasNodeRuntime: true,
    playgroundRunning: false,
  } as const;

  test('[P0] startPlayground opens exactly the URI asExternalUri returned, token in the fragment', async () => {
    vscodeStub.__reset();
    const child = fakeChild();
    const { context } = await activateWithBridge(DESKTOP, [child]);
    try {
      const result = await vscodeStub.commands.executeCommand(
        'beehexa.workflowDesigner.startPlayground',
      ) as Row;

      expect(result).toEqual(expect.objectContaining({ ok: true, kind: 'ready', port: 41_234 }));
      const ui = vscodeStub.__ui();
      // Forwarded from the LOOPBACK uri…
      expect(ui.externalised).toEqual(['http://127.0.0.1:41234/bootstrap#t=token-4242-1']);
      // …and opened as exactly what came back, which is not loopback and not the same authority.
      expect(ui.opened).toEqual(['https://opaque-9f21.forwarded.test/bootstrap#t=token-4242-1']);
      expect(ui.opened[0]).not.toContain('127.0.0.1');
      // The token is in the fragment and in no other part of the opened URI.
      expect(ui.opened[0]?.split('#')[0]).not.toContain('token-4242-1');
    } finally {
      await deactivateWorkflowDesignerExtension();
      for (const disposable of context.subscriptions as readonly Disposable[]) disposable.dispose();
    }
  });

  test('[P0] playgroundRunning is republished on every transition, not once at activation', async () => {
    vscodeStub.__reset();
    const child = fakeChild();
    const { context } = await activateWithBridge(DESKTOP, [child]);
    try {
      const contexts = () => vscodeStub.__ui().executed
        .filter(item => item.command === 'setContext'
          && item.args[0] === 'beehexa.workflowDesigner.playgroundRunning')
        .map(item => item.args[1]);

      // ⛔ Story 4.1 published this once and never again, so the frozen `when` clauses on Stop and
      // Open could never become true and both commands were permanently invisible.
      expect(contexts()).toEqual([false]);
      await vscodeStub.commands.executeCommand('beehexa.workflowDesigner.startPlayground');
      expect(contexts()).toEqual([false, true]);
      await vscodeStub.commands.executeCommand('beehexa.workflowDesigner.stopPlayground');
      expect(contexts()).toEqual([false, true, false]);
    } finally {
      await deactivateWorkflowDesignerExtension();
      for (const disposable of context.subscriptions as readonly Disposable[]) disposable.dispose();
    }
  });

  test('[P0] deactivation AWAITS the bridge shutdown before disposing anything', async () => {
    vscodeStub.__reset();
    const child = fakeChild();
    const { context } = await activateWithBridge(DESKTOP, [child]);
    await vscodeStub.commands.executeCommand('beehexa.workflowDesigner.startPlayground');

    await deactivateWorkflowDesignerExtension();

    // ⛔ Terminated by the time deactivation resolved. Story 4.1's deactivate awaited nothing, which
    // is correct for command registrations and wrong the moment the extension owns a process.
    expect(child.terminations).toEqual([4_242]);
    for (const disposable of context.subscriptions as readonly Disposable[]) disposable.dispose();
  });

  test('[P0] a web workspace host refuses to start and spawns nothing', async () => {
    vscodeStub.__reset();
    const child = fakeChild();
    const { context, harness } = await activateWithBridge({
      uiKind: 'web', extensionKind: 'workspace', hasWorkspaceFs: true, hasNodeRuntime: false,
      playgroundRunning: false,
    }, [child]);
    try {
      const result = await vscodeStub.commands.executeCommand(
        'beehexa.workflowDesigner.startPlayground',
      ) as Row;

      expect(result).toEqual(expect.objectContaining({
        ok: false,
        commandId: 'beehexa.workflowDesigner.startPlayground',
        reason: 'capability-unavailable',
      }));
      expect(harness.spawned).toEqual([]);
      expect(vscodeStub.__ui().opened).toEqual([]);
    } finally {
      await deactivateWorkflowDesignerExtension();
      for (const disposable of context.subscriptions as readonly Disposable[]) disposable.dispose();
    }
  });
});
