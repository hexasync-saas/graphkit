import { createWorkflowCanvas } from '../src/canvas.js';
const host = document.querySelector<HTMLElement>('#host')!;
const params = new URLSearchParams(location.search); const controlled = params.has('controlled'); const disabled = params.has('disabled');
const defaultHint = params.has('default'); const big = params.has('big');
const outcomes: string[] = []; const errors: string[] = []; let calls = 0;
const stagedNodes = [
    { id: 'a', label: 'A', position: { x: 10, y: 10 }, width: 100, height: 50, layer: big ? 2 ** 53 : 0 },
    { id: 'b', label: 'B', position: { x: 10, y: 10 }, width: 100, height: 50, layer: big ? 2 ** 53 + 2 : 2 },
    { id: 'c', label: 'C', position: { x: 10, y: 10 }, width: 100, height: 50, ...(big ? {} : { layer: 1 }) },
  ];
const defaultNodes = ['a','b','c','x','y','z',...Array.from({length:7},(_,i)=>`f${i}`)].map(id=>({id,label:id,position:{x:10,y:10},width:100,height:50}));
const defaultEdges = [{id:'ax',source:'a',target:'x'},{id:'az',source:'a',target:'z'},{id:'by',source:'b',target:'y'},{id:'cx',source:'c',target:'x'},{id:'cb',source:'c',target:'b'},{id:'hint',source:'a',target:'b',variant:'failure' as const}];
const canvas = createWorkflowCanvas(host, { nodes: defaultHint ? defaultNodes : stagedNodes, edges: defaultHint ? defaultEdges : [{ id: 'ab', source: 'a', target: 'b' }, { id: 'cb', source: 'c', target: 'b' }, ...(big ? [{ id: 'ac', source: 'a', target: 'c' }] : [])] }, { jumps: !disabled, controlled: { nodes: controlled }, ...(defaultHint ? {} : {hint: (_nodes, edges) => { calls++; return new Set(edges.map(edge => edge.id)); }}), viewerActions: { onLayoutOutcome: outcome => outcomes.push(outcome), onError: error => errors.push(String(error)) } });
canvas.graphState.subscribeProposals(event => { if (!controlled || event.collection !== 'nodes') return; const graph = canvas.getSnapshot(); for (const change of event.changes) if (change.type === 'update') Object.assign(graph.nodes.find(node => node.id === change.id)!, change.patch); canvas.graphState.sync(graph); });
Object.assign(window, { fixture: { point() { const rect = host.querySelector<HTMLButtonElement>('button[title="Auto layout"]')!.getBoundingClientRect(); return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 }; }, sample() { return { outcomes, errors, calls, nodes: canvas.getSnapshot().nodes.map(node => ({ id: node.id, position: node.position })) }; }, destroy() { canvas.destroy(); } } });
