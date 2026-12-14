import { createWorkflowCanvas, type WorkflowCanvasCullingCapability } from '../src/canvas.js';

async function checkFitAfterInvalidation() {
  await document.fonts.ready;
  const host = document.querySelector<HTMLElement>('#host')!;
  const fractional = new URLSearchParams(location.search).has('fractional');
  const controlled = new URLSearchParams(location.search).has('controlled');
  const positionStyle = new URLSearchParams(location.search).has('position-style');
  const originStyle = new URLSearchParams(location.search).has('origin-position-style');
  const selection = new URLSearchParams(location.search).has('selection');
  const snapExtent = new URLSearchParams(location.search).has('snap-extent');
  const nearSnapExtent = new URLSearchParams(location.search).has('near-snap-extent');
  const stableSnapSize = new URLSearchParams(location.search).has('stable-snap-size');
  const multiSnap = new URLSearchParams(location.search).has('multi-snap');
  const snapZoom = Number(new URLSearchParams(location.search).get('snap-zoom') ?? '1');
  const snapPan = new URLSearchParams(location.search).has('snap-pan');
  const snapOrigin = new URLSearchParams(location.search).has('snap-origin');
  const snapChild = new URLSearchParams(location.search).has('snap-child');
  const alignment = new URLSearchParams(location.search).has('alignment') || snapExtent;
  const feedbackCycle = new URLSearchParams(location.search).has('feedback-cycle');
  const replaceNode = new URLSearchParams(location.search).has('replace-node');
  const style = document.createElement('style');
  document.head.append(style);
  let width = 500;
  let revision = 0;
  let invalidate = () => {};
  let proposalPosition: number | undefined;
  let peerProposalPosition: number | undefined;
  let recordProposal = false;
  const extentRight = nearSnapExtent ? 599.656125 : 600;
  const culling: WorkflowCanvasCullingCapability = {
    canCapture: () => true,
    revision: () => revision,
    subscribeInvalidation(listener) { invalidate = listener; return () => {}; },
    nodeBounds: () => ({ x: 0, y: 0, width, height: 100 }),
    async stage() { throw new Error('This test does not export the scene.'); },
  };
  const canvas = createWorkflowCanvas(host, {
    nodes: [{ id: 'step', label: 'Step', position: { x: 0, y: 0 }, ...(originStyle ? { origin: [0.5, 0] as const } : {}), ...(snapExtent ? { extent: [[0, 0], [extentRight, 500]] as const } : {}), width, height: 100 }],
    edges: [],
  }, {
    onlyRenderVisibleElements: true, culling, jumps: false,
    ...(alignment ? { alignment: { tolerance: 5 * snapZoom, snap: snapExtent } } : {}),
    controlled: { nodes: controlled },
    onChange(next) {
      if (recordProposal) {
        proposalPosition = next.nodes.find(node => node.id === 'step')?.position.x;
        peerProposalPosition = next.nodes.find(node => node.id === 'peer')?.position.x;
      }
    },
  });

  try {
    let progress: { position: number | undefined; width: number | undefined; peerPosition: number | undefined } | undefined;
    if (snapExtent) canvas.on('move', event => {
      if (event.type === 'progress') progress = {
        position: event.positions.find(item => item.id === 'step')?.position.x,
        width: canvas.getNodeAbsoluteBounds('step')?.width,
        peerPosition: event.positions.find(item => item.id === 'peer')?.position.x,
      };
    });
    canvas.setViewport({ x: -1500, y: 0, zoom: 1 });
    for (let frame = 0; frame < 30 && !host.querySelector('[data-workflow-culling-proxy="step"]'); frame++) {
      await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
    }
    if (!host.querySelector('[data-workflow-culling-proxy="step"]')) throw new Error('The step did not cull.');

    width = fractional ? 500.4 : 900;
    style.textContent = `[data-node-id="step"] { width: ${width}px !important; }`;
    revision++;
    invalidate();
    if (replaceNode) {
      style.textContent = '';
      canvas.setGraph({ nodes: [], edges: [] });
      canvas.setGraph({ nodes: [{ id: 'step', label: 'Replacement', position: { x: 0, y: 0 }, width: 700, height: 100 }], edges: [] });
    }
    if (positionStyle || originStyle || snapExtent) {
      if (selection) canvas.setGraph({ nodes: [{ ...canvas.graphState.getNode('step')!, selected: false }, { id: 'second', label: 'Second', position: { x: 900, y: 0 }, width: 50, height: 100 }], edges: [] });
      if (alignment) canvas.setGraph({ nodes: [
        ...(snapChild ? [{ id: 'frame', label: 'Frame', position: { x: 10, y: 0 }, width: 20, height: 20, group: { expanded: true } }] : []),
        { ...canvas.graphState.getNode('step')!, ...(multiSnap ? { selected: true } : {}),
          // Same absolute box and absolute extent [0,600] expressed through an origin or a parent.
          ...(snapOrigin ? { origin: [0, 0.5] as const, position: { x: 0, y: 50 } } : {}),
          ...(snapChild ? { parentId: 'frame', position: { x: -10, y: 0 }, extent: [[-10, 0], [extentRight - 10, 500]] as const } : {}) },
        { id: 'target', label: 'Target', position: { x: snapExtent ? 99 : 550, y: 200 }, width: 50, height: 50 },
        ...(multiSnap ? [{ id: 'peer', label: 'Peer', position: { x: 10, y: 140 }, width: 50, height: 40, selected: true }] : []),
      ], edges: [] });
      const leftSelector = snapExtent ? 'left: 99px' : originStyle ? 'left: -150px' : 'left: 100px';
      style.textContent = `[data-node-id="step"] { width: 500.4px !important }`;
      if (!stableSnapSize) style.textContent += ` [data-node-id="step"][style*="${leftSelector}"] { width: ${nearSnapExtent ? 500.66 : 700.2}px !important }`;
      canvas.setViewport({ x: snapPan ? 123.125 : 0, y: snapPan ? -55.125 : 0, zoom: snapZoom });
      if (feedbackCycle || snapExtent) canvas.setAutoPanPolicy({ node: { enabled: false } });
      const node = host.querySelector<HTMLElement>('[data-node-id="step"]')!;
      const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
      if (selection) {
        root.setPointerCapture = () => {}; root.releasePointerCapture = () => {}; root.hasPointerCapture = () => false;
        root.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 2, isPrimary: true, button: 0, shiftKey: true, clientX: -300, clientY: -10 }));
        root.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerId: 2, isPrimary: true, button: 0, shiftKey: true, clientX: 1000, clientY: 150 }));
        root.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 2, isPrimary: true, button: 0, shiftKey: true, clientX: 1000, clientY: 150 }));
      }
      node.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 1, button: 0, clientX: 10, clientY: 10 }));
      root.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerId: 1, button: 0, clientX: snapExtent ? 10 + 95 * snapZoom : 110, clientY: 10 }));
    }
    const positions: string[] = [];
    if (feedbackCycle) for (let frame = 0; frame < 8; frame++) {
      await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
      positions.push(host.querySelector<HTMLElement>('[data-node-id="step"]')!.style.left);
    }
    const node = host.querySelector<HTMLElement>('[data-node-id="step"]')!;
    const renderedWidth = node.getBoundingClientRect().width / snapZoom;
    const absoluteWidth = canvas.getNodeAbsoluteBounds('step')?.width;
    const selectionRect = host.querySelector<HTMLElement>('[data-selection-overlay]')?.getBoundingClientRect();
    const nodeRect = node.getBoundingClientRect();
    const previewLeft = Number.parseFloat(node.style.left);
    const previewRight = previewLeft + renderedWidth;
    const peerPreviewLeft = host.querySelector<HTMLElement>('[data-node-id="peer"]')?.style.left;
    const guideX = host.querySelector('[data-alignment-guide="x"]')?.getAttribute('x1');
    const secondRect = host.querySelector<HTMLElement>('[data-node-id="second"]')?.getBoundingClientRect();
    const fitted = canvas.fitView({});
    const { zoom } = canvas.getViewport();
    const pane = host.getBoundingClientRect();
    const bounds = node.getBoundingClientRect();
    const fittedWidth = node.offsetWidth;
    if (snapExtent) {
      recordProposal = true;
      host.querySelector<HTMLElement>('.graphkit-canvas')!.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 1, button: 0, clientX: 105, clientY: 10 }));
    }
    const graphNode = canvas.graphState.getNode('step');
    const graphAbsoluteX = canvas.getNodeAbsoluteBounds('step')?.x;
    const peerGraphPosition = canvas.graphState.getNode('peer')?.position.x;
    return { originOffset: snapOrigin ? (graphNode?.position.x ?? NaN) - (graphAbsoluteX ?? NaN) : 0, graphAbsoluteX, positions, fitted, zoom, width: fittedWidth, renderedWidth, absoluteWidth, previewLeft, previewRight, guideX, progress, proposalPosition, peerPreviewLeft, peerProposalPosition, peerGraphPosition, graphPosition: graphNode?.position.x, graphWidth: graphNode?.width, left: bounds.left - pane.left, right: bounds.right - pane.left, paneWidth: pane.width, selection: selectionRect && secondRect && { left: selectionRect.left, right: selectionRect.right, expectedLeft: Math.min(nodeRect.left, secondRect.left), expectedRight: Math.max(nodeRect.right, secondRect.right) } };
  } finally {
    canvas.destroy();
    style.remove();
  }
}

void checkFitAfterInvalidation().catch(error => ({ error: String(error) })).then(result => fetch('/result', {
  method: 'POST', body: JSON.stringify(result),
}));
