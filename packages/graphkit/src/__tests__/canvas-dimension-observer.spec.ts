// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { createWorkflowCanvas, type WorkflowCanvas } from '../canvas.js';

const observers: Observer[] = []; const canvases: WorkflowCanvas[] = [];
class Observer {
  targets = new Set<Element>();
  constructor(private readonly callback: ResizeObserverCallback) { observers.push(this); }
  observe(target: Element) { this.targets.add(target); }
  unobserve(target: Element) { this.targets.delete(target); }
  disconnect() { this.targets.clear(); }
  emit(target: Element) { if (this.targets.has(target)) this.callback([{ target } as ResizeObserverEntry], this as unknown as ResizeObserver); }
}
afterEach(() => { canvases.splice(0).forEach(canvas => canvas.destroy()); vi.restoreAllMocks(); vi.unstubAllGlobals(); document.body.replaceChildren(); observers.length = 0; });
function setup(controlled = true, onChange?: () => boolean | void) {
  vi.stubGlobal('ResizeObserver', Observer);
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(40);
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(20);
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 40, height: 20 }], edges: [] }, { jumps: false, controlled: { nodes: controlled }, onChange });
  canvases.push(canvas);
  const element = host.querySelector<HTMLElement>('[data-node-id="a"]')!;
  const emit = (target: Element) => observers.forEach(observer => observer.emit(target));
  const resize = (width: number, height: number) => { Object.defineProperties(element, { offsetWidth: { value: width, configurable: true }, offsetHeight: { value: height, configurable: true } }); emit(element); };
  return { canvas, element, emit, resize, host };
}
it('automatically proposes changed dimensions once without committing controlled graph', () => {
  const f = setup(); const proposals: unknown[] = []; f.canvas.graphState.subscribeProposals(event => proposals.push(event));
  const before = f.canvas.getSnapshot(); f.resize(90, 50); f.emit(f.element);
  expect(proposals).toEqual([{ collection: 'nodes', changes: [{ type: 'dimensions', id: 'a', dimensions: { width: 90, height: 50 } }] }]);
  expect(f.canvas.getSnapshot()).toEqual(before);
});
it('does not loop when uncontrolled or rejected and ignores zero measurements', () => {
  const f = setup(false); const proposals: unknown[] = []; f.canvas.graphState.subscribeProposals(event => proposals.push(event));
  f.resize(80, 30); f.emit(f.element); expect(proposals).toHaveLength(1);
  f.resize(0, 0); expect(proposals).toHaveLength(1);
  const onChange = vi.fn(() => false); const rejected = setup(true, onChange);
  rejected.resize(90, 50); rejected.emit(rejected.element); expect(onChange).toHaveBeenCalledTimes(1);
});
it('does not propose for removed nodes or stale observer entries and survives reentrant removal', () => {
  const f = setup(); const proposals: unknown[] = [];
  f.canvas.graphState.subscribeProposals(event => {
    proposals.push(event);
    const current = f.canvas.getSnapshot(); f.canvas.setGraph({ ...current, nodes: [] });
  });
  f.resize(90, 50); expect(f.canvas.getSnapshot().nodes).toEqual([]);
  f.emit(f.element); expect(proposals).toHaveLength(1);
});
it('retries measurement after a reentrant viewport listener supersedes the observer turn', () => {
  const f = setup(); const proposals: unknown[] = []; f.canvas.graphState.subscribeProposals(event => proposals.push(event));
  const root = f.host.querySelector<HTMLElement>('.graphkit-canvas')!;
  Object.defineProperties(root, { clientWidth: { value: 400 }, clientHeight: { value: 300 } });
  let synchronized = false;
  f.canvas.lifecycle.subscribe(event => {
    if (event.type !== 'viewportReady' || synchronized) return;
    synchronized = true; const snapshot = f.canvas.getSnapshot();
    f.canvas.setGraph({ ...snapshot, nodes: snapshot.nodes.map(node => ({ ...node, label: 'updated' })) });
  });
  f.resize(90, 50); expect(proposals).toHaveLength(0);
  f.emit(f.element); expect(proposals).toEqual([{ collection: 'nodes', changes: [{ type: 'dimensions', id: 'a', dimensions: { width: 90, height: 50 } }] }]);
});
