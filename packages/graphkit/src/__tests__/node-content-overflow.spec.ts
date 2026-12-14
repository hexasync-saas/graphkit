import { describe, expect, it, vi } from 'vitest';
import { createWorkflowNodeOverflowAdvisory, measureWorkflowNodeOverflow } from '../node-content-overflow.js';

describe('node content overflow advisory', () => {
  const box = { x: 0, y: 0, width: 100, height: 100 };
  const diamond = ({ x, y }: { x: number; y: number }) => Math.abs(x - 50) + Math.abs(y - 50) <= 50;
  it('uses the measured outline, detecting content outside a diamond but inside its box', () => {
    const fits = measureWorkflowNodeOverflow({ id: 'a', bounds: box, content: [{ x: 40, y: 40, width: 20, height: 20 }], containsPoint: diamond });
    expect(fits.status).toBe('fits');
    const overflow = measureWorkflowNodeOverflow({ id: 'a', bounds: box, content: [{ x: 5, y: 5, width: 10, height: 10 }], containsPoint: diamond });
    expect(overflow).toMatchObject({ status: 'overflow', bounds: box, contentBounds: { x: 5, y: 5, width: 10, height: 10 } });
  });
  it('does not claim success when bounds, content or outline are unresolved', () => {
    expect(measureWorkflowNodeOverflow({ id: 'a', bounds: null, content: null }).status).toBe('unresolved');
    expect(measureWorkflowNodeOverflow({ id: 'a', bounds: box, content: [{ x: 2, y: 2, width: 4, height: 4 }] }).status).toBe('unresolved');
    expect(measureWorkflowNodeOverflow({ id: 'a', bounds: { ...box, width: 0 }, content: [], containsPoint: () => true }).status).toBe('unresolved');
  });
  it('reports status and measurement changes once, including recovery, and keeps nodes independent', () => {
    const notify = vi.fn(); const advisory = createWorkflowNodeOverflowAdvisory(notify);
    const input = { id: 'a', bounds: box, content: [{ x: 5, y: 5, width: 10, height: 10 }], containsPoint: diamond };
    advisory.update(input); advisory.update(input); expect(notify).toHaveBeenCalledTimes(1);
    advisory.update({ ...input, id: 'b' }); expect(notify).toHaveBeenCalledTimes(2);
    advisory.update({ ...input, content: [{ x: 40, y: 40, width: 20, height: 20 }] }); expect(notify).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'a', status: 'fits' }));
    advisory.update({ ...input, content: null }); expect(notify).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'unresolved' }));
    advisory.remove('a'); advisory.update(input); expect(notify).toHaveBeenCalledTimes(5);
    advisory.destroy(); expect(() => advisory.update(input)).toThrow(/destroyed/);
  });
  it('rejects invalid measurements and lets outline errors reach the host', () => {
    expect(() => measureWorkflowNodeOverflow({ id: '', bounds: box, content: [] })).toThrow(TypeError);
    expect(() => measureWorkflowNodeOverflow({ id: 'a', bounds: box, content: [{ x: 0, y: 0, width: -1, height: 1 }], containsPoint: diamond })).toThrow(TypeError);
    expect(() => measureWorkflowNodeOverflow({ id: 'a', bounds: box, content: [box], containsPoint: () => { throw new Error('measurement failed'); } })).toThrow('measurement failed');
  });
});

it('retains the latest nested measurement and reports a later return to overflow', () => {
  const box = { x: 0, y: 0, width: 10, height: 10 }; const fits = { id: 'a', bounds: box, content: [{ x: 1, y: 1, width: 1, height: 1 }], containsPoint: () => true };
  const overflow = { ...fits, content: [{ x: 20, y: 20, width: 1, height: 1 }] }; const seen: string[] = [];
  const advisory = createWorkflowNodeOverflowAdvisory(result => { seen.push(result.status); if (seen.length === 1) advisory.update(fits); });
  advisory.update(overflow); advisory.update(overflow); expect(seen).toEqual(['overflow', 'fits', 'overflow']); advisory.destroy();
});
it('retries callback failures while preserving nested removals and measurements', () => {
  const input = { id: 'a', bounds: { x: 0, y: 0, width: 10, height: 10 }, content: [], containsPoint: () => true };
  const error = new Error('host'); let calls = 0;
  const advisory = createWorkflowNodeOverflowAdvisory(() => { calls++; if (calls === 1) throw error; });
  expect(() => advisory.update(input)).toThrow(error); advisory.update(input); expect(calls).toBe(2); advisory.destroy();
  let nested = 0; const removal = createWorkflowNodeOverflowAdvisory(() => { nested++; if (nested === 1) removal.remove('a'); });
  removal.update(input); removal.update(input); expect(nested).toBe(2); removal.destroy();
  let count = 0; const dispose = createWorkflowNodeOverflowAdvisory(() => { count++; dispose.destroy(); });
  dispose.update(input); expect(count).toBe(1); expect(() => dispose.update(input)).toThrow(/destroyed/);
});
