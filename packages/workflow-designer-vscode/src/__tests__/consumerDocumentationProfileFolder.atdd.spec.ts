import {
  createProfileSampleBundleExchangeSession,
  type ProfileSampleBundleCodec,
  type ProfileSampleBundleSample,
} from '@beehexa/workflow-designer-playground/profileFolderSession';
import { canonicalProfileExamples } from '@beehexa/workflow-designer-docs';
import { describe, expect, test } from 'vitest';
import { createWorkflowDesignerBundleCodec } from '@beehexa/workflow-designer-playground/profileFolderSession';

const profile = canonicalProfileExamples[0]!.source;
const sample = (id: string): ProfileSampleBundleSample => ({
  id,
  workflow: {
    id,
    name: `${id} workflow`,
    steps: [
      { id: 'start', name: 'Start', rootStep: true, type: 'TASK', next: 'done' },
      { id: 'done', name: 'Done' },
    ],
  },
  design: {
    schemaVersion: 1,
    workflowPath: [id],
    nodes: {},
    edges: {},
    viewport: { x: 0, y: 0, width: 1280, height: 720, scale: 1 },
  },
});
const profileMember = Object.freeze({ path: 'designer.yaml', section: 'profile', value: profile });
const envelope = (
  kind: 'profile-only' | 'samples-only' | 'complete',
  members: readonly Readonly<{ path: string; section: 'profile' | 'sample'; value: unknown }>[],
): Parameters<ProfileSampleBundleCodec['encode']>[0] => ({ schemaVersion: 1, kind, members });
const prepare = (input: Parameters<ProfileSampleBundleCodec['encode']>[0]) => {
  const codec = createWorkflowDesignerBundleCodec();
  const session = createProfileSampleBundleExchangeSession({
    initialState: { profile, samples: [] },
    codec,
  });
  return { codec, session, bytes: codec.encode(input) };
};

describe('Story 6.20 production profile bundle member policy (ATDD)', () => {
  test.each([
    ['root profile', envelope('profile-only', [profileMember])],
    ['direct sample with an internal dot', envelope('complete', [
      profileMember,
      { path: 'samples/order.sync.yaml', section: 'sample', value: sample('order.sync') },
    ])],
  ])('accepts the canonical control: %s', (_label, input) => {
    const { session, bytes } = prepare(input);
    expect(session.prepareImport(bytes).ok).toBe(true);
  });

  test.each([
    ['rule member', envelope('complete', [profileMember, { path: 'rules/custom.yaml', section: 'sample', value: sample('custom') }])],
    ['theme member', envelope('complete', [profileMember, { path: 'themes/custom.yaml', section: 'sample', value: sample('custom') }])],
    ['nested sample', envelope('complete', [profileMember, { path: 'samples/nested/order.yaml', section: 'sample', value: sample('order') }])],
    ['sample .yml', envelope('complete', [profileMember, { path: 'samples/order.yml', section: 'sample', value: sample('order') }])],
    ['empty sample id', envelope('complete', [profileMember, { path: 'samples/.yaml', section: 'sample', value: sample('order') }])],
    ['exact dot sample id', envelope('complete', [profileMember, { path: 'samples/..yaml', section: 'sample', value: sample('.') }])],
    ['exact dot-dot sample id', envelope('complete', [profileMember, { path: 'samples/...yaml', section: 'sample', value: sample('..') }])],
    ['credential-shaped sample id', envelope('complete', [profileMember, { path: 'samples/sk_live_abcdefghijkl.yaml', section: 'sample', value: sample('sk_live_abcdefghijkl') }])],
    ['private staging member', envelope('complete', [profileMember, { path: '.hexasync-profile-workspace/manifest.json', section: 'sample', value: {} }])],
    ['arbitrary root', envelope('complete', [profileMember, { path: 'other/member.yaml', section: 'sample', value: sample('member') }])],
    ['profile in the wrong section', envelope('complete', [{ path: 'designer.yaml', section: 'sample', value: profile }])],
    ['sample in the wrong section', envelope('complete', [profileMember, { path: 'samples/order.yaml', section: 'profile', value: sample('order') }])],
    ['filename and embedded id mismatch', envelope('complete', [profileMember, { path: 'samples/order.yaml', section: 'sample', value: sample('other') }])],
  ])('rejects every noncanonical parsed member instead of hiding it: %s', (_label, input) => {
    const { session, bytes } = prepare(input);
    const result = session.prepareImport(bytes);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.diagnostics.length).toBeGreaterThan(0);
  });

  test('the production raw codec decodes a foreign envelope but the exchange session rejects its policy', () => {
    const foreign = envelope('complete', [
      profileMember,
      { path: 'themes/foreign.yaml', section: 'sample', value: sample('foreign') },
    ]);
    const { codec, session, bytes } = prepare(foreign);
    expect(codec.decode(bytes)).toEqual(foreign);
    const result = session.prepareImport(bytes);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.diagnostics.map(diagnostic => diagnostic.code))
      .toContain('DESIGNER_BUNDLE_MEMBER_PATH_UNSAFE');
  });
});
