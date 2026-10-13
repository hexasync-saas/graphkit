/**
 * The WHOLE security decision of the playground bridge, as one pure function.
 *
 * ⚠️ Builtin-free and dependency-free on purpose. Every row of the Story 4.2 I/O matrix — invalid
 * `Host`, invalid `Origin`, expired token, reused token, unknown token, missing session — is decided
 * here, so each one is proved by a unit test rather than by binding a socket and hoping the right
 * branch was taken. `playgroundBridgeServer.node.ts` owns only transport: it hands this function the
 * request facts and writes back whatever it answers.
 *
 * ⛔ A rejection carries `{ code, reason }` and NOTHING else. No header echo, no path, no token, no
 * workspace name, no exception. That is why the accepted and rejected branches are different shapes:
 * there is no field on a rejection into which request data could be smuggled.
 */
import {
  DESIGNER_PLAYGROUND_BRIDGE_REQUEST_REJECTED,
  playgroundBridgeDiagnostic,
  type WorkflowDesignerPlaygroundDiagnostic,
  type WorkflowDesignerPlaygroundRejectionReason,
} from './playgroundBridgeContracts.js';

/** AD-37: the bootstrap token expires on a fixed TTL. Two minutes covers a browser cold start. */
export const WORKFLOW_DESIGNER_PLAYGROUND_TOKEN_TTL_MS = 120_000;
export const WORKFLOW_DESIGNER_PLAYGROUND_SESSION_COOKIE = 'bwd_session';
export const WORKFLOW_DESIGNER_PLAYGROUND_BOOTSTRAP_PATH = '/session/bootstrap';
/**
 * Where the user's browser actually LANDS — the path `buildBootstrapUri` puts in the opened URI.
 *
 * ⛔ It is not `/session/bootstrap`. That one is the same-origin POST the document makes once it is
 * running; this one is the top-level navigation that has no cookie yet, by definition. Serving it
 * through the session gate rejected the only request a real user ever makes first, burned the
 * one-time token into history for nothing, and was invisible to every test that POSTed directly.
 */
export const WORKFLOW_DESIGNER_PLAYGROUND_DOCUMENT_PATH = '/bootstrap';
/** A session outlives its token but not the day: re-bootstrapping is one navigation. */
export const WORKFLOW_DESIGNER_PLAYGROUND_SESSION_TTL_MS = 8 * 60 * 60 * 1_000;

export type WorkflowDesignerPlaygroundSessionRecord = Readonly<{
  value: string;
  issuedAt: number;
  ttlMs: number;
}>;

export type WorkflowDesignerPlaygroundTokenRecord = Readonly<{
  tokenId: string;
  /** The minted secret. Held in child-process memory only; never serialised into a diagnostic. */
  token: string;
  issuedAt: number;
  ttlMs: number;
  spent: boolean;
}>;

export type WorkflowDesignerPlaygroundRequestFacts = Readonly<{
  /** `127.0.0.1:<port>` — the address actually bound, read back from the listening socket. */
  boundHost: string;
  method: string;
  /** The raw request target, query included. */
  url: string;
  headers: Readonly<Record<string, string | readonly string[] | undefined>>;
  now: number;
  tokens: readonly WorkflowDesignerPlaygroundTokenRecord[];
  sessions: readonly WorkflowDesignerPlaygroundSessionRecord[];
  /**
   * The authorities VS Code forwarded this bridge to, learned from `asExternalUri` and passed down
   * to the child.
   *
   * ⛔ An explicit ALLOWLIST, never `*`. In a Coder or Remote-SSH workspace the browser loads from a
   * public authority and its own same-origin `fetch` sends that public `Origin`, so a bridge that
   * accepted only loopback rejected every request in the one host this story exists for. The Host
   * check stays exact-match against this list, which is what keeps the DNS-rebinding resistance:
   * an authority nobody forwarded to is still refused.
   */
  forwardedAuthorities?: readonly string[];
  /** The parsed bootstrap body, when the request carried one. */
  body?: unknown;
  /**
   * How two token strings are compared. Defaults to the constant-time comparison below; the child
   * server injects a `node:crypto` `timingSafeEqual` comparator so the production path uses the
   * platform primitive while this module stays builtin-free.
   */
  equals?: (left: string, right: string) => boolean;
}>;

export type WorkflowDesignerPlaygroundRejection = Readonly<{
  kind: 'rejected';
  status: 403;
  code: typeof DESIGNER_PLAYGROUND_BRIDGE_REQUEST_REJECTED;
  reason: WorkflowDesignerPlaygroundRejectionReason;
  diagnostic: WorkflowDesignerPlaygroundDiagnostic;
  /** The literal response body. Empty JSON object, always, for every reason. */
  body: '{}';
}>;

export type WorkflowDesignerPlaygroundDecision =
  | Readonly<{ kind: 'bootstrap'; status: 200; tokenId: string }>
  /** The unauthenticated top-level navigation that starts the exchange. */
  | Readonly<{ kind: 'document'; status: 200 }>
  | Readonly<{ kind: 'asset'; status: 200; assetPath: string }>
  | WorkflowDesignerPlaygroundRejection;

/**
 * Compares two strings without leaking their common prefix length through timing.
 *
 * ⛔ Not `===`. A native string comparison returns at the first differing byte, which is a usable
 * oracle for a token that is being guessed a character at a time over loopback. The loop always
 * visits every position of the longer input and accumulates differences rather than returning.
 */
export const constantTimeEquals = (left: string, right: string): boolean => {
  const length = Math.max(left.length, right.length);
  let difference = left.length ^ right.length;
  for (let index = 0; index < length; index += 1) {
    difference |= (left.charCodeAt(index) | 0) ^ (right.charCodeAt(index) | 0);
  }
  return difference === 0;
};

const rejection = (
  reason: WorkflowDesignerPlaygroundRejectionReason,
): WorkflowDesignerPlaygroundRejection => Object.freeze({
  kind: 'rejected' as const,
  status: 403 as const,
  code: DESIGNER_PLAYGROUND_BRIDGE_REQUEST_REJECTED,
  reason,
  diagnostic: playgroundBridgeDiagnostic(DESIGNER_PLAYGROUND_BRIDGE_REQUEST_REJECTED, { reason }),
  body: '{}' as const,
});

const headerValue = (
  headers: WorkflowDesignerPlaygroundRequestFacts['headers'],
  name: string,
): string | undefined => {
  // Node lower-cases incoming header names, but a caller may hand this function a record built by
  // hand, so the lookup is case-insensitive rather than trusting the shape.
  for (const key of Object.keys(headers)) {
    if (key.toLowerCase() !== name) continue;
    const value = headers[key];
    if (typeof value === 'string') return value;
    // A repeated `Host` or `Origin` is a smuggling attempt, not a value to pick from.
    if (Array.isArray(value)) return undefined;
    return undefined;
  }
  return undefined;
};

/** Reads one cookie out of a `Cookie` header without a parser dependency. */
export const readSessionCookie = (cookieHeader: string | undefined): string | undefined => {
  if (cookieHeader === undefined) return undefined;
  for (const part of cookieHeader.split(';')) {
    const separator = part.indexOf('=');
    if (separator < 0) continue;
    if (part.slice(0, separator).trim() !== WORKFLOW_DESIGNER_PLAYGROUND_SESSION_COOKIE) continue;
    const value = part.slice(separator + 1).trim();
    return value === '' ? undefined : value;
  }
  return undefined;
};

/**
 * Turns a request target into a repository-relative asset path, or `undefined` when it escapes.
 *
 * ⛔ Decoded BEFORE the traversal check, because `%2e%2e%2f` is `../` by the time the filesystem
 * sees it. A decode that fails at all is a rejection rather than a fall-through to the raw value.
 */
export const resolveAssetPath = (requestTarget: string): string | undefined => {
  const withoutQuery = requestTarget.split('?')[0]?.split('#')[0] ?? '';
  let decoded: string;
  try {
    decoded = decodeURIComponent(withoutQuery);
  } catch {
    return undefined;
  }
  if (decoded.includes('\0') || decoded.includes('\\')) return undefined;
  if (!decoded.startsWith('/')) return undefined;
  const segments: string[] = [];
  for (const segment of decoded.split('/')) {
    if (segment === '' || segment === '.') continue;
    // No popping on `..`: a normalising resolver that "fixes" traversal silently accepts a request
    // that was written to escape, and the only honest answer to it is a refusal.
    if (segment === '..') return undefined;
    segments.push(segment);
  }
  return segments.length === 0 ? 'index.html' : segments.join('/');
};

/**
 * The one ordered gate: `Host`, then `Origin`, then token or session. AD-37's order, kept literal
 * so a DNS-rebinding request is refused before any token comparison happens at all.
 */
export const evaluateBridgeRequest = (
  facts: WorkflowDesignerPlaygroundRequestFacts,
): WorkflowDesignerPlaygroundDecision => {
  const method = facts.method.toUpperCase();
  if (method !== 'GET' && method !== 'HEAD' && method !== 'POST') return rejection('method-invalid');

  const forwarded = facts.forwardedAuthorities ?? [];
  const host = headerValue(facts.headers, 'host');
  if (host === undefined) return rejection('host-invalid');
  const hostIsForwarded = forwarded.some(authority => authority === `http://${host}` || authority === `https://${host}`);
  if (host !== facts.boundHost && !hostIsForwarded) return rejection('host-invalid');

  const origin = headerValue(facts.headers, 'origin');
  // Absent is allowed (a top-level navigation sends none); present and unknown never is.
  if (origin !== undefined
    && origin !== `http://${facts.boundHost}`
    && !forwarded.includes(origin)) return rejection('origin-invalid');

  const path = facts.url.split('?')[0]?.split('#')[0] ?? '';
  // BEFORE the session gate: this is the navigation that carries the token in its fragment and
  // cannot possibly have a cookie yet.
  if (path === WORKFLOW_DESIGNER_PLAYGROUND_DOCUMENT_PATH) {
    if (method === 'POST') return rejection('method-invalid');
    return Object.freeze({ kind: 'document' as const, status: 200 as const });
  }
  if (path === WORKFLOW_DESIGNER_PLAYGROUND_BOOTSTRAP_PATH) {
    if (method !== 'POST') return rejection('method-invalid');
    const supplied = (facts.body as { token?: unknown } | undefined)?.token;
    if (typeof supplied !== 'string' || supplied === '') return rejection('token-malformed');
    const equals = facts.equals ?? constantTimeEquals;
    // EVERY record is visited, so the answer does not depend on where in the list a match sits.
    let matched: WorkflowDesignerPlaygroundTokenRecord | undefined;
    for (const record of facts.tokens) {
      if (equals(record.token, supplied)) matched = record;
    }
    if (matched === undefined) return rejection('token-unknown');
    if (matched.spent) return rejection('token-reused');
    if (facts.now - matched.issuedAt >= matched.ttlMs) return rejection('token-expired');
    return Object.freeze({ kind: 'bootstrap' as const, status: 200 as const, tokenId: matched.tokenId });
  }

  const session = readSessionCookie(headerValue(facts.headers, 'cookie'));
  if (session === undefined) return rejection('session-missing');
  let known = false;
  for (const candidate of facts.sessions) {
    // Expiry is checked INSIDE the sweep so the answer still does not depend on list position, and
    // an expired session is indistinguishable from an absent one.
    if ((facts.equals ?? constantTimeEquals)(candidate.value, session)
      && facts.now - candidate.issuedAt < candidate.ttlMs) known = true;
  }
  if (!known) return rejection('session-missing');

  const assetPath = resolveAssetPath(facts.url);
  if (assetPath === undefined) return rejection('path-invalid');
  return Object.freeze({ kind: 'asset' as const, status: 200 as const, assetPath });
};

/**
 * Places the one-time token in the FRAGMENT of the bootstrap URI and nowhere else.
 *
 * AD-37 requires the token be exchanged "without persisting it in URL/history". A fragment is never
 * put on the request line, so it reaches no access log, no proxy and no `Referer`; the bootstrap
 * document reads `location.hash`, POSTs it, and calls `history.replaceState` to drop it.
 *
 * The base handed in is the LOOPBACK base (`http://127.0.0.1:<port>`): the complete bootstrap URI,
 * fragment included, is what goes through `asExternalUri`, and whatever comes back is opened
 * unchanged. Nothing rewrites a forwarded URI, so nothing can get its authority wrong.
 *
 * ⛔ `base` is treated as an OPAQUE string whichever side it comes from. It is not parsed, its
 * authority is not inspected, and it
 * is never compared to `127.0.0.1` — in a Coder or Remote-SSH workspace the forwarded authority is a
 * public hostname, and code that assumed otherwise would work locally and fail in the host this
 * whole story exists for.
 */
export const buildBootstrapUri = (base: string, token: string): string => {
  const withoutFragment = base.split('#')[0] ?? base;
  const trimmed = withoutFragment.endsWith('/') ? withoutFragment.slice(0, -1) : withoutFragment;
  return `${trimmed}/bootstrap#t=${encodeURIComponent(token)}`;
};
