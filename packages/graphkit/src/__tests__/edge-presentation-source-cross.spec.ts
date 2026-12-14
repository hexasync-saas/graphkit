import { expect, it } from 'vitest';
import { resolveWorkflowEdgePresentation } from '../edge-presentation.js';
import { edgeMarks, edgeStyle } from './edge-style-source.fixture.js';

// Source oracle: vendored workflow-canvas `src/vue/edge-style.ts` at the audited SHA 1374069.
const fallback = (value: string | number): string => { let text = String(value); for (;;) { const match = /^var\(--[\w-]+,\s*(.*)\)$/.exec(text); if (!match) return text; text = match[1]!; } };
// Resolves every (nested) `var(--x, fallback)` to its fallback, i.e. the width drawn when no theme variable is set.
const resolveVars = (value: string | number): string => { let text = String(value); for (;;) { const next = text.replace(/var\(--[\w-]+,\s*([^()]*)\)/, '$1'); if (next === text) return text; text = next; } };
const widthOf = (value: string | number): number => { const text = resolveVars(value); const calc = /^calc\(([\d.]+)px \+ ([\d.]+)px\)$/.exec(text); return calc ? Number(calc[1]) + Number(calc[2]) : parseFloat(text); };
// The ONE accepted width divergence (ledger 6-3-PARITY-RECON.md, decision 4: owner kept the Beehexa 2px token;
// a consumer overrides it with --graphkit-edge-execution-width):
// a walked execution edge falls back to the design token --bh-border-width-focused (2px in @beehexa/design-tokens)
// before a literal, so with no --graphkit-edge-execution-width vanilla draws 2px / 3.5px highlighted where the source draws
// 2.25px / 3.75px. The numeric `width` is not affected and must still equal the source default.
const TOKEN_FIRST_EXECUTION_WIDTH = { local: 'var(--graphkit-edge-execution-width, var(--bh-border-width-focused, 2px))', source: 'var(--graphkit-edge-execution-width, 2.25px)', delta: -0.25 };

it('matches the source semantic cross product for width, dash, opacity, markers and failure mark', () => {
  const differences: unknown[] = []; let cases = 0; let deviations = 0;
  const bools = [false, true];
  for (const tone of [undefined, 'custom-tone', 'bad tone!']) for (const execution of [undefined, 'reached', 'unfinished', 'failed', 'notTaken'] as const)
    for (const failure of bools) for (const possible of bools) for (const context of bools) for (const active of bools) for (const selected of bools) for (const traced of bools) for (const dimmed of bools) {
      cases++;
      const state = { tone, failure, possible, context, execution, active, selected, traced, dimmed };
      const source = edgeStyle(state); const marks = edgeMarks(state);
      const local = resolveWorkflowEdgePresentation({ source: 'a', target: 'b', ...state });
      const expected = { width: widthOf(source.strokeWidth), dash: fallback(source.strokeDasharray), opacity: source.opacity, start: marks.start, end: marks.end, failureMark: marks.failure };
      const actual = { width: local.cssWidth ? widthOf(local.cssWidth) : local.width, dash: fallback(local.cssDash ?? local.dash), opacity: local.opacity, start: local.startMarker, end: local.endMarker, failureMark: local.failureMark };
      // Numeric width is the non-CSS fallback; it must agree with the source token default.
      // Only the documented token-first execution width may differ, and only by exactly its delta.
      const tokenFirst = !!local.cssWidth?.includes(TOKEN_FIRST_EXECUTION_WIDTH.local) && String(source.strokeWidth).includes(TOKEN_FIRST_EXECUTION_WIDTH.source);
      if (tokenFirst) { deviations++; if (actual.width - expected.width !== TOKEN_FIRST_EXECUTION_WIDTH.delta) differences.push({ state, reason: 'token-first delta', expected, actual }); }
      const compared = tokenFirst ? { ...actual, width: expected.width } : actual;
      if (JSON.stringify(compared) !== JSON.stringify(expected) || local.width !== expected.width) differences.push({ state, expected, actual, numeric: local.width });
    }
  expect(cases).toBe(1920);
  expect(differences.slice(0, 5)).toEqual([]);
  // reached/unfinished/failed x 3 tones x 2^7 flags: every walked execution edge, no other edge.
  expect(deviations).toBe(1152);
});

it('documents the single width-fallback deviation: vanilla token-first 2px/3.5px vs source 2.25px/3.75px', () => {
  for (const highlighted of [false, true]) {
    const state = { execution: 'reached' as const, selected: highlighted, failure: false, possible: false, context: false, active: false, traced: false, dimmed: false };
    const local = resolveWorkflowEdgePresentation({ source: 'a', target: 'b', ...state });
    const source = edgeStyle(state);
    expect(widthOf(local.cssWidth!)).toBe(highlighted ? 3.5 : 2);
    expect(widthOf(source.strokeWidth)).toBe(highlighted ? 3.75 : 2.25);
    expect(local.width).toBe(highlighted ? 3.75 : 2.25);
  }
});
