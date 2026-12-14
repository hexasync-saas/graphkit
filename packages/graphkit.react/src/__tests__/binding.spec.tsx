// GraphkitCanvas, useGraphkit and the parts of createReactRenderer that the shared conformance suite does not cover.
// The vitest projects run this file on React 19 and on React 18.
import { act, Component, StrictMode, useState, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createGraphState, createWorkflowCanvas, createWorkflowRendererRegistry, type WorkflowCanvas, type WorkflowCanvasEdge, type WorkflowCanvasGraph, type WorkflowCanvasNode, type WorkflowCanvasRendererContext } from '@beehexa/graphkit';
import { createReactRenderer, GraphkitCanvas, useGraphkit, type GraphkitSource, type ReactRendererProps } from '../index.js';

declare global { var IS_REACT_ACT_ENVIRONMENT: boolean | undefined }

const graphOf = (first = 'Alpha'): WorkflowCanvasGraph & { nodes: WorkflowCanvasNode[]; edges: WorkflowCanvasEdge[] } => ({
  nodes: [{ id: 'a', label: first, position: { x: 0, y: 0 } }, { id: 'b', label: 'Beta', position: { x: 240, y: 0 } }],
  edges: [{ id: 'ab', source: 'a', target: 'b' }],
});
const labels = (root: Element) => [...root.querySelectorAll('[data-node-id]')].map(node => node.textContent?.trim()).sort();

let container: HTMLElement; let root: Root; let consoleError: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
  consoleError = vi.spyOn(console, 'error');
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove(); consoleError.mockRestore();
});
const render = (node: ReactNode) => act(async () => { root.render(node); });

describe('GraphkitCanvas', () => {
  it('mounts one canvas, hands its handle to the ref, applies a new graph object and destroys the canvas on unmount', async () => {
    const handles: (WorkflowCanvas | null)[] = []; const ref = (handle: WorkflowCanvas | null) => { handles.push(handle); };
    const first = graphOf();
    await render(<GraphkitCanvas ref={ref} graph={first} className="host" style={{ height: 300 }} />);
    const canvas = handles.at(-1)!;
    expect(canvas).not.toBeNull();
    expect(container.querySelectorAll('.host > .graphkit-canvas')).toHaveLength(1);
    expect(labels(container)).toEqual(['Alpha', 'Beta']);

    const setGraph = vi.spyOn(canvas, 'setGraph'); const destroy = vi.spyOn(canvas, 'destroy');
    await render(<GraphkitCanvas ref={ref} graph={first} className="host" style={{ height: 320 }} />);
    expect(setGraph).not.toHaveBeenCalled();

    await render(<GraphkitCanvas ref={ref} graph={graphOf('Alpha 2')} className="host" />);
    expect(setGraph).toHaveBeenCalledTimes(1);
    expect(labels(container)).toEqual(['Alpha 2', 'Beta']);

    await render(null);
    expect(destroy).toHaveBeenCalledTimes(1);
    expect(handles.at(-1)).toBeNull();
    expect(container.querySelector('.graphkit-canvas')).toBeNull();
    expect(consoleError).not.toHaveBeenCalled();
  });

  it('keeps exactly one live canvas under StrictMode, which mounts every effect twice', async () => {
    const handles: (WorkflowCanvas | null)[] = [];
    await render(<StrictMode><GraphkitCanvas ref={handle => { handles.push(handle); }} graph={graphOf()} /></StrictMode>);
    expect(container.querySelectorAll('.graphkit-canvas')).toHaveLength(1);
    expect(labels(container)).toEqual(['Alpha', 'Beta']);
    expect(new Set(handles.filter(Boolean)).size).toBe(1);
    expect(consoleError).not.toHaveBeenCalled();
  });

  it('passes options to the canvas, so React renderers draw its custom nodes without a React warning', async () => {
    function Card({ context }: ReactRendererProps) { return <strong data-react-card={context.id}>{(context.state as { label?: string }).label}</strong>; }
    const renderers = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(failure => { throw failure.error; });
    renderers.register('node', 'card', createReactRenderer(Card));
    const graph = graphOf(); graph.nodes[1] = { ...graph.nodes[1]!, type: 'card' };
    await render(<GraphkitCanvas graph={graph} options={{ renderers }} />);
    expect([...container.querySelectorAll('[data-react-card]')].map(card => card.textContent)).toEqual(['Beta']);

    const next = graphOf(); next.nodes[1] = { ...next.nodes[1]!, type: 'card', label: 'Beta 2' };
    await render(<GraphkitCanvas graph={next} options={{ renderers }} />);
    expect([...container.querySelectorAll('[data-react-card]')].map(card => card.textContent)).toEqual(['Beta 2']);
    await render(null);
    expect(container.querySelector('[data-react-card]')).toBeNull();
    expect(consoleError).not.toHaveBeenCalled();
  });

  it('throws a failed canvas creation into the nearest error boundary', async () => {
    class Boundary extends Component<{ children: ReactNode }, { error?: unknown }> {
      override state: { error?: unknown } = {};
      static getDerivedStateFromError(error: unknown) { return { error }; }
      override render() { return this.state.error ? <p data-failed="">{String(this.state.error)}</p> : this.props.children; }
    }
    consoleError.mockImplementation(() => {});
    const duplicate = { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }, { id: 'a', label: 'A again', position: { x: 0, y: 0 } }], edges: [] };
    await render(<Boundary><GraphkitCanvas graph={duplicate} /></Boundary>);
    expect(container.querySelector('[data-failed]')?.textContent).toMatch(/Error/);
    expect(container.querySelector('.graphkit-canvas')).toBeNull();
  });
});

describe('useGraphkit', () => {
  it('follows the canvas from the ref: undefined before it exists, then each committed revision', async () => {
    const seen: (string | undefined)[] = []; const initial = graphOf(); let current: WorkflowCanvas | null = null;
    function Host() {
      const [canvas, setCanvas] = useState<WorkflowCanvas | null>(null);
      const { graph } = useGraphkit(canvas);
      current = canvas;
      seen.push(graph?.nodes.map(node => node.label).join(','));
      return <GraphkitCanvas ref={setCanvas} graph={initial} />;
    }
    await render(<Host />);
    expect(seen[0]).toBeUndefined();
    expect(seen.at(-1)).toBe('Alpha,Beta');

    await act(async () => { current!.setGraph(graphOf('Alpha 2')); });
    expect(seen.at(-1)).toBe('Alpha 2,Beta');
    expect(consoleError).not.toHaveBeenCalled();
  });

  it('reads the graph once per revision and re-renders only when the revision changes', async () => {
    const graphState = createGraphState<WorkflowCanvasNode, WorkflowCanvasEdge>(graphOf());
    const getSnapshot = vi.spyOn(graphState, 'getSnapshot'); let renders = 0; let latest: string | undefined;
    function Reader({ source, tick }: { source: GraphkitSource; tick: number }) {
      renders++; const { graph, revision } = useGraphkit(source);
      latest = `${tick}:${revision !== undefined}:${graph?.nodes[0]!.label}`;
      return null;
    }
    await render(<Reader source={graphState} tick={0} />);
    await render(<Reader source={graphState} tick={1} />);
    expect(getSnapshot).toHaveBeenCalledTimes(1);
    expect(latest).toBe('1:true:Alpha');

    const before = renders;
    await act(async () => { graphState.updateNode('a', { label: 'Alpha 2' }); });
    expect(getSnapshot).toHaveBeenCalledTimes(2);
    expect(renders).toBe(before + 1);
    expect(latest).toBe('1:true:Alpha 2');
  });
});

describe('createReactRenderer', () => {
  it('draws edges in the SVG namespace on a live canvas', () => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = false;
    function Edge({ context }: ReactRendererProps) { return <path data-react-edge={context.id} d={context.geometry.path ?? ''} />; }
    const registry = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(failure => { throw failure.error; });
    registry.register('edge', 'react', createReactRenderer(Edge));
    const graph = graphOf(); graph.edges[0] = { ...graph.edges[0]!, type: 'react' };
    const host = document.createElement('div'); document.body.append(host);
    const canvas = createWorkflowCanvas(host, graph, { renderers: registry });
    try {
      const path = host.querySelector('[data-react-edge="ab"]')!;
      expect(path.namespaceURI).toBe('http://www.w3.org/2000/svg');
      expect(path.getAttribute('d')).toMatch(/^M/);
    } finally { canvas.destroy(); host.remove(); globalThis.IS_REACT_ACT_ENVIRONMENT = true; }
    expect(consoleError).not.toHaveBeenCalled();
  });
});
