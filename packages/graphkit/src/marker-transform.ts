export interface MarkerLinearTransform { a: number; b: number; c: number; d: number }
export const IDENTITY_MARKER_TRANSFORM: Readonly<MarkerLinearTransform> = Object.freeze({ a: 1, b: 0, c: 0, d: 1 });

/** Parse the 2D CSS individual transform properties in their browser order. */
export function parseMarkerIndividualTransform(translate: string, rotate: string, scale: string): MarkerLinearTransform | null {
  const number = '[+-]?(?:\\d+(?:\\.\\d*)?|\\.\\d+)(?:e[+-]?\\d+)?';
  const length = `(?:${number}(?:px|%)|0)`;
  if (translate && translate !== 'none' && !new RegExp(`^${length}(?:\\s+${length})?$`, 'i').test(translate)) return null;
  let angle = 0;
  if (rotate && rotate !== 'none') {
    const match = new RegExp(`^(${number})(deg|rad|grad|turn)$`, 'i').exec(rotate); if (!match) return null;
    const value = Number(match[1]); if (!Number.isFinite(value)) return null;
    const unit = match[2]!.toLowerCase(); angle = unit === 'rad' ? value : unit === 'grad' ? value * Math.PI / 200 : unit === 'turn' ? value * 2 * Math.PI : value * Math.PI / 180;
    if (!Number.isFinite(angle)) return null;
  }
  let x = 1; let y = 1;
  if (scale && scale !== 'none') {
    const values = scale.trim().split(/\s+/); const pattern = new RegExp(`^${number}$`, 'i');
    if (values.length > 2 || values.some(value => !pattern.test(value))) return null;
    x = Number(values[0]); y = values.length === 2 ? Number(values[1]) : x;
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  }
  const cosine = Math.cos(angle); const sine = Math.sin(angle);
  return { a: cosine * x, b: sine * x, c: -sine * y, d: cosine * y };
}

/** Parse the linear part of a browser-computed 2D CSS matrix. */
export function parseMarkerTransform(value: string): MarkerLinearTransform | null {
  if (!value || value === 'none') return { ...IDENTITY_MARKER_TRANSFORM };
  const content = /^matrix\(([^)]*)\)$/i.exec(value)?.[1]; if (content === undefined) return null;
  const parts = content.split(',').map(part => part.trim());
  if (parts.length !== 6 || parts.some(part => !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(part))) return null;
  const numbers = parts.map(Number); if (!numbers.every(Number.isFinite)) return null;
  return { a: numbers[0]!, b: numbers[1]!, c: numbers[2]!, d: numbers[3]! };
}

/** Compose parent and child transforms without translating sampling density. */
export function composeMarkerTransform(parent: MarkerLinearTransform, child: MarkerLinearTransform): MarkerLinearTransform | null {
  const result = { a: parent.a * child.a + parent.c * child.b, b: parent.b * child.a + parent.d * child.b, c: parent.a * child.c + parent.c * child.d, d: parent.b * child.c + parent.d * child.d };
  return Object.values(result).every(Number.isFinite) ? result : null;
}

/** Largest singular value of output scale times marker-to-scene transform. */
export function markerOutputStretch(matrix: MarkerLinearTransform, scaleX: number, scaleY: number): number {
  const values = [matrix.a * scaleX, matrix.b * scaleY, matrix.c * scaleX, matrix.d * scaleY];
  const largest = Math.max(...values.map(Math.abs));
  if (!Number.isFinite(largest)) return Infinity;
  if (largest === 0) return Math.max(scaleX, scaleY);
  const [a, b, c, d] = values.map(value => value / largest) as [number, number, number, number];
  const sum = a * a + b * b + c * c + d * d; const determinant = a * d - b * c;
  return largest * Math.sqrt((sum + Math.sqrt(Math.max(0, sum * sum - 4 * determinant * determinant))) / 2);
}
