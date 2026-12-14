/** A marker descriptor or a host-owned, document-local SVG marker ID. */
export type WorkflowMarkerInput = string | {
  readonly type: 'arrow' | 'arrowclosed';
  readonly color?: string | null;
  readonly width?: number;
  readonly height?: number;
  readonly markerUnits?: 'strokeWidth' | 'userSpaceOnUse';
  readonly orient?: string;
  readonly strokeWidth?: number;
} | null | undefined;

export type WorkflowResolvedMarker =
  | { readonly kind: 'none' }
  | { readonly kind: 'reference'; readonly id: string; readonly cssUrl: string }
  | { readonly kind: 'builtin'; readonly type: 'arrow' | 'arrowclosed'; readonly color?: string; readonly width: number; readonly height: number; readonly markerUnits: 'strokeWidth' | 'userSpaceOnUse'; readonly orient: string; readonly strokeWidth: number };

function validMarkerColor(color: string): boolean {
  return !!color.trim() && !/[<>;\u0000-\u001f\u007f]/.test(color) && !/url\s*\(/i.test(color);
}

/**
 * Normalize Vue Flow marker options without accessing the DOM. A string is an ID, never an external URL.
 * The caller supplies a Beehexa-aware fallback color; omission leaves the color to the renderer.
 */
export function resolveWorkflowMarker(input: WorkflowMarkerInput, fallbackColor?: string): WorkflowResolvedMarker {
  if (fallbackColor !== undefined && (typeof fallbackColor !== 'string' || !validMarkerColor(fallbackColor))) throw new TypeError('Invalid marker fallback color.');
  if (input == null || input === '') return Object.freeze({ kind: 'none' });
  if (typeof input === 'string') {
    if (/[\u0000-\u001f\u007f]/.test(input)) throw new TypeError('Invalid marker ID.');
    let encoded: string;
    try { encoded = encodeURIComponent(input); } catch { throw new TypeError('Invalid marker ID.'); }
    return Object.freeze({ kind: 'reference', id: input, cssUrl: `url("#${encoded}")` });
  }
  if (typeof input !== 'object' || Array.isArray(input) || !['arrow', 'arrowclosed'].includes(input.type)) throw new TypeError('Invalid marker type.');
  const values = [input.width, input.height, input.strokeWidth];
  if (values.some(value => value !== undefined && (typeof value !== 'number' || !Number.isFinite(value) || value < 0))) throw new TypeError('Invalid marker dimensions.');
  if (input.markerUnits !== undefined && input.markerUnits !== 'strokeWidth' && input.markerUnits !== 'userSpaceOnUse') throw new TypeError('Invalid marker units.');
  if (input.color !== undefined && input.color !== null && (typeof input.color !== 'string' || (input.color !== '' && !validMarkerColor(input.color)))) throw new TypeError('Invalid marker color.');
  const orient = input.orient ?? 'auto-start-reverse';
  if (typeof orient !== 'string' || !/^(?:auto|auto-start-reverse|[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?(?:deg|rad|grad|turn)?)$/.test(orient)) throw new TypeError('Invalid marker orientation.');
  if (orient !== 'auto' && orient !== 'auto-start-reverse' && !Number.isFinite(parseFloat(orient))) throw new TypeError('Invalid marker orientation.');
  const color = input.color || fallbackColor;
  return Object.freeze({ kind: 'builtin', type: input.type, ...(color ? { color } : {}), width: input.width ?? 12.5, height: input.height ?? 12.5, markerUnits: input.markerUnits ?? 'strokeWidth', orient, strokeWidth: input.strokeWidth ?? 1 });
}

/** Check cloned SVG definitions before rasterization; references must already be embedded in that SVG. */
export function requireWorkflowMarkerDefinitions(markers: readonly WorkflowResolvedMarker[], embeddedIds: ReadonlySet<string>): void {
  const missing = [...new Set(markers.flatMap(marker => marker.kind === 'reference' && !embeddedIds.has(marker.id) ? [marker.id] : []))];
  if (missing.length) throw new Error(`PNG marker definitions are missing: ${missing.map(id => JSON.stringify(id)).join(', ')}`);
}
