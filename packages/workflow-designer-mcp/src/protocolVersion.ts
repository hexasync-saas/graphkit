/**
 * The MCP protocol revision this package speaks.
 *
 * It lives in its own module, and is re-exported by `index.ts`, so a consumer that needs only the
 * version — the dedicated Workflow Designer extension's release-cohort check, which also runs in a
 * browser extension host — can import it without pulling in the Node stdio server.
 */
export const WORKFLOW_DESIGNER_MCP_PROTOCOL_VERSION = '2025-06-18' as const;

/**
 * Every protocol revision this server will NEGOTIATE, newest first — a closed list, not a range.
 *
 * ### Why this exists at all
 *
 * The transport used to compare the client's `protocolVersion` with `===` against
 * `WORKFLOW_DESIGNER_MCP_PROTOCOL_VERSION` and answer `-32602 Unsupported MCP protocol version` for
 * anything else. That is a SPEC VIOLATION and a real interoperability hazard, not a strictness
 * virtue. The MCP lifecycle specification is explicit: a server receiving a version it does not
 * support **responds with a version it does support** so the client can decide whether to proceed —
 * it does not fail the request. The published sibling `@beehexa/hexasync-template-ide-mcp` already
 * negotiates `2024-11-05` happily, which is why it installs into clients this server would reject.
 *
 * Claude Code 2.1.289 sends `2025-06-18` and was therefore never affected, so the defect was
 * invisible on the one client that had been probed. `codex` 0.160.0 is the unprobed risk the gap
 * analysis names, and `-32602` at `initialize` is unrecoverable: the session never opens, so no tool,
 * resource or prompt is reachable and the failure reads as "the server is broken".
 *
 * ### Why a LIST and not "whatever the SDK supports"
 *
 * `@modelcontextprotocol/sdk` advertises five versions and its `initialize` handler falls back to
 * `LATEST_PROTOCOL_VERSION` — currently `2025-11-25` — for anything it does not recognise. Deferring
 * to that would make this package answer with a revision it has never been tested against and does
 * not claim in `workflowDesignerMcpContract.server.protocolVersion`, which is the opposite of a
 * contract. So the admissible set is enumerated HERE, every member is a revision this package's
 * conformance suite exercises, and `WORKFLOW_DESIGNER_MCP_PROTOCOL_VERSION` stays the PREFERRED one
 * that an unrecognised request is answered with.
 *
 * ⛔ Order is load-bearing: `[0]` is the preferred revision and must equal
 * `WORKFLOW_DESIGNER_MCP_PROTOCOL_VERSION`. `protocolVersionNegotiation.spec.ts` asserts that, and
 * asserts every member is in the SDK's own `SUPPORTED_PROTOCOL_VERSIONS` so this list can never
 * promise a revision the transport underneath cannot speak.
 */
export const WORKFLOW_DESIGNER_MCP_SUPPORTED_PROTOCOL_VERSIONS: readonly string[] = Object.freeze([
  '2025-06-18',
  '2025-03-26',
  '2024-11-05',
]);

/**
 * Which revision this server will answer a given request with.
 *
 * A recognised revision is echoed, so a `2024-11-05` client gets a `2024-11-05` session. Anything
 * else — unknown, future, or malformed — resolves to the preferred revision, which is the
 * spec-mandated "respond with a version you do support". It never throws and never yields a revision
 * outside the list above.
 */
export const negotiateWorkflowDesignerMcpProtocolVersion = (requested: unknown): string =>
  typeof requested === 'string' && WORKFLOW_DESIGNER_MCP_SUPPORTED_PROTOCOL_VERSIONS.includes(requested)
    ? requested
    : WORKFLOW_DESIGNER_MCP_PROTOCOL_VERSION;
