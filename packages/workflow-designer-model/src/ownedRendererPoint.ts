export interface OwnedRendererPoint {
  readonly x: number;
  readonly y: number;
}

const points = new WeakSet<object>();

/** Allocation-site proof: never admits an existing caller object by shape or frozen status. */
export const createOwnedRendererPoint = (x: number, y: number): OwnedRendererPoint => {
  const point = Object.freeze({ x, y });
  // Keep invalid arithmetic on ordinary admission; the receipt proves two finite scalar fields.
  if (Number.isFinite(x) && Number.isFinite(y)) points.add(point);
  return point;
};

export const isOwnedRendererPoint = (value: object): value is OwnedRendererPoint => points.has(value);
