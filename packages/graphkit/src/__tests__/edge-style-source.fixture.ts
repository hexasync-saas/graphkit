// Verbatim excerpt of workflow-canvas src/vue/edge-style.ts at SHA 1374069 (edgeStyle/edgeMarks),
// vendored as a test oracle so the parity spec does not depend on a source checkout.
/* eslint-disable */
export interface EdgeState {
  /** Safe semantic token, independent of execution failure. */
  tone?: string
  failure: boolean
  /** A possible (candidate) relation: marked by a source-end diamond ({@link edgeMarks}); the stroke is unchanged. */
  possible?: boolean
  /** A context relation: the context width at rest and an open arrowhead ({@link edgeMarks}). */
  context?: boolean
  /**
   * Run evidence (`WorkflowEdge.execution`): its ink wins over the tone ink in every state, see {@link edgeStyle} for
   * the full precedence. Any value but the four is ignored.
   */
  execution?: string
  /** An end of the edge is hovered. */
  active: boolean
  selected: boolean
  /** On the pinned trace (story 3.4, H3): highlighted, but solid unless hovered. */
  traced: boolean
  /** Faded: another node is hovered, or a trace is pinned that the edge is not on (story 3.4). */
  dimmed: boolean
}

export interface EdgeStyle {
  stroke: string
  /** Canvas px, or a CSS length expression (the context or execution width variable). */
  strokeWidth: number | string
  strokeDasharray: string
  animation: string
  opacity: number
  transition: string
}

/** Reject token injection, including trailing line terminators accepted by a `$` regex anchor. */
export function safeEdgeTone(tone: string | undefined): string | undefined {
  return tone && !/[^A-Za-z0-9_-]/.test(tone) ? tone : undefined
}

/**
 * The run-evidence readings an edge can carry (`WorkflowEdge.execution`), exact values only. `reached`, `unfinished`
 * and `failed` are walked: the run went along the edge. `notTaken` is a declined route: the run did not take it.
 */
export type EdgeExecution = 'reached' | 'unfinished' | 'failed' | 'notTaken'

/** The value itself when it is exactly one of {@link EdgeExecution}; anything else, `undefined`. */
export function safeEdgeExecution(execution: unknown): EdgeExecution | undefined {
  return execution === 'reached' || execution === 'unfinished' || execution === 'failed' || execution === 'notTaken'
    ? execution
    : undefined
}

/** A context edge's resting width: a theme variable, 1 px when the theme sets none. */
export const CONTEXT_WIDTH = 'var(--graphkit-edge-context-width, 1px)'
/**
 * A walked execution edge's resting width: a theme variable that must be a CSS length (it is added to in `calc()`),
 * 2.25 px when the theme sets none.
 */
export const EXECUTION_WIDTH = 'var(--graphkit-edge-execution-width, 2.25px)'
/** A walked execution edge's highlighted width: its resting width plus 1.5 px, so a highlight always widens it. */
export const EXECUTION_HIGHLIGHT_WIDTH = `calc(${EXECUTION_WIDTH} + 1.5px)`
/** An unfinished run's dash: a theme variable, `4 3` when the theme sets none. */
export const UNFINISHED_DASH = 'var(--graphkit-edge-execution-unfinished-dash, 4 3)'
/** A declined route's dash: a theme variable, `6 3` (a branch-not-taken boundary's dash) when the theme sets none. */
export const NOT_TAKEN_DASH = 'var(--graphkit-edge-execution-notTaken-dash, 6 3)'

/** The run's own dash, displacing the tone and failure dashes: unfinished and declined routes. */
const runDash = (ran: EdgeExecution | undefined): string | undefined =>
  ran === 'unfinished' ? UNFINISHED_DASH : ran === 'notTaken' ? NOT_TAKEN_DASH : undefined

/**
 * An edge's stroke. Precedence with run evidence (`execution`):
 * - ink: the execution ink, over the tone ink, over the failure / highlight / resting ink (those are its fallback; a
 *   failed run falls back to the failure ink);
 * - width: a walked run is `EXECUTION_WIDTH` at rest (over the context width) and `EXECUTION_HIGHLIGHT_WIDTH` when
 *   highlighted; a declined route keeps the ordinary widths (context included);
 * - dash: the unfinished or declined dash, over the tone dash, over the untoned failure `5 4`, over the hover `6 4`;
 *   an authored failure whose dash is displaced keeps the failure mark instead ({@link edgeMarks});
 * - motion: the hover flow only on an untoned edge without a run dash;
 * - opacity: dimming always; the resting failure fade never with run evidence.
 */
export function edgeStyle({ tone, failure, context, execution, active, selected, traced, dimmed }: EdgeState): EdgeStyle {
  const highlighted = active || selected || traced
  const safeTone = safeEdgeTone(tone)
  const ran = safeEdgeExecution(execution)
  const fallback = failure ? 'var(--graphkit-edge-failure)' : highlighted ? 'var(--graphkit-edge-active)' : 'var(--graphkit-edge)'
  // Interaction emphasizes the family rather than replacing it with selection/focus ink.
  const familyInk = safeTone ? `var(--graphkit-edge-tone-${safeTone}, ${fallback})` : fallback
  const ownDash = runDash(ran)
  return {
    stroke: ran ? `var(--graphkit-edge-execution-${ran}, ${ran === 'failed' ? 'var(--graphkit-edge-failure)' : familyInk})` : familyInk,
    // A context edge is thinner only at rest: a highlighted one widens as any edge does.
    // Walked run evidence (reached, unfinished, failed) is drawn bold; a declined route keeps the ordinary width.
    strokeWidth: ran && ran !== 'notTaken'
      ? highlighted ? EXECUTION_HIGHLIGHT_WIDTH : EXECUTION_WIDTH
      : highlighted ? 2.25 : context === true ? CONTEXT_WIDTH : 1.5,
    // The family dash is kept in every state, failure included (a toned failure carries a failure mark instead, see
    // edgeMarks). An untoned failure keeps the failure dash. Family and run cues stay static under hover.
    strokeDasharray:
      ownDash ?? (safeTone ? `var(--graphkit-edge-tone-${safeTone}-dash, none)` : failure ? '5 4' : active ? '6 4' : 'none'),
    animation: active && !safeTone && !ownDash && true ? 'wf-flow 3.15s linear infinite' : 'none',
    // A fade, not motion: kept under reduced motion (G4). Run evidence never takes the resting failure fade.
    opacity: dimmed ? 0.18 : failure && !highlighted && !ran ? 0.55 : 1,
    transition: 'opacity .15s',
  }
}

/** The shape cues an edge draws besides its stroke. None is a colour or dash, so every family dash stays unique. */
export interface EdgeMarks {
  /** `diamond`: the hollow mini-diamond of a possible relation (BPMN conditional flow), at the source end. */
  start: 'diamond' | null
  /** `open`: the unfilled arrowhead of a context relation (UML-style open arrowhead); otherwise the filled arrowhead. */
  end: 'closed' | 'open'
  /**
   * The failure mark (Lucide `circle-x`): a failed run, or an authored failure whose dash is not drawn — a toned one
   * (its stroke keeps the family dash) or one whose dash a run dash displaces.
   */
  failure: boolean
}

export function edgeMarks({
  tone,
  failure,
  possible,
  context,
  execution,
}: Pick<EdgeState, 'tone' | 'failure' | 'possible' | 'context' | 'execution'>): EdgeMarks {
  const ran = safeEdgeExecution(execution)
  return {
    start: possible === true ? 'diamond' : null,
    end: context === true ? 'open' : 'closed',
    failure: ran === 'failed' || (failure && (!!safeEdgeTone(tone) || runDash(ran) !== undefined)),
  }
}

/** The failure mark's side in graph units (a 24-unit Lucide icon scaled down), and its gap to a label pill. */
