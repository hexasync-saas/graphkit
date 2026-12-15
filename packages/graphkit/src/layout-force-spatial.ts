/** Internal, insertion-ordered spatial index for one force-layout grid cell. */
export interface ForceSpatialBody {
  x: number;
  y: number;
  width: number;
  height: number;
}
type ForceSpatialKind = "force" | "place";
type Branch<T extends ForceSpatialBody> = {
  key: number;
  body: T;
  left?: Branch<T>;
  right?: Branch<T>;
  height: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  maxWidth: number;
  maxHeight: number;
  leftX: number;
  rightX: number;
  topY: number;
  bottomY: number;
};
const height = <T extends ForceSpatialBody>(node?: Branch<T>) =>
  node?.height ?? 0;

function refresh<T extends ForceSpatialBody>(node: Branch<T>) {
  const body = node.body;
  const left = node.left;
  const right = node.right;
  const centerX = body.x + body.width / 2;
  const centerY = body.y + body.height / 2;
  node.height = 1 + Math.max(height(left), height(right));
  node.minX = Math.min(
    centerX,
    left?.minX ?? Infinity,
    right?.minX ?? Infinity,
  );
  node.maxX = Math.max(
    centerX,
    left?.maxX ?? -Infinity,
    right?.maxX ?? -Infinity,
  );
  node.minY = Math.min(
    centerY,
    left?.minY ?? Infinity,
    right?.minY ?? Infinity,
  );
  node.maxY = Math.max(
    centerY,
    left?.maxY ?? -Infinity,
    right?.maxY ?? -Infinity,
  );
  node.maxWidth = Math.max(
    body.width,
    left?.maxWidth ?? 0,
    right?.maxWidth ?? 0,
  );
  node.maxHeight = Math.max(
    body.height,
    left?.maxHeight ?? 0,
    right?.maxHeight ?? 0,
  );
  node.leftX = Math.min(
    body.x,
    left?.leftX ?? Infinity,
    right?.leftX ?? Infinity,
  );
  node.rightX = Math.max(
    body.x + body.width,
    left?.rightX ?? -Infinity,
    right?.rightX ?? -Infinity,
  );
  node.topY = Math.min(body.y, left?.topY ?? Infinity, right?.topY ?? Infinity);
  node.bottomY = Math.max(
    body.y + body.height,
    left?.bottomY ?? -Infinity,
    right?.bottomY ?? -Infinity,
  );
}
function rotateRight<T extends ForceSpatialBody>(node: Branch<T>): Branch<T> {
  const next = node.left!;
  node.left = next.right;
  next.right = node;
  refresh(node);
  refresh(next);
  return next;
}
function rotateLeft<T extends ForceSpatialBody>(node: Branch<T>): Branch<T> {
  const next = node.right!;
  node.right = next.left;
  next.left = node;
  refresh(node);
  refresh(next);
  return next;
}
function insert<T extends ForceSpatialBody>(
  node: Branch<T> | undefined,
  item: Branch<T>,
  work: { count: number },
): Branch<T> {
  work.count++;
  if (!node) {
    refresh(item);
    return item;
  }
  if (item.key < node.key) node.left = insert(node.left, item, work);
  else node.right = insert(node.right, item, work);
  refresh(node);
  const balance = height(node.left) - height(node.right);
  if (balance > 1) {
    if (height(node.left!.left) < height(node.left!.right))
      node.left = rotateLeft(node.left!);
    return rotateRight(node);
  }
  if (balance < -1) {
    if (height(node.right!.right) < height(node.right!.left))
      node.right = rotateRight(node.right!);
    return rotateLeft(node);
  }
  return node;
}
function update<T extends ForceSpatialBody>(
  node: Branch<T> | undefined,
  key: number,
  work: { count: number },
) {
  work.count++;
  if (!node) throw new Error("Missing force spatial entry.");
  if (key < node.key) update(node.left, key, work);
  else if (key > node.key) update(node.right, key, work);
  refresh(node);
}

// Prune only when a whole subtree is certainly outside an axis. Keep the
// original operations for each leaf; nonfinite intermediate values never prune.
function possible<T extends ForceSpatialBody>(
  node: Branch<T>,
  body: T,
  gap: number,
  kind: ForceSpatialKind,
): boolean {
  if (kind === "place") {
    const right = body.x + body.width + gap;
    const bottom = body.y + body.height + gap;
    const otherRight = node.rightX + gap;
    const otherBottom = node.bottomY + gap;
    return !(
      (Number.isFinite(otherRight) && otherRight <= body.x) ||
      (Number.isFinite(right) && node.leftX >= right) ||
      (Number.isFinite(otherBottom) && otherBottom <= body.y) ||
      (Number.isFinite(bottom) && node.topY >= bottom)
    );
  }
  const axis = (center: number, min: number, max: number, reach: number) => {
    const distance =
      center < min ? min - center : center > max ? center - max : 0;
    return !(
      Number.isFinite(distance) &&
      Number.isFinite(reach) &&
      distance >= reach
    );
  };
  return (
    axis(
      body.x + body.width / 2,
      node.minX,
      node.maxX,
      (body.width + node.maxWidth) / 2 + gap,
    ) &&
    axis(
      body.y + body.height / 2,
      node.minY,
      node.maxY,
      (body.height + node.maxHeight) / 2 + gap,
    )
  );
}
function hit<T extends ForceSpatialBody>(
  body: T,
  other: T,
  gap: number,
  kind: ForceSpatialKind,
): boolean {
  if (kind === "place")
    return (
      body.x < other.x + other.width + gap &&
      body.x + body.width + gap > other.x &&
      body.y < other.y + other.height + gap &&
      body.y + body.height + gap > other.y
    );
  const dx = body.x + body.width / 2 - (other.x + other.width / 2);
  const dy = body.y + body.height / 2 - (other.y + other.height / 2);
  const overlapX = (body.width + other.width) / 2 + gap - Math.abs(dx);
  const overlapY = (body.height + other.height) / 2 + gap - Math.abs(dy);
  return !(overlapX <= 0 || overlapY <= 0);
}

export function createForceSpatialIndex<T extends ForceSpatialBody>(
  gap: number,
) {
  let root: Branch<T> | undefined;
  const items: T[] = [];
  return {
    items,
    add(body: T): number {
      const work = { count: 0 };
      root = insert(root, { key: items.length, body } as Branch<T>, work);
      items.push(body);
      return work.count;
    },
    update(key: number): number {
      const work = { count: 0 };
      update(root, key, work);
      return work.count;
    },
    search(from: number, body: T, kind: ForceSpatialKind) {
      const stack: { node: Branch<T>; visit: boolean }[] = root
        ? [{ node: root, visit: false }]
        : [];
      return {
        step(): { done: boolean; found?: { key: number; body: T } } {
          if (!stack.length) return { done: true };
          const { node, visit } = stack.pop()!;
          if (visit) {
            if (node.key >= from && hit(body, node.body, gap, kind))
              return { done: true, found: node };
            return { done: stack.length === 0 };
          }
          if (!possible(node, body, gap, kind))
            return { done: stack.length === 0 };
          if (node.right) stack.push({ node: node.right, visit: false });
          stack.push({ node, visit: true });
          if (node.key >= from && node.left)
            stack.push({ node: node.left, visit: false });
          return { done: false };
        },
      };
    },
  };
}
