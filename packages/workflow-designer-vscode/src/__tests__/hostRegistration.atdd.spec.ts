import { afterEach, describe, expect, test, vi } from 'vitest';
import * as vscode from 'vscode';

import {
  activateWorkflowDesignerExtension,
  deactivateWorkflowDesignerExtension,
  type WorkflowDesignerExtensionApi,
} from '../activation.js';
import { EMBEDDED_WORKFLOW_DESIGNER_RELEASE_COHORT } from '../generatedReleaseCohort.js';

type Diagnostic = Readonly<{ code: string }>;
type Lease = Readonly<{
  isActive(): boolean;
  getBusinessActions(): readonly Readonly<{ id: string; invoke(context: unknown): unknown }>[];
}>;
type RegisterResult =
  | Readonly<{ ok: true; registration: Readonly<{ dispose(): void }> }>
  | Readonly<{ ok: false; diagnostic: Diagnostic }>;
type ActivationResult =
  | Readonly<{ ok: true; lease: Lease }>
  | Readonly<{ ok: false; diagnostic: Diagnostic }>;
type Registry = Readonly<{
  register(input: unknown): RegisterResult;
  activate(input: unknown): Promise<ActivationResult>;
  lookup(hostId: string, routeId: string): unknown;
}>;
type StoryApi = WorkflowDesignerExtensionApi & Readonly<{ hostRegistrations: Registry }>;
type Disposable = Readonly<{ dispose(): unknown }>;

const HOST_FACTS = Object.freeze({
  uiKind: 'desktop',
  extensionKind: 'workspace',
  hasWorkspaceFs: true,
  hasNodeRuntime: true,
  playgroundRunning: false,
});
const identity = Object.freeze({
  hostId: 'external-consumer',
  routeId: '/workflow/editor',
  adapterId: 'external-react',
  protocolVersion: 1,
});

const contextWith = (subscriptions: Disposable[] = []) => ({
  subscriptions,
  extensionUri: vscode.Uri.file('/extension'),
  extension: {
    id: 'beehexa-corp.workflow-designer-vscode',
    packageJSON: { version: EMBEDDED_WORKFLOW_DESIGNER_RELEASE_COHORT.components.extension },
  },
});

const activate = async (): Promise<StoryApi> => {
  const result = await activateWorkflowDesignerExtension(
    contextWith() as never,
    { hostFacts: HOST_FACTS as never },
  );
  const candidate = result as Partial<StoryApi>;
  expect(candidate.hostRegistrations, 'actual activate result exposes the neutral registry').toBeDefined();
  return result as StoryApi;
};

const register = (registry: Registry, handler = vi.fn()): Readonly<{ dispose(): void }> => {
  const result = registry.register({
    hostId: identity.hostId,
    routeId: identity.routeId,
    protocolVersion: 1,
    adapter: {
      id: identity.adapterId,
      protocolVersion: 1,
      capabilities: ['workflow.edit'],
      handshake: async () => identity,
    },
    businessActions: [{
      id: 'edit-workflow',
      label: 'Edit workflow',
      requiredCapability: 'workflow.edit',
      handler,
    }],
  });
  expect(result.ok).toBe(true);
  if (!result.ok) throw new Error(result.diagnostic.code);
  return result.registration;
};

const activeLease = async (registry: Registry): Promise<Lease> => {
  const result = await registry.activate(identity);
  expect(result.ok).toBe(true);
  if (!result.ok) throw new Error(result.diagnostic.code);
  return result.lease;
};

afterEach(async () => {
  await deactivateWorkflowDesignerExtension();
});

describe('Story 5.1 — actual extension activation result', () => {
  test('[P1] consumers register, activate, look up and dispose through the exported extension API', async () => {
    const api = await activate();
    const ownership = register(api.hostRegistrations);
    expect(api.hostRegistrations.lookup(identity.hostId, identity.routeId)).toMatchObject({
      hostId: identity.hostId,
      routeId: identity.routeId,
      adapter: { id: identity.adapterId, capabilities: ['workflow.edit'] },
    });
    const lease = await activeLease(api.hostRegistrations);
    expect(lease.isActive()).toBe(true);
    expect(lease.getBusinessActions().map(action => action.id)).toEqual(['edit-workflow']);
    ownership.dispose();
    expect(lease.isActive()).toBe(false);
    expect(api.hostRegistrations.lookup(identity.hostId, identity.routeId)).toBeUndefined();
  });

  test('[P1] extension deactivation revokes its registry, active lease and saved action authority', async () => {
    const api = await activate();
    const handler = vi.fn();
    register(api.hostRegistrations, handler);
    const lease = await activeLease(api.hostRegistrations);
    const staleAction = lease.getBusinessActions()[0]!;
  
    await deactivateWorkflowDesignerExtension();
  
    expect(lease.isActive()).toBe(false);
    expect(api.hostRegistrations.lookup(identity.hostId, identity.routeId)).toBeUndefined();
    expect(() => staleAction.invoke({ sourceStep: { id: 'step-a' } })).toThrowError(/inactive|disposed|revoked/i);
    expect(handler).not.toHaveBeenCalled();
  });

  test('[P1] reactivation creates fresh authority and cannot resurrect registrations from the old API', async () => {
    const first = await activate();
    register(first.hostRegistrations);
    const oldLease = await activeLease(first.hostRegistrations);
  
    const second = await activate();
  
    expect(second.hostRegistrations).not.toBe(first.hostRegistrations);
    expect(oldLease.isActive()).toBe(false);
    expect(first.hostRegistrations.lookup(identity.hostId, identity.routeId)).toBeUndefined();
    const oldActivation = await first.hostRegistrations.activate(identity);
    expect(oldActivation).toMatchObject({
      ok: false,
      diagnostic: { code: 'DESIGNER_HOST_REGISTRATION_INACTIVE' },
    });
    expect(second.hostRegistrations.lookup(identity.hostId, identity.routeId)).toBeUndefined();
  });

  test('[P0] an incompatible release cohort returns a permanently inactive registry', async () => {
    const api = await activateWorkflowDesignerExtension(
      contextWith() as never,
      {
        hostFacts: HOST_FACTS as never,
        actualCohort: {
          ...EMBEDDED_WORKFLOW_DESIGNER_RELEASE_COHORT,
          components: {
            ...EMBEDDED_WORKFLOW_DESIGNER_RELEASE_COHORT.components,
            mcp: '2608.20.18',
          },
          bomHash: 'sha256:1028f77603a5c3d2c648474698c2669460c6299e98615d86842003b4b9f9eb34',
        },
      },
    );
    expect(api.versionStatus.status).toBe('incompatible');
    expect(api.hostRegistrations.register({
      hostId: identity.hostId,
      routeId: identity.routeId,
      protocolVersion: 1,
      adapter: {
        id: identity.adapterId,
        protocolVersion: 1,
        capabilities: ['workflow.edit'],
        handshake: async () => identity,
      },
      businessActions: [],
    })).toMatchObject({
      ok: false,
      diagnostic: { code: 'DESIGNER_HOST_REGISTRATION_INACTIVE' },
    });
    expect(await api.hostRegistrations.activate(identity)).toMatchObject({
      ok: false,
      diagnostic: { code: 'DESIGNER_HOST_REGISTRATION_INACTIVE' },
    });
    expect(api.hostRegistrations.lookup(identity.hostId, identity.routeId)).toBeUndefined();
  });
});
