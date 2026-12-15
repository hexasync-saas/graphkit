import '@beehexa/graphkit/theme.css';
import { StrictMode, useCallback, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { createWorkflowRendererRegistry, type WorkflowCanvas, type WorkflowCanvasGraph, type WorkflowCanvasRendererContext } from '@beehexa/graphkit';
import { createReactRenderer, GraphkitCanvas, useGraphkit, type ReactRendererProps } from '@beehexa/graphkit.react';

// A small order-handling graph: one branch and a merge, so the canvas routes edges around nodes. The last step is
// drawn by a React component; the others use the canvas's own node card. No styling option is passed: the icon dock,
// the cards, the blue edges and the label pills are graphkit's default look (beehexa.design). The graph object is
// created once, outside render, because a new graph object replaces the graph on the canvas.
const graph: WorkflowCanvasGraph = {
  nodes: [
    { id: 'receive', label: 'Receive order', cardLook: { kindLabel: 'Trigger' }, position: { x: 0, y: 120 } },
    { id: 'check', label: 'Check stock', cardLook: { kindLabel: 'Decision' }, position: { x: 280, y: 120 } },
    { id: 'reserve', label: 'Reserve items', cardLook: { kindLabel: 'Action' }, position: { x: 560, y: 0 } },
    { id: 'backorder', label: 'Create backorder', cardLook: { kindLabel: 'Action' }, position: { x: 560, y: 240 } },
    { id: 'notify', label: 'Notify customer', type: 'react-card', position: { x: 840, y: 120 } },
  ],
  edges: [
    { id: 'receive-check', source: 'receive', target: 'check' },
    { id: 'check-reserve', source: 'check', target: 'reserve', label: 'in stock' },
    { id: 'check-backorder', source: 'check', target: 'backorder', label: 'missing' },
    { id: 'reserve-notify', source: 'reserve', target: 'notify' },
    { id: 'backorder-notify', source: 'backorder', target: 'notify' },
  ],
};

function ReactCard({ context }: ReactRendererProps) {
  return (
    <div data-example-card="react" style={{ display: 'grid', gap: 'var(--bh-space-050)' }}>
      <span style={{ font: 'var(--bh-font-heading-xsmall)' }}>{(context.state as { label?: string }).label}</span>
      <small style={{ font: 'var(--bh-font-body-small)', color: 'var(--bh-diagram-node-desc)' }}>drawn by React</small>
    </div>
  );
}
const renderers = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(failure => console.error(failure.error));
renderers.register('node', 'react-card', createReactRenderer(ReactCard));
const options = { jumps: false, renderers };

function App() {
  const [canvas, setCanvas] = useState<WorkflowCanvas | null>(null);
  const { graph: current } = useGraphkit(canvas);
  // A stable callback ref: React calls it with the handle once the canvas exists, and with null on unmount.
  const ready = useCallback((handle: WorkflowCanvas | null) => {
    setCanvas(handle);
    if (handle) { handle.fitView(); Object.assign(window, { graphkitCanvas: handle }); }
  }, []);
  return (
    <>
      <GraphkitCanvas ref={ready} id="graph" aria-label="Example graph" graph={graph} options={options} />
      <p id="status">{current ? `${current.nodes.length} nodes, ${current.edges.length} edges` : 'Loading'}</p>
    </>
  );
}

createRoot(document.getElementById('app')!).render(<StrictMode><App /></StrictMode>);
