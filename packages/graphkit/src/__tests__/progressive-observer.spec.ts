import { expect, it, vi } from 'vitest'
import { createWorkflowProgressiveObserver } from '../progressive-observer.js'
import type { WorkflowProgressiveClock } from '../progressive-mount.js'

function clock() {
  const frames: Array<() => void> = []
  const scheduler: WorkflowProgressiveClock = { now: () => 0, schedule(callback) { let live = true; frames.push(() => { if (live) callback() }); return () => { live = false } } }
  return { scheduler, drain() { while (frames.length) frames.shift()!() } }
}

it('coalesces node changes, compares only dirty IDs and falls back on a mismatch', () => {
  const f = clock(); const matches = vi.fn((id: string) => id !== 'b'); const fallback = vi.fn()
  const observer = createWorkflowProgressiveObserver({ clock: f.scheduler, isCurrent: () => true, matches, fallback })
  observer.invalidate(['a', 'b']); observer.invalidate(['a']); f.drain()
  expect(matches.mock.calls.map(([id]) => id)).toEqual(['a', 'b']); expect(fallback).toHaveBeenCalledOnce()
  observer.invalidate(['later']); f.drain(); expect(matches).toHaveBeenCalledTimes(2); observer.destroy()
})

it('treats changed viewport or capability revision as full fallback without extra measurement', () => {
  const f = clock(); const matches = vi.fn(() => true); const fallback = vi.fn()
  const observer = createWorkflowProgressiveObserver({ clock: f.scheduler, isCurrent: () => true, matches, fallback })
  observer.invalidate(['a'], true); f.drain(); expect(fallback).toHaveBeenCalledOnce(); expect(matches).not.toHaveBeenCalled()
  const stale = createWorkflowProgressiveObserver({ clock: f.scheduler, isCurrent: () => false, matches, fallback })
  stale.invalidate(['a']); f.drain(); expect(fallback).toHaveBeenCalledTimes(2); stale.destroy()
})

it('preserves a reentrant invalidation during comparison', () => {
  const f = clock(); const seen: string[] = []; const fallback = vi.fn(); let first = true
  const observer = createWorkflowProgressiveObserver({ clock: f.scheduler, isCurrent: () => true, matches(id) { seen.push(id); if (first) { first = false; observer.invalidate(['b']) } return true }, fallback })
  observer.invalidate(['a']); f.drain(); expect(seen).toEqual(['a', 'b', 'a']); expect(fallback).not.toHaveBeenCalled(); observer.destroy()
})

it('does not swallow a fallback failure', () => {
  const f = clock(); const error = new Error('fallback failed')
  const observer = createWorkflowProgressiveObserver({ clock: f.scheduler, isCurrent: () => false, matches: () => true, fallback() { throw error } })
  observer.invalidate(['a']); expect(() => f.drain()).toThrow(error); observer.destroy()
})

it('retains pending IDs when the revision callback invalidates reentrantly', () => {
  const f = clock(); const seen: string[] = []; let first = true
  const observer = createWorkflowProgressiveObserver({ clock: f.scheduler, isCurrent() { if (first) { first = false; observer.invalidate(['b']) } return true }, matches(id) { seen.push(id); return true }, fallback() { throw new Error('unexpected fallback') } })
  observer.invalidate(['a']); f.drain(); expect(seen).toEqual(['b', 'a']); observer.destroy()
})
