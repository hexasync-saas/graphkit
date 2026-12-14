import type { WorkflowCanvasEdge, WorkflowCanvasGraph, WorkflowCanvasNode } from './canvas.js';
import { createWorkflowLayeredLayout } from './layout-layered.js';

/** A top-level edge. A site names the child of a group that the edge really starts or ends at. */
export interface WorkflowHierarchyLayoutEdge extends WorkflowCanvasEdge {
  /** A frame or member of the source group; the edge is drawn from its deepest drawn ancestor. */
  readonly sourceSite?: string;
  /** A frame or member of the target group; the edge is drawn to its deepest drawn ancestor. */
  readonly targetSite?: string;
}

/** A frame inside a group, and the member cards it holds. */
export interface WorkflowHierarchyLayoutFrame {
  readonly node: WorkflowCanvasNode;
  readonly members?: readonly WorkflowCanvasNode[];
}

/** What an expandable top-level node holds: frames first, then members that sit directly in the group. */
export interface WorkflowHierarchyLayoutGroup {
  readonly frames?: readonly WorkflowHierarchyLayoutFrame[];
  readonly members?: readonly WorkflowCanvasNode[];
  /** Edges between the group's children. One is drawn when both of its ends are drawn. */
  readonly edges?: readonly WorkflowCanvasEdge[];
}

export interface WorkflowHierarchyLayoutInput {
  /** Top-level cards in drawing order. Their width and height are kept; a missing size uses the card size. */
  readonly nodes: readonly WorkflowCanvasNode[];
  readonly edges?: readonly WorkflowHierarchyLayoutEdge[];
  /** The children of each expandable top-level node, by its ID. */
  readonly groups?: ReadonlyMap<string, WorkflowHierarchyLayoutGroup>;
  /** The open groups and frames. A closed group or frame keeps its card size and hides its children. */
  readonly expanded?: Iterable<string>;
}

export interface WorkflowHierarchyLayoutOptions {
  readonly signal?: AbortSignal;
  /** Direction of the top-level layered layout. Defaults to `right`. */
  readonly direction?: 'down' | 'right';
  /** Card width used for the frame widths. Defaults to 240. */
  readonly cardWidth?: number;
  /** Smallest card height, used for a card without a height. Defaults to 64. */
  readonly cardHeight?: number;
  /** Vertical gap between stacked members. Defaults to 16. */
  readonly gap?: number;
  /**
   * Measured lower edge of an open group's or frame's header, in its own coordinates. A header that wraps onto more
   * lines pushes the first child down instead of covering it. Missing entries keep the default start.
   */
  readonly headers?: ReadonlyMap<string, number>;
  /** Node type given to groups and frames. Defaults to the canvas group type, `wf-group`. */
  readonly groupType?: string;
}

/** Where the first child of an open group (below its header) and of an open frame starts. */
const GROUP_START = 88;
const FRAME_START = 80;
/** Clearance between a measured header and the first child. */
const HEADER_CLEARANCE = 8;
/** Smallest height of an open group or frame. */
const MIN_FRAME_HEIGHT = 96;
/** Frame inset and the space below each frame; member inset. */
const FRAME_INSET = 24;
const MEMBER_INSET = 32;
/** Extra width of a frame and of an open group over a card. */
const FRAME_EXTRA_WIDTH = 72;
const GROUP_EXTRA_WIDTH = 120;

/**
 * Lay out a two-level hierarchy: top-level cards placed by the layered layout (connected components packed as
 * clusters), groups whose frames and members are stacked inside them, and edges whose ends move to the deepest drawn
 * ancestor of their site. The layout does not change the input and is deterministic for the same input.
 *
 * Output order: the top-level nodes, then per group its frames, each followed by its members when open, then its
 * direct members. Edges: the top-level edges, then the drawn group edges in group order.
 */
export async function layoutWorkflowHierarchy(input: WorkflowHierarchyLayoutInput, options: WorkflowHierarchyLayoutOptions = {}): Promise<WorkflowCanvasGraph> {
  const expanded = new Set(input.expanded ?? []);
  const groups = input.groups ?? new Map<string, WorkflowHierarchyLayoutGroup>();
  const cardWidth = options.cardWidth ?? 240;
  const cardHeight = options.cardHeight ?? 64;
  const gap = options.gap ?? 16;
  const groupType = options.groupType ?? 'wf-group';
  const heightOf = (node: WorkflowCanvasNode) => node.height ?? cardHeight;
  /** Where the first child of an open frame goes: below its header, however many lines the header's title takes. */
  const below = (id: string, start: number) => Math.max(start, (options.headers?.get(id) ?? 0) + HEADER_CLEARANCE);
  const inner: WorkflowCanvasNode[] = [];
  const internalEdges: WorkflowCanvasEdge[] = [];
  /** Every child of each group by ID, with the frame that holds it (undefined for a frame or a direct member). */
  const sites = new Map<string, Map<string, { frame: boolean; parent?: string }>>();
  for (const [id, group] of groups) {
    const children = new Map<string, { frame: boolean; parent?: string }>();
    for (const frame of group.frames ?? []) {
      children.set(frame.node.id, { frame: true });
      for (const member of frame.members ?? []) if (!children.has(member.id)) children.set(member.id, { frame: false, parent: frame.node.id });
    }
    for (const member of group.members ?? []) if (!children.has(member.id)) children.set(member.id, { frame: false });
    sites.set(id, children);
  }
  const top = input.nodes.map(source => {
    const result: WorkflowCanvasNode = { ...source, position: { ...source.position } };
    const group = groups.get(source.id);
    if (!group) return result;
    const open = expanded.has(source.id);
    result.group = { expanded: open }; result.type = groupType;
    if (!open) return result;
    let y = below(source.id, GROUP_START);
    const start = inner.length;
    for (const { node: frame, members = [] } of group.frames ?? []) {
      const frameOpen = expanded.has(frame.id);
      const first = below(frame.id, FRAME_START);
      const height = frameOpen ? Math.max(MIN_FRAME_HEIGHT, first + HEADER_CLEARANCE + members.reduce((sum, member) => sum + heightOf(member) + gap, 0)) : heightOf(frame);
      inner.push({ ...frame, type: groupType, parentId: source.id, position: { x: FRAME_INSET, y }, width: cardWidth + FRAME_EXTRA_WIDTH, height, group: { expanded: frameOpen } });
      if (frameOpen) { let at = first; for (const member of members) { inner.push({ ...member, parentId: frame.id, position: { x: MEMBER_INSET, y: at } }); at += heightOf(member) + gap; } }
      y += height + FRAME_INSET;
    }
    // A direct member has no frame between it and its group.
    for (const member of group.members ?? []) { inner.push({ ...member, parentId: source.id, position: { x: MEMBER_INSET, y } }); y += heightOf(member) + gap; }
    result.width = cardWidth + GROUP_EXTRA_WIDTH; result.height = Math.max(MIN_FRAME_HEIGHT, y);
    const visible = new Set(inner.slice(start).map(item => item.id));
    for (const edge of group.edges ?? []) if (visible.has(edge.source) && visible.has(edge.target)) internalEdges.push({ ...edge });
    return result;
  });
  const site = (end: string, id: string | undefined): string => {
    if (!id || !expanded.has(end)) return end;
    const child = sites.get(end)?.get(id);
    if (!child) return end;
    return child.frame || child.parent === undefined || expanded.has(child.parent) ? id : child.parent;
  };
  const strip = ({ sourceSite: _source, targetSite: _target, ...edge }: WorkflowHierarchyLayoutEdge): WorkflowCanvasEdge => edge;
  const topEdges = (input.edges ?? []).map(strip);
  const adapter = createWorkflowLayeredLayout({ components: 'cluster', size: node => ({ width: node.width ?? cardWidth, height: node.height ?? cardHeight }) });
  const positions = await adapter({ nodes: top, edges: topEdges }, { direction: options.direction ?? 'right', signal: options.signal ?? new AbortController().signal });
  const byId = new Map(positions.map(position => [position.id, position.position]));
  const topNodes = top.map(node => {
    const position = byId.get(node.id); if (!position) throw new Error(`Hierarchy layout omitted node ${node.id}.`);
    return { ...node, position: { ...position } };
  });
  // A group or frame draws its own outline; a card's own style belongs to cards only.
  const flat = (node: WorkflowCanvasNode): WorkflowCanvasNode => node.type === groupType ? { ...node, style: undefined } : node;
  return {
    nodes: [...topNodes, ...inner].map(flat),
    edges: [...(input.edges ?? []).map(edge => ({ ...strip(edge), source: site(edge.source, edge.sourceSite), target: site(edge.target, edge.targetSite) })), ...internalEdges],
  };
}
