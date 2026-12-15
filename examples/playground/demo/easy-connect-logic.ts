import type { WorkflowCanvasRendererContext, WorkflowRendererFactory } from '@beehexa/graphkit';

/** Demo adapter for plain built-in nodes: the top strip remains available for dragging. */
export const easyConnectHandle: WorkflowRendererFactory<WorkflowCanvasRendererContext> = (element, context) => {
  const view = element.ownerDocument.defaultView;
  if (!view || !(element instanceof view.HTMLElement) || !context.commands.createConnectionObserver) throw new Error('Easy Connect needs an HTML handle and connection observer.');
  const keys = ['left', 'top', 'width', 'height', 'transform', 'background', 'border-radius', 'pointer-events', 'z-index'] as const;
  const previous = keys.map(key => ({ key, value: element.style.getPropertyValue(key), priority: element.style.getPropertyPriority(key) }));
  const observer = context.commands.createConnectionObserver();
  const render = () => {
    Object.assign(element.style, { left: '0', top: '18px', width: '100%', height: 'calc(100% - 18px)', transform: 'none', background: 'transparent', borderRadius: '0', zIndex: '1', pointerEvents: observer.get().inProgress ? 'none' : 'auto' });
  };
  const stop = observer.subscribe(render); render();
  return { update: render, dispose() { stop(); observer.destroy(); for (const item of previous) { if (item.value) element.style.setProperty(item.key, item.value, item.priority); else element.style.removeProperty(item.key); } } };
};
