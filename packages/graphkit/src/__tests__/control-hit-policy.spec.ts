import { expect, it } from 'vitest';
import { createWorkflowControlHitPolicy } from '../control-hit-policy.js';
import { resolveWorkflowStacking } from '../stacking.js';

it('keeps a group toggle above descendant controls but yields to a higher unrelated node', () => {
  const nodes = [{ id: 'group', zIndex: 0 }, { id: 'child', parentId: 'group' }, { id: 'grandchild', parentId: 'child' }, { id: 'other', zIndex: 20 }];
  const z = resolveWorkflowStacking(nodes, [], { mode: 'manual' }).nodes;
  const policy = createWorkflowControlHitPolicy(nodes.map(node => ({ ...node, zIndex: z.get(node.id)! })));
  expect(policy.decide('group', 'group-toggle', ['grandchild', 'child', 'group'])).toEqual({ kind: 'control' });
  expect(policy.decide('group', 'group-toggle', ['other', 'grandchild', 'child'])).toEqual({ kind: 'node', id: 'other' });
  expect(policy.decide('group', 'resize', ['grandchild', 'child'])).toEqual({ kind: 'node', id: 'grandchild' });
});

it('uses selected elevation and keeps controls usable at equal resolved levels', () => {
  const nodes = [{ id: 'a', selected: true }, { id: 'b', zIndex: 500 }, { id: 'c', zIndex: 1000 }];
  const z = resolveWorkflowStacking(nodes, []).nodes;
  const policy = createWorkflowControlHitPolicy(nodes.map(node => ({ ...node, zIndex: z.get(node.id)! })));
  expect(policy.decide('a', 'resize', ['b'])).toEqual({ kind: 'control' });
  expect(policy.decide('a', 'resize', ['c', 'b'])).toEqual({ kind: 'control' });
  expect(policy.decide('c', 'resize', ['a'])).toEqual({ kind: 'control' });
});

it('rejects cycles and remains safe for deep ancestry without recursion', () => {
  expect(() => createWorkflowControlHitPolicy([{ id: 'a', parentId: 'b', zIndex: 0 }, { id: 'b', parentId: 'a', zIndex: 1 }])).toThrow(/hierarchy/);
  const nodes = Array.from({ length: 10000 }, (_, i) => ({ id: String(i), ...(i ? { parentId: String(i - 1) } : {}), zIndex: i }));
  const policy = createWorkflowControlHitPolicy(nodes);
  expect(policy.decide('0', 'group-toggle', ['9999'])).toEqual({ kind: 'control' });
});
