/**
 * The playground bridge CHILD PROCESS entry.
 *
 * ⚠️ NODE-ONLY, and exempted by full repo-relative path in `scripts/check-web-bundle.mjs`'s
 * `NODE_ONLY_FILES`. `test/webHostPurity.spec.ts` asserts that nothing but `src/extension.node.ts`
 * can reach the two `.node.ts` bridge files, which is what keeps that exemption a decision rather
 * than a hole.
 *
 * ⛔ This file imports NO `vscode`. It is bundled separately (`dist/playground-bridge-server.cjs`)
 * and runs in its own process group, outside the extension host — there is no editor API there, and
 * an import of one would fail at load with a message nobody would see, because the failure would
 * look like a spawn timeout.
 *
 * The security decision is NOT here. Every request is handed to `evaluateBridgeRequest`, which is
 * pure, so the matrix of rejections is proved by unit tests instead of by sockets.
 */
import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { createReadStream } from 'node:fs';
import { realpath, stat } from 'node:fs/promises';
import { join, resolve, sep } from 'node:path';
import {
  WORKFLOW_DESIGNER_PLAYGROUND_BIND_HOST,
  WORKFLOW_DESIGNER_PLAYGROUND_BIND_PORT,
} from './playgroundBridgeContracts.js';
import {
  WORKFLOW_DESIGNER_PLAYGROUND_BOOTSTRAP_PATH,
  WORKFLOW_DESIGNER_PLAYGROUND_SESSION_COOKIE,
  WORKFLOW_DESIGNER_PLAYGROUND_SESSION_TTL_MS,
  WORKFLOW_DESIGNER_PLAYGROUND_TOKEN_TTL_MS,
  evaluateBridgeRequest,
  type WorkflowDesignerPlaygroundSessionRecord,
  type WorkflowDesignerPlaygroundTokenRecord,
} from './playgroundBridgePolicy.js';
import {
  MAX_SAVE_BODY_BYTES,
  MAX_STDIO_LINE_BYTES,
  WORKSPACE_CHANGES_TIMEOUT_MS,
  WORKSPACE_SAVE_TIMEOUT_MS,
  type WorkflowDesignerPlaygroundWorkspaceManifest,
  type WorkflowDesignerPlaygroundWorkspaceSaveFrame,
  type WorkflowDesignerPlaygroundWorkspaceSaveResultFrame,
  type WorkflowDesignerPlaygroundWorkspaceSnapshot,
} from './playgroundWorkspaceChannelContracts.js';
import {
  createWorkspaceFrameAssembler,
  decodeBase64,
  lookupMember,
} from './playgroundWorkspaceSnapshot.js';

/**
 * On EVERY response, refusal included. `contentTypeOf` falls through to
 * `application/octet-stream` for an unknown extension, and a sniffing browser will happily decide
 * such a response is HTML and run it.
 */
const SECURITY_HEADERS = Object.freeze({ 'x-content-type-options': 'nosniff' });

/** Constant-time over BYTES, which is what `timingSafeEqual` requires equal-length inputs for. */
const timingSafeStringEquals = (left: string, right: string): boolean => {
  const leftBytes = Buffer.from(left, 'utf8');
  const rightBytes = Buffer.from(right, 'utf8');
  // ⛔ `timingSafeEqual` THROWS on a length mismatch, and a throw is itself an oracle. Both sides are
  // hashed to a fixed width first so every comparison costs the same and none of them can throw.
  const pad = Math.max(leftBytes.length, rightBytes.length, 1);
  const leftPadded = Buffer.alloc(pad);
  const rightPadded = Buffer.alloc(pad);
  leftBytes.copy(leftPadded);
  rightBytes.copy(rightPadded);
  return timingSafeEqual(leftPadded, rightPadded) && leftBytes.length === rightBytes.length;
};

const CONTENT_TYPES: Readonly<Record<string, string>> = Object.freeze({
  html: 'text/html; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  css: 'text/css; charset=utf-8',
  json: 'application/json; charset=utf-8',
  svg: 'image/svg+xml',
  png: 'image/png',
  woff2: 'font/woff2',
});

/**
 * One decoded query value, or `undefined`.
 *
 * ⛔ The VALUE IS NOT INTERPRETED. It becomes a map key and nothing else — see `lookupMember` — so a
 * decode failure answers `undefined` rather than falling through to the raw text, and no traversal,
 * separator or null-byte handling is needed or wanted here.
 */
const queryParameter = (requestTarget: string, name: string): string | undefined => {
  const query = requestTarget.split('#')[0]?.split('?')[1];
  if (query === undefined) return undefined;
  for (const pair of query.split('&')) {
    const separator = pair.indexOf('=');
    if (separator < 0) continue;
    if (pair.slice(0, separator) !== name) continue;
    try {
      return decodeURIComponent(pair.slice(separator + 1).replaceAll('+', ' '));
    } catch {
      return undefined;
    }
  }
  return undefined;
};

const contentTypeOf = (assetPath: string): string => {
  const extension = assetPath.slice(assetPath.lastIndexOf('.') + 1).toLowerCase();
  return CONTENT_TYPES[extension] ?? 'application/octet-stream';
};

/**
 * The minimal bootstrap document, served when no packaged playground bundle is present.
 *
 * Story 4.2 delivers the BRIDGE, not the designer application — that bundle is Epic 7 — so this is
 * the smallest document that completes AD-37's exchange: read the fragment, POST it same-origin,
 * take the session cookie, then drop the token out of history so it cannot be restored from a
 * back-navigation or read out of the address bar.
 */
const WORKSPACE_MANIFEST_PATH = 'workspace/manifest';
const WORKSPACE_FILE_PATH = 'workspace/file';
const WORKSPACE_CHANGES_PATH = 'workspace/changes';
const WORKSPACE_SAVE_PATH = 'workspace/save';

const BOOTSTRAP_DOCUMENT = `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; connect-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Beehexa Workflow Designer Playground</title></head>
<body><main id="bwd-root">Connecting to the Beehexa Workflow Designer playground…</main>
<script>
(async () => {
  const hash = new URLSearchParams(location.hash.replace(/^#/, ''));
  const token = hash.get('t');
  history.replaceState(null, '', location.pathname);
  const root = document.getElementById('bwd-root');
  if (!token) { root.textContent = 'This playground link is no longer valid. Run Start Playground again.'; return; }
  const response = await fetch('/session/bootstrap', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ token }),
  });
  if (!response.ok) { root.textContent = 'This playground link is no longer valid. Run Start Playground again.'; return; }
  root.textContent = 'Playground bridge session established.';
  // ⛔ A NAVIGATION, not a render. This document's whole job is the AD-37 token exchange; the
  // application lives at the asset root and is loaded by the session cookie this exchange just set.
  // \`replace\`, so the token-bearing entry never becomes a back-navigable history entry.
  location.replace('/');
})();
</script></body></html>
`;

const MAX_BOOTSTRAP_BODY_BYTES = 4_096;

/**
 * `; Secure` when — and only when — this bridge was reached over HTTPS.
 *
 * ⛔ IT CANNOT BE UNCONDITIONAL. The bridge binds loopback and the ordinary desktop case is a plain
 * `http://127.0.0.1:<port>` origin; a `Secure` cookie there is at the mercy of whether a given
 * browser treats loopback as a trustworthy origin, and a session cookie that is silently dropped
 * looks exactly like a broken gate.
 *
 * ⛔ AND IT CANNOT BE OMITTED. `trustForwardedUri` deliberately admits `https://` authorities —
 * Coder, Remote-SSH and vscode.dev tunnels are the whole reason the forwarding path exists — and on
 * those hosts the session cookie is a full-authority credential travelling over a public name.
 * Without `Secure` a single downgraded `http://` request to that authority leaks it in clear text.
 *
 * The proxy's own `x-forwarded-proto` is consulted first because the TLS terminates at the proxy
 * and this process only ever sees plaintext; `origin` and `referer` are the browser's own statement
 * of the scheme it loaded from, and both have already been checked against the forwarded allowlist
 * by the gate before this runs.
 */
const secureCookieAttribute = (request: IncomingMessage): string => {
  const first = (value: string | readonly string[] | undefined): string =>
    (Array.isArray(value) ? value[0] ?? '' : (value as string | undefined) ?? '').trim();
  const proto = first(request.headers['x-forwarded-proto']).split(',')[0]?.trim().toLowerCase();
  if (proto === 'https') return '; Secure';
  if (proto === 'http') return '';
  const stated = first(request.headers.origin) || first(request.headers.referer);
  return stated.toLowerCase().startsWith('https://') ? '; Secure' : '';
};

/**
 * ⛔ "TOO BIG" AND "NOT JSON" ARE DIFFERENT ANSWERS.
 *
 * Collapsing both into `undefined` made a malformed 200-byte save body report
 * `workspace-oversize` — a diagnostic that names the one cause the body demonstrably did not have,
 * and sends whoever reads it looking for a size limit that was never reached.
 */
type ReadBodyOutcome =
  | Readonly<{ kind: 'parsed'; value: unknown }>
  | Readonly<{ kind: 'oversize' }>
  | Readonly<{ kind: 'malformed' }>;

const readBody = async (
  request: IncomingMessage,
  limit: number = MAX_BOOTSTRAP_BODY_BYTES,
): Promise<ReadBodyOutcome> => {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of request) {
    const buffer = chunk as Buffer;
    total += buffer.length;
    // A bootstrap body is one short token. Anything larger is refused rather than buffered.
    if (total > limit) return Object.freeze({ kind: 'oversize' as const });
    chunks.push(buffer);
  }
  try {
    return Object.freeze({
      kind: 'parsed' as const,
      value: JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown,
    });
  } catch {
    return Object.freeze({ kind: 'malformed' as const });
  }
};

export type WorkflowDesignerPlaygroundServer = Readonly<{
  port: number;
  close(): Promise<void>;
  /** Exposed for the packaged smoke, which drives the server in-process before it drives a VSIX. */
  mintToken(): string;
  /**
   * Records the authority VS Code forwarded this bridge to, so the browser that loads from it is
   * not refused by its own `Origin`. An ALLOWLIST entry, never a wildcard.
   */
  trustForwardedUri(uri: string): void;
  /**
   * Feeds ONE parent → child stdio frame to the workspace assembler.
   *
   * ⛔ The child never fetches a workspace byte; it is HANDED them. This is the whole of its new
   * authority: reading its own memory.
   */
  acceptWorkspaceFrame(frame: unknown): void;
  /** The snapshot currently served, for the packaged smoke and the ATDD specs. */
  workspaceSnapshot(): WorkflowDesignerPlaygroundWorkspaceSnapshot | undefined;
}>;

/** The parent-side save RPC, injected so the server module itself owns no stdio. */
export type WorkflowDesignerPlaygroundSaveRequester = (
  input: Readonly<{
    expectedRevision: number | null;
    members: readonly Readonly<{ path: string; data: string }>[];
    confirmation?: string;
  }>,
) => Promise<WorkflowDesignerPlaygroundWorkspaceSaveResultFrame>;

export const startPlaygroundBridgeServer = async (
  options: Readonly<{
    assetRoot: string;
    bomHash: string;
    basePath?: string;
    requestSave?: WorkflowDesignerPlaygroundSaveRequester;
  }>,
): Promise<WorkflowDesignerPlaygroundServer> => {
  let tokens: WorkflowDesignerPlaygroundTokenRecord[] = [];
  let sessions: WorkflowDesignerPlaygroundSessionRecord[] = [];
  const forwardedAuthorities: string[] = [];
  const assetRoot = resolve(options.assetRoot);

  /**
   * The workspace the parent pushed, swapped ATOMICALLY by the assembler.
   *
   * ⛔ One reference, replaced whole. There is no moment at which half of revision `N + 1` is
   * visible beside half of `N`, which is what makes a parent killed mid-push leave the browser
   * serving the last good revision instead of a mixture.
   */
  const assembler = createWorkspaceFrameAssembler();
  let currentSnapshot: WorkflowDesignerPlaygroundWorkspaceSnapshot | undefined;
  /** Parked `GET /workspace/changes` requests, released by the next swap or by their own timeout. */
  let changeWaiters: (() => void)[] = [];

  const acceptWorkspaceFrame = (frame: unknown): void => {
    const outcome = assembler.accept(frame);
    if (outcome === 'partial' || outcome === 'discarded') return;
    currentSnapshot = outcome.snapshot;
    for (const waiter of changeWaiters.splice(0)) waiter();
  };

  const mintToken = (): string => {
    // ⛔ Every earlier token is marked SPENT, not merely superseded. AC-6 requires the previously
    // issued token to be unusable the moment a new one is minted; leaving it valid until its TTL
    // would leave two live credentials for the same session.
    tokens = tokens.map(record => Object.freeze({ ...record, spent: true }));
    // ⛔ And every earlier SESSION goes with them. A tab that bootstrapped once otherwise kept full
    // access for the child's whole lifetime, outliving both the 120 s token TTL and the re-mint that
    // Open Playground performs — which is the credential the re-mint exists to replace.
    sessions = [];
    // 32 bytes = 256 bits of CSPRNG entropy, AD-38 §4's "production security tokens retain
    // cryptographic entropy".
    const token = randomBytes(32).toString('base64url');
    tokens.push(Object.freeze({
      tokenId: randomUUID(),
      token,
      issuedAt: Date.now(),
      ttlMs: WORKFLOW_DESIGNER_PLAYGROUND_TOKEN_TTL_MS,
      spent: false,
    }));
    return token;
  };

  const serveDocument = (response: ServerResponse): void => {
    response.writeHead(200, {
      ...SECURITY_HEADERS, 'content-type': CONTENT_TYPES.html!, 'cache-control': 'no-store',
    });
    response.end(BOOTSTRAP_DOCUMENT);
  };

  /**
   * Resolves an asset inside the root, FOLLOWING SYMLINKS before the containment test.
   *
   * ⛔ `resolve` alone is purely lexical while `stat` and `createReadStream` both follow links, so a
   * symlink planted under `assets/playground` was read verbatim by an authenticated session. The
   * containment is therefore re-applied to the REAL paths on both sides.
   */
  const containedRealPath = async (assetPath: string): Promise<string | undefined> => {
    const absolute = resolve(join(assetRoot, assetPath));
    if (absolute !== assetRoot && !absolute.startsWith(assetRoot + sep)) return undefined;
    const [realRoot, realAbsolute] = await Promise.all([realpath(assetRoot), realpath(absolute)]);
    if (realAbsolute !== realRoot && !realAbsolute.startsWith(realRoot + sep)) return undefined;
    return realAbsolute;
  };

  const serveAsset = async (assetPath: string, response: ServerResponse): Promise<void> => {
    let resolved: string | undefined;
    try {
      resolved = await containedRealPath(assetPath);
    } catch {
      resolved = undefined;
    }
    if (resolved !== undefined) {
      try {
        const stats = await stat(resolved);
        if (stats.isFile()) {
          response.writeHead(200, {
            ...SECURITY_HEADERS,
            'content-type': contentTypeOf(resolved),
            'cache-control': 'no-store',
          });
          createReadStream(resolved).pipe(response);
          return;
        }
      } catch {
        // Falls through to the miss handling below.
      }
    }
    // ⛔ The bootstrap fallback belongs to the DOCUMENT route alone. Answering a missing `app.js`
    // with HTML under a `<script>` request is a content-type confusion, not a graceful degradation;
    // only `/` (which resolves to `index.html`) may fall back while no bundle is packaged.
    if (assetPath === 'index.html') {
      serveDocument(response);
      return;
    }
    response.writeHead(404, { ...SECURITY_HEADERS, 'content-type': 'application/json' });
    response.end('{}');
  };

  const jsonResponse = (response: ServerResponse, status: number, payload: unknown): void => {
    response.writeHead(status, {
      ...SECURITY_HEADERS,
      'content-type': CONTENT_TYPES.json!,
      'cache-control': 'no-store',
    });
    response.end(JSON.stringify(payload));
  };

  /**
   * The ONE bounded diagnostic a workspace refusal records, on stderr, with a closed-enum reason.
   *
   * ⛔ Never the requested path. `?path=../../etc/passwd` must not be echoed anywhere: the parent
   * parses these lines and the editor may log them.
   */
  const workspaceDiagnostic = (reason: string): void => {
    process.stderr.write(`${JSON.stringify({
      type: 'diagnostic',
      code: 'DESIGNER_PLAYGROUND_BRIDGE_REQUEST_REJECTED',
      reason,
    })}\n`);
  };

  const manifestOf = (
    snapshot: WorkflowDesignerPlaygroundWorkspaceSnapshot,
  ): WorkflowDesignerPlaygroundWorkspaceManifest => Object.freeze({
    revision: snapshot.meta.revision,
    hash: snapshot.meta.hash,
    watch: snapshot.meta.watch,
    writable: snapshot.meta.writable,
    bomHash: snapshot.meta.bomHash,
    label: snapshot.meta.label,
    members: snapshot.members,
  });

  /**
   * The four workspace routes, reached ONLY after `evaluateBridgeRequest` answered `asset`.
   *
   * ⛔ THE GATE IS UNCHANGED AND IT RUNS FIRST. `playgroundBridgePolicy.ts` is not touched by this
   * story: method → Host → Origin → path → session is evaluated before this function is called at
   * all, so a pre-session `/workspace/manifest` is a `403` with body `{}` that never reaches a
   * snapshot read. What is added here is a dispatch on the already-authorised asset path.
   */
  const serveWorkspace = async (
    route: string,
    request: IncomingMessage,
    response: ServerResponse,
    method: string,
  ): Promise<boolean> => {
    if (route === WORKSPACE_MANIFEST_PATH) {
      if (method !== 'GET' && method !== 'HEAD') return false;
      if (currentSnapshot === undefined) {
        workspaceDiagnostic('workspace-unavailable');
        jsonResponse(response, 409, { reason: 'workspace-unavailable' });
        return true;
      }
      jsonResponse(response, 200, manifestOf(currentSnapshot));
      return true;
    }

    if (route === WORKSPACE_FILE_PATH) {
      if (method !== 'GET' && method !== 'HEAD') return false;
      if (currentSnapshot === undefined) {
        workspaceDiagnostic('workspace-unavailable');
        jsonResponse(response, 409, { reason: 'workspace-unavailable' });
        return true;
      }
      // ⛔ A `Map.get` on a canonical member path. No join, no resolve, no realpath — a traversal
      // string is simply a key nobody put in the map, so it misses for the same reason a typo does.
      const requested = queryParameter(request.url ?? '', 'path');
      const bytes = requested === undefined ? undefined : lookupMember(currentSnapshot, requested);
      if (bytes === undefined) {
        workspaceDiagnostic('workspace-member-unknown');
        response.writeHead(404, { ...SECURITY_HEADERS, 'content-type': CONTENT_TYPES.json! });
        response.end('{}');
        return true;
      }
      response.writeHead(200, {
        ...SECURITY_HEADERS,
        'content-type': 'application/octet-stream',
        'cache-control': 'no-store',
        'content-length': String(bytes.byteLength),
      });
      response.end(method === 'HEAD' ? undefined : Buffer.from(bytes));
      return true;
    }

    if (route === WORKSPACE_CHANGES_PATH) {
      if (method !== 'GET') return false;
      const since = queryParameter(request.url ?? '', 'since');
      const current = (): string => `${currentSnapshot?.meta.revision ?? 'none'}:${currentSnapshot?.meta.hash ?? ''}`;
      if (since === undefined || since !== current()) {
        jsonResponse(response, 200, {
          changed: true,
          state: current(),
          revision: currentSnapshot?.meta.revision ?? null,
        });
        return true;
      }
      // Parked, and BOUNDED. A long-poll with no timeout is indistinguishable from a wedged bridge,
      // and an un-`unref`ed timer would outlive the shutdown that is waiting on it.
      await new Promise<void>(settle => {
        let done = false;
        const finish = (): void => {
          if (done) return;
          done = true;
          clearTimeout(timer);
          changeWaiters = changeWaiters.filter(waiter => waiter !== finish);
          settle();
        };
        const timer = setTimeout(finish, WORKSPACE_CHANGES_TIMEOUT_MS);
        timer.unref?.();
        changeWaiters.push(finish);
        // A browser that navigated away must not leave a waiter in the list forever.
        response.once('close', finish);
      });
      if (response.writableEnded || response.destroyed) return true;
      jsonResponse(response, 200, {
        changed: since !== current(),
        state: current(),
        revision: currentSnapshot?.meta.revision ?? null,
      });
      return true;
    }

    if (route === WORKSPACE_SAVE_PATH) {
      if (method !== 'POST') return false;
      if (currentSnapshot === undefined || options.requestSave === undefined) {
        workspaceDiagnostic('workspace-unavailable');
        jsonResponse(response, 409, { reason: 'workspace-unavailable' });
        return true;
      }
      if (!currentSnapshot.meta.writable) {
        workspaceDiagnostic('workspace-read-only');
        jsonResponse(response, 409, { reason: 'workspace-read-only' });
        return true;
      }
      // ⛔ THE BODY IS READ HERE, AFTER THE GATE, not before it. An unauthenticated POST must not be
      // able to make this process buffer a megabyte; the bootstrap body — one short token — is the
      // only thing read ahead of a decision, and it has its own 4 KiB ceiling.
      const body = await readBody(request, MAX_SAVE_BODY_BYTES);
      if (body.kind === 'oversize') {
        workspaceDiagnostic('workspace-oversize');
        jsonResponse(response, 409, { reason: 'workspace-oversize' });
        return true;
      }
      const request_ = body.kind === 'parsed'
        ? body.value as Readonly<{
          expectedRevision?: unknown; members?: unknown; confirmation?: unknown;
        }> | undefined | null
        : undefined;
      const members = Array.isArray(request_?.members) ? request_.members : undefined;
      if (request_ === undefined || request_ === null || members === undefined) {
        // ⛔ `workspace-malformed`, NOT `workspace-oversize`. The body arrived inside the ceiling
        // and was simply not a save request; saying so is the whole point of the distinction.
        workspaceDiagnostic('workspace-malformed');
        jsonResponse(response, 409, { reason: 'workspace-malformed' });
        return true;
      }
      const admitted: { path: string; data: string }[] = [];
      for (const member of members as readonly unknown[]) {
        if (member === null || typeof member !== 'object') continue;
        const candidate = member as Readonly<{ path?: unknown; data?: unknown }>;
        if (typeof candidate.path !== 'string' || typeof candidate.data !== 'string') continue;
        // Decoded here only to REFUSE a malformed member before it reaches the extension host.
        if (decodeBase64(candidate.data) === undefined) continue;
        admitted.push({ path: candidate.path, data: candidate.data });
      }
      let answered: WorkflowDesignerPlaygroundWorkspaceSaveResultFrame;
      try {
        answered = await options.requestSave(Object.freeze({
          expectedRevision: typeof request_.expectedRevision === 'number'
            ? request_.expectedRevision
            : null,
          members: Object.freeze(admitted),
          ...(typeof request_.confirmation === 'string'
            ? { confirmation: request_.confirmation }
            : {}),
        }));
      } catch {
        workspaceDiagnostic('workspace-unavailable');
        jsonResponse(response, 409, { reason: 'workspace-unavailable' });
        return true;
      }
      if (answered.status === 'saved') {
        jsonResponse(response, 200, { status: 'saved', view: answered.view ?? null });
        return true;
      }
      // ⛔ `409` AND NOTHING WRITTEN. The conflict view travels verbatim — Epic 2's
      // `DESIGNER_PROFILE_FOLDER_SNAPSHOT_STALE`, its `expectedRevision`/`currentRevision` details,
      // its `reload`/`overwrite` actions and its single-use `confirmation` — none of it re-derived.
      if (answered.reason !== undefined) workspaceDiagnostic(answered.reason);
      jsonResponse(response, 409, {
        status: answered.status,
        ...(answered.view === undefined ? {} : { view: answered.view }),
        ...(answered.reason === undefined ? {} : { reason: answered.reason }),
      });
      return true;
    }
    return false;
  };

  const server = createServer((request, response) => {
    void (async () => {
      const method = request.method ?? 'GET';
      const requestPath = (request.url ?? '/').split('?')[0]?.split('#')[0] ?? '';
      // ⛔ ONLY the bootstrap body is read before the gate, because the gate NEEDS it: the token it
      // compares is in there. Every other body waits until the request has been authorised.
      const bootstrapBody = method === 'POST'
        && requestPath === WORKFLOW_DESIGNER_PLAYGROUND_BOOTSTRAP_PATH
        ? await readBody(request)
        : undefined;
      // A body that was too big or was not JSON reaches the gate as ABSENT, which it refuses as
      // `token-malformed` — the same answer it already gave an unparseable one.
      const body = bootstrapBody?.kind === 'parsed' ? bootstrapBody.value : undefined;
      const decision = evaluateBridgeRequest({
        boundHost: `${WORKFLOW_DESIGNER_PLAYGROUND_BIND_HOST}:${port}`,
        method,
        url: request.url ?? '/',
        headers: request.headers,
        now: Date.now(),
        tokens,
        sessions,
        forwardedAuthorities,
        body,
        equals: timingSafeStringEquals,
      });
      if (decision.kind === 'rejected') {
        // One bounded diagnostic per rejection, on stderr, carrying the code and the reason and
        // nothing else. ⛔ Never the header, the path, the token or the workspace.
        process.stderr.write(`${JSON.stringify({
          type: 'diagnostic',
          code: decision.diagnostic.code,
          reason: decision.reason,
        })}\n`);
        response.writeHead(403, { ...SECURITY_HEADERS, 'content-type': 'application/json' });
        response.end(decision.body);
        return;
      }
      if (decision.kind === 'bootstrap') {
        tokens = tokens.map(record =>
          record.tokenId === decision.tokenId ? Object.freeze({ ...record, spent: true }) : record);
        const session = randomBytes(32).toString('base64url');
        sessions.push(Object.freeze({
          value: session,
          issuedAt: Date.now(),
          ttlMs: WORKFLOW_DESIGNER_PLAYGROUND_SESSION_TTL_MS,
        }));
        response.writeHead(200, {
          ...SECURITY_HEADERS,
          'content-type': 'application/json',
          'set-cookie':
            `${WORKFLOW_DESIGNER_PLAYGROUND_SESSION_COOKIE}=${session}; HttpOnly; SameSite=Strict; `
            + `Path=/${secureCookieAttribute(request)}`,
        });
        response.end('{}');
        return;
      }
      if (decision.kind === 'document') {
        serveDocument(response);
        return;
      }
      // ⛔ AFTER the gate accepted, never beside it. `decision.assetPath` is what the policy already
      // resolved; a workspace route that did not match falls through to the asset root unchanged.
      if (await serveWorkspace(decision.assetPath, request, response, method)) return;
      await serveAsset(decision.assetPath, response);
    })().catch(() => {
      // ⛔ An unexpected failure answers 403 with `{}` like every other refusal. A 500 with a stack
      // is exactly the workspace-data leak the story forbids.
      response.writeHead(403, { ...SECURITY_HEADERS, 'content-type': 'application/json' });
      response.end('{}');
    });
  });

  await new Promise<void>((resolvePromise, rejectPromise) => {
    server.once('error', rejectPromise);
    // ⛔ `127.0.0.1` and port `0`, never `0.0.0.0`, never `::`, never a configured port. On a Coder
    // or Remote-SSH host `0.0.0.0` would publish the playground to the container's network.
    server.listen(
      WORKFLOW_DESIGNER_PLAYGROUND_BIND_PORT,
      WORKFLOW_DESIGNER_PLAYGROUND_BIND_HOST,
      () => resolvePromise(),
    );
  });
  const address = server.address();
  const port = typeof address === 'object' && address !== null ? address.port : 0;

  return Object.freeze({
    port,
    mintToken,
    acceptWorkspaceFrame,
    workspaceSnapshot: () => currentSnapshot,
    trustForwardedUri: (uri: string) => {
      try {
        const origin = new URL(uri).origin;
        if (origin !== 'null' && !forwardedAuthorities.includes(origin)) forwardedAuthorities.push(origin);
      } catch {
        // An unparseable forwarded URI trusts nothing. Failing closed keeps loopback working.
      }
    },
    close: async () => {
      await new Promise<void>(resolvePromise => server.close(() => resolvePromise()));
    },
  });
};

/**
 * ⛔ RE-EXPORTED FROM THE CHILD BUNDLE ON PURPOSE (Story 4.2 v2).
 *
 * Bridge consumers can frame workspace snapshots with the production encoder. The extension's
 * `dist/index.js` requires `vscode` at load, but this child bundle has no editor API imports and
 * can be loaded by plain Node clients.
 */
export { encodeWorkspacePush } from './playgroundWorkspaceSnapshot.js';

/**
 * The stdio protocol with the extension-side adapter.
 *
 * One JSON line on stdout when the socket is bound, then one `{"type":"token"}` line per
 * `{"type":"mint"}` line on stdin. ⛔ The readiness line carries a token HANDLE, never a token: it
 * is the line a developer debugging a spawn failure is most likely to paste somewhere.
 */
const runAsChild = async (): Promise<void> => {
  const assetRoot = process.env.BWD_PLAYGROUND_ASSET_ROOT ?? resolve(__dirname, '../assets/playground');
  const bomHash = process.env.BWD_PLAYGROUND_BOM_HASH ?? '';

  /**
   * The CHILD HALF of the correlated save RPC.
   *
   * ⛔ The child decides nothing about publication. It allocates a correlation id, writes one
   * `workspaceSave` line, and waits for the matching `workspaceSaveResult` — the compare-and-swap
   * against the published snapshot happens in the extension host, inside Epic 2's save session,
   * because that is the only process that holds `vscode.workspace.fs`.
   */
  let nextSaveId = 0;
  const pendingSaves = new Map<number, (result: WorkflowDesignerPlaygroundWorkspaceSaveResultFrame) => void>();
  const requestSave: WorkflowDesignerPlaygroundSaveRequester = async input => {
    const id = nextSaveId += 1;
    const answered = new Promise<WorkflowDesignerPlaygroundWorkspaceSaveResultFrame>(settle =>
      pendingSaves.set(id, settle));
    let timer: ReturnType<typeof setTimeout> | undefined;
    // BOUNDED, like the mint. A parent that died mid-save must not leave an HTTP request parked.
    const timeout = new Promise<WorkflowDesignerPlaygroundWorkspaceSaveResultFrame>(settle => {
      timer = setTimeout(
        () => settle(Object.freeze({
          type: 'workspaceSaveResult' as const,
          id,
          status: 'refused' as const,
          reason: 'workspace-unavailable' as const,
        })),
        WORKSPACE_SAVE_TIMEOUT_MS,
      );
      timer.unref?.();
    });
    const frame: WorkflowDesignerPlaygroundWorkspaceSaveFrame = Object.freeze({
      type: 'workspaceSave' as const,
      id,
      expectedRevision: input.expectedRevision,
      members: input.members,
      ...(input.confirmation === undefined ? {} : { confirmation: input.confirmation }),
    });
    process.stdout.write(`${JSON.stringify(frame)}\n`);
    const result = await Promise.race([answered, timeout]);
    if (timer !== undefined) clearTimeout(timer);
    pendingSaves.delete(id);
    return result;
  };

  const server = await startPlaygroundBridgeServer({ assetRoot, bomHash, requestSave });
  process.stdout.write(`${JSON.stringify({
    type: 'ready',
    port: server.port,
    basePath: '/',
    pid: process.pid,
    tokenHandle: randomUUID(),
    bomHash,
  })}\n`);

  let pending = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', chunk => {
    pending += chunk;
    let newline = pending.indexOf('\n');
    while (newline >= 0) {
      const line = pending.slice(0, newline);
      pending = pending.slice(newline + 1);
      newline = pending.indexOf('\n');
      let command: { type?: unknown; id?: unknown; uri?: unknown };
      try {
        command = JSON.parse(line) as { type?: unknown; id?: unknown; uri?: unknown };
      } catch {
        continue;
      }
      if (command.type === 'trust' && typeof command.uri === 'string') {
        server.trustForwardedUri(command.uri);
      }
      if (command.type === 'mint') {
        process.stdout.write(`${JSON.stringify({
          type: 'token', id: command.id, token: server.mintToken(),
        })}\n`);
      }
      // ⛔ READS ARE PUSHED. There is no `workspaceRequest` case and there must never be one: the
      // child cannot ask for a path, so no request it could be tricked into making can escape the
      // map the parent chose to fill.
      if (command.type === 'workspace') server.acceptWorkspaceFrame(command);
      if (command.type === 'workspaceSaveResult' && typeof command.id === 'number') {
        const settle = pendingSaves.get(command.id);
        pendingSaves.delete(command.id);
        settle?.(command as unknown as WorkflowDesignerPlaygroundWorkspaceSaveResultFrame);
      }
    }
    // ⛔ THE CAP THE STDERR READER ALWAYS HAD AND THIS ACCUMULATOR NEVER DID. Without it a peer that
    // writes bytes and no newline grows this process's heap without bound. No frame this protocol
    // defines reaches `MAX_STDIO_LINE_BYTES`, so a residue that long is garbage by definition.
    if (pending.length > MAX_STDIO_LINE_BYTES) pending = '';
  });
  const shutdown = (): void => {
    void server.close().then(() => process.exit(0));
    // The socket may still be draining a request; the child must not outlive its parent either way.
    setTimeout(() => process.exit(0), 2_000).unref();
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
  // ⛔ THE PARENT'S PIPE IS THE LIFELINE. The child is spawned `detached`, so it leads its own
  // process group and receives NO signal when the extension host crashes or is force-quit — it
  // would stay bound on loopback with live sessions forever. A closed stdin is the one event that
  // arrives in that case, and it means exactly "there is no longer an extension host".
  process.stdin.on('end', shutdown);
  process.stdin.on('close', shutdown);
  process.stdin.on('error', shutdown);
};

// `require.main === module` rather than an unconditional call, so the packaged smoke and the unit
// tests can import `startPlaygroundBridgeServer` without the module seizing stdio.
if (typeof require !== 'undefined' && require.main === module) {
  void runAsChild().catch(error => {
    process.stderr.write(`${JSON.stringify({
      type: 'diagnostic',
      code: 'DESIGNER_PLAYGROUND_BRIDGE_PROCESS_FAILED',
      // ⛔ The error is COUNTED, not echoed: a bind failure message carries the address.
      failed: error instanceof Error,
    })}\n`);
    process.exit(1);
  });
}
