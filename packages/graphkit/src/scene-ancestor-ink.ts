/** The browser does not expose an exact finite bound for this effect. */
export class WorkflowUnmeasurableAncestorInkError extends Error {}

const NON_EXPANDING_FILTERS = new Set(['blur', 'brightness', 'contrast', 'grayscale', 'hue-rotate', 'invert', 'opacity', 'saturate', 'sepia']);
const CSS_NUMBER = '[+-]?(?:\\d+(?:\\.\\d+)?|\\.\\d+)(?:[eE][+-]?\\d+)?';
const FILTER_SCALAR = new RegExp(`^(${CSS_NUMBER})(%)?$`);
const FILTER_ANGLE = new RegExp(`^(${CSS_NUMBER})(deg|grad|rad|turn)?$`, 'i');
const ZERO_BLUR = /^[+-]?(?:0+(?:\.0+)?|\.0+)(?:[eE][+-]?\d+)?(?:px)?$/i;

/** CSS color/alpha filters do not expand ink. Reject syntax we cannot prove. */
export function isWorkflowNonExpandingFilter(value: string): boolean {
  let index = 0; let count = 0;
  const whitespace = () => {
    while (index < value.length) {
      if (/[ \t\n\r\f]/.test(value[index]!)) { index++; continue; }
      if (value[index] === '/' && value[index + 1] === '*') { const end = value.indexOf('*/', index + 2); if (end < 0) return false; index = end + 2; continue; }
      break;
    }
    return true;
  };
  while (index < value.length) {
    if (!whitespace()) return false;
    if (index === value.length) break;
    const start = index; while (/[a-z-]/i.test(value[index] ?? '')) index++;
    const name = value.slice(start, index).toLowerCase();
    if (!NON_EXPANDING_FILTERS.has(name) || value[index++] !== '(') return false;
    let argument = '';
    while (index < value.length && value[index] !== ')') {
      if (value[index] === '/' && value[index + 1] === '*') { const end = value.indexOf('*/', index + 2); if (end < 0) return false; argument += ' '; index = end + 2; continue; }
      if (value[index] === '(' || value[index] === '"' || value[index] === "'" || value[index] === '\\') return false;
      argument += value[index++]!;
    }
    if (value[index++] !== ')') return false;
    const trimmed = argument.replace(/^[ \t\n\r\f]+|[ \t\n\r\f]+$/g, '');
    if (name === 'blur') {
      if (trimmed && !ZERO_BLUR.test(trimmed)) return false;
    } else if (trimmed) {
      const match = (name === 'hue-rotate' ? FILTER_ANGLE : FILTER_SCALAR).exec(trimmed);
      if (!match || !Number.isFinite(Number(match[1]))) return false;
      if (name === 'hue-rotate' ? !match[2] && Number(match[1]) !== 0 : Number(match[1]) < 0) return false;
    }
    count++;
    if (index < value.length && !/[ \t\n\r\f]/.test(value[index]!)) return false;
  }
  return count > 0;
}

/** Conservative, finite paint bounds for untransformed ancestor box effects. */
export function workflowAncestorInkBounds(element: Element, style: CSSStyleDeclaration): { left: number; top: number; right: number; bottom: number }[] {
  const { left, top, right, bottom } = element.getBoundingClientRect();
  if (![left, top, right, bottom].every(Number.isFinite)) throw new TypeError('Invalid ancestor effect bounds.');
  const bounds: { left: number; top: number; right: number; bottom: number }[] = [];
  const pixels = (value: string): number => {
    if (!/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)px$/.test(value)) throw new WorkflowUnmeasurableAncestorInkError('Cannot measure an ancestor effect in the workflow scene.');
    return Number.parseFloat(value);
  };
  const outline = style.getPropertyValue('outline-style');
  if (outline && outline !== 'none' && outline !== 'hidden') {
    if (outline === 'auto') throw new WorkflowUnmeasurableAncestorInkError('Cannot measure an automatic ancestor outline in the workflow scene.');
    const amount = Math.max(0, pixels(style.getPropertyValue('outline-width')) + pixels(style.getPropertyValue('outline-offset')));
    if (amount) bounds.push({ left: left - amount, top: top - amount, right: right + amount, bottom: bottom + amount });
  }
  if (style.getPropertyValue('border-image-source') && style.getPropertyValue('border-image-source') !== 'none') {
    const values = style.getPropertyValue('border-image-outset').trim().split(/\s+/);
    if (!values.length || values.length > 4) throw new WorkflowUnmeasurableAncestorInkError('Cannot measure ancestor border image outset in the workflow scene.');
    const widths = ['border-top-width', 'border-right-width', 'border-bottom-width', 'border-left-width'].map(name => pixels(style.getPropertyValue(name)));
    const expanded = [values[0]!, values[1] ?? values[0]!, values[2] ?? values[0]!, values[3] ?? values[1] ?? values[0]!];
    const outsets = expanded.map((value, index) => {
      if (/^\d+(?:\.\d+)?$/.test(value)) return Number(value) * widths[index]!;
      const amount = pixels(value); if (amount < 0) throw new WorkflowUnmeasurableAncestorInkError('Cannot measure ancestor border image outset in the workflow scene.'); return amount;
    });
    if (outsets.some(Boolean)) bounds.push({ left: left - outsets[3]!, top: top - outsets[0]!, right: right + outsets[1]!, bottom: bottom + outsets[2]! });
  }
  const shadow = style.getPropertyValue('box-shadow');
  if (shadow && shadow !== 'none') {
    // Split only at top-level commas and whitespace: computed colors may contain both.
    const layers: string[][] = [[]]; let token = ''; let depth = 0;
    const flush = () => { if (token) { layers[layers.length - 1]!.push(token); token = ''; } };
    for (const char of shadow) {
      if (char === '(') depth++; else if (char === ')') depth--;
      if (depth < 0) throw new WorkflowUnmeasurableAncestorInkError('Cannot measure ancestor shadow in the workflow scene.');
      if (!depth && char === ',') { flush(); layers.push([]); }
      else if (!depth && /\s/.test(char)) flush(); else token += char;
    }
    flush(); if (depth) throw new WorkflowUnmeasurableAncestorInkError('Cannot measure ancestor shadow in the workflow scene.');
    for (const layer of layers) {
      if (layer.includes('inset')) continue;
      const lengths = layer.filter(value => /^[+-]?(?:\d+(?:\.\d+)?|\.\d+)px$/.test(value)).map(pixels);
      if (lengths.length < 2 || lengths.length > 4 || (lengths[2] ?? 0) !== 0) throw new WorkflowUnmeasurableAncestorInkError('Cannot measure a blurred or unsupported ancestor shadow in the workflow scene.');
      const [x, y, , spread = 0] = lengths;
      if (right - left + 2 * spread <= 0 || bottom - top + 2 * spread <= 0) continue;
      bounds.push({ left: left + x! - spread, top: top + y! - spread, right: right + x! + spread, bottom: bottom + y! + spread });
    }
  }
  for (const box of bounds) if (![box.left, box.top, box.right, box.bottom].every(Number.isFinite)) throw new TypeError('Invalid ancestor effect bounds.');
  return bounds;
}
