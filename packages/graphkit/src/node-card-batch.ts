import type { WorkflowCanvasNode } from './canvas.js';

/** How a card's height is set, and the height its tile may use; read from the element that holds the card. */
export interface WorkflowNodeCardHeight { policy: 'auto' | 'bounded' | 'unknown'; used?: number }

/**
 * Internal: the cards of one card renderer that are drawn together. A browser computes a layout of the whole scene
 * whenever a size is read after a write, so drawing cards one after another costs a layout for each. Inside a batch the
 * heights are read before the first card writes, and the steps that fit the content into an outline run for all cards in
 * turn: all read, then all write. Each renderer has its own batch, so a card that host code draws is complete at once.
 */
export interface WorkflowNodeCardBatch {
  /** Draws `action`'s cards as one batch. `heights` holds what was read for them, each entry for one draw. */
  run(heights: Map<Element, WorkflowNodeCardHeight>, action: () => void): void;
  /** Completes the cards drawn so far; called before host code can look at them. */
  finish(): void;
  /** Runs the steps at once, or with those of the other cards when a batch is open. Steps end at each change from writing to reading. */
  fit(steps: Iterator<void>): void;
  /** The height read for this batch, or undefined outside one. */
  takeHeight(element: Element): WorkflowNodeCardHeight | undefined;
}
export function createWorkflowNodeCardBatch(): WorkflowNodeCardBatch {
  let open: { heights: Map<Element, WorkflowNodeCardHeight>; fits: Iterator<void>[] } | undefined;
  return {
    run(heights, action) {
      const outer = open; const batch = { heights, fits: [] as Iterator<void>[] }; open = batch;
      try { action(); } finally { open = outer; runInStep(batch.fits); }
    },
    finish() { if (open?.fits.length) runInStep(open.fits.splice(0)); },
    fit(steps) { if (open) open.fits.push(steps); else runInStep([steps]); },
    takeHeight(element) { const height = open?.heights.get(element); open?.heights.delete(element); return height; },
  };
}

/** The batch of each card renderer, for the canvas that owns the renderer; not part of the renderer's public interface. */
export const workflowNodeCardBatches = new WeakMap<object, WorkflowNodeCardBatch>();

/** Only an unshaped card depends on how the height of its element is set. */
export function readWorkflowNodeCardHeight(element: HTMLElement, node: WorkflowCanvasNode): WorkflowNodeCardHeight {
  const read = (): WorkflowNodeCardHeight['policy'] => {
    // Typed OM preserves `auto`, unlike getComputedStyle's used pixel height.
    if (typeof element.computedStyleMap !== 'function') return 'unknown';
    try {
      const styles = element.computedStyleMap(); const height = styles.get('height')?.toString(); const maximum = styles.get('max-height')?.toString();
      const length = (value: string) => /^(?:0|[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:px|%|em|rem|vh|vw|vmin|vmax|ch|ex)|calc\()/i.test(value);
      return height === 'auto' && maximum === 'none' ? 'auto' : height && maximum && (height === 'auto' || length(height)) && (maximum === 'none' || length(maximum)) ? 'bounded' : 'unknown';
    } catch { return 'unknown'; }
  };
  const held = element.hasAttribute('data-node-id');
  const policy = held ? read() : node.height === undefined ? 'auto' : 'bounded';
  return policy === 'bounded' && held ? { policy, used: Number.parseFloat(element.ownerDocument.defaultView!.getComputedStyle(element).height) } : { policy };
}

function runInStep(fits: Iterator<void>[]): void {
  for (let open = fits; open.length;) open = open.filter(fit => !fit.next().done);
}
