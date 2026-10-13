import { describe, expect, test } from 'vitest';
import * as playground from '../index.js';

type Row = Readonly<Record<string, unknown>>;
type BundleKind = 'profile-only' | 'samples-only' | 'complete';
type MemberSection = 'profile' | 'sample';

type SampleValue = Readonly<{
  id: string;
  workflow: Row;
  design: Row;
}>;

type ActiveBundleState = Readonly<{
  profile: Row;
  samples: readonly SampleValue[];
}>;

type LogicalBundleMember = Readonly<{
  path: string;
  section: MemberSection;
  value: unknown;
}>;

type LogicalBundleEnvelope = Readonly<{
  schemaVersion: number;
  kind: BundleKind;
  members: readonly LogicalBundleMember[];
}>;

type BundleCodec = Readonly<{
  encode: (bundle: LogicalBundleEnvelope) => Uint8Array;
  decode: (source: Uint8Array) => unknown;
}>;

type BundleMemberPreview = Readonly<{
  path: string;
  section: MemberSection;
}>;

type SecretFinding = Readonly<{
  id: string;
  code: 'DESIGNER_BUNDLE_LIKELY_SECRET';
  memberPath: string;
  valuePath: readonly (string | number)[];
  reason: 'sensitive-name' | 'credential-shaped-value';
  redactedValue: '[REDACTED]';
  safeMessage: string;
}>;

type ExchangeDiagnostic = Readonly<{
  schemaVersion: number;
  id: string;
  code: string;
  severity: 'warning' | 'error';
  phase: 'compatibility';
  sourcePath: readonly string[];
  safeMessage: string;
  safeDetails: Row;
}>;

type ExportPreview = Readonly<{
  kind: BundleKind;
  contentDigest: string;
  members: readonly BundleMemberPreview[];
  findings: readonly SecretFinding[];
}>;

type ExportAcknowledgement = Readonly<{
  acknowledged: true;
}>;

type BundleArtifact = Readonly<{
  kind: BundleKind;
  bytes: Uint8Array;
  members: readonly BundleMemberPreview[];
}>;

type ExportResult =
  | Readonly<{ ok: true; artifact: BundleArtifact; diagnostics: readonly ExchangeDiagnostic[] }>
  | Readonly<{ ok: false; diagnostics: readonly ExchangeDiagnostic[] }>;

type MigrationPreview = Readonly<{
  memberPath: string;
  sourceVersion: number;
  targetVersion: number;
}>;

type ImportInspection = Readonly<{
  bundleVersion: number | null;
  targetBundleVersion: 1;
  kind: BundleKind | null;
  files: readonly BundleMemberPreview[];
  migrations: readonly MigrationPreview[];
}>;

type ImportSections = Readonly<{
  profile: Row | null;
  samples: readonly SampleValue[] | null;
}>;

type ImportPreview = Readonly<{
  kind: BundleKind;
  sections: ImportSections;
  inspection: ImportInspection;
  diagnostics: readonly ExchangeDiagnostic[];
}>;

type ImportResult =
  | Readonly<{
      ok: true;
      preview: ImportPreview;
      inspection: ImportInspection;
      diagnostics: readonly ExchangeDiagnostic[];
    }>
  | Readonly<{
      ok: false;
      inspection: ImportInspection;
      diagnostics: readonly ExchangeDiagnostic[];
    }>;

type ActivationResult =
  | Readonly<{ ok: true; active: ActiveBundleState; diagnostics: readonly ExchangeDiagnostic[] }>
  | Readonly<{ ok: false; active: ActiveBundleState; diagnostics: readonly ExchangeDiagnostic[] }>;

type ProfileSampleBundleExchangeSession = Readonly<{
  getActiveState: () => ActiveBundleState;
  previewExport: (kind: BundleKind) => ExportPreview;
  acknowledgeExport: (preview: ExportPreview) => ExportAcknowledgement;
  emitExport: (input: Readonly<{
    preview: ExportPreview;
    acknowledgement?: ExportAcknowledgement;
  }>) => ExportResult;
  prepareImport: (source: Uint8Array) => ImportResult;
  activateImport: (preview: ImportPreview) => ActivationResult;
  subscribe: (listener: (active: ActiveBundleState) => void) => () => void;
}>;

type CreateProfileSampleBundleExchangeSession = (options: Readonly<{
  initialState: ActiveBundleState;
  codec: BundleCodec;
}>) => ProfileSampleBundleExchangeSession;

const api = playground as unknown as Row;
const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });

const requireCreateSession = (): CreateProfileSampleBundleExchangeSession => {
  const candidate = api.createProfileSampleBundleExchangeSession;
  expect(
    candidate,
    'Missing public Story 2.9 contract: createProfileSampleBundleExchangeSession',
  ).toBeTypeOf('function');
  return candidate as CreateProfileSampleBundleExchangeSession;
};

const canonicalCodecValue = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(canonicalCodecValue);
  if (value !== null && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return Object.fromEntries(
      Object.keys(record)
        .sort()
        .map(key => [key, canonicalCodecValue(record[key])]),
    );
  }
  return value;
};

// The codec is an injected deterministic test double. Assertions cover logical members and
// opaque emitted bytes; they deliberately make no claim about ZIP, TAR, compression, or any
// other production container encoding.
const TEST_CODEC: BundleCodec = Object.freeze({
  encode: bundle => encoder.encode(JSON.stringify(canonicalCodecValue(bundle))),
  decode: source => JSON.parse(decoder.decode(source)) as unknown,
});

const shape = (): Row => ({
  geometry: 'rectangle',
  sizing: { mode: 'fixed', width: 220, height: 80 },
});

const profileFixture = (id: string, overrides: Row = {}): Row => Object.freeze({
  schemaVersion: 1,
  metadata: Object.freeze({ id, name: `${id} profile` }),
  activeThemeId: 'light',
  themes: Object.freeze({}),
  tokens: Object.freeze({ spacing: Object.freeze({ medium: 12 }) }),
  shapes: Object.freeze({ default: shape(), unknown: shape() }),
  nodeRules: Object.freeze([]),
  connectivityRules: Object.freeze([]),
  canvas: Object.freeze({ gridSize: 16 }),
  sampleWorkflows: Object.freeze([]),
  ...overrides,
});

const sampleFixture = (id: string, label: string, extraStep: Row = {}): SampleValue => Object.freeze({
  id,
  workflow: Object.freeze({
    id,
    name: label,
    steps: Object.freeze([
      Object.freeze({
        id: 'start',
        name: `${label} start`,
        rootStep: true,
        type: 'TASK',
        next: 'done',
        ...extraStep,
      }),
      Object.freeze({ id: 'done', name: `${label} done` }),
    ]),
  }),
  design: Object.freeze({
    schemaVersion: 1,
    workflowPath: Object.freeze([id]),
    nodes: Object.freeze({}),
    edges: Object.freeze({}),
    viewport: Object.freeze({ x: 0, y: 0, width: 1_280, height: 720, scale: 1 }),
  }),
});

const activeState = (profile: Row, samples: readonly SampleValue[]): ActiveBundleState =>
  Object.freeze({ profile, samples: Object.freeze([...samples]) });

const SOURCE_STATE = activeState(
  profileFixture('portable-orders'),
  Object.freeze([
    sampleFixture('invoice-review', 'Invoice review'),
    sampleFixture('order-sync', 'Order sync'),
  ]),
);

const TARGET_STATE = activeState(
  profileFixture('retained-local'),
  Object.freeze([sampleFixture('retained-sample', 'Retained sample')]),
);

const expectedMembers = (kind: BundleKind): readonly BundleMemberPreview[] => {
  const profileMembers = Object.freeze([
    Object.freeze({ path: 'designer.yaml', section: 'profile' as const }),
  ]);
  const sampleMembers = Object.freeze([
    Object.freeze({ path: 'samples/invoice-review.yaml', section: 'sample' as const }),
    Object.freeze({ path: 'samples/order-sync.yaml', section: 'sample' as const }),
  ]);
  if (kind === 'profile-only') return profileMembers;
  if (kind === 'samples-only') return sampleMembers;
  return Object.freeze([...profileMembers, ...sampleMembers]);
};

const requireEmission = (result: ExportResult): BundleArtifact => {
  expect(result.ok, result.ok ? undefined : JSON.stringify(result.diagnostics)).toBe(true);
  if (!result.ok) throw new Error('Expected bundle emission to succeed.');
  expect(result.diagnostics).toEqual([]);
  return result.artifact;
};

const requirePrepared = (result: ImportResult): ImportPreview => {
  expect(result.ok, result.ok ? undefined : JSON.stringify(result.diagnostics)).toBe(true);
  if (!result.ok) throw new Error('Expected bundle import preparation to succeed.');
  expect(result.preview.inspection).toBe(result.inspection);
  return result.preview;
};

const diagnosticCodes = (diagnostics: readonly ExchangeDiagnostic[]): readonly string[] =>
  diagnostics.map(diagnostic => diagnostic.code);

const envelopeBytes = (envelope: LogicalBundleEnvelope): Uint8Array =>
  TEST_CODEC.encode(envelope);

const artifactFor = (
  createSession: CreateProfileSampleBundleExchangeSession,
  source: ActiveBundleState,
  kind: BundleKind,
): BundleArtifact => {
  const session = createSession({ initialState: source, codec: TEST_CODEC });
  const preview = session.previewExport(kind);
  return requireEmission(session.emitExport({ preview }));
};

describe('Story 2.9 — exchange safe profile and sample bundles', () => {
  test('[P0] previews profile-only, samples-only, and complete bundles with deterministic members and lossless semantic re-import (2.9-API-001)', () => {
    const createSession = requireCreateSession();
    const source = createSession({ initialState: SOURCE_STATE, codec: TEST_CODEC });
    const target = createSession({ initialState: TARGET_STATE, codec: TEST_CODEC });

    for (const kind of ['profile-only', 'samples-only', 'complete'] as const) {
      const firstPreview = source.previewExport(kind);
      const secondPreview = source.previewExport(kind);

      expect(firstPreview.kind).toBe(kind);
      expect(firstPreview.members).toEqual(expectedMembers(kind));
      expect(secondPreview).toEqual(firstPreview);
      expect(firstPreview.findings).toEqual([]);

      const firstArtifact = requireEmission(source.emitExport({ preview: firstPreview }));
      const secondArtifact = requireEmission(source.emitExport({ preview: secondPreview }));

      expect(firstArtifact.kind).toBe(kind);
      expect(firstArtifact.members).toEqual(expectedMembers(kind));
      expect(Array.from(firstArtifact.bytes)).toEqual(Array.from(secondArtifact.bytes));

      const prepared = requirePrepared(target.prepareImport(firstArtifact.bytes));
      expect(prepared.kind).toBe(kind);
      expect(prepared.inspection).toMatchObject({
        bundleVersion: 1,
        targetBundleVersion: 1,
        kind,
        files: expectedMembers(kind),
        migrations: [],
      });
      expect(prepared.sections).toEqual({
        profile: kind === 'samples-only' ? null : SOURCE_STATE.profile,
        samples: kind === 'profile-only' ? null : SOURCE_STATE.samples,
      });
    }

    expect(target.getActiveState()).toEqual(TARGET_STATE);
  });

  test('[P0] redacts stable secret findings and emits a sensitive complete bundle only with a current content-bound acknowledgement (2.9-API-002)', () => {
    const createSession = requireCreateSession();
    const sensitiveNameValue = 'opaque-name-trigger-fixture-7f4b';
    const credentialShapedValue = 'Bearer sk_live_story_2_9_0123456789';
    const sensitiveState = activeState(
      profileFixture('sensitive-orders', {
        tokens: Object.freeze({ clientSecret: sensitiveNameValue }),
      }),
      Object.freeze([
        sampleFixture('order-sync', 'Order sync', { endpoint: credentialShapedValue }),
      ]),
    );
    const session = createSession({ initialState: sensitiveState, codec: TEST_CODEC });

    const firstPreview = session.previewExport('complete');
    const repeatedPreview = session.previewExport('complete');

    expect(repeatedPreview.findings).toEqual(firstPreview.findings);
    expect(firstPreview.findings).toMatchObject([
      {
        code: 'DESIGNER_BUNDLE_LIKELY_SECRET',
        memberPath: 'designer.yaml',
        valuePath: ['tokens', 'clientSecret'],
        reason: 'sensitive-name',
        redactedValue: '[REDACTED]',
      },
      {
        code: 'DESIGNER_BUNDLE_LIKELY_SECRET',
        memberPath: 'samples/order-sync.yaml',
        valuePath: ['workflow', 'steps', 0, 'endpoint'],
        reason: 'credential-shaped-value',
        redactedValue: '[REDACTED]',
      },
    ]);
    const serializedFindings = JSON.stringify(firstPreview.findings);
    expect(serializedFindings).not.toContain(sensitiveNameValue);
    expect(serializedFindings).not.toContain(credentialShapedValue);

    const missing = session.emitExport({ preview: firstPreview });
    expect(missing.ok).toBe(false);
    expect(diagnosticCodes(missing.diagnostics)).toEqual([
      'DESIGNER_BUNDLE_SECRET_ACKNOWLEDGEMENT_REQUIRED',
    ]);

    const otherState = activeState(
      profileFixture('other-sensitive', {
        tokens: Object.freeze({ clientSecret: 'other-opaque-fixture-value' }),
      }),
      Object.freeze([sampleFixture('other-sample', 'Other sample')]),
    );
    const otherSession = createSession({ initialState: otherState, codec: TEST_CODEC });
    const otherPreview = otherSession.previewExport('complete');
    const mismatched = session.emitExport({
      preview: firstPreview,
      acknowledgement: otherSession.acknowledgeExport(otherPreview),
    });
    expect(mismatched.ok).toBe(false);
    expect(diagnosticCodes(mismatched.diagnostics)).toEqual([
      'DESIGNER_BUNDLE_SECRET_ACKNOWLEDGEMENT_MISMATCH',
    ]);

    const currentAcknowledgement = session.acknowledgeExport(firstPreview);
    const updatedSamples = activeState(
      profileFixture('unused-for-samples-only'),
      Object.freeze([sampleFixture('order-sync-v2', 'Order sync v2')]),
    );
    const samplesArtifact = artifactFor(createSession, updatedSamples, 'samples-only');
    const updatePreview = requirePrepared(session.prepareImport(samplesArtifact.bytes));
    const updated = session.activateImport(updatePreview);
    expect(updated.ok).toBe(true);

    const stale = session.emitExport({
      preview: firstPreview,
      acknowledgement: currentAcknowledgement,
    });
    expect(stale.ok).toBe(false);
    expect(diagnosticCodes(stale.diagnostics)).toEqual([
      'DESIGNER_BUNDLE_SECRET_ACKNOWLEDGEMENT_STALE',
    ]);

    const currentPreview = session.previewExport('complete');
    const emitted = session.emitExport({
      preview: currentPreview,
      acknowledgement: session.acknowledgeExport(currentPreview),
    });
    expect(emitted.ok).toBe(true);

    const serializedDiagnostics = JSON.stringify([
      ...missing.diagnostics,
      ...mismatched.diagnostics,
      ...stale.diagnostics,
    ]);
    expect(serializedDiagnostics).not.toContain(sensitiveNameValue);
    expect(serializedDiagnostics).not.toContain(credentialShapedValue);
  });

  test('[P0] retains exact active state for invalid imports and atomically activates only valid issued previews by bundle kind (2.9-API-003)', () => {
    const createSession = requireCreateSession();
    const session = createSession({ initialState: TARGET_STATE, codec: TEST_CODEC });
    const retained = session.getActiveState();

    const unsafeEnvelope: LogicalBundleEnvelope = Object.freeze({
      schemaVersion: 1,
      kind: 'profile-only',
      members: Object.freeze([
        Object.freeze({
          path: '../designer.yaml',
          section: 'profile',
          value: SOURCE_STATE.profile,
        }),
      ]),
    });
    const unsupportedEnvelope: LogicalBundleEnvelope = Object.freeze({
      schemaVersion: 99,
      kind: 'complete',
      members: Object.freeze([
        Object.freeze({ path: 'designer.yaml', section: 'profile', value: SOURCE_STATE.profile }),
        Object.freeze({
          path: 'samples/order-sync.yaml',
          section: 'sample',
          value: SOURCE_STATE.samples[1],
        }),
      ]),
    });
    const invalidMembersEnvelope: LogicalBundleEnvelope = Object.freeze({
      schemaVersion: 1,
      kind: 'complete',
      members: Object.freeze([
        Object.freeze({
          path: 'samples/order-sync.yaml',
          section: 'sample',
          value: SOURCE_STATE.samples[1],
        }),
        Object.freeze({
          path: 'samples/order-sync.yaml',
          section: 'sample',
          value: SOURCE_STATE.samples[1],
        }),
      ]),
    });

    const invalidCases = Object.freeze([
      Object.freeze({
        source: encoder.encode('{not a bundle'),
        expectedCodes: Object.freeze(['DESIGNER_BUNDLE_MALFORMED']),
        expectedInspection: Object.freeze({
          bundleVersion: null,
          targetBundleVersion: 1,
          kind: null,
          files: Object.freeze([]),
          migrations: Object.freeze([]),
        }),
      }),
      Object.freeze({
        source: envelopeBytes(unsafeEnvelope),
        expectedCodes: Object.freeze(['DESIGNER_BUNDLE_MEMBER_PATH_UNSAFE']),
        expectedInspection: Object.freeze({
          bundleVersion: 1,
          targetBundleVersion: 1,
          kind: 'profile-only',
          files: Object.freeze([
            Object.freeze({ path: '../designer.yaml', section: 'profile' }),
          ]),
          migrations: Object.freeze([]),
        }),
      }),
      Object.freeze({
        source: envelopeBytes(unsupportedEnvelope),
        expectedCodes: Object.freeze(['DESIGNER_BUNDLE_VERSION_UNSUPPORTED']),
        expectedInspection: Object.freeze({
          bundleVersion: 99,
          targetBundleVersion: 1,
          kind: 'complete',
          files: Object.freeze([
            Object.freeze({ path: 'designer.yaml', section: 'profile' }),
            Object.freeze({ path: 'samples/order-sync.yaml', section: 'sample' }),
          ]),
          migrations: Object.freeze([]),
        }),
      }),
      Object.freeze({
        source: envelopeBytes(invalidMembersEnvelope),
        expectedCodes: Object.freeze([
          'DESIGNER_BUNDLE_PROFILE_MEMBER_MISSING',
          'DESIGNER_BUNDLE_MEMBER_DUPLICATE',
        ]),
        expectedInspection: Object.freeze({
          bundleVersion: 1,
          targetBundleVersion: 1,
          kind: 'complete',
          files: Object.freeze([
            Object.freeze({ path: 'samples/order-sync.yaml', section: 'sample' }),
            Object.freeze({ path: 'samples/order-sync.yaml', section: 'sample' }),
          ]),
          migrations: Object.freeze([]),
        }),
      }),
    ]);

    for (const invalid of invalidCases) {
      const first = session.prepareImport(invalid.source);
      const repeated = session.prepareImport(invalid.source);
      expect(first.ok).toBe(false);
      expect(repeated.ok).toBe(false);
      expect(first.inspection).toEqual(invalid.expectedInspection);
      expect(diagnosticCodes(first.diagnostics)).toEqual(invalid.expectedCodes);
      expect(diagnosticCodes(repeated.diagnostics)).toEqual(invalid.expectedCodes);
      expect(session.getActiveState()).toBe(retained);
    }

    const forgedPreview = Object.freeze({
      kind: 'profile-only' as const,
      sections: Object.freeze({ profile: SOURCE_STATE.profile, samples: null }),
      inspection: Object.freeze({
        bundleVersion: 1,
        targetBundleVersion: 1 as const,
        kind: 'profile-only' as const,
        files: Object.freeze([
          Object.freeze({ path: 'designer.yaml', section: 'profile' as const }),
        ]),
        migrations: Object.freeze([]),
      }),
      diagnostics: Object.freeze([]),
    });
    const forgedActivation = session.activateImport(forgedPreview);
    expect(forgedActivation.ok).toBe(false);
    expect(diagnosticCodes(forgedActivation.diagnostics)).toEqual([
      'DESIGNER_BUNDLE_IMPORT_PREVIEW_INVALID',
    ]);
    expect(forgedActivation.active).toBe(retained);
    expect(session.getActiveState()).toBe(retained);

    const legacyProfile: Row = Object.freeze({
      schemaVersion: 0,
      id: 'migrated-profile',
      name: 'Migrated profile',
      activeThemeId: 'light',
      themes: Object.freeze({}),
      tokens: Object.freeze({}),
      shapes: Object.freeze({ default: shape(), unknown: shape() }),
      nodeRules: Object.freeze([]),
      connectivityRules: Object.freeze([]),
      canvas: Object.freeze({ gridSize: 20 }),
      sampleWorkflows: Object.freeze([]),
    });
    const migratedProfile = profileFixture('migrated-profile', {
      metadata: Object.freeze({ id: 'migrated-profile', name: 'Migrated profile' }),
      tokens: Object.freeze({}),
      canvas: Object.freeze({ gridSize: 20 }),
    });
    const legacyEnvelope: LogicalBundleEnvelope = Object.freeze({
      schemaVersion: 1,
      kind: 'profile-only',
      members: Object.freeze([
        Object.freeze({ path: 'designer.yaml', section: 'profile', value: legacyProfile }),
      ]),
    });

    const observed: ActiveBundleState[] = [];
    const unsubscribe = session.subscribe(active => observed.push(active));

    const migratedPreview = requirePrepared(session.prepareImport(envelopeBytes(legacyEnvelope)));
    expect(migratedPreview.inspection).toEqual({
      bundleVersion: 1,
      targetBundleVersion: 1,
      kind: 'profile-only',
      files: [{ path: 'designer.yaml', section: 'profile' }],
      migrations: [{ memberPath: 'designer.yaml', sourceVersion: 0, targetVersion: 1 }],
    });
    expect(migratedPreview.sections).toEqual({ profile: migratedProfile, samples: null });

    const profileActivation = session.activateImport(migratedPreview);
    expect(profileActivation.ok).toBe(true);
    if (!profileActivation.ok) throw new Error('Expected issued profile preview activation.');
    expect(profileActivation.active).toEqual({
      profile: migratedProfile,
      samples: TARGET_STATE.samples,
    });
    expect(observed).toHaveLength(1);
    expect(observed[0]).toBe(profileActivation.active);

    const samplesSource = activeState(
      profileFixture('ignored-samples-profile'),
      Object.freeze([sampleFixture('replacement-sample', 'Replacement sample')]),
    );
    const samplesPreview = requirePrepared(
      session.prepareImport(artifactFor(createSession, samplesSource, 'samples-only').bytes),
    );
    const samplesActivation = session.activateImport(samplesPreview);
    expect(samplesActivation.ok).toBe(true);
    if (!samplesActivation.ok) throw new Error('Expected issued samples preview activation.');
    expect(samplesActivation.active).toEqual({
      profile: migratedProfile,
      samples: samplesSource.samples,
    });
    expect(observed).toHaveLength(2);
    expect(observed[1]).toBe(samplesActivation.active);

    const completeSource = activeState(
      profileFixture('replacement-complete'),
      Object.freeze([sampleFixture('complete-sample', 'Complete sample')]),
    );
    const completePreview = requirePrepared(
      session.prepareImport(artifactFor(createSession, completeSource, 'complete').bytes),
    );
    const completeActivation = session.activateImport(completePreview);
    expect(completeActivation.ok).toBe(true);
    if (!completeActivation.ok) throw new Error('Expected issued complete preview activation.');
    expect(completeActivation.active).toEqual(completeSource);
    expect(session.getActiveState()).toBe(completeActivation.active);
    expect(observed).toHaveLength(3);
    expect(observed[2]).toBe(completeActivation.active);

    unsubscribe();
  });

  test('gates structured sensitive values and rejects identities that could disclose credentials', () => {
    const createSession = requireCreateSession();
    const rawNestedValue = 'nested-secret-fixture-value';
    const structured = createSession({
      initialState: activeState(
        profileFixture('structured-secrets', {
          tokens: Object.freeze({
            clientSecret: Object.freeze({
              count: 7,
              primary: rawNestedValue,
            }),
          }),
        }),
        Object.freeze([sampleFixture('safe-sample', 'Safe sample')]),
      ),
      codec: TEST_CODEC,
    });

    const preview = structured.previewExport('complete');
    expect(preview.findings).toMatchObject([
      {
        memberPath: 'designer.yaml',
        valuePath: ['tokens', 'clientSecret', 'count'],
        reason: 'sensitive-name',
        redactedValue: '[REDACTED]',
      },
      {
        memberPath: 'designer.yaml',
        valuePath: ['tokens', 'clientSecret', 'primary'],
        reason: 'sensitive-name',
        redactedValue: '[REDACTED]',
      },
    ]);
    expect(JSON.stringify(preview.findings)).not.toContain(rawNestedValue);
    expect(structured.emitExport({ preview })).toMatchObject({
      ok: false,
      diagnostics: [{ code: 'DESIGNER_BUNDLE_SECRET_ACKNOWLEDGEMENT_REQUIRED' }],
    });

    const credentialId = 'sk_live_story29credential012345';
    let credentialFailure: unknown;
    try {
      createSession({
        initialState: activeState(
          profileFixture('credential-id'),
          Object.freeze([sampleFixture(credentialId, 'Credential identity')]),
        ),
        codec: TEST_CODEC,
      });
    } catch (error) {
      credentialFailure = error;
    }
    expect(credentialFailure).toBeInstanceOf(TypeError);
    expect(String(credentialFailure)).not.toContain(credentialId);

    expect(() => createSession({
      initialState: activeState(
        profileFixture('surrogate-id'),
        Object.freeze([sampleFixture('unsafe-\ud800-id', 'Surrogate identity')]),
      ),
      codec: TEST_CODEC,
    })).toThrow('Initial profile and sample bundle state is invalid.');
  });

  test('canonicalizes codec values, preserves profile numbers, and sanitizes nested admission failures', () => {
    const createSession = requireCreateSession();
    const encoded: LogicalBundleEnvelope[] = [];
    const recordingCodec: BundleCodec = Object.freeze({
      encode: bundle => {
        encoded.push(bundle);
        return Uint8Array.of(1);
      },
      decode: () => encoded.at(-1),
    });
    const numericSession = createSession({
      initialState: activeState(
        profileFixture('numeric-profile', {
          tokens: Object.freeze({
            zLast: 0.1,
            aFirst: -0,
          }),
        }),
        Object.freeze([sampleFixture('ordered-sample', 'Ordered sample')]),
      ),
      codec: recordingCodec,
    });
    const numericArtifact = requireEmission(numericSession.emitExport({
      preview: numericSession.previewExport('complete'),
    }));
    const emittedEnvelope = encoded[0]!;
    const assertCanonicalKeys = (value: unknown): void => {
      if (Array.isArray(value)) {
        value.forEach(assertCanonicalKeys);
        return;
      }
      if (value === null || typeof value !== 'object') return;
      const row = value as Row;
      const keys = Object.keys(row);
      expect(keys).toEqual([...keys].sort());
      keys.forEach(key => assertCanonicalKeys(row[key]));
    };
    assertCanonicalKeys(emittedEnvelope);
    const emittedProfile = emittedEnvelope.members[0]!.value as Row;
    const emittedTokens = emittedProfile.tokens as Row;
    expect(Object.is(emittedTokens.aFirst, -0)).toBe(true);
    expect(emittedTokens.zLast).toBe(0.1);
    const numericPrepared = requirePrepared(numericSession.prepareImport(numericArtifact.bytes));
    const preparedTokens = numericPrepared.sections.profile!.tokens as Row;
    expect(Object.is(preparedTokens.aFirst, -0)).toBe(true);
    expect(preparedTokens.zLast).toBe(0.1);

    const validationSession = createSession({ initialState: TARGET_STATE, codec: TEST_CODEC });

    const rawProfileValue = 'profile-error-secret-value';
    const invalidProfile = {
      ...profileFixture('invalid-profile'),
      hostCode: rawProfileValue,
    };
    const invalidProfileResult = validationSession.prepareImport(envelopeBytes(Object.freeze({
      schemaVersion: 1,
      kind: 'profile-only',
      members: Object.freeze([
        Object.freeze({ path: 'designer.yaml', section: 'profile', value: invalidProfile }),
      ]),
    })));
    expect(invalidProfileResult.ok).toBe(false);
    expect(invalidProfileResult.inspection).toMatchObject({
      bundleVersion: 1,
      kind: 'profile-only',
      files: [{ path: 'designer.yaml', section: 'profile' }],
    });
    expect(invalidProfileResult.diagnostics).toEqual([
      expect.objectContaining({
        code: 'DESIGNER_BUNDLE_PROFILE_INVALID',
        phase: 'compatibility',
        sourcePath: ['designer.yaml'],
        safeMessage: 'The designer.yaml profile member is invalid.',
        safeDetails: expect.objectContaining({ profileCode: expect.stringMatching(/^DESIGNER_/u) }),
      }),
    ]);
    expect(JSON.stringify(invalidProfileResult.diagnostics)).not.toContain(rawProfileValue);

    const oversizedKey = 'k'.repeat(16_385);
    const invalidKeySample = sampleFixture('invalid-key', 'Invalid key', {
      payload: Object.freeze({ [oversizedKey]: 'bounded-value' }),
    });
    const invalidKeyResult = validationSession.prepareImport(envelopeBytes(Object.freeze({
      schemaVersion: 1,
      kind: 'samples-only',
      members: Object.freeze([
        Object.freeze({
          path: 'samples/invalid-key.yaml',
          section: 'sample',
          value: invalidKeySample,
        }),
      ]),
    })));
    expect(invalidKeyResult.ok).toBe(false);
    expect(invalidKeyResult.inspection.files).toEqual([
      { path: 'samples/invalid-key.yaml', section: 'sample' },
    ]);
    expect(diagnosticCodes(invalidKeyResult.diagnostics)).toEqual([
      'DESIGNER_BUNDLE_SAMPLE_INVALID',
    ]);

    const invalidOwnershipSample: SampleValue = Object.freeze({
      id: 'nested-invalid',
      workflow: Object.freeze({
        id: 'nested-invalid',
        name: 'Nested invalid',
        steps: Object.freeze([
          Object.freeze({
            id: 'owner',
            name: 'Owner',
            subWorkflowId: 'missing-child',
          }),
        ]),
        subWorkflows: Object.freeze([]),
      }),
      design: Object.freeze({
        schemaVersion: 1,
        workflowPath: Object.freeze(['nested-invalid']),
        nodes: Object.freeze({}),
        edges: Object.freeze({}),
      }),
    });
    const ownershipResult = validationSession.prepareImport(envelopeBytes(Object.freeze({
      schemaVersion: 1,
      kind: 'samples-only',
      members: Object.freeze([
        Object.freeze({
          path: 'samples/nested-invalid.yaml',
          section: 'sample',
          value: invalidOwnershipSample,
        }),
      ]),
    })));
    expect(ownershipResult.ok).toBe(false);
    expect(ownershipResult.inspection.files).toEqual([
      { path: 'samples/nested-invalid.yaml', section: 'sample' },
    ]);
    expect(diagnosticCodes(ownershipResult.diagnostics)).toEqual([
      'DESIGNER_BUNDLE_SAMPLE_INVALID',
    ]);
  });

  test('rejects over-limit merged state and publishes reentrant activations coherently', () => {
    const createSession = requireCreateSession();
    const aggregateTarget = createSession({
      initialState: activeState(
        profileFixture('aggregate-target', {
          tokens: Object.freeze({
            values: Object.freeze(Array.from({ length: 34_000 }, () => null)),
          }),
        }),
        Object.freeze([]),
      ),
      codec: TEST_CODEC,
    });
    const aggregateSample: SampleValue = Object.freeze({
      ...sampleFixture('aggregate-sample', 'Aggregate sample'),
      design: Object.freeze({
        schemaVersion: 1,
        workflowPath: Object.freeze(['aggregate-sample']),
        nodes: Object.freeze({}),
        edges: Object.freeze({}),
        extensions: Object.freeze({
          values: Object.freeze(Array.from({ length: 18_000 }, () => null)),
        }),
      }),
    });
    const aggregateResult = aggregateTarget.prepareImport(envelopeBytes(Object.freeze({
      schemaVersion: 1,
      kind: 'samples-only',
      members: Object.freeze([
        Object.freeze({
          path: 'samples/aggregate-sample.yaml',
          section: 'sample',
          value: aggregateSample,
        }),
      ]),
    })));
    expect(aggregateResult.ok).toBe(false);
    expect(diagnosticCodes(aggregateResult.diagnostics)).toEqual([
      'DESIGNER_BUNDLE_STATE_LIMIT_EXCEEDED',
    ]);
    expect(aggregateResult.inspection.files).toEqual([
      { path: 'samples/aggregate-sample.yaml', section: 'sample' },
    ]);

    const session = createSession({ initialState: TARGET_STATE, codec: TEST_CODEC });
    const firstBytes = artifactFor(
      createSession,
      activeState(profileFixture('reentrant-first'), Object.freeze([])),
      'profile-only',
    ).bytes;
    const secondBytes = artifactFor(
      createSession,
      activeState(profileFixture('reentrant-second'), Object.freeze([])),
      'profile-only',
    ).bytes;
    const firstPreview = requirePrepared(session.prepareImport(firstBytes));
    const observed: string[] = [];
    let nestedActivation: ActivationResult | undefined;
    const profileId = (state: ActiveBundleState): string =>
      ((state.profile.metadata as Row).id as string);

    session.subscribe(published => {
      observed.push(`first:${profileId(published)}`);
      if (profileId(published) !== 'reentrant-first') return;
      const secondPreview = requirePrepared(session.prepareImport(secondBytes));
      nestedActivation = session.activateImport(secondPreview);
    });
    session.subscribe(published => {
      observed.push(`second:${profileId(published)}`);
    });

    const outerActivation = session.activateImport(firstPreview);
    expect(outerActivation.ok).toBe(true);
    if (!outerActivation.ok) throw new Error('Expected outer activation.');
    expect(profileId(outerActivation.active)).toBe('reentrant-first');
    expect(nestedActivation?.ok).toBe(true);
    if (nestedActivation?.ok) {
      expect(profileId(nestedActivation.active)).toBe('reentrant-second');
    }
    expect(profileId(session.getActiveState())).toBe('reentrant-second');
    expect(observed).toEqual([
      'first:reentrant-first',
      'second:reentrant-first',
      'first:reentrant-second',
      'second:reentrant-second',
    ]);
  });
});
