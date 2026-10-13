import { describe, expect, it } from 'vitest';

import {
  NodeRenderingRegistryBootstrapError,
  VisualResourceRegistryBootstrapError,
  applyPresentationEdit,
  bootstrapNodeRenderingRegistry,
  bootstrapVisualResourceRegistry,
  type WorkflowPresentationEditRequest,
} from '../index.js';

const presentation = () => ({
  nodes: [
    { workflowPath: ['root'], nodeId: 'node-a', position: { x: 1, y: 2 }, size: { width: 10, height: 20 } },
    { workflowPath: ['root'], nodeId: 'node-b', position: { x: 3, y: 4 }, size: { width: 10, height: 20 } },
  ],
  edges: [{ workflowPath: ['root'], edgeId: 'edge-a', waypoints: [] }],
  workflows: [{ workflowPath: ['root'], workflowId: 'nested', collapsed: false }],
});

const capabilities = () => ({
  moveNode: true,
  resizeNode: true,
  editWaypoints: true,
  editNodeStyle: true,
  editEdgeStyle: true,
  collapseWorkflow: true,
});

describe('presentation edit rejection keeps the caller’s diagram', () => {
  /**
   * REGRESSION — a rejected edit must hand back the presentation, not an empty one.
   *
   * `readLimit` ran before the presentation was parsed, so a malformed `options.maxOperations` threw
   * before `prior` was assigned and the catch returned `EMPTY_PRESENTATION`.
   * `WorkflowPresentationEditResult.presentation` is what the caller keeps rendering on a rejection —
   * every other rejection path returns the unchanged diagram — so one bad option blanked the canvas.
   */
  it.each([
    ['a fractional operation limit', 1.5],
    ['a negative operation limit', -1],
    ['a NaN operation limit', Number.NaN],
    ['a non-numeric operation limit', 'lots'],
  ])('returns the unchanged presentation when given %s', (_label, maxOperations) => {
    const request = {
      presentation: presentation(),
      capabilities: capabilities(),
      operation: {
        kind: 'moveNode',
        target: { workflowPath: ['root'], nodeId: 'node-a' },
        position: { x: 99, y: 99 },
      },
      options: { maxOperations },
    } as unknown as WorkflowPresentationEditRequest;

    const result = applyPresentationEdit(request);

    expect(result.status).toBe('rejected');
    expect(result.diagnostics[0]?.code).toBe('PRESENTATION_INVALID_OPERATION_LIMIT');
    expect(result.presentation).toEqual(presentation());
    expect(result.operationCount.limit).toBe(0);
  });

  it('still applies an edit within a valid budget', () => {
    const result = applyPresentationEdit({
      presentation: presentation(),
      capabilities: capabilities(),
      operation: {
        kind: 'moveNode',
        target: { workflowPath: ['root'], nodeId: 'node-a' },
        position: { x: 99, y: 99 },
      },
      options: { maxOperations: 100_000 },
    } as unknown as WorkflowPresentationEditRequest);

    expect(result.status).toBe('applied');
    expect(result.presentation.nodes[0]?.position).toEqual({ x: 99, y: 99 });
  });
});

describe('node rendering resolution survives a hostile host step', () => {
  /**
   * REGRESSION — the fallback registration exists for exactly this.
   *
   * `ownDataProperty` and the shape snapshot in `nodeRendering.ts` both guard their reflection; the hot
   * path in `resolve()` did not, so one proxy-backed step object from a host adapter threw a raw error
   * straight out of `resolve` — past the NodeRenderingRegistryBootstrapError contract — and took down the
   * whole render pass instead of rendering as `status: 'fallback'`.
   */
  it('falls back instead of throwing when reflection on the step traps', () => {
    const registry = bootstrapNodeRenderingRegistry<string>({
      discriminatorFields: ['type'],
      shapes: [],
      renderers: [{ discriminator: 'TASK', shapeId: 'task', renderer: 'task-renderer' }],
      fallback: { shapeId: 'unknown', renderer: 'fallback-renderer' },
    });

    const hostile = new Proxy({}, {
      getOwnPropertyDescriptor() {
        throw new Error('hostile host step');
      },
    });

    const resolution = registry.resolve(hostile);
    expect(resolution.status).toBe('fallback');
    expect(resolution.renderer).toBe('fallback-renderer');
    expect(resolution.shape.id).toBe('unknown');

    // A well-formed step still resolves normally.
    expect(registry.resolve({ type: 'TASK' })).toMatchObject({
      status: 'resolved',
      renderer: 'task-renderer',
    });
  });

  /**
   * REGRESSION — bootstrap's atomic-diagnostics contract covers its own input fields.
   *
   * `input.discriminatorFields`, `input.shapes` and `input.renderers` were each iterated unchecked, so an
   * absent or non-array collection escaped as a raw `TypeError` naming an internal line, instead of the
   * NodeRenderingRegistryBootstrapError carrying the full diagnostic set that this function promises.
   */
  it.each(['discriminatorFields', 'shapes', 'renderers'] as const)(
    'reports a non-array %s as a bootstrap diagnostic, not a raw TypeError',
    field => {
      const input: Record<string, unknown> = {
        discriminatorFields: ['type'],
        shapes: [],
        renderers: [{ discriminator: 'TASK', shapeId: 'task', renderer: 'task-renderer' }],
        fallback: { shapeId: 'unknown', renderer: 'fallback-renderer' },
      };
      delete input[field];

      let thrown: unknown;
      try {
        bootstrapNodeRenderingRegistry<string>(input as never);
      } catch (error) {
        thrown = error;
      }
      expect(thrown).toBeInstanceOf(NodeRenderingRegistryBootstrapError);
      expect((thrown as NodeRenderingRegistryBootstrapError).diagnostics).toContainEqual(
        expect.objectContaining({ code: 'INVALID_REGISTRY_COLLECTION', path: field }),
      );
    },
  );
});

describe('visual resource registry fails closed on a malformed allowlist', () => {
  /**
   * REGRESSION — a non-array `registrations` silently became an EMPTY allowlist with zero diagnostics,
   * so the registry bootstrapped successfully and then answered the accessible fallback for every
   * `resolve()` for the lifetime of the process, with nothing anywhere saying why the icons vanished.
   * Every other invalid input in `bootstrapVisualResourceRegistry` is reported; this one was not.
   */
  it.each([
    ['an object', { 'host.icon': true }],
    ['a string', 'host.icon'],
    ['a number', 7],
    ['null', null],
  ])('reports %s registrations as a bootstrap diagnostic', (_label, registrations) => {
    let thrown: unknown;
    try {
      bootstrapVisualResourceRegistry({
        registrations,
        fallback: {
          id: 'host.icon.fallback',
          kind: 'icon',
          accessibleLabel: 'Fallback',
          contribution: 'fallback',
        },
      } as never);
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBeInstanceOf(VisualResourceRegistryBootstrapError);
    expect((thrown as VisualResourceRegistryBootstrapError).diagnostics).toContainEqual(
      expect.objectContaining({
        code: 'INVALID_REGISTRATION_COLLECTION',
        path: 'registrations',
      }),
    );
  });

  it('still bootstraps when registrations is a real array', () => {
    const registry = bootstrapVisualResourceRegistry<string>({
      registrations: [{
        id: 'host.icon.success',
        kind: 'icon',
        accessibleLabel: 'Success',
        contribution: 'success-icon',
      }],
      fallback: {
        id: 'host.icon.fallback',
        kind: 'icon',
        accessibleLabel: 'Fallback',
        contribution: 'fallback',
      },
    } as never);
    expect(registry.resolve('host.icon.success')).toMatchObject({ status: 'resolved' });
  });
});
