/** Palette tones from the Beehexa design tokens; they do not communicate execution status. */
export const WHITEBOARD_TONES = ['blue', 'red', 'green', 'yellow'] as const;
export type WhiteboardTone = typeof WHITEBOARD_TONES[number];
export interface WhiteboardAnnotationStyle { tone?: WhiteboardTone; /** Screen pixels, with non-scaling SVG strokes. */ strokeWidth?: number }
/** Validate and detach persisted or host-supplied style. */
export function copyWhiteboardAnnotationStyle(value: WhiteboardAnnotationStyle | undefined): WhiteboardAnnotationStyle | undefined {
  if (value === undefined) return undefined;
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError('Invalid annotation style.');
  const tone = value.tone;
  if (tone !== undefined && !WHITEBOARD_TONES.includes(tone)) throw new TypeError('Invalid annotation tone.');
  const strokeWidth = value.strokeWidth;
  if (strokeWidth !== undefined && (!Number.isFinite(strokeWidth) || strokeWidth <= 0)) throw new TypeError('Annotation stroke width must be a positive finite screen pixel value.');
  return { ...(tone !== undefined ? {tone} : {}), ...(strokeWidth !== undefined ? {strokeWidth} : {}) };
}
export function whiteboardToneColors(tone: WhiteboardTone): { stroke: string; fill: string } {
  if (!WHITEBOARD_TONES.includes(tone)) throw new TypeError('Invalid annotation tone.');
  return { stroke: `var(--bh-color-${tone}-9)`, fill: `var(--bh-color-${tone}-3)` };
}
