// Story 6.3 reopened defects: a connection that leaves the canvas, default reconnect grips, and auto-height stadium cards.
import { createWorkflowCanvas, createWorkflowRendererRegistry, type WorkflowCanvasEdge, type WorkflowCanvasNode, type WorkflowCanvasOptions } from '../src/index.js';

type Canvas = ReturnType<typeof createWorkflowCanvas>;
const mount = document.querySelector<HTMLElement>('#host')!;
let canvas: Canvas | undefined; let root: ParentNode = mount; let events: string[] = []; let clicked = 0; let started = false; let overflow: { id: string; status: string }[] = [];
const centre = (element: Element) => { const box = element.getBoundingClientRect(); return { x: box.x + box.width / 2, y: box.y + box.height / 2 }; };
const frame = () => new Promise(requestAnimationFrame);
const open = async (nodes: WorkflowCanvasNode[], edges: WorkflowCanvasEdge[], options: WorkflowCanvasOptions = {}, shadow = false) => {
  canvas?.destroy(); mount.replaceChildren(); events = []; clicked = 0; started = false; overflow = [];
  const holder = document.createElement('div'); mount.append(holder); let host: HTMLElement = holder; root = holder;
  if (shadow) { const tree = holder.attachShadow({ mode: 'closed' }); host = document.createElement('div'); tree.append(host); root = tree; }
  host.style.cssText = 'width:100%;height:100%;position:relative'; holder.style.cssText = 'width:100%;height:100%';
  canvas = createWorkflowCanvas(host, { nodes, edges }, { jumps: false, ...options });
  canvas.on('connection', event => { events.push(event.type); if (canvas?.getConnectionState()?.started) started = true; });
  canvas.setAutoPanPolicy({ connection: { enabled: false } }); canvas.setViewport({ x: 0, y: 0, zoom: 1 }); await document.fonts.ready; for (let i = 0; i < 4; i++) await frame();
};
const pair = (type?: string): WorkflowCanvasNode[] => [
  { id: 'a', label: 'A', position: { x: 40, y: 60 }, width: 100, height: 60, handles: [{ id: 'out', kind: 'source', side: 'right', ...(type ? { type } : {}) }] },
  { id: 'b', label: 'B', position: { x: 380, y: 60 }, width: 100, height: 60, handles: [{ id: 'in', kind: 'target', side: 'left' }] },
];
const registry = createWorkflowRendererRegistry(() => {});
registry.register('handle', 'button', container => { const button = document.createElement('button'); button.style.cssText = 'width:30px;height:24px'; button.addEventListener('click', () => { clicked++; }); container.append(button); return { update() {}, dispose() {} }; });
const ports: WorkflowCanvasNode['handles'] = [{ id: 'in', kind: 'target', side: 'left' }, { id: 'out', kind: 'source', side: 'right' }];
const loop = (extra: Partial<WorkflowCanvasNode> = {}, dx = -300, dy = 0): WorkflowCanvasNode[] => [
  { id: 'a', label: 'A', position: { x: 420, y: 200 }, width: 160, height: 80, handles: ports, ...extra }, { id: 'b', label: 'B', position: { x: 420 + dx, y: 200 + dy }, width: 160, height: 80, handles: ports, ...extra },
];
// The group's own edge is unselected: a selected one paints above its nodes, so nothing would cover its grips.
const back = (selected = true): WorkflowCanvasEdge[] => [{ id: 'e', source: 'a', target: 'b', sourceHandle: 'out', targetHandle: 'in', selected }];
const turn = (degrees: number) => ({ style: { transform: `rotate(${degrees}deg)` } }) as Partial<WorkflowCanvasNode>;
const grouped = (nodes: WorkflowCanvasNode[]): WorkflowCanvasNode[] => [{ id: 'g', label: 'G', position: { x: 20, y: 20 }, width: 900, height: 470, group: { expanded: true } }, ...nodes.map(node => ({ ...node, position: { x: node.position.x - 20, y: node.position.y - 20 }, parentId: 'g' }))];
const grips: Record<string, () => [WorkflowCanvasNode[], WorkflowCanvasEdge[], WorkflowCanvasOptions?]> = {
  loopback: () => [[...loop(), { id: 'c', label: 'C', position: { x: 800, y: 320 }, width: 160, height: 80, handles: ports }], back()],
  'loopback above': () => [loop({}, -40, -150), back()],
  'loopback vue-flow': () => [loop(), back(), { reconnectAnchorMode: 'vue-flow' }],
  'rotated 25': () => [loop(turn(25), -120, 160), back()],
  'rotated 90': () => [loop(turn(90), -260, 40), back()],
  'rotated 180': () => [loop(turn(180), 260, 0), back()],
  grouped: () => [grouped(loop({}, -40, -150)), back(false)],
  'grouped, selected': () => [grouped(loop({}, -40, -150)), back()],
  'grouped, rotated 25': () => [grouped(loop(turn(25), -120, 160)), back(false)],
  forward: () => [loop({}, 300, 60), back()],
};
const long = 'Đồng bộ đơn hàng với tên rất dài và không mất thông tin';
const card = (id: string, x: number, title: string, extra: Partial<WorkflowCanvasNode> = {}): WorkflowCanvasNode => ({ id, label: title, shape: 'stadium', position: { x, y: 20 }, width: 150, cardLook: { title }, ...extra });
const api = {
  async connection(mode: string) { await open(pair(mode === 'button' ? 'button' : undefined), [], mode === 'button' ? { renderers: registry } : { connection: { touchBehavior: mode === 'vue-flow touch' ? 'vue-flow' : 'legacy' } }, mode === 'closed shadow'); },
  points() { return { out: centre(root.querySelector('[data-handle-id="out"]')!), in: centre(root.querySelector('[data-handle-id="in"]')!) }; },
  state() { return { active: !!canvas!.getConnectionState(), started: !!canvas!.getConnectionState()?.started, everStarted: started, clicked, edges: canvas!.getSnapshot().edges.length, ends: events.filter(type => type === 'connectEnd').length, starts: events.filter(type => type === 'connectStart').length }; },
  gripCases: Object.keys(grips),
  async grip(name: string) {
    const [nodes, edges, options] = grips[name]!(); await open(nodes, edges, options);
    const path = root.querySelector<SVGPathElement>('path[data-edge-id="e"]') ?? [...root.querySelectorAll<SVGPathElement>('path')].find(item => item.getAttribute('d') === canvas!.getEdgeRoute('e')!.path)!;
    return [...root.querySelectorAll<SVGCircleElement>('[data-reconnect-edge="e"]')].map(circle => {
      const point = centre(circle); const hit = document.elementFromPoint(point.x, point.y); const at = { x: Number(circle.getAttribute('cx')), y: Number(circle.getAttribute('cy')) };
      let off = Infinity; for (let d = 0, length = path.getTotalLength(); d <= length; d += .5) { const on = path.getPointAtLength(d); off = Math.min(off, Math.hypot(on.x - at.x, on.y - at.y)); }
      return { endpoint: circle.dataset.reconnectEndpoint, point, hit: hit === circle, under: hit?.closest('[data-node-id]')?.getAttribute('data-node-id') ?? (hit ? hit.outerHTML.slice(0, 120) : 'nothing'), offRoute: off };
    });
  },
  edge() { const { source, target } = canvas!.getSnapshot().edges[0]!; return { source, target }; },
  handle(id: string, handle: string) { return centre(root.querySelector(`[data-node-id="${id}"] [data-handle-id="${handle}"]`)!); },
  async stadium(zoom: number) {
    await open([card('long', 20, long), card('very-long', 200, `${long} ${long}`), card('short', 400, 'Đơn hàng'), card('two-lines', 580, 'Đồng bộ đơn hàng ngay', { width: 190 }),
      card('padded', 800, long, { style: { paddingTop: '30px', paddingBottom: '2px' } } as Partial<WorkflowCanvasNode>), card('host-height', 980, long, { height: 90 }), card('host-style', 1160, long, { style: { height: '90px' } } as Partial<WorkflowCanvasNode>)], [],
    { onNodeContentOverflow: event => { overflow.push({ id: event.id, status: event.status }); } });
    canvas!.setViewport({ x: 0, y: 0, zoom }); for (let i = 0; i < 4; i++) await frame();
    return [...root.querySelectorAll<HTMLElement>('[data-node-id]')].map(node => {
      const box = node.getBoundingClientRect(); const content = node.querySelector<HTMLElement>('[data-workflow-node-card]')!; const title = content.querySelector(content.dataset.detail === 'overview' ? '[data-card-overview] [data-card-field=title]' : '[data-card-rows] [data-card-field=title]')!;
      const shape = node.querySelector<SVGPathElement>('[data-node-shape]')!; const range = document.createRange(); range.selectNodeContents(title); const lines = [...range.getClientRects()]; const style = getComputedStyle(title);
      const corners = lines.flatMap(line => [[line.left, line.top], [line.right, line.top], [line.left, line.bottom], [line.right, line.bottom]] as const);
      const crossing = corners.filter(([x, y]) => !shape.isPointInFill(new DOMPoint((x - box.left) / zoom, (y - box.top) / zoom))).length;
      return { id: node.dataset.nodeId, height: node.offsetHeight, padding: [Number.parseFloat(content.style.paddingTop), Number.parseFloat(content.style.paddingBottom)], lines: lines.length, crossing, text: title.textContent, clipped: style.textOverflow === 'ellipsis' || style.whiteSpace === 'nowrap' || style.visibility !== 'visible', detail: content.dataset.detail, advisory: overflow.filter(event => event.id === node.dataset.nodeId).at(-1)?.status ?? null };
    });
  },
};
(window as unknown as { fixture: typeof api }).fixture = api;
