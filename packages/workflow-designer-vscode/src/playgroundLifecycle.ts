/**
 * The playground bridge's start / open / stop / restart state machine, over injected ports.
 *
 * ⚠️ Builtin-free and `vscode`-free. Every timing this file implements is an AD-38 §3 number, and
 * the only way to prove a 250/500/1000 ms restart ladder or an 8 s cold-start timeout without
 * waiting 8 real seconds is to own the clock. AD-38 §4 says as much: shared logic depends on narrow
 * clock, entropy and process-lifecycle ports, and QA fakes live outside the production adapter.
 * `playgroundBridge.node.ts` supplies the real ones; the spec supplies deterministic ones.
 *
 * ⛔ No `setTimeout` reaches this module, so no test of it can be flaky-by-sleeping.
 */
import {
  DESIGNER_PLAYGROUND_BRIDGE_PROCESS_FAILED,
  DESIGNER_PLAYGROUND_BRIDGE_START_TIMEOUT,
  WORKFLOW_DESIGNER_PLAYGROUND_BIND_HOST,
  playgroundBridgeDiagnostic,
  type WorkflowDesignerPlaygroundDiagnostic,
  type WorkflowDesignerPlaygroundOpenResult,
  type WorkflowDesignerPlaygroundReadiness,
  type WorkflowDesignerPlaygroundStartResult,
  type WorkflowDesignerPlaygroundState,
  type WorkflowDesignerPlaygroundStopResult,
} from './playgroundBridgeContracts.js';
import { buildBootstrapUri } from './playgroundBridgePolicy.js';

/** AD-38 §3. One cold-start timeout, three restarts, a three-rung shutdown ladder inside 5 s. */
export const WORKFLOW_DESIGNER_PLAYGROUND_START_TIMEOUT_MS = 8_000;
export const WORKFLOW_DESIGNER_PLAYGROUND_RESTART_DELAYS_MS = Object.freeze([250, 500, 1_000] as const);
export const WORKFLOW_DESIGNER_PLAYGROUND_RESTART_JITTER_RATIO = 0.2;
export const WORKFLOW_DESIGNER_PLAYGROUND_SHUTDOWN_LADDER = Object.freeze({
  drainMs: 2_000,
  terminateMs: 2_000,
  forceKillMs: 1_000,
} as const);

export type WorkflowDesignerPlaygroundShutdownLadder =
  typeof WORKFLOW_DESIGNER_PLAYGROUND_SHUTDOWN_LADDER;

export type WorkflowDesignerPlaygroundClock = Readonly<{
  now(): number;
  sleep(milliseconds: number): Promise<void>;
}>;

export type WorkflowDesignerPlaygroundEntropy = Readonly<{
  /**
   * A value in `[0, 1)`, used for restart JITTER ONLY.
   *
   * ⛔ Never for a token. AD-38 §4 keeps cryptographic entropy in the production adapter, and the
   * bootstrap token is minted inside the child with `node:crypto`. A deterministic QA entropy port
   * that could also mint tokens would make a fake capable of producing a real credential.
   */
  nextUnitInterval(): number;
}>;

export type WorkflowDesignerPlaygroundChild = Readonly<{
  pid: number;
  /** Readiness, or `undefined` when the child said nothing within the cold-start timeout. */
  waitForReady(timeoutMilliseconds: number): Promise<WorkflowDesignerPlaygroundReadiness | undefined>;
  /**
   * Mints one fresh single-use bootstrap token inside the child and invalidates every earlier one,
   * which is what makes "the previously issued token remains unusable" true by construction rather
   * than by waiting out a TTL.
   */
  mintToken(): Promise<string>;
  /**
   * Tells the child which forwarded authority VS Code answered with, so the browser that loads from
   * it is not refused by its own `Origin`. ⛔ The URI is still opaque HERE — it is passed through
   * verbatim and never parsed, compared to loopback, or rebuilt.
   */
  trustForwardedUri(uri: string): Promise<void>;
  /**
   * Pushes a workspace snapshot down the child's stdin (Story 4.2 v2).
   *
   * ⛔ OPTIONAL, and the lifecycle never calls it. This state machine owns start/open/stop and
   * nothing else; the workspace channel is driven by `playgroundWorkspaceLink.ts` through the
   * adapter. It is declared here only so the adapter's handle still satisfies this type, and
   * optional so the twenty-six shipped lifecycle scenarios keep constructing doubles without it.
   */
  pushWorkspace?: (loaded: never, meta: never) => Promise<void>;
  onExit(listener: () => void): void;
  /**
   * Terminates the whole process GROUP through the ladder and reaps it.
   *
   * Answers the pids actually REAPED — empty when the child survived the force-kill rung, because
   * "we sent SIGKILL" is not the same claim as "nothing is listening any more".
   */
  terminate(ladder: WorkflowDesignerPlaygroundShutdownLadder): Promise<readonly number[]>;
  isAlive(): boolean;
}>;

export type WorkflowDesignerPlaygroundLifecyclePorts = Readonly<{
  clock: WorkflowDesignerPlaygroundClock;
  entropy: WorkflowDesignerPlaygroundEntropy;
  spawn(): Promise<WorkflowDesignerPlaygroundChild>;
  /** `vscode.env.asExternalUri`. Its answer is OPAQUE and is never inspected. */
  resolveExternalUri(uri: string): Promise<string>;
  /** `vscode.env.openExternal`, handed exactly what `resolveExternalUri` returned. */
  openExternal(uri: string): Promise<boolean>;
  /** The cohort BOM a live child must report before it may be reconnected to (AD-37). */
  expectedBomHash: string;
  onStateChange?: (
    state: WorkflowDesignerPlaygroundState,
    playgroundRunning: boolean,
  ) => void | Promise<void>;
}>;

export type WorkflowDesignerPlaygroundLifecycle = Readonly<{
  state(): WorkflowDesignerPlaygroundState;
  readiness(): WorkflowDesignerPlaygroundReadiness | undefined;
  diagnostics(): readonly WorkflowDesignerPlaygroundDiagnostic[];
  start(): Promise<WorkflowDesignerPlaygroundStartResult>;
  open(): Promise<WorkflowDesignerPlaygroundOpenResult>;
  stop(): Promise<WorkflowDesignerPlaygroundStopResult>;
  /** Resolves once every queued transition — including a background restart — has settled. */
  settled(): Promise<void>;
}>;

export const jitteredRestartDelay = (baseMilliseconds: number, unitInterval: number): number => {
  const clamped = Math.min(Math.max(unitInterval, 0), 1);
  return Math.round(baseMilliseconds * (1 + ((clamped * 2) - 1) * WORKFLOW_DESIGNER_PLAYGROUND_RESTART_JITTER_RATIO));
};

const failure = (
  state: WorkflowDesignerPlaygroundState,
  diagnostics: readonly WorkflowDesignerPlaygroundDiagnostic[],
): Readonly<{
  ok: false;
  kind: 'failed';
  state: WorkflowDesignerPlaygroundState;
  diagnostics: readonly WorkflowDesignerPlaygroundDiagnostic[];
}> => Object.freeze({
  ok: false as const,
  kind: 'failed' as const,
  state,
  diagnostics: Object.freeze([...diagnostics]),
});

export const createWorkflowDesignerPlaygroundLifecycle = (
  ports: WorkflowDesignerPlaygroundLifecyclePorts,
): WorkflowDesignerPlaygroundLifecycle => {
  let state: WorkflowDesignerPlaygroundState = 'stopped';
  let child: WorkflowDesignerPlaygroundChild | undefined;
  let readiness: WorkflowDesignerPlaygroundReadiness | undefined;
  let diagnostics: WorkflowDesignerPlaygroundDiagnostic[] = [];
  let stopping = false;
  // Every transition goes through one queue, so a stop that arrives mid-restart cannot interleave
  // with the spawn it is trying to cancel. The chain never rejects: an operation's own failure is
  // its return value, not an unhandled rejection that would strand the queue.
  let queue: Promise<unknown> = Promise.resolve();
  const serialize = <T>(operation: () => Promise<T>): Promise<T> => {
    const next = queue.then(operation, operation);
    queue = next.then(() => undefined, () => undefined);
    return next;
  };

  const publish = async (next: WorkflowDesignerPlaygroundState): Promise<void> => {
    state = next;
    await ports.onStateChange?.(next, next === 'ready');
  };

  const forwardAndOpen = async (
    current: WorkflowDesignerPlaygroundReadiness,
    handle: WorkflowDesignerPlaygroundChild,
  ): Promise<string> => {
    const token = await handle.mintToken();
    const basePath = current.basePath === '/' ? '' : current.basePath;
    const loopbackBase = `http://${WORKFLOW_DESIGNER_PLAYGROUND_BIND_HOST}:${current.port}${basePath}`;
    // The token is in the fragment of the LOOPBACK uri, so whatever forwarding the host applies
    // carries it without this code ever touching the forwarded value.
    const forwarded = await ports.resolveExternalUri(buildBootstrapUri(loopbackBase, token));
    await handle.trustForwardedUri(forwarded);
    await ports.openExternal(forwarded);
    return forwarded;
  };

  const attachExitListener = (handle: WorkflowDesignerPlaygroundChild): void => {
    handle.onExit(() => {
      // A child that exits because we killed it is not an unexpected exit, and neither is one that
      // has already been replaced.
      if (stopping || child !== handle) return;
      void serialize(() => restart());
    });
  };

  const launch = async (): Promise<
    | Readonly<{ ok: true; child: WorkflowDesignerPlaygroundChild; readiness: WorkflowDesignerPlaygroundReadiness }>
    | Readonly<{ ok: false; diagnostic: WorkflowDesignerPlaygroundDiagnostic }>
  > => {
    const spawned = await ports.spawn();
    const reported = await spawned.waitForReady(WORKFLOW_DESIGNER_PLAYGROUND_START_TIMEOUT_MS);
    if (reported === undefined) {
      // ⛔ AD-38 §3: "a timed-out child is reaped before retry". A child that never reported may
      // still be holding the socket it bound, so the next attempt would fight it for the port.
      await spawned.terminate(WORKFLOW_DESIGNER_PLAYGROUND_SHUTDOWN_LADDER);
      return Object.freeze({
        ok: false as const,
        diagnostic: playgroundBridgeDiagnostic(DESIGNER_PLAYGROUND_BRIDGE_START_TIMEOUT, {
          timeoutMs: WORKFLOW_DESIGNER_PLAYGROUND_START_TIMEOUT_MS,
        }),
      });
    }
    return Object.freeze({ ok: true as const, child: spawned, readiness: reported });
  };

  const terminateCurrent = async (): Promise<readonly number[] | undefined> => {
    const handle = child;
    // `undefined` means "there was nothing to terminate", which is not the same answer as "we tried
    // and it is still alive" — `stopOnce` reports success for the first and a failure for the second.
    if (handle === undefined) return undefined;
    stopping = true;
    try {
      return await handle.terminate(WORKFLOW_DESIGNER_PLAYGROUND_SHUTDOWN_LADDER);
    } finally {
      stopping = false;
      child = undefined;
      readiness = undefined;
    }
  };

  const restart = async (): Promise<void> => {
    if (child === undefined) return;
    child = undefined;
    readiness = undefined;
    await publish('restarting');
    for (let attempt = 0; attempt < WORKFLOW_DESIGNER_PLAYGROUND_RESTART_DELAYS_MS.length; attempt += 1) {
      const base = WORKFLOW_DESIGNER_PLAYGROUND_RESTART_DELAYS_MS[attempt] ?? 0;
      await ports.clock.sleep(jitteredRestartDelay(base, ports.entropy.nextUnitInterval()));
      const launched = await launch();
      if (launched.ok) {
        child = launched.child;
        readiness = launched.readiness;
        attachExitListener(launched.child);
        await publish('ready');
        return;
      }
    }
    diagnostics = [
      ...diagnostics,
      playgroundBridgeDiagnostic(DESIGNER_PLAYGROUND_BRIDGE_PROCESS_FAILED, {
        state: 'failed',
        attempts: WORKFLOW_DESIGNER_PLAYGROUND_RESTART_DELAYS_MS.length,
      }),
    ];
    await publish('failed');
  };

  const startOnce = async (): Promise<WorkflowDesignerPlaygroundStartResult> => {
    // AD-37 reconnect: only a LIVE child reporting the expected BOM may be reused. A stale cohort
    // is the exact case AD-33 forbids serving, so it is torn down rather than reconnected to.
    if (child !== undefined && readiness !== undefined && state === 'ready') {
      if (child.isAlive() && readiness.bomHash === ports.expectedBomHash) {
        const openedUri = await forwardAndOpen(readiness, child);
        return Object.freeze({
          ok: true as const,
          kind: 'ready' as const,
          state: 'ready' as const,
          port: readiness.port,
          basePath: readiness.basePath,
          pid: readiness.pid,
          openedUri,
        });
      }
      await terminateCurrent();
      await publish('stopped');
    }
    diagnostics = [];
    await publish('starting');
    const launched = await launch();
    if (!launched.ok) {
      diagnostics = [launched.diagnostic];
      await publish('failed');
      return failure('failed', diagnostics);
    }
    child = launched.child;
    readiness = launched.readiness;
    attachExitListener(launched.child);
    await publish('ready');
    const openedUri = await forwardAndOpen(launched.readiness, launched.child);
    return Object.freeze({
      ok: true as const,
      kind: 'ready' as const,
      state: 'ready' as const,
      port: launched.readiness.port,
      basePath: launched.readiness.basePath,
      pid: launched.readiness.pid,
      openedUri,
    });
  };

  const openOnce = async (): Promise<WorkflowDesignerPlaygroundOpenResult> => {
    if (child === undefined || readiness === undefined || state !== 'ready' || !child.isAlive()) {
      return failure(state, [
        playgroundBridgeDiagnostic(DESIGNER_PLAYGROUND_BRIDGE_PROCESS_FAILED, { state }),
      ]);
    }
    const openedUri = await forwardAndOpen(readiness, child);
    return Object.freeze({
      ok: true as const, kind: 'opened' as const, state: 'ready' as const, openedUri,
    });
  };

  const stopOnce = async (): Promise<WorkflowDesignerPlaygroundStopResult> => {
    const terminatedPids = await terminateCurrent();
    diagnostics = [];
    await publish('stopped');
    if (terminatedPids !== undefined && terminatedPids.length === 0) {
      // ⛔ A survivor is a FAILURE, not a success with an empty list. Reporting "stopped" over a
      // child still holding the port is how an orphan goes unnoticed until the next start fails.
      diagnostics = [
        playgroundBridgeDiagnostic(DESIGNER_PLAYGROUND_BRIDGE_PROCESS_FAILED, { state: 'stopped' }),
      ];
      return failure('stopped', diagnostics);
    }
    return Object.freeze({
      ok: true as const,
      kind: 'stopped' as const,
      state: 'stopped' as const,
      terminatedPids: terminatedPids ?? Object.freeze([]),
    });
  };

  return Object.freeze({
    state: () => state,
    readiness: () => readiness,
    diagnostics: () => Object.freeze([...diagnostics]),
    start: () => serialize(startOnce),
    open: () => serialize(openOnce),
    stop: () => serialize(stopOnce),
    settled: async () => {
      // Two passes: a transition may enqueue the next one (an exit listener queueing a restart).
      await queue;
      await queue;
    },
  });
};
