import { compile, RULE_INPUT_SNAPSHOT_EXTENSION_FIELDS } from '../../packages/workflow-designer-core/src/profileCompiler.js';
import { setQaClassificationBudgetObserver } from '../../packages/workflow-designer-core/src/qaClassificationBudgetObservation.js';
import { prepareDesignerProfileYamlImport } from '../../packages/workflow-designer-profile/src/designerProfileYaml.js';
import { DESIGNER_PROFILE_LIMITS } from '../../packages/workflow-designer-profile/src/designerProfile.js';
import { stringify } from 'yaml';
import { createPipelineFixture } from './fixtures.js';

type Kind = 'operations' | 'allocations';
interface Reservation { used: number; requested: number; maximum: number; accepted: boolean }
/** Exercises real public compilation; records actual reservations, not a copied cost formula. */
export async function collectClassificationCapacities(): Promise<Record<Kind, unknown>> {
  const fixture = createPipelineFixture('T1');
  const result = {} as Record<Kind, unknown>;
  for (const kind of ['operations', 'allocations'] as const) {
    const profileV0 = { ...fixture.profileV0, nodeRules: kind === 'operations'
      ? Array.from({ length: DESIGNER_PROFILE_LIMITS.maxNodeRules }, (_, index) => ({
        id: `no-match-${index}`, enabled: true, priority: index,
        matcher: { provider: `missing-${index}` }, result: { shapeId: 'task' },
      })) : fixture.profileV0.nodeRules };
    const prepared = prepareDesignerProfileYamlImport(new TextEncoder().encode(stringify(profileV0, { aliasDuplicateObjects: false })));
    if (!prepared.ok) throw new Error(`Capacity profile admission failed: ${JSON.stringify(prepared.diagnostics)}`);
    let exact: Reservation | undefined;
    let refused: Reservation | undefined;
    let lastAccepted: Reservation | undefined;
    setQaClassificationBudgetObserver((observed, used, requested, maximum, accepted) => {
      if (observed !== kind) return;
      const reservation = { used, requested, maximum, accepted };
      if (accepted) {
        lastAccepted = reservation;
        if (used + requested === maximum) exact = reservation;
      } else refused = reservation;
    });
    try {
      const steps = Array.from({ length: kind === 'operations' ? 40 : 2_000 }, (_, index) => ({
        id: `step-${index}`, type: 'task', ...(index === 0 ? { rootStep: true } : {}),
        ...(kind === 'allocations' ? Object.fromEntries(RULE_INPUT_SNAPSHOT_EXTENSION_FIELDS.map(field => [field, {}])) : {}),
      }));
      const compiled = await compile({ profile: prepared.preview.profile,
        workflow: { id: 'classification-capacity', name: 'Actual classification capacity', routingFamily: 'hexasync-workflows', steps },
        design: { schemaVersion: 1, workflowPath: ['classification-capacity'], nodes: {}, edges: {} }, registrations: [],
      });
      if (compiled.ok || !compiled.diagnostics.some(diagnostic => diagnostic.code === 'DESIGNER_NODE_CLASSIFICATION_LIMIT_EXCEEDED'
        && diagnostic.safeDetails.limit === kind)) throw new Error(`Missing atomic ${kind} capacity refusal`);
      if (Object.hasOwn(compiled, 'scene')) throw new Error(`${kind} capacity refusal published a partial scene`);
      if (!refused || refused.requested <= refused.maximum - refused.used || !lastAccepted) throw new Error(`Missing actual ${kind} reservation boundary`);
      result[kind] = { status: exact ? 'exact-and-next' : 'next-reservation-crosses-boundary', exact: exact ?? null,
        lastAccepted, refused, maximum: DESIGNER_PROFILE_LIMITS[kind === 'operations' ? 'maxClassificationOperations' : 'maxClassificationAllocations'],
        atomic: true, diagnostics: compiled.diagnostics };
    } finally { setQaClassificationBudgetObserver(undefined); }
  }
  return result;
}
