import { createForceSpatialIndex as makeAdaptiveIndex } from "./layout-force-spatial.js";
import type { WorkflowLayoutAdapter } from "./layout-controller.js";
import type { WorkflowCanvasNode } from "./canvas.js";
import { resolveWorkflowHierarchy } from "./hierarchy.js";
import { placeForceConstrained } from "./layout-force-placement.js";

export interface WorkflowForceLayoutOptions {
  parentPolicy?: import("./hierarchy.js").WorkflowHierarchyOptions["parentPolicy"];
  /** IDs whose local position must remain unchanged, even when they overlap. */
  pinned?: readonly string[];
  iterations?: number;
  /** Minimum spacing between sibling rectangles. */
  gap?: number;
  /** Host-measured border-box size; absent retains graph/default dimensions. */
  size?: (node: Readonly<WorkflowCanvasNode>) => {
    width: number;
    height: number;
  };
  /** Advisory: the first remaining pair of overlapping visible siblings. */
  onDiagnostic?: (diagnostic: {
    type: "overlap";
    nodeIds: [string, string];
  }) => void;
}

type Body = {
  id: string;
  parentId?: string;
  x: number;
  y: number;
  width: number;
  height: number;
  pinned: boolean;
  originX: number;
  originY: number;
  extent?: import("./hierarchy.js").WorkflowCoordinateExtent;
};

/** Deterministic sibling-local force layout. Cross-parent edges connect their
 * sibling representatives in the deepest common container.
 * Collision handling is iterative; overlapping pinned nodes cannot be separated.
 * The spatial hash avoids scanning every pair in sparse layouts; dense cells can
 * still require quadratic work. Group frames expand to contain their children;
 * pinned children with negative local bounds remain in place and may overflow.
 */
export function createForceLayoutAdapter(
  options: WorkflowForceLayoutOptions = {},
): WorkflowLayoutAdapter {
  const iterations = options.iterations ?? 80;
  const gap = options.gap ?? 16;
  if (
    !Number.isSafeInteger(iterations) ||
    iterations < 1 ||
    !Number.isFinite(gap) ||
    gap < 0
  )
    throw new TypeError("Invalid force layout options.");
  const pinned = new Set(options.pinned ?? []);
  return async (input, { signal }) => {
    const aborted = () => {
      if (signal.aborted)
        throw new DOMException("Layout cancelled.", "AbortError");
    };
    let work = 0;
    const yieldIfNeeded = () => ++work % 256 === 0;
    const pause = async () => {
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      aborted();
    };
    aborted();
    const hierarchy = resolveWorkflowHierarchy(
      input.nodes,
      [],
      options.parentPolicy === undefined
        ? {}
        : { parentPolicy: options.parentPolicy },
    );
    if (hierarchy.invalidIds.length)
      throw new Error("Cannot layout an invalid hierarchy.");
    // Hierarchy visibility handles collapsed groups; explicit hidden nodes
    // and their descendants must also be absent from layout and attraction.
    const visible = new Set<string>();
    for (const node of hierarchy.visibleNodes) {
      if (yieldIfNeeded()) await pause();
      if (
        !node.hidden &&
        (node.parentId === undefined || visible.has(node.parentId))
      )
        visible.add(node.id);
    }
    const groups = new Map<string | undefined, Body[]>();
    const bodies = new Map<string, Body>();
    const originalSizes = new Map<string, { width: number; height: number }>();
    for (const node of input.nodes) {
      if (yieldIfNeeded()) await pause();
      if (!visible.has(node.id)) continue;
      const size = options.size?.(node) ?? {
        width: node.width ?? 240,
        height: node.height ?? 48,
      };
      aborted();
      const width = size.width;
      const height = size.height;
      const origin = node.origin ?? [0, 0];
      const x = node.position.x - origin[0] * width;
      const y = node.position.y - origin[1] * height;
      if (
        ![width, height, x, y, x + width, y + height].every(Number.isFinite) ||
        width < 0 ||
        height < 0
      )
        throw new TypeError("Invalid force layout geometry.");
      originalSizes.set(node.id, { width, height });
      const body: Body = {
        id: node.id,
        parentId: node.parentId,
        x,
        y,
        width,
        height,
        pinned: pinned.has(node.id),
        originX: origin[0],
        originY: origin[1],
        ...(Array.isArray(node.extent)
          ? {
              extent:
                node.extent as import("./hierarchy.js").WorkflowCoordinateExtent,
            }
          : {}),
      };
      const siblings = groups.get(node.parentId) ?? [];
      siblings.push(body);
      groups.set(node.parentId, siblings);
      bodies.set(node.id, body);
    }
    // Reference layout lifts each cross-container edge to the endpoint's
    // direct child under its deepest common container. Binary ancestors keep
    // repeated deep cross-group links O(log D) after O(V log D) preparation.
    type Ancestor = { depth: number; up: Body[] };
    let ancestry: Map<Body, Ancestor> | undefined;
    const buildAncestry = async () => {
      const index = new Map<Body, Ancestor>();
      for (const body of bodies.values()) {
        const chain: Body[] = [];
        let at: Body | undefined = body;
        while (at && !index.has(at)) {
          if (yieldIfNeeded()) await pause();
          chain.push(at);
          at = at.parentId === undefined ? undefined : bodies.get(at.parentId);
        }
        for (let i = chain.length - 1; i >= 0; i--) {
          if (yieldIfNeeded()) await pause();
          const current = chain[i]!,
            parent =
              current.parentId === undefined
                ? undefined
                : bodies.get(current.parentId);
          const parentInfo = parent ? index.get(parent)! : undefined;
          const up: Body[] = parent ? [parent] : [];
          for (let level = 1; up[level - 1] !== undefined; level++) {
            const next = index.get(up[level - 1]!)?.up[level - 1];
            if (!next) break;
            up.push(next);
          }
          index.set(current, {
            depth: parentInfo ? parentInfo.depth + 1 : 0,
            up,
          });
        }
      }
      return index;
    };
    const lift = (body: Body, count: number, index: Map<Body, Ancestor>) => {
      let current = body,
        level = 0;
      while (count > 0) {
        if (count % 2) current = index.get(current)!.up[level]!;
        count = Math.floor(count / 2);
        level++;
      }
      return current;
    };
    const links: { source: Body; target: Body }[] = [];
    for (const edge of input.edges) {
      if (yieldIfNeeded()) await pause();
      if (edge.layout === false) continue;
      const source = bodies.get(edge.source);
      const target = bodies.get(edge.target);
      if (!source || !target || source === target) continue;
      if (source.parentId === target.parentId) {
        links.push({ source, target });
        continue;
      }
      ancestry ??= await buildAncestry();
      const a = ancestry.get(source)!,
        b = ancestry.get(target)!;
      let left = lift(source, Math.max(0, a.depth - b.depth), ancestry),
        right = lift(target, Math.max(0, b.depth - a.depth), ancestry);
      // A frame-to-descendant link has no pair of sibling representatives.
      if (left === right) continue;
      for (
        let level =
          Math.max(
            ancestry.get(left)!.up.length,
            ancestry.get(right)!.up.length,
          ) - 1;
        level >= 0;
        level--
      ) {
        const nextLeft = ancestry.get(left)!.up[level],
          nextRight = ancestry.get(right)!.up[level];
        if (nextLeft && nextRight && nextLeft !== nextRight) {
          left = nextLeft;
          right = nextRight;
        }
      }
      links.push({ source: left, target: right });
    }
    // The maximum sibling dimensions ensure a collision can only occur in the
    // same or an adjacent cell, including rectangles larger than the default.
    const sizes = new Map<Body[], number>();
    for (const siblings of groups.values()) {
      let size = Math.max(gap, 1);
      for (const body of siblings) {
        if (yieldIfNeeded()) await pause();
        size = Math.max(size, body.width + gap, body.height + gap);
      }
      if (!Number.isFinite(size))
        throw new RangeError("Force layout size overflow.");
      sizes.set(siblings, size);
    }
    const check = (body: Body) => {
      if (
        ![body.x, body.y, body.x + body.width, body.y + body.height].every(
          Number.isFinite,
        )
      )
        throw new RangeError("Force layout coordinate overflow.");
    };
    const limits = (body: Body) =>
      body.extent && {
        minX: body.extent[0][0],
        minY: body.extent[0][1],
        maxX: body.extent[1][0] - body.width,
        maxY: body.extent[1][1] - body.height,
      };
    const clampBody = (body: Body) => {
      if (body.pinned) return;
      const bounds = limits(body);
      if (bounds) {
        body.x = Math.min(Math.max(body.x, bounds.minX), bounds.maxX);
        body.y = Math.min(Math.max(body.y, bounds.minY), bounds.maxY);
      } else if (body.parentId) {
        body.x = Math.max(0, body.x);
        body.y = Math.max(0, body.y);
      }
      check(body);
    };
    const placeConstrained = async (body: Body, placed: readonly Body[]) => {
      const bounds = limits(body)!;
      clampBody(body);
      const point = await placeForceConstrained(
        body,
        placed,
        bounds,
        gap,
        () => (yieldIfNeeded() ? pause() : undefined),
      );
      if (point) {
        body.x = point.x;
        body.y = point.y;
      }
    };
    // If indexed searching costs more than a small multiple of the remaining
    // original candidates, finish the pass with the original ordered scan.
    // This bounds dense-query overhead without restricting graph size.
    const indexWorkPerCandidate = 8;
    const countWork = (count: number) => {
      let waits = 0;
      while (count--) if (yieldIfNeeded()) waits++;
      return waits;
    };
    const resolveCollisions = async (siblings: Body[]) => {
      let size = sizes.get(siblings) ?? Math.max(gap, 1);
      for (const body of siblings) {
        if (yieldIfNeeded()) await pause();
        size = Math.max(size, body.width + gap, body.height + gap);
      }
      if (!Number.isFinite(size))
        throw new RangeError("Force layout size overflow.");
      const cells = new Map<string, ReturnType<typeof makeAdaptiveIndex>>();
      let fallback = false;
      for (const body of siblings) {
        if (yieldIfNeeded()) await pause();
        check(body);
        const cx = Math.floor(body.x / size),
          cy = Math.floor(body.y / size);
        if (!Number.isSafeInteger(cx) || !Number.isSafeInteger(cy))
          throw new RangeError("Force layout cell coordinate overflow.");
        let budget = 0,
          spent = 0;
        if (!fallback)
          for (let ox = -1; ox <= 1; ox++)
            for (let oy = -1; oy <= 1; oy++)
              budget += cells.get(`${cx + ox},${cy + oy}`)?.items.length ?? 0;
        for (let ox = -1; ox <= 1; ox++)
          for (let oy = -1; oy <= 1; oy++) {
            const cell = cells.get(`${cx + ox},${cy + oy}`);
            if (!cell) continue;
            let cursor = 0;
            while (cursor < cell.items.length) {
              let other: Body;
              let key: number;
              if (!fallback) {
                const search = cell.search(cursor, body, "force");
                let found: ReturnType<typeof search.step> | undefined;
                while (true) {
                  if (spent >= indexWorkPerCandidate * budget) {
                    fallback = true;
                    break;
                  }
                  if (yieldIfNeeded()) await pause();
                  spent++;
                  const step = search.step();
                  if (step.done) {
                    found = step;
                    break;
                  }
                }
                if (!fallback && !found?.found) break;
                if (!fallback) {
                  key = found!.found!.key;
                  other = found!.found!.body as Body;
                  cursor = key + 1;
                } else {
                  key = cursor;
                  other = cell.items[cursor++] as Body;
                  if (yieldIfNeeded()) await pause();
                }
              } else {
                key = cursor;
                other = cell.items[cursor++] as Body;
                if (yieldIfNeeded()) await pause();
              }
              if (body.pinned && other.pinned) continue;
              const dx = body.x + body.width / 2 - (other.x + other.width / 2),
                dy = body.y + body.height / 2 - (other.y + other.height / 2);
              const overlapX =
                  (body.width + other.width) / 2 + gap - Math.abs(dx),
                overlapY =
                  (body.height + other.height) / 2 + gap - Math.abs(dy);
              if (overlapX <= 0 || overlapY <= 0) continue;
              const axis = overlapX <= overlapY ? "x" : "y",
                delta = axis === "x" ? dx : dy,
                amount =
                  (axis === "x" ? overlapX : overlapY) *
                  (body.pinned || other.pinned ? 1 : 0.5),
                signed = (delta < 0 ? -1 : 1) * amount;
              if (!body.pinned) body[axis] += signed;
              if (!other.pinned) other[axis] -= signed;
              check(body);
              check(other);
              if (!other.pinned && !fallback) {
                const cost = cell.update(key);
                spent += cost;
                let waits = countWork(cost);
                while (waits--) await pause();
                if (spent >= indexWorkPerCandidate * budget) fallback = true;
              }
            }
          }
        const key = `${cx},${cy}`;
        let cell = cells.get(key);
        if (!cell) {
          cell = makeAdaptiveIndex(gap);
          cells.set(key, cell);
        }
        if (fallback) cell.items.push(body);
        else {
          let waits = countWork(cell.add(body));
          while (waits--) await pause();
        }
      }
      for (const body of siblings) {
        if (yieldIfNeeded()) await pause();
        clampBody(body);
      }
    };
    const placeSiblings = async (siblings: Body[]) => {
      let size = Math.max(1, gap);
      for (const body of siblings) {
        if (yieldIfNeeded()) await pause();
        size = Math.max(size, body.width + gap, body.height + gap);
      }
      const cells = new Map<string, ReturnType<typeof makeAdaptiveIndex>>(),
        placed: Body[] = [];
      let fallback = false;
      for (const body of [
        ...siblings.filter((item) => item.pinned),
        ...siblings.filter((item) => !item.pinned),
      ]) {
        if (yieldIfNeeded()) await pause();
        clampBody(body);
        if (!body.pinned && body.extent) await placeConstrained(body, placed);
        if (!body.pinned && !body.extent)
          while (true) {
            const cx = Math.floor(body.x / size),
              cy = Math.floor(body.y / size);
            let next = body.x;
            if (!Number.isSafeInteger(cx) || !Number.isSafeInteger(cy))
              throw new RangeError("Force layout cell coordinate overflow.");
            let budget = 0,
              spent = 0;
            if (!fallback)
              for (let ox = -1; ox <= 1; ox++)
                for (let oy = -1; oy <= 1; oy++)
                  budget +=
                    cells.get(`${cx + ox},${cy + oy}`)?.items.length ?? 0;
            for (let ox = -1; ox <= 1; ox++)
              for (let oy = -1; oy <= 1; oy++) {
                const cell = cells.get(`${cx + ox},${cy + oy}`);
                if (!cell) continue;
                let cursor = 0;
                while (cursor < cell.items.length) {
                  let other: Body;
                  if (!fallback) {
                    const search = cell.search(cursor, body, "place");
                    let found: ReturnType<typeof search.step> | undefined;
                    while (true) {
                      if (spent >= indexWorkPerCandidate * budget) {
                        fallback = true;
                        break;
                      }
                      if (yieldIfNeeded()) await pause();
                      spent++;
                      const step = search.step();
                      if (step.done) {
                        found = step;
                        break;
                      }
                    }
                    if (!fallback && !found?.found) break;
                    if (!fallback) {
                      other = found!.found!.body as Body;
                      cursor = found!.found!.key + 1;
                    } else {
                      other = cell.items[cursor++] as Body;
                      if (yieldIfNeeded()) await pause();
                    }
                  } else {
                    other = cell.items[cursor++] as Body;
                    if (yieldIfNeeded()) await pause();
                  }
                  if (
                    body.x < other.x + other.width + gap &&
                    body.x + body.width + gap > other.x &&
                    body.y < other.y + other.height + gap &&
                    body.y + body.height + gap > other.y
                  )
                    next = Math.max(next, other.x + other.width + gap);
                }
              }
            if (next === body.x) break;
            body.x = next;
            check(body);
          }
        const cx = Math.floor(body.x / size),
          cy = Math.floor(body.y / size),
          key = `${cx},${cy}`;
        let cell = cells.get(key);
        if (!cell) {
          cell = makeAdaptiveIndex(gap);
          cells.set(key, cell);
        }
        if (fallback) cell.items.push(body);
        else {
          let waits = countWork(cell.add(body));
          while (waits--) await pause();
        }
        placed.push(body);
      }
    };
    for (let iteration = 0; iteration < iterations; iteration++) {
      aborted();
      for (const { source, target } of links) {
        if (yieldIfNeeded()) await pause();
        const dx = target.x + target.width / 2 - (source.x + source.width / 2);
        const dy =
          target.y + target.height / 2 - (source.y + source.height / 2);
        if (!Number.isFinite(dx) || !Number.isFinite(dy))
          throw new RangeError("Force layout distance overflow.");
        const distance = Math.hypot(dx, dy);
        const preferred =
          (Math.max(source.width, target.width, source.height, target.height) +
            gap) *
          2;
        if (!Number.isFinite(distance) || !Number.isFinite(preferred))
          throw new RangeError("Force layout distance overflow.");
        if (distance > preferred && distance > 0) {
          const step = Math.min((distance - preferred) * 0.015, 20);
          const sx = (dx / distance) * step;
          const sy = (dy / distance) * step;
          if (!source.pinned) {
            source.x += sx;
            source.y += sy;
          }
          if (!target.pinned) {
            target.x -= sx;
            target.y -= sy;
          }
        }
      }
      for (const siblings of groups.values()) await resolveCollisions(siblings);
      for (const body of bodies.values()) {
        if (yieldIfNeeded()) await pause();
        clampBody(body);
      }
      // Yield to the host so aborts and graph revisions can be observed.
      if (iteration % 8 === 7) {
        await new Promise<void>((resolve) => setTimeout(resolve, 0));
        aborted();
      }
    }
    // Expand frames bottom-up, so an expanded nested group fits its own parent.
    const children = new Map<string, Body[]>();
    for (const body of bodies.values()) {
      if (yieldIfNeeded()) await pause();
      if (body.parentId) {
        const list = children.get(body.parentId) ?? [];
        list.push(body);
        children.set(body.parentId, list);
      }
    }
    const remaining = new Map(
      [...bodies.values()].map((body) => [
        body.id,
        children.get(body.id)?.length ?? 0,
      ]),
    );
    const queue = [...bodies.values()].filter(
      (body) => remaining.get(body.id) === 0,
    );
    for (let index = 0; index < queue.length; index++) {
      if (yieldIfNeeded()) await pause();
      const child = queue[index]!;
      if (!child.parentId) continue;
      const parent = bodies.get(child.parentId)!;
      clampBody(child);
      const width = Math.max(parent.width, child.x + child.width + gap);
      const height = Math.max(parent.height, child.y + child.height + gap);
      if (!Number.isFinite(width) || !Number.isFinite(height))
        throw new RangeError("Force layout frame overflow.");
      if (parent.pinned) {
        parent.x -= (width - parent.width) * parent.originX;
        parent.y -= (height - parent.height) * parent.originY;
      }
      parent.width = width;
      parent.height = height;
      check(parent);
      const count = remaining.get(parent.id)! - 1;
      remaining.set(parent.id, count);
      if (!count) {
        // Child frames now have final sizes. Separate them again before sizing
        // their parent, then propagate the resulting bounds outward.
        const siblings = children.get(parent.id)!;
        aborted();
        await placeSiblings(siblings);
        for (const sibling of siblings) {
          if (yieldIfNeeded()) await pause();
          const nextWidth = Math.max(
            parent.width,
            sibling.x + sibling.width + gap,
          );
          const nextHeight = Math.max(
            parent.height,
            sibling.y + sibling.height + gap,
          );
          if (!Number.isFinite(nextWidth) || !Number.isFinite(nextHeight))
            throw new RangeError("Force layout frame overflow.");
          if (parent.pinned) {
            parent.x -= (nextWidth - parent.width) * parent.originX;
            parent.y -= (nextHeight - parent.height) * parent.originY;
          }
          parent.width = nextWidth;
          parent.height = nextHeight;
        }
        check(parent);
        queue.push(parent);
      }
    }
    const roots = groups.get(undefined) ?? [];
    aborted();
    await placeSiblings(roots);
    if (options.onDiagnostic) {
      // Report one pair: diagnostics are advisory and never gate a layout.
      let overlap: [string, string] | undefined;
      for (const siblings of groups.values()) {
        if (overlap) break;
        let size = Math.max(gap, 1);
        for (const body of siblings) {
          if (yieldIfNeeded()) await pause();
          size = Math.max(size, body.width, body.height);
        }
        const cells = new Map<string, Body[]>();
        for (const body of siblings) {
          if (yieldIfNeeded()) await pause();
          const cx = Math.floor(body.x / size);
          const cy = Math.floor(body.y / size);
          for (let ox = -1; ox <= 1 && !overlap; ox++)
            for (let oy = -1; oy <= 1 && !overlap; oy++)
              for (const other of cells.get(`${cx + ox},${cy + oy}`) ?? []) {
                if (yieldIfNeeded()) await pause();
                if (
                  body.x < other.x + other.width &&
                  body.x + body.width > other.x &&
                  body.y < other.y + other.height &&
                  body.y + body.height > other.y
                ) {
                  overlap = [other.id, body.id];
                  break;
                }
              }
          if (overlap) break;
          const key = `${cx},${cy}`;
          const cell = cells.get(key) ?? [];
          cell.push(body);
          cells.set(key, cell);
        }
      }
      if (overlap)
        try {
          options.onDiagnostic({ type: "overlap", nodeIds: overlap });
        } catch (error) {
          console.error("Force layout diagnostic callback failed.", error);
        }
    }
    const result = [];
    for (const node of input.nodes) {
      if (yieldIfNeeded()) await pause();
      if (!visible.has(node.id)) continue;
      const body = bodies.get(node.id)!;
      const position = body.pinned
        ? { ...node.position }
        : {
            x: body.x + body.originX * body.width,
            y: body.y + body.originY * body.height,
          };
      if (!Number.isFinite(position.x) || !Number.isFinite(position.y))
        throw new RangeError("Force layout position overflow.");
      const original = originalSizes.get(node.id)!;
      result.push({
        id: node.id,
        position,
        ...(body.width !== original.width ? { width: body.width } : {}),
        ...(body.height !== original.height ? { height: body.height } : {}),
      });
    }
    aborted();
    return result;
  };
}
