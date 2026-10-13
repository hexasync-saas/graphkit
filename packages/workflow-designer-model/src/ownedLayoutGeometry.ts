import type { InitialLayoutBounds } from './initialLayout.js';

// Only the layout materializer admits its own deeply frozen geometry. The
// nominal identity carries the routing bounds-domain proof, not just a freeze.
const ownedBounds = new WeakSet<object>();
export const retainOwnedLayoutBounds = (bounds: InitialLayoutBounds): void => {
  const { x, y, width, height } = bounds;
  if (Number.isFinite(x) && Math.abs(x) <= Number.MAX_SAFE_INTEGER
    && Number.isFinite(y) && Math.abs(y) <= Number.MAX_SAFE_INTEGER
    && Number.isFinite(width) && width > 0 && width <= Number.MAX_SAFE_INTEGER
    && Number.isFinite(height) && height > 0 && height <= Number.MAX_SAFE_INTEGER
    && Number.isFinite(x + width) && Math.abs(x + width) <= Number.MAX_SAFE_INTEGER
    && Number.isFinite(y + height) && Math.abs(y + height) <= Number.MAX_SAFE_INTEGER) ownedBounds.add(bounds);
};
export const isOwnedLayoutBounds = (value: object): value is InitialLayoutBounds => ownedBounds.has(value);

const ownedNodeScopes = new WeakMap<object, string>();
export const retainOwnedLayoutNode = (node: object, scope: string): void => { ownedNodeScopes.set(node, scope); };
export const ownedLayoutNodeScope = (node: object): string | undefined => ownedNodeScopes.get(node);
