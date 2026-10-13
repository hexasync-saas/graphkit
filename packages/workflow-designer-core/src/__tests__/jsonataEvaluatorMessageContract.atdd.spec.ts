import { Worker } from 'node:worker_threads';
import { describe, expect, it, vi } from 'vitest';

import {
  createJsonataEvaluator,
  createJsonataEvaluatorForTesting,
  type JsonataEvaluationBatchRequest,
  type JsonataEvaluationBatchResponse,
  type JsonataEvaluationTier,
} from '../jsonataEvaluator.js';
import type { DesignerProfileJsonObject } from '@beehexa/workflow-designer-profile';

const deepFreeze = <T>(value: T, seen = new WeakSet<object>()): T => {
  if (value === null || typeof value !== 'object' || seen.has(value)) return value;
  seen.add(value);
  for (const key of Reflect.ownKeys(value)) {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (descriptor !== undefined && 'value' in descriptor) deepFreeze(descriptor.value, seen);
  }
  return Object.freeze(value);
};

const canonicalSnapshot = (sourceIdentity = 'start'): DesignerProfileJsonObject => deepFreeze({
  schemaVersion: 1,
  workflowPath: ['classification-preview'],
  workflowSourceIdentity: 'classification-preview',
  workflowFields: {
    id: { state: 'present', value: 'classification-preview' },
    key: { state: 'present', value: 'preview-key' },
    name: { state: 'present', value: 'Classification preview' },
    routingFamily: { state: 'present', value: 'hexasync' },
    entryStepIdentity: { state: 'present', value: 'start' },
  },
  sourceIdentity,
  fields: {
    id: { state: 'present', value: sourceIdentity },
    key: { state: 'absent' },
    type: { state: 'present', value: 'TASK' },
    displayType: { state: 'absent' },
    provider: { state: 'present', value: 'hexasync' },
    next: { state: 'absent' },
    rootStep: { state: 'present', value: true },
  },
  extensions: {
    name: { state: 'absent' },
    data: { state: 'absent' },
    input: { state: 'absent' },
    inputs: { state: 'absent' },
    metadata: { state: 'present', value: { tenant: 'alpha' } },
    true: { state: 'absent' },
    false: { state: 'absent' },
    cases: { state: 'absent' },
    onFailure: { state: 'absent' },
    onCancelled: { state: 'absent' },
  },
});

const request = (
  batchId: string,
  expression: string,
  tier: JsonataEvaluationTier = 'T1',
  ruleId = 'dynamic-rule',
): JsonataEvaluationBatchRequest => ({
  schemaVersion: 1,
  batchId,
  tier,
  inputs: [{
    evaluationId: 'workflow/start',
    snapshot: canonicalSnapshot(),
    rules: [{ ruleId, declarationIndex: 0, expression }],
  }],
});

const failureFor = (
  response: JsonataEvaluationBatchResponse,
  ruleId: string,
) => response.evaluations.find(outcome => outcome.ruleId === ruleId);

/**
 * SLOW, and deliberately not BIG — the deadline and the memory guard must not share one trigger.
 *
 * ⛔ This was `$sort([1..1000000])`, which is not a slow expression at all: it is a HUGE one. Measured,
 * jsonata's `$sort` allocates super-linearly — `$sort([1..5000])` alone already peaks at 30 MiB of a
 * 64 MiB heap, and `[1..20000]` cannot complete inside it — so a million-element sort spends its entire
 * life racing the worker's memory limit, and whether the 250 ms T1 deadline or `ERR_WORKER_OUT_OF_MEMORY`
 * arrived first was decided by how loaded the machine was. Alone it timed out; inside the full suite it
 * came back `DESIGNER_JSONATA_MEMORY_LIMIT_EXCEEDED`, and the assertion that the DEADLINE is reaped failed
 * on a memory reap. A fixture race, not a defect in the evaluator — but one that can only be fixed here,
 * because the evaluator is right to report whichever limit it actually hit.
 *
 * Catastrophic REGEX BACKTRACKING separates the two: `/(a+)+c/` against 24 `a`s and no `c` is ~2^24 steps
 * of pure CPU in a few kilobytes — measured at seconds of work against ~4 MiB of heap — so contention can
 * only push it further past the deadline and never towards the memory guard. `$replace` with a regex
 * literal is on the evaluator's own `SAFE_BUILT_INS` allowlist, which a lambda (`$reduce(…, function(…))`,
 * the obvious alternative) is not: that comes straight back as `DESIGNER_JSONATA_FUNCTION_UNSUPPORTED`
 * without ever reaching a worker.
 */
const deadlineExpression = `$replace("${'a'.repeat(24)}b", /(a+)+c/, "x")`;
// Grow reachable objects incrementally; a single oversized V8 allocation can abort the host process.
const memoryPressureExpression = '[1..1000000].{"value": $string($)}';


describe('Story 1.7 — JSONata evaluator parent/worker message contract', () => {
  it('[P0] evaluates a correlated compile-wide batch in one disposable Node worker', async () => {
    const evaluator = createJsonataEvaluator({ tier: 'T1' });
    const batch: JsonataEvaluationBatchRequest = {
      schemaVersion: 1,
      batchId: 'batch-valid',
      tier: 'T1',
      inputs: [
        {
          evaluationId: 'workflow/start',
          snapshot: canonicalSnapshot('start'),
          rules: [{
            ruleId: 'dynamic-action',
            declarationIndex: 7,
            expression: `fields.id.value = "start" ? {
              "shapeId": "action",
              "contentKey": "dynamic-card",
              "styleKey": "dynamic-emphasis",
              "connectivityKey": "dynamic-flow",
              "semanticRole": "dynamic-action"
            } : null`,
          }],
        },
        {
          evaluationId: 'workflow/finish',
          snapshot: canonicalSnapshot('finish'),
          rules: [{
            ruleId: 'dynamic-finish',
            declarationIndex: 9,
            expression: 'fields.id.value = "finish" ? {"shapeId":"alternate"} : null',
          }],
        },
      ],
    };

    try {
      expect(evaluator.limits).toEqual({
        memoryMiB: 64,
        oldGenerationMiB: 48,
        youngGenerationMiB: 16,
        outputBytes: 256 * 1024,
        deadlineMsByTier: { T1: 250, T2: 1_000, T3: 5_000 },
      });
      const response = await evaluator.evaluateBatch(batch);
      expect(response).toMatchObject({
        batchId: 'batch-valid',
        status: 'completed',
        terminated: false,
        reaped: true,
        evaluations: [
          {
            evaluationId: 'workflow/start',
            ruleId: 'dynamic-action',
            declarationIndex: 7,
            status: 'matched',
            classification: {
              shapeId: 'action',
              contentKey: 'dynamic-card',
              styleKey: 'dynamic-emphasis',
              connectivityKey: 'dynamic-flow',
              semanticRole: 'dynamic-action',
            },
          },
          {
            evaluationId: 'workflow/finish',
            ruleId: 'dynamic-finish',
            declarationIndex: 9,
            status: 'matched',
            classification: { shapeId: 'alternate' },
          },
        ],
      });
      expect(JSON.stringify(response)).not.toContain('workflowFields');
      expect(evaluator.isAlive()).toBe(false);
    } finally {
      await evaluator.dispose();
    }
    expect(evaluator.isAlive()).toBe(false);
  });

  it('[P0] rejects unsafe references, placeholders, lambdas, and $toMillis pictures without rejecting conditionals', async () => {
    const evaluator = createJsonataEvaluator({ tier: 'T1' });
    const hostile = [
      ['eval-alias', '($alias := $eval; $alias("{\\"shapeId\\":\\"action\\"}"))'],
      ['now-alias', '($alias := $now; $alias())'],
      ['eval-higher-order', '$map(["{\\"shapeId\\":\\"action\\"}"], $eval)'],
      ['eval-partial', '$eval(?)'],
      ['to-millis-chain', '"2026-01-01" ~> $toMillis("[Y0001]-[M01]-[D01]")'],
      ['to-millis-picture', '$toMillis("2026-01-01", "[Y0001]-[M01]-[D01]")'],
      ['lambda-declaration', 'λ($value) { $value }({"shapeId":"action"})'],
    ] as const;
    const batch: JsonataEvaluationBatchRequest = {
      schemaVersion: 1,
      batchId: 'hostile-admission',
      tier: 'T1',
      inputs: [{
        evaluationId: 'workflow/start',
        snapshot: canonicalSnapshot(),
        rules: [
          ...hostile.map(([ruleId, expression], declarationIndex) => ({
            ruleId,
            declarationIndex,
            expression,
          })),
          {
            ruleId: 'valid-peer',
            declarationIndex: hostile.length,
            expression: '$contains(fields.id.value = "start" ? "start" : "finish", "start") ? {"shapeId":"action"} : null',
          },
        ],
      }],
    };

    try {
      const response = await evaluator.evaluateBatch(batch);
      for (const [ruleId] of hostile) {
        expect(failureFor(response, ruleId), ruleId).toMatchObject({
          evaluationId: 'workflow/start',
          status: 'failed',
          diagnostic: {
            code: 'DESIGNER_JSONATA_FUNCTION_UNSUPPORTED',
            safeDetails: { reason: 'function-unsupported' },
          },
        });
      }
      expect(failureFor(response, 'valid-peer')).toMatchObject({
        status: 'matched',
        classification: { shapeId: 'action' },
      });
    } finally {
      await evaluator.dispose();
    }
  });

  it('[P0] admits 16,384 Unicode-valid code units, rejects maximum-plus-one, and meters aggregate batch output', async () => {
    const exact = `${'a'.repeat(16_382)}😀`;
    const over = `${exact}a`;
    const evaluator = createJsonataEvaluator({ tier: 'T3' });
    const aggregateExpression = JSON.stringify({ shapeId: 'action', semanticRole: 'x'.repeat(16_384) });
    const aggregateRules = Array.from({ length: 80 }, (_, index) => ({
      ruleId: `aggregate-${index}`,
      declarationIndex: index + 2,
      expression: aggregateExpression,
    }));
    const batch: JsonataEvaluationBatchRequest = {
      schemaVersion: 1,
      batchId: 'bounded-output',
      tier: 'T3',
      inputs: [{
        evaluationId: 'workflow/start',
        snapshot: canonicalSnapshot(),
        rules: [
          { ruleId: 'exact-string', declarationIndex: 0, expression: JSON.stringify({ shapeId: exact }) },
          { ruleId: 'over-string', declarationIndex: 1, expression: JSON.stringify({ shapeId: over }) },
          ...aggregateRules,
        ],
      }],
    };

    try {
      const response = await evaluator.evaluateBatch(batch);
      expect(failureFor(response, 'exact-string')).toMatchObject({
        status: 'matched',
        classification: { shapeId: exact },
      });
      expect(failureFor(response, 'over-string')).toMatchObject({
        status: 'failed',
        diagnostic: {
          code: 'DESIGNER_JSONATA_OUTPUT_INVALID',
          safeDetails: { reason: 'output-invalid' },
        },
      });
      expect(response.evaluations.some(outcome => (
        outcome.status === 'failed'
        && outcome.diagnostic.code === 'DESIGNER_JSONATA_OUTPUT_LIMIT_EXCEEDED'
      ))).toBe(true);
      expect(new TextEncoder().encode(JSON.stringify(response)).byteLength).toBeLessThanOrEqual(256 * 1024);
      expect(response.outputTruncated).toBe(true);
      expect(response.evaluations.map(outcome => [
        outcome.evaluationId,
        outcome.ruleId,
        outcome.declarationIndex,
      ])).toEqual(batch.inputs[0]!.rules.map(rule => [
        'workflow/start',
        rule.ruleId,
        rule.declarationIndex,
      ]));
      for (const outcome of response.evaluations.filter(candidate => (
        candidate.ruleId.startsWith('aggregate-') && candidate.status === 'failed'
      ))) {
        expect(outcome).toMatchObject({
          evaluationId: 'workflow/start',
          diagnostic: {
            code: 'DESIGNER_JSONATA_OUTPUT_LIMIT_EXCEEDED',
            safeDetails: {
              ruleId: outcome.ruleId,
              declarationIndex: outcome.declarationIndex,
              reason: 'output-limit',
              maximumBytes: 256 * 1024,
            },
          },
        });
      }
    } finally {
      await evaluator.dispose();
    }
  });

  it('[P0] reaps deadline, memory, and dispose-during-startup races before settling', async () => {
    const deadlineEvaluator = createJsonataEvaluator({ tier: 'T1' });
    let settled = false;
    const deadline = deadlineEvaluator.evaluateBatch(request(
      'deadline',
      deadlineExpression,
      'T1',
      'deadline-breach',
    ));
    void deadline.then(() => {
      settled = true;
    });
    await new Promise<void>(resolve => setImmediate(resolve));
    expect(settled).toBe(false);
    const deadlineResponse = await deadline;
    expect(deadlineResponse).toMatchObject({
      status: 'terminated',
      terminated: true,
      reaped: true,
      evaluations: [{
        ruleId: 'deadline-breach',
        diagnostic: {
          code: 'DESIGNER_JSONATA_TIMEOUT',
          safeDetails: { tier: 'T1', maximumMs: 250, reason: 'deadline' },
        },
      }],
    });
    expect(deadlineEvaluator.isAlive()).toBe(false);
    await deadlineEvaluator.dispose();

    // Keep the real worker's memory limit independent of wall-clock scheduling contention.
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const memoryEvaluator = createJsonataEvaluator({ tier: 'T3' });
    try {
      const memoryResponse = await memoryEvaluator.evaluateBatch(request(
        'memory',
        memoryPressureExpression,
        'T3',
        'memory-breach',
      ));
      expect(memoryResponse).toMatchObject({
        status: 'terminated',
        terminated: true,
        reaped: true,
        evaluations: [{
          ruleId: 'memory-breach',
          diagnostic: {
            code: 'DESIGNER_JSONATA_MEMORY_LIMIT_EXCEEDED',
            safeDetails: { maximumMiB: 64, reason: 'memory-limit' },
          },
        }],
      });
      expect(memoryEvaluator.isAlive()).toBe(false);
    } finally {
      await memoryEvaluator.dispose();
      vi.useRealTimers();
    }

    const startupEvaluator = createJsonataEvaluator({ tier: 'T1' });
    const startup = startupEvaluator.evaluateBatch(request(
      'startup-race',
      '{"shapeId":"action"}',
      'T1',
      'startup-race',
    ));
    const disposal = startupEvaluator.dispose();
    const startupResponse = await startup;
    await disposal;
    expect(startupResponse).toMatchObject({ reaped: true });
    expect(failureFor(startupResponse, 'startup-race')).toMatchObject({
      status: 'failed',
      diagnostic: { code: 'DESIGNER_JSONATA_RUNTIME_UNAVAILABLE' },
    });
    expect(startupEvaluator.isAlive()).toBe(false);
  });

  it('[P0] reports the Node-only runtime as unavailable through the private capability seam', async () => {
    let workerCreationAttempted = false;
    const evaluator = createJsonataEvaluatorForTesting({
      available: () => false,
      createWorker: async () => {
        workerCreationAttempted = true;
        throw new Error('The no-Node branch must not attempt worker creation.');
      },
    });

    const response = await evaluator.evaluateBatch(request(
      'no-node-runtime',
      '{"shapeId":"action"}',
      'T1',
      'no-node-runtime',
    ));

    expect(workerCreationAttempted).toBe(false);
    expect(response).toMatchObject({
      status: 'completed',
      terminated: false,
      reaped: false,
      evaluations: [{
        evaluationId: 'workflow/start',
        ruleId: 'no-node-runtime',
        declarationIndex: 0,
        status: 'failed',
        diagnostic: {
          code: 'DESIGNER_JSONATA_RUNTIME_UNAVAILABLE',
          safeDetails: { reason: 'runtime-unavailable', tier: 'T1' },
        },
      }],
    });
    expect(evaluator.isAlive()).toBe(false);
  });

  it('[P1] reports invalid syntax from the real worker with in-budget cleanup', async () => {
    // Control only the lifecycle clock, so host scheduling cannot turn parser coverage into
    // deadline coverage. The real worker still parses the expression and is physically reaped.
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const evaluator = createJsonataEvaluator({ tier: 'T1' });
    try {
      const response = await evaluator.evaluateBatch(request('invalid-syntax', '{', 'T1'));
      expect(response).toMatchObject({
        status: 'completed',
        terminated: false,
        reaped: true,
        evaluations: [{
          evaluationId: 'workflow/start',
          ruleId: 'dynamic-rule',
          declarationIndex: 0,
          status: 'failed',
          diagnostic: {
            code: 'DESIGNER_JSONATA_SYNTAX_INVALID',
            safeDetails: { reason: 'syntax-invalid' },
          },
        }],
      });
    } finally {
      await evaluator.dispose();
      vi.useRealTimers();
    }
  });

  it('[P1] replaces an accepted invalid-rule outcome when real worker cleanup crosses the total deadline', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const nativeTerminate = Worker.prototype.terminate;
    const reaping = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    const termination = vi.spyOn(Worker.prototype, 'terminate').mockImplementation(async function (this: Worker) {
      reaping.resolve();
      await release.promise;
      return nativeTerminate.call(this);
    });
    const evaluator = createJsonataEvaluator({ tier: 'T1' });
    try {
      const pending = evaluator.evaluateBatch(request('slow-cleanup', '{', 'T1'));
      await reaping.promise;
      await vi.advanceTimersByTimeAsync(251);
      release.resolve();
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
            safeDetails: { tier: 'T1', maximumMs: 250, reason: 'deadline' },
          },
        }],
      });
    } finally {
      release.resolve();
      await evaluator.dispose();
      termination.mockRestore();
      vi.useRealTimers();
    }
  });

  it('[P0] immediately terminates a raw worker retained after teardown has started', async () => {
    type EventName = 'message' | 'error' | 'exit';
    type Listener = (...arguments_: unknown[]) => void;
    const listeners: Record<EventName, Set<Listener>> = {
      message: new Set(),
      error: new Set(),
      exit: new Set(),
    };
    let terminationCalls = 0;
    const worker = {
      postMessage: (): void => undefined,
      terminate: async (): Promise<number> => {
        terminationCalls += 1;
        return 0;
      },
      on: (event: EventName, listener: Listener): void => {
        listeners[event].add(listener);
      },
      off: (event: EventName, listener: Listener): void => {
        listeners[event].delete(listener);
      },
    };
    const started = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    let terminatedInsideRetain = false;
    const evaluator = createJsonataEvaluatorForTesting({
      available: () => true,
      createWorker: async retain => {
        started.resolve();
        await release.promise;
        retain(worker);
        terminatedInsideRetain = terminationCalls > 0;
        return worker;
      },
    });
    const pending = evaluator.evaluateBatch(request(
      'retain-after-teardown',
      '{"shapeId":"action"}',
      'T1',
      'retain-after-teardown',
    ));
    await started.promise;
    const disposal = evaluator.dispose();
    release.resolve();

    const response = await pending;
    await disposal;
    expect(terminatedInsideRetain).toBe(true);
    expect(terminationCalls).toBeGreaterThan(0);
    expect(response).toMatchObject({
      reaped: true,
      evaluations: [{
        ruleId: 'retain-after-teardown',
        diagnostic: { code: 'DESIGNER_JSONATA_RUNTIME_UNAVAILABLE' },
      }],
    });
  });

});

describe('Story 1.16 — parsed JSONata admission boundary', () => {
  it('[P0] admits an optional regex quantifier inside a pure conditional classifier', async () => {
    const evaluator = createJsonataEvaluator({ tier: 'T2' });
    const batch: JsonataEvaluationBatchRequest = {
      ...request('regex-optional-conditional', '', 'T2'),
      inputs: [{
        evaluationId: 'workflow/start',
        snapshot: canonicalSnapshot(),
        rules: [
          {
            ruleId: 'regex-optional',
            declarationIndex: 7,
            expression: '$contains(fields.id.value, /sta?rt/) ? {"shapeId":"action","semanticRole":"regex-optional"} : null',
          },
          {
            ruleId: 'conditional-peer',
            declarationIndex: 9,
            expression: 'fields.id.value = "start" ? {"shapeId":"action"} : null',
          },
        ],
      }],
    };

    try {
      const response = await evaluator.evaluateBatch(batch);
      expect(response).toMatchObject({
        batchId: 'regex-optional-conditional',
        status: 'completed',
        terminated: false,
        reaped: true,
      });
      expect(failureFor(response, 'regex-optional')).toMatchObject({
        evaluationId: 'workflow/start',
        ruleId: 'regex-optional',
        declarationIndex: 7,
        status: 'matched',
        classification: { shapeId: 'action', semanticRole: 'regex-optional' },
      });
      expect(failureFor(response, 'conditional-peer')).toMatchObject({
        evaluationId: 'workflow/start',
        ruleId: 'conditional-peer',
        declarationIndex: 9,
        status: 'matched',
        classification: { shapeId: 'action' },
      });
    } finally {
      await evaluator.dispose();
    }
  });

  it('[P0] rejects a denied evaluator call following a quote-bearing regex literal', async () => {
    const evaluator = createJsonataEvaluator({ tier: 'T2' });

    try {
      const response = await evaluator.evaluateBatch(request(
        'regex-hidden-eval',
        `($contains("x", /'/); $eval('{"shapeId":"action"}'))`,
        'T2',
        'regex-hidden-eval',
      ));
      expect(failureFor(response, 'regex-hidden-eval')).toMatchObject({
        evaluationId: 'workflow/start',
        ruleId: 'regex-hidden-eval',
        declarationIndex: 0,
        status: 'failed',
        outcome: 'unknown',
        fallback: { shapeId: 'unknown' },
        diagnostic: {
          code: 'DESIGNER_JSONATA_FUNCTION_UNSUPPORTED',
          severity: 'warning',
          safeDetails: {
            ruleId: 'regex-hidden-eval',
            declarationIndex: 0,
            reason: 'function-unsupported',
            fallbackShapeId: 'unknown',
          },
        },
      });
    } finally {
      await evaluator.dispose();
    }
  });

  it('[P0] rejects a self-shadowed denied builtin invoked through a parenthesized alias', async () => {
    const evaluator = createJsonataEvaluator({ tier: 'T2' });

    try {
      const response = await evaluator.evaluateBatch(request(
        'self-shadowed-eval',
        `($eval := $eval; ($eval)('{"shapeId":"action"}'))`,
        'T2',
        'self-shadowed-eval',
      ));
      expect(failureFor(response, 'self-shadowed-eval')).toMatchObject({
        evaluationId: 'workflow/start',
        ruleId: 'self-shadowed-eval',
        declarationIndex: 0,
        status: 'failed',
        outcome: 'unknown',
        fallback: { shapeId: 'unknown' },
        diagnostic: {
          code: 'DESIGNER_JSONATA_FUNCTION_UNSUPPORTED',
          severity: 'warning',
          safeDetails: {
            ruleId: 'self-shadowed-eval',
            declarationIndex: 0,
            reason: 'function-unsupported',
            fallbackShapeId: 'unknown',
          },
        },
      });
    } finally {
      await evaluator.dispose();
    }
  });

  it('[P0] rejects a quoted custom function declaration even when its parameter has a data binding', async () => {
    const evaluator = createJsonataEvaluator({ tier: 'T2' });

    try {
      const response = await evaluator.evaluateBatch(request(
        'quoted-custom-function',
        '($value := "start"; `function`($value) { {"shapeId":"action","semanticRole":$value} }($value))',
        'T2',
        'quoted-custom-function',
      ));
      expect(failureFor(response, 'quoted-custom-function')).toMatchObject({
        evaluationId: 'workflow/start',
        ruleId: 'quoted-custom-function',
        declarationIndex: 0,
        status: 'failed',
        outcome: 'unknown',
        fallback: { shapeId: 'unknown' },
        diagnostic: {
          code: 'DESIGNER_JSONATA_FUNCTION_UNSUPPORTED',
          severity: 'warning',
          safeDetails: {
            ruleId: 'quoted-custom-function',
            declarationIndex: 0,
            reason: 'function-unsupported',
            fallbackShapeId: 'unknown',
          },
        },
      });
    } finally {
      await evaluator.dispose();
    }
  });

  // Novel host-call coverage, not inferred RED: baseline already rejects unknown custom symbols.
  it('[P0] fails closed for an unavailable host classification capability', async () => {
    const evaluator = createJsonataEvaluator({ tier: 'T2' });

    try {
      const response = await evaluator.evaluateBatch(request(
        'unavailable-host-capability',
        '$hostClassify(fields.id.value)',
        'T2',
        'unavailable-host-capability',
      ));
      expect(failureFor(response, 'unavailable-host-capability')).toMatchObject({
        evaluationId: 'workflow/start',
        ruleId: 'unavailable-host-capability',
        declarationIndex: 0,
        status: 'failed',
        outcome: 'unknown',
        fallback: { shapeId: 'unknown' },
        diagnostic: {
          code: 'DESIGNER_JSONATA_FUNCTION_UNSUPPORTED',
          severity: 'warning',
          safeDetails: {
            ruleId: 'unavailable-host-capability',
            declarationIndex: 0,
            reason: 'function-unsupported',
            fallbackShapeId: 'unknown',
          },
        },
      });
    } finally {
      await evaluator.dispose();
    }
  });
});

describe('Story 1.16 — indirect picture-form admission', () => {
  it('[P0] rejects a self-shadowed picture toMillis builtin through a parenthesized alias', async () => {
    const evaluator = createJsonataEvaluator({ tier: 'T2' });
    try {
      const response = await evaluator.evaluateBatch(request(
        'self-shadowed-picture',
        '($toMillis := $toMillis; ($toMillis)("2026-01-01", "[Y0001]-[M01]-[D01]"))',
        'T2',
        'self-shadowed-picture',
      ));
      expect(failureFor(response, 'self-shadowed-picture')).toMatchObject({
        evaluationId: 'workflow/start',
        ruleId: 'self-shadowed-picture',
        declarationIndex: 0,
        status: 'failed',
        fallback: { shapeId: 'unknown' },
        diagnostic: {
          code: 'DESIGNER_JSONATA_FUNCTION_UNSUPPORTED',
          safeDetails: { reason: 'function-unsupported' },
        },
      });
    } finally {
      await evaluator.dispose();
    }
  });
});

describe('Story 1.16 — newly disclosed unbounded builtin admission', () => {
  // Pinned 2.2.2 pad allocation is unbounded (upstream issue 828).
  it('[P0] rejects the newly disclosed unbounded pad builtin even for a benign width', async () => {
    const evaluator = createJsonataEvaluator({ tier: 'T2' });
    try {
      const response = await evaluator.evaluateBatch(request(
        'unbounded-pad',
        '{"shapeId":"action","semanticRole":$pad("x",8)}',
        'T2',
        'unbounded-pad',
      ));
      expect(failureFor(response, 'unbounded-pad')).toMatchObject({
        evaluationId: 'workflow/start',
        ruleId: 'unbounded-pad',
        declarationIndex: 0,
        status: 'failed',
        fallback: { shapeId: 'unknown' },
        diagnostic: {
          code: 'DESIGNER_JSONATA_FUNCTION_UNSUPPORTED',
          safeDetails: { reason: 'function-unsupported' },
        },
      });
    } finally {
      await evaluator.dispose();
    }
  });
});

describe('Story 1.16 — executable AST metadata and argument scope', () => {
  it.each([
    ['context-predicate', '($[$eval("true")]; {"shapeId":"action"})'],
    ['block-predicate', '({"shapeId":"action"})[$eval("true")]'],
    ['builtin-predicate', '$trim[$eval("true")]("x")'],
    ['local-predicate', '($x := "x"; $x[$eval("true")]; {"shapeId":"action"})'],
    ['argument-shadow', '($append($string := /a/, $string("a")); {"shapeId":"action"})'],
    ['focus-shadow', '($r := /a/; $r@$string.$string("a"); {"shapeId":"action"})'],
    ['index-shadow', '([1,2]#$string.$string("a"); {"shapeId":"action"})'],
    ['format-picture', '$fromMillis(0, "[M01,8]")'],
    ['chained-format-picture', '0 ~> $fromMillis("[M01,8]")'],
  ])('[P0] rejects denied syntax in %s', async (ruleId, expression) => {
    const evaluator = createJsonataEvaluator({ tier: 'T2' });
    try {
      const response = await evaluator.evaluateBatch(request(ruleId!, expression!, 'T2', ruleId!));
      expect(failureFor(response, ruleId!)).toMatchObject({
        status: 'failed',
        outcome: 'unknown',
        fallback: { shapeId: 'unknown' },
        diagnostic: { code: 'DESIGNER_JSONATA_FUNCTION_UNSUPPORTED' },
      });
    } finally {
      await evaluator.dispose();
    }
  });

  it('[P0] preserves sequential scalar arguments and default ISO formatting', async () => {
    const evaluator = createJsonataEvaluator({ tier: 'T2' });
    try {
      const response = await evaluator.evaluateBatch(request(
        'scalar-argument-scope',
        '($append($x := "action", $x); {"shapeId":$x,"semanticRole":$fromMillis(0)})',
        'T2',
      ));
      expect(response.evaluations[0]).toMatchObject({
        status: 'matched',
        classification: { shapeId: 'action', semanticRole: '1970-01-01T00:00:00.000Z' },
      });
    } finally {
      await evaluator.dispose();
    }
  });

  it.each([
    '$boolean($x := "action") ? {"shapeId":$x} : null',
    '$not($boolean($x := "action")) ? null : {"shapeId":$x}',
  ])('[P0] preserves predicate bindings in conditional branches: %s', async expression => {
    const evaluator = createJsonataEvaluator({ tier: 'T2' });
    try {
      const response = await evaluator.evaluateBatch(request(
        'conditional-binding', `(${expression})`, 'T2',
      ));
      expect(response.evaluations[0]).toMatchObject({
        status: 'matched',
        classification: { shapeId: 'action' },
      });
    } finally {
      await evaluator.dispose();
    }
  });
});
