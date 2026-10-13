import { describe, expect, it, vi } from 'vitest';

import {
  createJsonataEvaluatorForTesting,
  type JsonataEvaluationBatchRequest,
  type JsonataEvaluationBatchResponse,
} from '../jsonataEvaluator.js';
import type { DesignerProfileJsonObject } from '@beehexa/workflow-designer-profile';

/**
 * Story 1.16: one tier deadline includes startup and successful termination/reaping.
 * Self-reap error/exit events must not replace the timeout with runtime-unavailable.
 */
const snapshot = (): DesignerProfileJsonObject => Object.freeze({
  schemaVersion: 1,
  sourceIdentity: 'start',
  fields: Object.freeze({ id: Object.freeze({ state: 'present', value: 'start' }) }),
}) as unknown as DesignerProfileJsonObject;

const request = (batchId: string): JsonataEvaluationBatchRequest => ({
  schemaVersion: 1,
  batchId,
  tier: 'T1',
  inputs: [{
    evaluationId: 'workflow/start',
    snapshot: snapshot(),
    rules: [{ ruleId: 'dynamic-rule', declarationIndex: 0, expression: '$' }],
  }],
});

const successfulEvaluation = Object.freeze({
  evaluationId: 'workflow/start',
  ruleId: 'dynamic-rule',
  declarationIndex: 0,
  status: 'matched' as const,
  outcome: 'matched' as const,
  classification: Object.freeze({ shapeId: 'card' }),
  trace: Object.freeze({ inputSchemaVersion: 1 as const, inputDigest: 'digest' }),
});

type Listener = (...arguments_: unknown[]) => void;

/** Controlled startup/reaping latency; no real-worker or real-host claim is made by this seam. */
const stallingRuntime = (
  raise: 'none' | 'error' | 'exit',
  startupMs = 0,
  reapingMs = 400,
  startupGate?: Promise<void>,
  rejectTermination = false,
) => {
  const listeners = new Map<string, Listener[]>();
  const emit = (event: string, value?: unknown): void => {
    for (const listener of [...(listeners.get(event) ?? [])]) listener(value);
  };
  const worker = {
    postMessage(value: unknown) {
      const id = (value as { id: number }).id;
      setTimeout(() => {
        emit('message', {
          id,
          response: { evaluations: [successfulEvaluation], outputTruncated: false },
        });
      }, 1);
    },
    async terminate() {
      await new Promise<void>(resolve => setTimeout(resolve, reapingMs));
      if (rejectTermination) throw new Error('Termination failed without confirmed worker exit.');
      if (raise === 'error') emit('error', new Error('worker reaped'));
      if (raise === 'exit') emit('exit', 0);
      return 0;
    },
    on(event: string, listener: Listener) {
      listeners.set(event, [...(listeners.get(event) ?? []), listener]);
    },
    off(event: string, listener: Listener) {
      listeners.set(event, (listeners.get(event) ?? []).filter(candidate => candidate !== listener));
    },
  };
  return {
    available: () => true,
    createWorker: async (retain: (candidate: typeof worker) => Promise<void> | undefined) => {
      // Hand the raw handle over exactly as the Node runtime does, so `reap()` really awaits
      // `terminate()` — that await is the window all three races live in.
      const retained = retain(worker);
      if (retained !== undefined) {
        await retained;
        throw new Error('runtime unavailable');
      }
      await new Promise<void>(resolve => setTimeout(resolve, startupMs));
      await startupGate;
      return worker;
    },
  };
};

describe('Story 1.16 — JSONata total lifecycle deadline', () => {
  // Retained self-reap event controls; completion within T1 must preserve the correlated success.
  it.each(['error', 'exit'] as const)('[P0] keeps an in-budget success during self-reap %s', async raise => {
    vi.useFakeTimers();
    const evaluator = createJsonataEvaluatorForTesting(stallingRuntime(raise, 0, 20));
    try {
      const pending = evaluator.evaluateBatch(request(`in-budget-${raise}`));
      await vi.advanceTimersByTimeAsync(40);
      const response = await pending;
      expect(response).toMatchObject({ status: 'completed', terminated: false, reaped: true });
      expect(response.evaluations).toEqual([successfulEvaluation]);
    } finally {
      await evaluator.dispose();
      vi.useRealTimers();
    }
  });

  it.each([
    ['T1', 250],
    ['T2', 1_000],
    ['T3', 5_000],
  ] as const)('[P0] includes startup in the %s total deadline', async (tier, maximumMs) => {
    vi.useFakeTimers();
    const evaluator = createJsonataEvaluatorForTesting(
      stallingRuntime('none', maximumMs + 20, 0),
      { tier },
    );
    try {
      const pending = evaluator.evaluateBatch({ ...request(`startup-${tier}`), tier });
      await vi.advanceTimersByTimeAsync(maximumMs + 40);
      const response = await pending;
      expect(response).toMatchObject({
        status: 'terminated',
        terminated: true,
        reaped: true,
        evaluations: [{
          evaluationId: 'workflow/start',
          ruleId: 'dynamic-rule',
          declarationIndex: 0,
          status: 'failed',
          fallback: { shapeId: 'unknown' },
          diagnostic: {
            code: 'DESIGNER_JSONATA_TIMEOUT',
            safeDetails: { tier, maximumMs, reason: 'deadline' },
          },
        }],
      });
      expect(evaluator.isAlive()).toBe(false);
    } finally {
      await evaluator.dispose();
      vi.useRealTimers();
    }
  });

  it('[P0] times out and reaps a retained worker whose startup never becomes ready', async () => {
    vi.useFakeTimers();
    const readiness = Promise.withResolvers<void>();
    const evaluator = createJsonataEvaluatorForTesting(stallingRuntime('none', 0, 0, readiness.promise));
    let response: JsonataEvaluationBatchResponse | undefined;
    const pending = evaluator.evaluateBatch(request('never-ready'));
    void pending.then(value => { response = value; });
    try {
      await vi.advanceTimersByTimeAsync(251);
      expect(response).toMatchObject({
        status: 'terminated',
        terminated: true,
        reaped: true,
        evaluations: [{
          evaluationId: 'workflow/start',
          ruleId: 'dynamic-rule',
          declarationIndex: 0,
          diagnostic: {
            code: 'DESIGNER_JSONATA_TIMEOUT',
            safeDetails: { tier: 'T1', maximumMs: 250, reason: 'deadline' },
          },
        }],
      });
      expect(evaluator.isAlive()).toBe(false);
    } finally {
      readiness.resolve();
      await vi.runAllTimersAsync();
      await pending;
      await evaluator.dispose();
      vi.useRealTimers();
    }
  });

  it.each([
    ['T1', 250, 'none'],
    ['T2', 1_000, 'error'],
    ['T3', 5_000, 'exit'],
  ] as const)('[P0] includes successful reaping in the %s total deadline', async (tier, maximumMs, raise) => {
    vi.useFakeTimers();
    const evaluator = createJsonataEvaluatorForTesting(
      stallingRuntime(raise, 0, maximumMs + 20),
      { tier },
    );
    try {
      const pending = evaluator.evaluateBatch({ ...request(`reaping-${tier}`), tier });
      await vi.advanceTimersByTimeAsync(maximumMs + 40);
      const response = await pending;
      expect(response).toMatchObject({
        status: 'terminated',
        terminated: true,
        reaped: true,
        evaluations: [{
          evaluationId: 'workflow/start',
          ruleId: 'dynamic-rule',
          declarationIndex: 0,
          status: 'failed',
          fallback: { shapeId: 'unknown' },
          diagnostic: {
            code: 'DESIGNER_JSONATA_TIMEOUT',
            safeDetails: { tier, maximumMs, reason: 'deadline' },
          },
        }],
      });
      expect(evaluator.isAlive()).toBe(false);
    } finally {
      await evaluator.dispose();
      vi.useRealTimers();
    }
  });

  it('[P0] does not report a worker as reaped when termination rejects without an exit', async () => {
    vi.useFakeTimers();
    const evaluator = createJsonataEvaluatorForTesting(
      stallingRuntime('none', 0, 0, undefined, true),
    );
    try {
      const pending = evaluator.evaluateBatch(request('failed-reap'));
      await vi.advanceTimersByTimeAsync(300);
      const response = await pending;
      expect(response.reaped).toBe(false);
      expect(response.evaluations.map(outcome => ({
        evaluationId: outcome.evaluationId,
        ruleId: outcome.ruleId,
        declarationIndex: outcome.declarationIndex,
      }))).toEqual([{
        evaluationId: 'workflow/start',
        ruleId: 'dynamic-rule',
        declarationIndex: 0,
      }]);
    } finally {
      await evaluator.dispose();
      vi.useRealTimers();
    }
  });

  it('[P0] settles before retention and reaps a handle arriving after the deadline', async () => {
    vi.useFakeTimers();
    const gate = Promise.withResolvers<void>();
    const runtime = stallingRuntime('none', 0, 0);
    let lateWorkerAlive: boolean | undefined;
    const evaluator = createJsonataEvaluatorForTesting({
      available: () => true,
      createWorker: async retain => {
        await gate.promise;
        return runtime.createWorker(worker => {
          lateWorkerAlive = true;
          return retain({
            ...worker,
            terminate: async () => {
              const result = await worker.terminate();
              lateWorkerAlive = false;
              return result;
            },
          });
        });
      },
    });
    try {
      let response: JsonataEvaluationBatchResponse | undefined;
      void evaluator.evaluateBatch(request('before-retention')).then(value => { response = value; });
      await vi.advanceTimersByTimeAsync(250);
      expect(response).toMatchObject({
        status: 'terminated',
        terminated: true,
        reaped: false,
        evaluations: [{
          evaluationId: 'workflow/start',
          ruleId: 'dynamic-rule',
          declarationIndex: 0,
          diagnostic: { code: 'DESIGNER_JSONATA_TIMEOUT' },
        }],
      });
      gate.resolve();
      await vi.runAllTimersAsync();
      expect(lateWorkerAlive).toBe(false);
    } finally {
      gate.resolve();
      await vi.runAllTimersAsync();
      await evaluator.dispose();
      vi.useRealTimers();
    }
  });
});
