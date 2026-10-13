export const CANONICAL_TYPE_RESOLUTION_EXAMPLE = Object.freeze({
  step: Object.freeze({ id: 'charge', displayType: 'http', provider: 'hexasync' }),
  winningNodeRule: Object.freeze({
    id: 'http',
    enabled: true,
    priority: 10,
    matcher: Object.freeze({ displayType: 'http' }),
    result: Object.freeze({ shapeId: 'action' }),
  }),
  shapeId: 'action',
  resolvedTargetShapeId: 'target',
  winningConnectivityRule: Object.freeze({
    id: 'action-to-target',
    enabled: true,
    priority: 20,
    selector: Object.freeze({ sourceShapeId: 'action', targetShapeId: 'target' }),
    appearance: Object.freeze({
      color: '#2563eb',
      edge: Object.freeze({ path: 'smooth-step', stroke: 'dashed' }),
      marker: Object.freeze({ form: 'closed-triangle', placement: 'end' }),
      sourceHandle: Object.freeze({ form: 'circle' }),
      targetHandle: Object.freeze({ form: 'diamond' }),
    }),
  }),
  resolvedAppearance: Object.freeze({
    color: '#2563eb',
    edge: Object.freeze({ path: 'smooth-step', stroke: 'dashed' }),
    marker: Object.freeze({ form: 'closed-triangle', placement: 'end' }),
    sourceHandle: Object.freeze({ form: 'circle' }),
    targetHandle: Object.freeze({ form: 'diamond' }),
  }),
});

export const renderCanonicalTypeResolutionExample = (): string =>
  JSON.stringify(CANONICAL_TYPE_RESOLUTION_EXAMPLE, null, 2);
