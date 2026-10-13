/**
 * The extension-side adapter for the playground bridge: the ONLY file that spawns a process.
 *
 * ⚠️ NODE-ONLY, exempted by full repo-relative path in `scripts/check-web-bundle.mjs`'s
 * `NODE_ONLY_FILES` and reachable from `src/extension.node.ts` alone — `test/webHostPurity.spec.ts`
 * asserts both. The web host has no `child_process`, and the browser entry must never pull this in.
 *
 * Everything decidable without a process lives elsewhere: the security decision in
 * `playgroundBridgePolicy.ts`, the lifecycle in `playgroundLifecycle.ts`. What is left here is the
 * part that genuinely needs the operating system — a detached process group, a readiness line off a
 * pipe, and a kill ladder that reaps the whole tree.
 */
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import * as vscode from 'vscode';
import { EMBEDDED_WORKFLOW_DESIGNER_RELEASE_COHORT } from './generatedReleaseCohort.js';
import {
  WORKFLOW_DESIGNER_PLAYGROUND_DIAGNOSTIC_CODES,
  WORKFLOW_DESIGNER_PLAYGROUND_REJECTION_REASONS,
  playgroundBridgeDiagnostic,
  type WorkflowDesignerPlaygroundDiagnostic,
} from './playgroundBridgeContracts.js';
import type {
  WorkflowDesignerPlaygroundOpenResult,
  WorkflowDesignerPlaygroundReadiness,
  WorkflowDesignerPlaygroundStartResult,
  WorkflowDesignerPlaygroundState,
  WorkflowDesignerPlaygroundStopResult,
} from './playgroundBridgeContracts.js';
import {
  createWorkflowDesignerPlaygroundLifecycle,
  type WorkflowDesignerPlaygroundChild,
  type WorkflowDesignerPlaygroundShutdownLadder,
} from './playgroundLifecycle.js';
import {
  MAX_STDIO_LINE_BYTES,
  type WorkflowDesignerPlaygroundWorkspaceMeta,
  type WorkflowDesignerPlaygroundWorkspaceSaveFrame,
  type WorkflowDesignerPlaygroundWorkspaceSaveResultFrame,
} from './playgroundWorkspaceChannelContracts.js';
import {
  encodeWorkspacePush,
  type WorkflowDesignerPlaygroundWorkspaceSource,
} from './playgroundWorkspaceSnapshot.js';

/**
 * The extension-host half of the save RPC.
 *
 * ⛔ The parent does NOT implement it. `playgroundWorkspaceLink.ts` supplies the port, because the
 * compare-and-swap belongs to Epic 2's save session and this file's job is transport.
 */
export type WorkflowDesignerPlaygroundSavePort = (
  request: Omit<WorkflowDesignerPlaygroundWorkspaceSaveFrame, 'type' | 'id'>,
) => Promise<Omit<WorkflowDesignerPlaygroundWorkspaceSaveResultFrame, 'type' | 'id'>>;

export type WorkflowDesignerPlaygroundBridge = Readonly<{
  start(): Promise<WorkflowDesignerPlaygroundStartResult>;
  open(): Promise<WorkflowDesignerPlaygroundOpenResult>;
  stop(): Promise<WorkflowDesignerPlaygroundStopResult>;
  /** Deactivation / window reload. Terminates the tree and settles every queued transition. */
  shutdown(): Promise<WorkflowDesignerPlaygroundStopResult>;
  state(): WorkflowDesignerPlaygroundState;
  /** The bounded security diagnostics the running child has reported. */
  diagnostics(): readonly WorkflowDesignerPlaygroundDiagnostic[];
  /**
   * Pushes one workspace snapshot down the child's stdin.
   *
   * ⛔ RETAINED, and re-pushed after a restart. The lifecycle may replace the child at any time
   * (AD-38 §3's three-rung restart ladder); a fresh child with no snapshot would answer `409
   * workspace-unavailable` to a browser that was mid-session, with nothing to tell it otherwise.
   */
  pushWorkspace(
    loaded: WorkflowDesignerPlaygroundWorkspaceSource,
    meta: WorkflowDesignerPlaygroundWorkspaceMeta,
  ): Promise<void>;
  /** Binds the extension-host end of the correlated save RPC. One port, replaceable, never called here. */
  setSavePort(port: WorkflowDesignerPlaygroundSavePort | undefined): void;
}>;

/**
 * Where the child bundle sits, from either of the two places this module ever runs.
 *
 * Packaged, the bundle is `dist/playground-bridge-server.cjs` beside `dist/extension.node.js`.
 * From source (the packaged smoke's in-repo mode and local runs) the compiled bundle is one level
 * up in `dist/`. Both are probed and the first that EXISTS wins, so a missing bundle fails as a
 * start timeout with a named cause rather than as a silent spawn of nothing.
 */
export const resolvePlaygroundServerEntry = (fromDirectory: string): string | undefined => {
  const candidates = [
    join(fromDirectory, 'playground-bridge-server.cjs'),
    join(fromDirectory, '..', 'dist', 'playground-bridge-server.cjs'),
  ];
  return candidates.find(candidate => existsSync(candidate));
};

const ladderKill = async (
  childProcess: ChildProcessWithoutNullStreams,
  exited: Promise<void>,
  ladder: WorkflowDesignerPlaygroundShutdownLadder,
): Promise<readonly number[]> => {
  const pid = childProcess.pid;
  if (pid === undefined) return Object.freeze([]);
  const signalGroup = (signal: NodeJS.Signals): void => {
    try {
      // NEGATIVE pid: the whole process GROUP. The child is spawned `detached`, so it leads its own
      // group, and anything it spawned in turn dies with it. Killing the pid alone would leave
      // grandchildren holding the listening socket — the precise "no surviving child" failure.
      process.kill(-pid, signal);
    } catch {
      try {
        childProcess.kill(signal);
      } catch {
        // Already gone. Nothing to reap.
      }
    }
  };
  const within = async (milliseconds: number): Promise<boolean> => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<'timeout'>(resolvePromise => {
      timer = setTimeout(() => resolvePromise('timeout'), milliseconds);
      timer.unref?.();
    });
    const outcome = await Promise.race([exited.then(() => 'exited' as const), timeout]);
    if (timer !== undefined) clearTimeout(timer);
    return outcome === 'exited';
  };

  signalGroup('SIGTERM');
  // AD-38 §3: 2 s drain, then 2 s terminate, then 1 s force-kill/reap — 5 s in total.
  if (await within(ladder.drainMs + ladder.terminateMs)) return Object.freeze([pid]);
  signalGroup('SIGKILL');
  // ⛔ The answer is the outcome, not the attempt. This used to discard the boolean and return
  // `[pid]` regardless, so `stopPlayground` reported success over a child that had survived
  // SIGKILL and was still holding the listening socket.
  return await within(ladder.forceKillMs) ? Object.freeze([pid]) : Object.freeze([]);
};

/** A mint is one line in and one line out over a local pipe; a second is already pathological. */
const MINT_TIMEOUT_MS = 2_000;
/** Enough to diagnose a burst of rejections, few enough that a hostile child cannot grow the heap. */
const MAX_RETAINED_DIAGNOSTICS = 100;

const spawnPlaygroundChild = async (
  options: Readonly<{
    entry: string;
    assetRoot: string;
    bomHash: string;
    cwd: string;
    /** Read at CALL time, so a port bound after the spawn still serves this child. */
    savePort: () => WorkflowDesignerPlaygroundSavePort | undefined;
  }>,
): Promise<WorkflowDesignerPlaygroundChild> => {
  const childProcess = spawn(process.execPath, [options.entry], {
    cwd: options.cwd,
    // ⛔ `detached: true` is what makes the child lead its own process group, which is what makes
    // `process.kill(-pid)` able to reap a tree rather than orphan it.
    detached: true,
    stdio: ['pipe', 'pipe', 'pipe'],
    env: {
      ...process.env,
      BWD_PLAYGROUND_ASSET_ROOT: options.assetRoot,
      BWD_PLAYGROUND_BOM_HASH: options.bomHash,
    },
  });
  const pid = childProcess.pid ?? -1;

  let exitedResolve: () => void = () => undefined;
  const exited = new Promise<void>(resolvePromise => { exitedResolve = resolvePromise; });
  let alive = true;
  const exitListeners: (() => void)[] = [];
  childProcess.once('exit', () => {
    alive = false;
    exitedResolve();
    for (const listener of exitListeners) listener();
  });

  // The readiness line is BUFFERED as well as awaited. A child that reports before the lifecycle
  // asks would otherwise have its one readiness line dropped and be reaped as a start timeout.
  let receivedReadiness: WorkflowDesignerPlaygroundReadiness | undefined;
  let readyResolve: ((value: WorkflowDesignerPlaygroundReadiness | undefined) => void) | undefined;
  const pendingTokens = new Map<number, (token: string | undefined) => void>();
  const diagnostics: WorkflowDesignerPlaygroundDiagnostic[] = [];
  let pendingLine = '';
  childProcess.stdout.setEncoding('utf8');
  childProcess.stdout.on('data', chunk => {
    pendingLine += chunk as string;
    let newline = pendingLine.indexOf('\n');
    while (newline >= 0) {
      const line = pendingLine.slice(0, newline);
      pendingLine = pendingLine.slice(newline + 1);
      newline = pendingLine.indexOf('\n');
      let message: Record<string, unknown>;
      try {
        message = JSON.parse(line) as Record<string, unknown>;
      } catch {
        continue;
      }
      if (message.type === 'ready' && receivedReadiness === undefined) {
        receivedReadiness = Object.freeze({
          port: Number(message.port),
          basePath: String(message.basePath ?? '/'),
          pid: Number(message.pid ?? pid),
          tokenHandle: String(message.tokenHandle ?? ''),
          bomHash: String(message.bomHash ?? ''),
        });
        readyResolve?.(receivedReadiness);
        readyResolve = undefined;
      }
      if (message.type === 'token') {
        pendingTokens.get(Number(message.id))?.(String(message.token));
        pendingTokens.delete(Number(message.id));
      }
      /**
       * ⛔ THE ONE INBOUND REQUEST THE CHILD MAY MAKE, and it asks for no bytes.
       *
       * It carries a candidate and an expected revision; the answer comes from Epic 2's save
       * session, in THIS process, because the compare-and-swap must see the same published snapshot
       * the session is holding. The child gains no authority from it: whatever the session decides
       * is what it is told, including a refusal.
       */
      if (message.type === 'workspaceSave') {
        const id = Number(message.id);
        const port = options.savePort();
        void (async () => {
          const answer: Omit<WorkflowDesignerPlaygroundWorkspaceSaveResultFrame, 'type' | 'id'> =
            port === undefined
              ? { status: 'refused', reason: 'workspace-unavailable' }
              : await port({
                expectedRevision: typeof message.expectedRevision === 'number'
                  ? message.expectedRevision
                  : null,
                members: Array.isArray(message.members)
                  ? message.members as WorkflowDesignerPlaygroundWorkspaceSaveFrame['members']
                  : [],
                ...(typeof message.confirmation === 'string'
                  ? { confirmation: message.confirmation }
                  : {}),
              }).catch(() => ({ status: 'refused' as const, reason: 'workspace-unavailable' as const }));
          writeLine({ type: 'workspaceSaveResult', id, ...answer });
        })();
      }
    }
    // ⛔ THE CAP THE STDERR READER ALWAYS HAD AND THIS ACCUMULATOR NEVER DID — the mirror of the
    // child's. A child wedged mid-line would otherwise grow the extension host's heap without bound.
    if (pendingLine.length > MAX_STDIO_LINE_BYTES) pendingLine = '';
  });
  /**
   * The child's bounded security diagnostics, PARSED rather than discarded.
   *
   * ⛔ `stderr.resume()` alone drained them, so the AC requirement that a stable diagnostic is
   * *recorded* on an invalid Host/Origin or an expired/reused token was met by nothing observing it.
   * The record is REBUILT from the contract (`playgroundBridgeDiagnostic`) after checking the code
   * and reason against the frozen enums, so an unparseable — or hostile — line contributes no free
   * text to anything a host might log. The pipe is still fully drained either way.
   */
  let pendingError = '';
  childProcess.stderr.setEncoding('utf8');
  childProcess.stderr.on('data', chunk => {
    pendingError += chunk as string;
    let newline = pendingError.indexOf('\n');
    while (newline >= 0) {
      const line = pendingError.slice(0, newline);
      pendingError = pendingError.slice(newline + 1);
      newline = pendingError.indexOf('\n');
      let record: { code?: unknown; reason?: unknown };
      try {
        record = JSON.parse(line) as { code?: unknown; reason?: unknown };
      } catch {
        continue;
      }
      const code = WORKFLOW_DESIGNER_PLAYGROUND_DIAGNOSTIC_CODES
        .find(candidate => candidate === record.code);
      const reason = WORKFLOW_DESIGNER_PLAYGROUND_REJECTION_REASONS
        .find(candidate => candidate === record.reason);
      if (code === undefined) continue;
      // Bounded: a child answering a flood of rejections must not grow the extension host's heap.
      if (diagnostics.length >= MAX_RETAINED_DIAGNOSTICS) diagnostics.shift();
      diagnostics.push(playgroundBridgeDiagnostic(code, reason === undefined ? {} : { reason }));
    }
    // A line longer than the cap is garbage by definition; dropping it keeps the buffer bounded.
    if (pendingError.length > 4_096) pendingError = '';
  });
  // EPIPE on a child that died between its ready line and a write is an expected race, not a crash.
  childProcess.stdin.on('error', () => undefined);

  /**
   * ONE WRITER, AND IT HONOURS BACKPRESSURE.
   *
   * ⛔ `write()` returning `false` means the pipe's buffer is full; ignoring it is how a multi-frame
   * push of a large workspace grows the extension host's heap by the whole workspace instead of by
   * one frame. Writes are also SERIALISED through a promise chain, because two interleaved pushes
   * would interleave their frames on one pipe and the assembler would discard both runs.
   */
  let writeQueue: Promise<void> = Promise.resolve();
  const writeLine = (value: unknown): Promise<void> => {
    const next = writeQueue.then(async () => {
      if (!alive) return;
      const accepted = childProcess.stdin.write(`${JSON.stringify(value)}\n`);
      if (accepted) return;
      await new Promise<void>(settle => {
        const done = (): void => {
          childProcess.stdin.off('drain', done);
          settle();
        };
        childProcess.stdin.once('drain', done);
        // A child that dies mid-drain must not strand the queue behind it.
        exited.then(done, done);
      });
    });
    writeQueue = next.then(() => undefined, () => undefined);
    return next;
  };

  let nextRequestId = 0;
  return Object.freeze({
    pid,
    pushWorkspace: async (loaded, meta) => {
      for (const frame of encodeWorkspacePush(loaded, meta)) await writeLine(frame);
    },
    diagnostics: () => Object.freeze([...diagnostics]),
    isAlive: () => alive,
    onExit: listener => void exitListeners.push(listener),
    waitForReady: async timeoutMilliseconds => {
      if (receivedReadiness !== undefined) return receivedReadiness;
      if (!alive) return undefined;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const readiness = new Promise<WorkflowDesignerPlaygroundReadiness | undefined>(resolvePromise => {
        readyResolve = resolvePromise;
        timer = setTimeout(() => resolvePromise(undefined), timeoutMilliseconds);
        timer.unref?.();
      });
      const result = await Promise.race([readiness, exited.then(() => undefined)]);
      if (timer !== undefined) clearTimeout(timer);
      return result;
    },
    mintToken: async () => {
      const id = nextRequestId += 1;
      const answered = new Promise<string | undefined>(resolvePromise =>
        pendingTokens.set(id, resolvePromise));
      let timer: ReturnType<typeof setTimeout> | undefined;
      const timeout = new Promise<undefined>(resolvePromise => {
        timer = setTimeout(() => resolvePromise(undefined), MINT_TIMEOUT_MS);
        timer.unref?.();
      });
      void writeLine({ type: 'mint', id });
      // ⛔ BOUNDED, and racing the exit. This promise runs inside the lifecycle's serialisation
      // queue, so a child that hangs after its ready line, or dies raising EPIPE on the write above,
      // used to stall stop/open/shutdown behind it — and deactivation awaits the shutdown hook, so
      // the editor hung while the detached child was orphaned.
      const token = await Promise.race([answered, exited.then(() => undefined), timeout]);
      if (timer !== undefined) clearTimeout(timer);
      pendingTokens.delete(id);
      if (token === undefined) throw new Error('The playground bridge did not answer a token request.');
      return token;
    },
    trustForwardedUri: async (uri: string) => {
      await writeLine({ type: 'trust', uri });
    },
    terminate: ladder => ladderKill(childProcess, exited, ladder),
  });
};

/** AD-38 §3's 5 s shutdown ladder, plus a margin for a transition already in the queue. */
const SHUTDOWN_BUDGET_MS = 8_000;

export const createWorkflowDesignerPlaygroundBridge = (
  options: Readonly<{
    /** The extension's own directory. Packaged, this is the extracted VSIX's `extension/dist`. */
    moduleDirectory?: string;
    onRunningChanged?: (running: boolean) => void | Promise<void>;
  }> = {},
): WorkflowDesignerPlaygroundBridge => {
  const moduleDirectory = options.moduleDirectory ?? __dirname;
  type PushableChild = Readonly<{
    diagnostics(): readonly WorkflowDesignerPlaygroundDiagnostic[];
    pushWorkspace(
      loaded: WorkflowDesignerPlaygroundWorkspaceSource,
      meta: WorkflowDesignerPlaygroundWorkspaceMeta,
    ): Promise<void>;
  }>;
  let currentChild: PushableChild | undefined;
  let savePort: WorkflowDesignerPlaygroundSavePort | undefined;
  /**
   * ⛔ THE LAST PUSH IS RETAINED, and replayed into every child this bridge spawns.
   *
   * AD-38 §3 lets the lifecycle replace a crashed child silently, three times, behind the user's
   * back. A replacement with an empty snapshot would answer `409 workspace-unavailable` to a
   * browser that is still holding a session and a revision — a folder that was open a moment ago
   * appearing never to have been opened, with no event to tell anyone why.
   */
  let lastPush: Readonly<{
    loaded: WorkflowDesignerPlaygroundWorkspaceSource;
    meta: WorkflowDesignerPlaygroundWorkspaceMeta;
  }> | undefined;
  const lifecycle = createWorkflowDesignerPlaygroundLifecycle({
    clock: Object.freeze({
      now: () => Date.now(),
      sleep: milliseconds => new Promise<void>(resolvePromise => {
        const timer = setTimeout(resolvePromise, milliseconds);
        timer.unref?.();
      }),
    }),
    entropy: Object.freeze({ nextUnitInterval: () => Math.random() }),
    expectedBomHash: EMBEDDED_WORKFLOW_DESIGNER_RELEASE_COHORT.bomHash,
    spawn: async () => {
      const entry = resolvePlaygroundServerEntry(moduleDirectory);
      if (entry === undefined) {
        throw new Error('The packaged Workflow Designer playground bridge server is missing.');
      }
      const spawned = await spawnPlaygroundChild({
        entry,
        assetRoot: resolve(dirname(entry), '..', 'assets', 'playground'),
        bomHash: EMBEDDED_WORKFLOW_DESIGNER_RELEASE_COHORT.bomHash,
        cwd: dirname(entry),
        savePort: () => savePort,
      });
      currentChild = spawned as unknown as PushableChild;
      // ⛔ REPLAYED, not re-derived. A restarted child must see the same snapshot the browser is
      // still holding a revision of; re-reading the folder here would put a second reader on it.
      if (lastPush !== undefined) {
        await currentChild.pushWorkspace(lastPush.loaded, lastPush.meta).catch(() => undefined);
      }
      return spawned;
    },
    // ⛔ The forwarded URI is returned STRAIGHT to `openExternal`. It is not parsed, not compared to
    // `127.0.0.1`, and not rebuilt — in a Coder or Remote-SSH workspace its authority is a public
    // hostname, and any of those three would work locally and break in the host this story is for.
    resolveExternalUri: async uri =>
      (await vscode.env.asExternalUri(vscode.Uri.parse(uri))).toString(),
    openExternal: async uri => vscode.env.openExternal(vscode.Uri.parse(uri)),
    onStateChange: async (_state, running) => {
      await options.onRunningChanged?.(running);
    },
  });

  return Object.freeze({
    state: () => lifecycle.state(),
    diagnostics: () => [...lifecycle.diagnostics(), ...(currentChild?.diagnostics() ?? [])],
    setSavePort: port => { savePort = port; },
    pushWorkspace: async (loaded, meta) => {
      lastPush = Object.freeze({ loaded, meta });
      // No child yet (the playground has not been started) is not a failure: the retained push is
      // replayed by `spawn` the moment one exists.
      await currentChild?.pushWorkspace(loaded, meta);
    },
    start: () => lifecycle.start(),
    open: () => lifecycle.open(),
    stop: () => lifecycle.stop(),
    shutdown: async () => {
      // ⛔ BOUNDED. `deactivateWorkflowDesignerExtension` awaits this hook, so an unbounded stop
      // would hang the editor's deactivation — the one path on which the child must not be orphaned.
      // The budget is AD-38 §3's 5 s ladder plus a margin for the queue ahead of it.
      const stopped = await Promise.race([
        (async () => {
          const outcome = await lifecycle.stop();
          await lifecycle.settled();
          return outcome;
        })(),
        new Promise<WorkflowDesignerPlaygroundStopResult>(resolvePromise => {
          const timer = setTimeout(
            () => resolvePromise(Object.freeze({
              ok: false as const,
              kind: 'failed' as const,
              state: lifecycle.state(),
              diagnostics: Object.freeze([]),
            })),
            SHUTDOWN_BUDGET_MS,
          );
          timer.unref?.();
        }),
      ]);
      return stopped;
    },
  });
};
