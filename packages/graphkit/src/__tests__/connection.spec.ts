import { describe, expect, it, vi } from 'vitest';
import { resolveWorkflowConnection } from '../connection.js';

describe('workflow connection validation', () => {
  const source = { nodeId: 'a', id: 'out', kind: 'source' as const };
  const target = { nodeId: 'b', id: 'in', kind: 'target' as const };
  it('normalizes either gesture direction and preserves handle identity', () => {
    const result = { source: 'a', sourceHandle: 'out', target: 'b', targetHandle: 'in' };
    expect(resolveWorkflowConnection(source, target)).toEqual(result);
    expect(resolveWorkflowConnection(target, source)).toEqual(result);
  });
  it('rejects disabled handles and same identity while permitting self-loops across handles', () => {
    expect(resolveWorkflowConnection({ ...source, canStart: false }, target)).toBeNull();
    expect(resolveWorkflowConnection(source, { ...target, canEnd: false })).toBeNull();
    expect(resolveWorkflowConnection(source, source, { mode: 'loose' })).toBeNull();
    expect(resolveWorkflowConnection(source, { ...target, nodeId: 'a' })).toEqual({ source: 'a', sourceHandle: 'out', target: 'a', targetHandle: 'in' });
  });
  it('applies strict and loose modes and allows the host to reject a proposal', () => {
    const other = { nodeId: 'b', id: 'out', kind: 'source' as const };
    expect(resolveWorkflowConnection(source, other)).toBeNull();
    expect(resolveWorkflowConnection(source, other, { mode: 'loose' })).not.toBeNull();
    expect(resolveWorkflowConnection(source, target, { validate: () => false })).toBeNull();
  });
  it('rejects unsupported modes supplied by untyped hosts', () => {
    expect(() => resolveWorkflowConnection(source, target, { mode: 'unknown' as 'strict' })).toThrow(TypeError);
  });
});

it('rejects asynchronous and nonboolean validation while retaining legacy undefined', async () => {
  const source = { nodeId: 'a', id: 'out', kind: 'source' as const }; const target = { nodeId: 'b', id: 'in', kind: 'target' as const };
  expect(resolveWorkflowConnection(source, target, { validate: (() => undefined) as never })).not.toBeNull();
  expect(() => resolveWorkflowConnection(source, target, { validate: (() => 'false') as never })).toThrow(/validator.*boolean/i);
  expect(() => resolveWorkflowConnection(source, target, { validate: (() => Promise.resolve(false)) as never })).toThrow(/validator.*boolean/i);
  const failure = new Error('async validation failure'); const report = vi.fn(); vi.stubGlobal('reportError', report);
  try {
    expect(() => resolveWorkflowConnection(source, target, { validate: (() => Promise.reject(failure)) as never })).toThrow(/validator.*boolean/i);
    await vi.waitFor(() => expect(report).toHaveBeenCalledWith(expect.objectContaining({ code: 'CONNECTION_VALIDATOR_ASYNC_REJECTED', cause: failure }))); 
  } finally { vi.unstubAllGlobals(); }
});
