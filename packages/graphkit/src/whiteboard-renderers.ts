import type { WorkflowCanvasNode, WorkflowCanvasRendererContext } from './canvas.js';
import type { WorkflowRendererFactory, WorkflowRendererRegistry } from './renderer-registry.js';
import { copyWhiteboardAnnotationStyle, whiteboardToneColors, type WhiteboardAnnotationStyle } from './whiteboard-style.js';

const svgNamespace = 'http://www.w3.org/2000/svg';
type AnnotationKind = 'rectangle' | 'freehand';
type Point = { x: number; y: number };

/** Render annotation content inside a canvas-owned, selectable node wrapper. */
function whiteboardRenderer(kind: AnnotationKind): WorkflowRendererFactory<WorkflowCanvasRendererContext> {
  return (container, initial) => {
    const svg = container.ownerDocument.createElementNS(svgNamespace, 'svg');
    svg.dataset.whiteboardShape = kind;
    svg.setAttribute('aria-hidden', 'true');
    Object.assign((container as HTMLElement).style, { position: 'absolute', inset: '0', pointerEvents: 'none' });
    Object.assign(svg.style, { display: 'block', width: '100%', height: '100%', overflow: 'visible' });
    container.append(svg);
    const render = (context: WorkflowCanvasRendererContext) => {
      const node = context.state as WorkflowCanvasNode;
      const data = node.data as { whiteboard?: { kind?: unknown; points?: unknown; originalWidth?: unknown; originalHeight?: unknown; style?: WhiteboardAnnotationStyle } } | undefined;
      const annotation = data?.whiteboard;
      if (!annotation || annotation.kind !== kind) throw new TypeError(`Invalid ${kind} annotation data.`);
      const style = copyWhiteboardAnnotationStyle(annotation.style);
      const colors = style?.tone ? whiteboardToneColors(style.tone) : undefined;
      const { width, height } = context.geometry;
      if (!Number.isFinite(width) || !Number.isFinite(height) || width < 0 || height < 0) throw new TypeError('Invalid annotation dimensions.');
      let points: Point[] = [];
      if (kind === 'freehand') {
        if (!Array.isArray(annotation.points) || annotation.points.length === 0 || annotation.points.some((p: unknown) => !p || typeof p !== 'object' || !Number.isFinite((p as Point).x) || !Number.isFinite((p as Point).y))) throw new TypeError('Freehand annotation requires finite local points.');
        points = annotation.points as Point[];
      }
      const originalWidth = annotation.originalWidth ?? width;
      const originalHeight = annotation.originalHeight ?? height;
      if (kind === 'freehand' && (typeof originalWidth !== 'number' || !Number.isFinite(originalWidth) || originalWidth < 0 || typeof originalHeight !== 'number' || !Number.isFinite(originalHeight) || originalHeight < 0)) throw new TypeError('Invalid freehand annotation dimensions.');
      const viewWidth = kind === 'freehand' ? originalWidth as number : width;
      const viewHeight = kind === 'freehand' ? originalHeight as number : height;
      const boxWidth = kind === 'rectangle' ? (viewWidth || 1) : Math.max(viewWidth, 1);
      const boxHeight = kind === 'rectangle' ? (viewHeight || 1) : Math.max(viewHeight, 1);
      svg.setAttribute('viewBox', `0 0 ${boxWidth} ${boxHeight}`);
      svg.setAttribute('preserveAspectRatio', 'none');
      const shape = container.ownerDocument.createElementNS(svgNamespace, kind === 'rectangle' ? 'rect' : points.length === 1 ? 'circle' : 'polyline');
      shape.setAttribute('stroke', colors?.stroke ?? 'var(--bh-color-border-brand)');
      shape.setAttribute('stroke-width', style?.strokeWidth === undefined ? 'var(--bh-border-width-selected)' : String(style.strokeWidth));
      shape.setAttribute('stroke-linecap', 'round'); shape.setAttribute('stroke-linejoin', 'round');
      shape.setAttribute('vector-effect', 'non-scaling-stroke');
      if (kind === 'rectangle') {
        shape.setAttribute('x', '0'); shape.setAttribute('y', '0'); shape.setAttribute('width', String(width)); shape.setAttribute('height', String(height));
        shape.setAttribute('fill', colors?.fill ?? 'var(--bh-color-background-brand-subtle)');
      } else if (points.length === 1) {
        shape.setAttribute('cx', String(points[0].x)); shape.setAttribute('cy', String(points[0].y)); shape.setAttribute('r', '1'); shape.setAttribute('fill', colors?.stroke ?? 'var(--bh-color-border-brand)');
      } else {
        shape.setAttribute('points', points.map(point => `${point.x},${point.y}`).join(' ')); shape.setAttribute('fill', 'none');
      }
      svg.replaceChildren(shape);
    };
    try { render(initial); } catch (error) { svg.remove(); throw error; }
    return { update: render, dispose() { svg.remove(); } };
  };
}

/** Register graph-node renderers. The host owns annotation data and node labels. */
export function registerWorkflowWhiteboardRenderers(registry: WorkflowRendererRegistry<WorkflowCanvasRendererContext>): () => void {
  const removeRectangle = registry.register('node', 'whiteboard-rectangle', whiteboardRenderer('rectangle'));
  let removeFreehand: () => void;
  try { removeFreehand = registry.register('node', 'whiteboard-freehand', whiteboardRenderer('freehand')); }
  catch (error) { try { removeRectangle(); } catch (cleanup) { throw new AggregateError([error, cleanup], 'Whiteboard registration and cleanup failed.'); } throw error; }
  return () => {
    const errors: unknown[] = [];
    for (const remove of [removeFreehand, removeRectangle]) try { remove(); } catch (error) { errors.push(error); }
    if (errors.length) throw new AggregateError(errors, 'Whiteboard renderer cleanup failed.');
  };
}
