export interface WorkflowRevealEdge { readonly id: string; readonly source: string; readonly target: string }

export interface WorkflowEdgeReveal {
  /** The edges to keep hidden until one of their ends is hovered, focused or selected. Replaces the previous set. */
  setEdges(edges: readonly WorkflowRevealEdge[]): void;
  /** The selected node IDs; an edge touching one stays shown. */
  setSelected(ids: Iterable<string>): void;
  dispose(): void;
}

let revealSequence = 0;

/**
 * Keep some edges out of sight until one of their nodes is hovered, focused or selected, so dozens of long secondary
 * edges do not draw a hairball through the cards. A generated stylesheet hides the edge path, hit area and marker
 * (`visibility: hidden`, no pointer events), so the canvas never re-renders for a hover. The stylesheet, marked
 * `data-graphkit-edge-reveal-style`, is rewritten only when the hovered node changes or the host calls a setter. Its
 * rules are scoped to this viewport, which is marked `data-graphkit-edge-reveal` until `dispose`.
 */
export function createWorkflowEdgeReveal(viewport: HTMLElement): WorkflowEdgeReveal {
  const doc = viewport.ownerDocument; const style = doc.createElement('style'); style.dataset.graphkitEdgeRevealStyle = ''; doc.head.append(style);
  const scope = String(++revealSequence); viewport.setAttribute('data-graphkit-edge-reveal', scope);
  let edges: readonly WorkflowRevealEdge[] = []; let hovered = ''; let selected = new Set<string>();
  const css = (value: string) => (typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(value) : value.replace(/["\\]/g, '\\$&'));
  const root = `[data-graphkit-edge-reveal="${scope}"]`;
  const paint = () => {
    const hidden = edges.filter(edge => !(edge.source === hovered || edge.target === hovered || selected.has(edge.source) || selected.has(edge.target)));
    style.textContent = hidden.length ? `${hidden.map(edge => `${root} [data-edge-id="${css(edge.id)}"],${root} [data-edge-hit="${css(edge.id)}"],${root} [data-edge-marker="${css(edge.id)}"]`).join(',')}{visibility:hidden!important;pointer-events:none!important}` : '';
  };
  const over = (event: Event) => { const id = (event.target as Element | null)?.closest?.<HTMLElement>('[data-node-id]')?.dataset.nodeId ?? ''; if (id !== hovered) { hovered = id; paint(); } };
  viewport.addEventListener('pointerover', over); viewport.addEventListener('focusin', over);
  return {
    setEdges(next) { edges = next; paint(); },
    setSelected(ids) { selected = new Set(ids); paint(); },
    dispose() { viewport.removeEventListener('pointerover', over); viewport.removeEventListener('focusin', over); style.remove(); if (viewport.getAttribute('data-graphkit-edge-reveal') === scope) viewport.removeAttribute('data-graphkit-edge-reveal'); },
  };
}
