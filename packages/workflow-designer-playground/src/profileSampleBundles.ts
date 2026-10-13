import {
  DESIGNER_DIAGNOSTIC_SCHEMA_VERSION,
  DESIGNER_PROFILE_LIMITS,
  DESIGNER_PROFILE_SCHEMA_VERSION,
  activateDesignerProfileImport,
  defineWorkflowDesign,
  exportDesignerProfileYaml,
  prepareDesignerProfileYamlImport,
  resolveWorkflowIdentities,
  type DesignerDiagnostic,
  type DesignerProfile,
  type DesignerProfileImportPreview,
  type DesignerProfileJsonValue,
  type WorkflowDefinition,
  type WorkflowStep,
} from '@beehexa/workflow-designer-core';
import { cloneOwned, defineOwnedData, isObject, MAX_OWNED_VALUE_COUNT } from './ownedData.js';
import { compareProfileFolderPaths } from './profileFolderWorkspace.js';
import {
  validatePlaygroundSampleWorkflowOwnership,
  type PlaygroundSampleStep,
} from './sampleWorkflowComposition.js';

const BUNDLE_SCHEMA_VERSION = 1 as const;
const MAX_BUNDLE_DEPTH = DESIGNER_PROFILE_LIMITS.maxDepth;
const MAX_BUNDLE_STRING_LENGTH = DESIGNER_PROFILE_LIMITS.maxStringLength;
const EMPTY_DIAGNOSTICS: readonly DesignerDiagnostic[] = Object.freeze([]);
const textEncoder = new TextEncoder();
const FORBIDDEN_SAMPLE_FIELDS: Readonly<Record<string, true>> = Object.freeze({
  callback: true,
  callbacks: true,
  component: true,
  components: true,
  css: true,
  function: true,
  functions: true,
  hostclass: true,
  hostclasses: true,
  hostcode: true,
  hostcodes: true,
  html: true,
  markup: true,
  module: true,
  modules: true,
  rawcss: true,
  rawhtml: true,
  rawmarkup: true,
  script: true,
  scripts: true,
  stylesheet: true,
  stylesheets: true,
});

export type ProfileSampleBundleKind = 'profile-only' | 'samples-only' | 'complete';

export interface ProfileSampleBundleSample {
  readonly id: string;
  readonly workflow: Readonly<Record<string, unknown>>;
  readonly design: Readonly<Record<string, unknown>>;
}

export interface ProfileSampleBundleState {
  readonly profile: Readonly<Record<string, unknown>>;
  readonly samples: readonly ProfileSampleBundleSample[];
}

export interface ProfileSampleBundleMemberPreview {
  readonly path: string;
  readonly section: 'profile' | 'sample';
}

export interface ProfileSampleBundleSecretFinding {
  readonly id: string;
  readonly code: 'DESIGNER_BUNDLE_LIKELY_SECRET';
  readonly memberPath: string;
  readonly valuePath: readonly (string | number)[];
  readonly reason: 'sensitive-name' | 'credential-shaped-value';
  readonly redactedValue: '[REDACTED]';
  readonly safeMessage: string;
}

export interface ProfileSampleBundleExportPreview {
  readonly kind: ProfileSampleBundleKind;
  readonly contentDigest: string;
  readonly members: readonly ProfileSampleBundleMemberPreview[];
  readonly findings: readonly ProfileSampleBundleSecretFinding[];
}

export interface ProfileSampleBundleArtifact {
  readonly kind: ProfileSampleBundleKind;
  readonly bytes: Uint8Array;
  readonly members: readonly ProfileSampleBundleMemberPreview[];
}

export interface ProfileSampleBundleMigrationPreview {
  readonly memberPath: string;
  readonly sourceVersion: number;
  readonly targetVersion: number;
}

export interface ProfileSampleBundleImportInspection {
  readonly bundleVersion: number | null;
  readonly targetBundleVersion: 1;
  readonly kind: ProfileSampleBundleKind | null;
  readonly files: readonly ProfileSampleBundleMemberPreview[];
  readonly migrations: readonly ProfileSampleBundleMigrationPreview[];
}

export interface ProfileSampleBundleImportPreview {
  readonly kind: ProfileSampleBundleKind;
  readonly sections: Readonly<{
    readonly profile: Readonly<Record<string, unknown>> | null;
    readonly samples: readonly ProfileSampleBundleSample[] | null;
  }>;
  readonly inspection: ProfileSampleBundleImportInspection;
  readonly diagnostics: readonly DesignerDiagnostic[];
}

export interface ProfileSampleBundleCodec {
  readonly encode: (bundle: Readonly<{
    readonly schemaVersion: number;
    readonly kind: ProfileSampleBundleKind;
    readonly members: readonly Readonly<{
      readonly path: string;
      readonly section: 'profile' | 'sample';
      readonly value: unknown;
    }>[];
  }>) => Uint8Array;
  readonly decode: (source: Uint8Array) => unknown;
}

export interface ProfileSampleBundleExchangeSession {
  readonly getActiveState: () => ProfileSampleBundleState;
  readonly previewExport: (kind: ProfileSampleBundleKind) => ProfileSampleBundleExportPreview;
  readonly acknowledgeExport: (
    preview: ProfileSampleBundleExportPreview,
  ) => Readonly<{ readonly acknowledged: true }>;
  readonly emitExport: (input: Readonly<{
    readonly preview: ProfileSampleBundleExportPreview;
    readonly acknowledgement?: Readonly<{ readonly acknowledged: true }>;
  }>) =>
    | Readonly<{
        readonly ok: true;
        readonly artifact: ProfileSampleBundleArtifact;
        readonly diagnostics: readonly DesignerDiagnostic[];
      }>
    | Readonly<{
        readonly ok: false;
        readonly diagnostics: readonly DesignerDiagnostic[];
      }>;
  readonly prepareImport: (source: Uint8Array) =>
    | Readonly<{
        readonly ok: true;
        readonly preview: ProfileSampleBundleImportPreview;
        readonly inspection: ProfileSampleBundleImportInspection;
        readonly diagnostics: readonly DesignerDiagnostic[];
      }>
    | Readonly<{
        readonly ok: false;
        readonly inspection: ProfileSampleBundleImportInspection;
        readonly diagnostics: readonly DesignerDiagnostic[];
      }>;
  readonly activateImport: (preview: ProfileSampleBundleImportPreview) =>
    | Readonly<{
        readonly ok: true;
        readonly active: ProfileSampleBundleState;
        readonly diagnostics: readonly DesignerDiagnostic[];
      }>
    | Readonly<{
        readonly ok: false;
        readonly active: ProfileSampleBundleState;
        readonly diagnostics: readonly DesignerDiagnostic[];
      }>;
  readonly subscribe: (
    listener: (active: ProfileSampleBundleState) => void,
  ) => () => void;
}

type BundleMember = Readonly<{
  readonly path: string;
  readonly section: 'profile' | 'sample';
  readonly value: unknown;
}>;

type BundleEnvelope = Readonly<{
  readonly schemaVersion: 1;
  readonly kind: ProfileSampleBundleKind;
  readonly members: readonly BundleMember[];
}>;

type ExportPreviewRecord = Readonly<{
  readonly version: number;
  readonly digest: string;
  readonly envelope: BundleEnvelope;
}>;

type ImportPreviewRecord = Readonly<{
  readonly version: number;
  readonly profilePreview?: DesignerProfileImportPreview;
}>;

type AcknowledgementRecord = Readonly<{
  readonly version: number;
  readonly preview: ProfileSampleBundleExportPreview;
  readonly digest: string;
}>;

const recordValue = (value: unknown, label: string): Readonly<Record<string, unknown>> => {
  if (!isObject(value) || Array.isArray(value)) throw new TypeError(`${label} must be a record.`);
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) {
    throw new TypeError(`${label} must be a plain data record.`);
  }
  return value as Readonly<Record<string, unknown>>;
};

const dataProperty = (
  owner: Readonly<Record<string, unknown>>,
  key: string,
  label: string,
): unknown => {
  const descriptor = Object.getOwnPropertyDescriptor(owner, key);
  if (descriptor === undefined || !descriptor.enumerable || !('value' in descriptor)) {
    throw new TypeError(`${label}.${key} must be an enumerable data property.`);
  }
  return descriptor.value;
};

const optionalDataProperty = (
  owner: Readonly<Record<string, unknown>>,
  key: string,
): unknown => {
  const descriptor = Object.getOwnPropertyDescriptor(owner, key);
  if (descriptor === undefined) return undefined;
  if (!descriptor.enumerable || !('value' in descriptor)) {
    throw new TypeError(`${key} must be an enumerable data property.`);
  }
  return descriptor.value;
};

const arrayValue = (value: unknown, label: string): readonly unknown[] => {
  if (!Array.isArray(value)) throw new TypeError(`${label} must be an array.`);
  return value;
};

const hasLoneSurrogate = (value: string): boolean => {
  for (let index = 0; index < value.length; index += 1) {
    const unit = value.charCodeAt(index);
    if (unit >= 0xd800 && unit <= 0xdbff) {
      const next = value.charCodeAt(index + 1);
      if (!(next >= 0xdc00 && next <= 0xdfff)) return true;
      index += 1;
    } else if (unit >= 0xdc00 && unit <= 0xdfff) {
      return true;
    }
  }
  return false;
};

const assertInertJson = (root: unknown, maximumDepth: number = MAX_BUNDLE_DEPTH): void => {
  let count = 0;
  const pending: Array<Readonly<{ value: unknown; depth: number }>> = [{ value: root, depth: 0 }];
  while (pending.length > 0) {
    const current = pending.pop()!;
    count += 1;
    if (count > MAX_OWNED_VALUE_COUNT) throw new TypeError('Bundle data exceeds its item limit.');
    if (current.depth > maximumDepth) throw new TypeError('Bundle data exceeds its depth limit.');
    const value = current.value;
    if (value === null || typeof value === 'boolean') continue;
    if (typeof value === 'number') {
      if (!Number.isFinite(value)) throw new TypeError('Bundle numbers must be finite.');
      continue;
    }
    if (typeof value === 'string') {
      if (value.length > MAX_BUNDLE_STRING_LENGTH || hasLoneSurrogate(value)) {
        throw new TypeError('Bundle strings must be bounded valid Unicode scalar values.');
      }
      continue;
    }
    if (!isObject(value)) throw new TypeError('Bundle values must be inert JSON data.');
    if (Array.isArray(value)) {
      for (let index = value.length - 1; index >= 0; index -= 1) {
        pending.push({ value: value[index], depth: current.depth + 1 });
      }
      continue;
    }
    for (const key of Object.keys(value).sort(compareProfileFolderPaths).reverse()) {
      if (key.length > MAX_BUNDLE_STRING_LENGTH || hasLoneSurrogate(key)) {
        throw new TypeError('Bundle keys must be bounded valid Unicode scalar values.');
      }
      pending.push({
        value: dataProperty(value as Readonly<Record<string, unknown>>, key, 'bundle value'),
        depth: current.depth + 1,
      });
    }
  }
};

export const canonicalProfileBundleJson = (root: unknown): string => {
  const serialize = (value: unknown): string => {
    if (value === null) return 'null';
    if (typeof value === 'boolean') return value ? 'true' : 'false';
    if (typeof value === 'number') {
      if (!Number.isFinite(value)) throw new TypeError('Bundle numbers must be finite.');
      return Object.is(value, -0) ? '-0' : String(value);
    }
    if (typeof value === 'string') return JSON.stringify(value);
    if (!isObject(value)) throw new TypeError('Bundle values must be JSON data.');
    if (Array.isArray(value)) return `[${value.map(serialize).join(',')}]`;
    const owner = recordValue(value, 'bundle value');
    const fields = Object.keys(owner).sort(compareProfileFolderPaths).map(key =>
      `${JSON.stringify(key)}:${serialize(dataProperty(owner, key, 'bundle value'))}`);
    return `{${fields.join(',')}}`;
  };
  return serialize(root);
};
const canonicalizeCodecValue = (value: unknown): unknown => {
  if (!isObject(value)) return value;
  if (Array.isArray(value)) return Object.freeze(value.map(canonicalizeCodecValue));
  const owner = value as Readonly<Record<string, unknown>>;
  const result: Record<string, unknown> = {};
  for (const key of Object.keys(owner).sort(compareProfileFolderPaths)) {
    defineOwnedData(
      result,
      key,
      canonicalizeCodecValue(dataProperty(owner, key, 'bundle codec value')),
    );
  }
  return Object.freeze(result);
};

const bytesHex = (bytes: Uint8Array): string => {
  let result = '';
  for (const byte of bytes) result += byte.toString(16).padStart(2, '0');
  return result;
};

const digestEnvelope = (envelope: BundleEnvelope): string => {
  const parts = [`version:${envelope.schemaVersion}`, `kind:${envelope.kind}`];
  for (const member of envelope.members) {
    const serialized = member.section === 'profile'
      ? bytesHex(exportDesignerProfileYaml(member.value))
      : canonicalProfileBundleJson(member.value);
    parts.push(
      `path:${member.path.length}:${member.path}`,
      `section:${member.section}`,
      `value:${serialized.length}:${serialized}`,
    );
  }
  return digestText(parts.join('|'));
};


const digestText = (text: string): string => {
  let a = 0x811c9dc5;
  let b = 0x9e3779b9;
  let c = 0x85ebca6b;
  let d = 0xc2b2ae35;
  for (const point of text) {
    const value = point.codePointAt(0)!;
    a = Math.imul(a ^ value, 0x01000193);
    b = Math.imul(b ^ value, 0x27d4eb2d);
    c = Math.imul(c ^ value, 0x165667b1);
    d = Math.imul(d ^ value, 0x9e3779b1);
  }
  const hex = (value: number): string => (value >>> 0).toString(16).padStart(8, '0');
  return `bundle-v1:${hex(a)}${hex(b)}${hex(c)}${hex(d)}`;
};

const diagnostic = (
  code: string,
  safeMessage: string,
  sourcePath: readonly string[] = Object.freeze([]),
  safeDetails: Readonly<Record<string, DesignerProfileJsonValue>> = Object.freeze({}),
): DesignerDiagnostic => Object.freeze({
  schemaVersion: DESIGNER_DIAGNOSTIC_SCHEMA_VERSION,
  id: JSON.stringify(['bundle', code, sourcePath, safeDetails]),
  code,
  severity: 'error',
  phase: 'compatibility',
  workflowPath: Object.freeze([]),
  sourcePath: Object.freeze([...sourcePath]),
  safeMessage,
  safeDetails: Object.freeze({ ...safeDetails }),
});

const sanitizeProfileDiagnostics = (
  diagnostics: readonly DesignerDiagnostic[],
): readonly DesignerDiagnostic[] => Object.freeze(diagnostics.map((profileDiagnostic, index) => {
  const profileCode = /^DESIGNER_[A-Z0-9_]+$/u.test(profileDiagnostic.code)
    ? profileDiagnostic.code
    : 'DESIGNER_PROFILE_INVALID_INPUT';
  return diagnostic(
    'DESIGNER_BUNDLE_PROFILE_INVALID',
    'The designer.yaml profile member is invalid.',
    Object.freeze(['designer.yaml']),
    Object.freeze({ profileCode, diagnosticIndex: index }),
  );
}));
const sanitizeProfileFailure = (failure: unknown): readonly DesignerDiagnostic[] => {
  if (isObject(failure)) {
    const diagnosticsDescriptor = Object.getOwnPropertyDescriptor(failure, 'diagnostics');
    if (
      diagnosticsDescriptor !== undefined
      && 'value' in diagnosticsDescriptor
      && Array.isArray(diagnosticsDescriptor.value)
    ) {
      return sanitizeProfileDiagnostics(diagnosticsDescriptor.value as readonly DesignerDiagnostic[]);
    }
    const codeDescriptor = Object.getOwnPropertyDescriptor(failure, 'code');
    const code = codeDescriptor !== undefined && 'value' in codeDescriptor
      ? codeDescriptor.value
      : undefined;
    if (typeof code === 'string' && /^DESIGNER_[A-Z0-9_]+$/u.test(code)) {
      return Object.freeze([diagnostic(
        'DESIGNER_BUNDLE_PROFILE_INVALID',
        'The designer.yaml profile member is invalid.',
        Object.freeze(['designer.yaml']),
        Object.freeze({ profileCode: code }),
      )]);
    }
  }
  return Object.freeze([diagnostic(
    'DESIGNER_BUNDLE_PROFILE_INVALID',
    'The designer.yaml profile member is invalid.',
    Object.freeze(['designer.yaml']),
  )]);
};


const failedInspection = (): ProfileSampleBundleImportInspection => Object.freeze({
  bundleVersion: null,
  targetBundleVersion: BUNDLE_SCHEMA_VERSION,
  kind: null,
  files: Object.freeze([]),
  migrations: Object.freeze([]),
});

const importFailure = (
  inspection: ProfileSampleBundleImportInspection,
  diagnostics: readonly DesignerDiagnostic[],
): Readonly<{
  readonly ok: false;
  readonly inspection: ProfileSampleBundleImportInspection;
  readonly diagnostics: readonly DesignerDiagnostic[];
}> => Object.freeze({ ok: false, inspection, diagnostics: Object.freeze([...diagnostics]) });

const isBundleKind = (value: unknown): value is ProfileSampleBundleKind =>
  value === 'profile-only' || value === 'samples-only' || value === 'complete';
const isCredentialShaped = (value: string): boolean => (
  /^Bearer\s+[A-Za-z0-9._~+\/-]{8,}$/iu.test(value)
  || /^(?:sk|pk)_(?:live|test)_[A-Za-z0-9_-]{8,}$/u.test(value)
  || /^AKIA[0-9A-Z]{16}$/u.test(value)
  || /^gh[pousr]_[A-Za-z0-9]{20,}$/u.test(value)
  || /^eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/u.test(value)
  || /^-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/u.test(value)
);


/** Canonical sample identity admission shared by exchange and host member projection. */
export const isSafeSampleId = (id: unknown): id is string => (
  typeof id === 'string'
  && id !== ''
  && id.trim() === id
  && id !== '.'
  && id !== '..'
  && id.normalize('NFC') === id
  && !hasLoneSurrogate(id)
  && !id.includes('/')
  && !id.includes('\\')
  && !id.includes('\0')
  && !/[\p{Cc}\p{Cf}]/u.test(id)
  && id.length <= MAX_BUNDLE_STRING_LENGTH
  && !isCredentialShaped(id)
);

const samplePath = (id: string): string => `samples/${id}.yaml`;

const sampleIdFromPath = (path: string): string | null => {
  if (!path.startsWith('samples/') || !path.endsWith('.yaml')) return null;
  const id = path.slice('samples/'.length, -'.yaml'.length);
  return isSafeSampleId(id) && samplePath(id) === path ? id : null;
};

const memberPreview = (member: Pick<BundleMember, 'path' | 'section'>): ProfileSampleBundleMemberPreview =>
  Object.freeze({ path: member.path, section: member.section });

const typedArrayPrototype = Object.getPrototypeOf(Uint8Array.prototype) as object;
const typedArrayTag = Object.getOwnPropertyDescriptor(
  typedArrayPrototype,
  Symbol.toStringTag,
)!.get!;
const typedArrayByteLength = Object.getOwnPropertyDescriptor(
  typedArrayPrototype,
  'byteLength',
)!.get!;
const typedArraySet = Uint8Array.prototype.set;

const copyBytes = (source: unknown): Uint8Array | null => {
  try {
    if (!isObject(source) || typedArrayTag.call(source) !== 'Uint8Array') return null;
    const byteLength = typedArrayByteLength.call(source) as number;
    if (!Number.isSafeInteger(byteLength) || byteLength < 0) return null;
    const copy = new Uint8Array(byteLength);
    typedArraySet.call(copy, source as Uint8Array);
    return copy;
  } catch {
    return null;
  }
};


const prepareProfileValue = (value: unknown): Readonly<{
  readonly preview: DesignerProfileImportPreview;
  readonly profile: Readonly<Record<string, unknown>>;
}> => {
  const owned = cloneOwned(value);
  assertInertJson(owned);
  const bytes = sourceSchemaVersion(owned) === DESIGNER_PROFILE_SCHEMA_VERSION
    ? exportDesignerProfileYaml(owned)
    : textEncoder.encode(canonicalProfileBundleJson(owned));
  const prepared = prepareDesignerProfileYamlImport(bytes);
  if (!prepared.ok) throw Object.freeze({ diagnostics: prepared.diagnostics });
  return Object.freeze({
    preview: prepared.preview,
    profile: prepared.preview.profile as unknown as Readonly<Record<string, unknown>>,
  });
};

const canonicalInitialProfile = (value: unknown): Readonly<Record<string, unknown>> => {
  const owned = cloneOwned(value);
  const yaml = exportDesignerProfileYaml(owned);
  const prepared = prepareDesignerProfileYamlImport(yaml);
  if (!prepared.ok) throw new TypeError('Initial bundle profile is invalid.');
  return activateDesignerProfileImport(
    owned as unknown as DesignerProfile,
    prepared.preview,
  ) as unknown as Readonly<Record<string, unknown>>;
};

const requiredNonblank = (value: unknown): string => {
  if (typeof value !== 'string' || value.trim() === '') throw new TypeError('Expected a non-blank string.');
  return value;
};
const assertSamplePortableFields = (root: unknown): void => {
  const pending = [root];
  while (pending.length > 0) {
    const value = pending.pop();
    if (typeof value === 'string') {
      if (/<!doctype\s+html|<script\b|<style\b|<\/?[a-z][^>]*>/iu.test(value)) {
        throw new TypeError('Bundle samples must not contain raw markup or style blocks.');
      }
      continue;
    }
    if (!isObject(value)) continue;
    if (Array.isArray(value)) {
      pending.push(...value);
      continue;
    }
    const owner = value as Readonly<Record<string, unknown>>;
    for (const key of Object.keys(owner)) {
      const normalized = key.replace(/[\p{P}\p{S}\p{Z}\s]+/gu, '').toLowerCase();
      if (FORBIDDEN_SAMPLE_FIELDS[normalized] === true) {
        throw new TypeError('Bundle samples must contain inert portable fields only.');
      }
      pending.push(dataProperty(owner, key, 'bundle sample'));
    }
  }
};


const admitSample = (value: unknown, expectedId?: string): ProfileSampleBundleSample => {
  const owned = cloneOwned(value);
  assertInertJson(owned);
  assertSamplePortableFields(owned);
  const sample = recordValue(owned, 'bundle sample');
  const keys = Object.keys(sample).sort(compareProfileFolderPaths);
  if (keys.length !== 3 || keys[0] !== 'design' || keys[1] !== 'id' || keys[2] !== 'workflow') {
    throw new TypeError('Bundle sample fields are invalid.');
  }
  const id = dataProperty(sample, 'id', 'bundle sample');
  if (!isSafeSampleId(id) || (expectedId !== undefined && id !== expectedId)) {
    throw new TypeError('Bundle sample identity is invalid.');
  }
  const workflow = dataProperty(sample, 'workflow', 'bundle sample') as WorkflowDefinition<WorkflowStep>;
  const resolution = resolveWorkflowIdentities(workflow);
  const ownershipDiagnostics = validatePlaygroundSampleWorkflowOwnership(
    workflow as WorkflowDefinition<PlaygroundSampleStep>,
  );
  if (ownershipDiagnostics.length > 0) {
    throw new TypeError('Bundle sample nested workflow ownership is invalid.');
  }
  if (!resolution.ok || resolution.value.identity !== id) {
    throw new TypeError('Bundle sample workflow identity is invalid.');
  }
  const scopes = [resolution.value];
  while (scopes.length > 0) {
    const scope = scopes.pop()!;
    const source = recordValue(scope.source, 'sample workflow');
    requiredNonblank(dataProperty(source, 'name', 'sample workflow'));
    scopes.push(...scope.subWorkflows);
  }
  const design = defineWorkflowDesign(dataProperty(sample, 'design', 'bundle sample'));
  if (
    design.workflowPath.length !== resolution.value.path.length
    || !design.workflowPath.every((segment, index) => segment === resolution.value.path[index])
  ) {
    throw new TypeError('Bundle sample design identity is invalid.');
  }
  return Object.freeze({
    id,
    workflow: workflow as unknown as Readonly<Record<string, unknown>>,
    design: design as unknown as Readonly<Record<string, unknown>>,
  });
};

const admitSamples = (value: unknown): readonly ProfileSampleBundleSample[] => {
  const source = arrayValue(value, 'bundle samples');
  if (source.length > DESIGNER_PROFILE_LIMITS.maxSampleWorkflows) {
    throw new TypeError('Bundle samples exceed their collection limit.');
  }
  const seen = new Set<string>();
  const samples = source.map(sample => {
    const admitted = admitSample(sample);
    const path = samplePath(admitted.id);
    if (seen.has(path)) throw new TypeError('Bundle sample identities must be unique.');
    seen.add(path);
    return admitted;
  });
  return Object.freeze(samples);
};

const admitInitialState = (value: ProfileSampleBundleState): ProfileSampleBundleState => {
  try {
    const owned = cloneOwned(value);
    const state = recordValue(owned, 'bundle state');
    const keys = Object.keys(state).sort(compareProfileFolderPaths);
    if (keys.length !== 2 || keys[0] !== 'profile' || keys[1] !== 'samples') {
      throw new TypeError('Bundle state fields are invalid.');
    }
    const profile = canonicalInitialProfile(dataProperty(state, 'profile', 'bundle state'));
    const samples = admitSamples(dataProperty(state, 'samples', 'bundle state'));
    assertInertJson(Object.freeze({ profile, samples }), 64);
    return Object.freeze({ profile, samples });
  } catch {
    throw new TypeError('Initial profile and sample bundle state is invalid.');
  }
};

const normalizedSensitiveName = (key: string): string =>
  key.normalize('NFKC').replace(/[^\p{L}\p{N}]+/gu, '').toLowerCase();

const isSensitiveName = (key: string): boolean => {
  const normalized = normalizedSensitiveName(key);
  return /(?:password|passwd|secret|apikey|accesstoken|authtoken|refreshtoken|privatekey|signingkey|credential)/u
    .test(normalized);
};


const finding = (
  memberPath: string,
  valuePath: readonly (string | number)[],
  reason: ProfileSampleBundleSecretFinding['reason'],
): ProfileSampleBundleSecretFinding => Object.freeze({
  id: JSON.stringify(['bundle-secret', memberPath, valuePath, reason]),
  code: 'DESIGNER_BUNDLE_LIKELY_SECRET',
  memberPath,
  valuePath: Object.freeze([...valuePath]),
  reason,
  redactedValue: '[REDACTED]',
  safeMessage: reason === 'sensitive-name'
    ? 'A value under a sensitive field name may contain a secret.'
    : 'A value matches a well-known credential shape.',
});

const scanMember = (member: BundleMember): readonly ProfileSampleBundleSecretFinding[] => {
  const findings: ProfileSampleBundleSecretFinding[] = [];
  const visit = (
    value: unknown,
    path: readonly (string | number)[],
    inheritedSensitive: boolean,
    propertyName?: string,
  ): void => {
    const sensitive = inheritedSensitive
      || (propertyName !== undefined && isSensitiveName(propertyName));
    if (!isObject(value)) {
      if (sensitive && value !== null && value !== '') {
        findings.push(finding(member.path, path, 'sensitive-name'));
      } else if (typeof value === 'string' && isCredentialShaped(value)) {
        findings.push(finding(member.path, path, 'credential-shaped-value'));
      }
      return;
    }
    if (Array.isArray(value)) {
      value.forEach((child, index) => visit(child, [...path, index], sensitive));
      return;
    }
    const owner = value as Readonly<Record<string, unknown>>;
    for (const key of Object.keys(owner).sort(compareProfileFolderPaths)) {
      visit(
        dataProperty(owner, key, 'bundle scan value'),
        [...path, key],
        sensitive,
        key,
      );
    }
  };
  visit(member.value, Object.freeze([]), false);
  return Object.freeze(findings);
};

const buildEnvelope = (
  active: ProfileSampleBundleState,
  kind: ProfileSampleBundleKind,
): BundleEnvelope => {
  if (!isBundleKind(kind)) throw new TypeError('Bundle kind is invalid.');
  const members: BundleMember[] = [];
  if (kind !== 'samples-only') {
    members.push(Object.freeze({
      path: 'designer.yaml',
      section: 'profile',
      value: canonicalizeCodecValue(active.profile),
    }));
  }
  if (kind !== 'profile-only') {
    const samples = [...active.samples].sort((left, right) =>
      compareProfileFolderPaths(samplePath(left.id), samplePath(right.id)));
    for (const sample of samples) {
      members.push(Object.freeze({
        path: samplePath(sample.id),
        section: 'sample',
        value: canonicalizeCodecValue(sample),
      }));
    }
  }
  return Object.freeze({
    kind,
    members: Object.freeze(members),
    schemaVersion: BUNDLE_SCHEMA_VERSION,
  });
};

const inspectionFrom = (
  bundleVersion: number | null,
  kind: ProfileSampleBundleKind | null,
  files: readonly ProfileSampleBundleMemberPreview[],
  migrations: readonly ProfileSampleBundleMigrationPreview[] = Object.freeze([]),
): ProfileSampleBundleImportInspection => Object.freeze({
  bundleVersion,
  targetBundleVersion: BUNDLE_SCHEMA_VERSION,
  kind,
  files: Object.freeze([...files]),
  migrations: Object.freeze([...migrations]),
});

const sourceSchemaVersion = (value: unknown): number | null => {
  try {
    const root = recordValue(value, 'profile');
    const version = dataProperty(root, 'schemaVersion', 'profile');
    return typeof version === 'number' && Number.isSafeInteger(version) ? version : null;
  } catch {
    return null;
  }
};

export const createProfileSampleBundleExchangeSession = (options: Readonly<{
  readonly initialState: ProfileSampleBundleState;
  readonly codec: ProfileSampleBundleCodec;
}>): ProfileSampleBundleExchangeSession => {
  let codec: ProfileSampleBundleCodec;
  let initialState: ProfileSampleBundleState;
  try {
    const owner = recordValue(options, 'bundle exchange options');
    const codecValue = dataProperty(owner, 'codec', 'bundle exchange options');
    const codecRecord = recordValue(codecValue, 'bundle codec');
    const encode = dataProperty(codecRecord, 'encode', 'bundle codec');
    const decode = dataProperty(codecRecord, 'decode', 'bundle codec');
    if (typeof encode !== 'function' || typeof decode !== 'function') {
      throw new TypeError('Bundle codec methods are invalid.');
    }
    codec = Object.freeze({
      encode: (bundle: Parameters<ProfileSampleBundleCodec['encode']>[0]) =>
        encode.call(codecValue, bundle) as Uint8Array,
      decode: (source: Uint8Array) => decode.call(codecValue, source),
    });
    initialState = dataProperty(
      owner,
      'initialState',
      'bundle exchange options',
    ) as ProfileSampleBundleState;
  } catch {
    throw new TypeError('A deterministic profile and sample bundle codec is required.');
  }

  let active = admitInitialState(initialState);
  let activeVersion = 0;
  const exportPreviews = new WeakMap<ProfileSampleBundleExportPreview, ExportPreviewRecord>();
  const acknowledgements = new WeakMap<object, AcknowledgementRecord>();
  const importPreviews = new WeakMap<ProfileSampleBundleImportPreview, ImportPreviewRecord>();
  const listeners = new Set<(active: ProfileSampleBundleState) => void>();
  const notificationQueue: Array<Readonly<{
    readonly active: ProfileSampleBundleState;
    readonly listeners: readonly ((active: ProfileSampleBundleState) => void)[];
  }>> = [];
  let notifying = false;

  const notifyActivation = (published: ProfileSampleBundleState): void => {
    notificationQueue.push(Object.freeze({
      active: published,
      listeners: Object.freeze([...listeners]),
    }));
    if (notifying) return;
    notifying = true;
    let cursor = 0;
    try {
      while (cursor < notificationQueue.length) {
        const notification = notificationQueue[cursor++]!;
        for (const listener of notification.listeners) {
          if (!listeners.has(listener)) continue;
          try {
            listener(notification.active);
          } catch {
            // Subscriber failures cannot roll back or prevent atomic publication.
          }
        }
      }
    } finally {
      notificationQueue.splice(0, cursor);
      notifying = false;
    }
  };


  const exportFailure = (code: string, message: string) => Object.freeze({
    ok: false as const,
    diagnostics: Object.freeze([diagnostic(code, message)]),
  });

  const previewExport = (kind: ProfileSampleBundleKind): ProfileSampleBundleExportPreview => {
    const envelope = buildEnvelope(active, kind);
    const contentDigest = digestEnvelope(envelope);
    const members = Object.freeze(envelope.members.map(memberPreview));
    const findings = kind === 'complete'
      ? Object.freeze(envelope.members.flatMap(member => scanMember(member)))
      : Object.freeze([] as ProfileSampleBundleSecretFinding[]);
    const preview: ProfileSampleBundleExportPreview = Object.freeze({
      kind,
      contentDigest,
      members,
      findings,
    });
    exportPreviews.set(preview, Object.freeze({
      version: activeVersion,
      digest: contentDigest,
      envelope,
    }));
    return preview;
  };

  const acknowledgeExport = (
    preview: ProfileSampleBundleExportPreview,
  ): Readonly<{ readonly acknowledged: true }> => {
    const record = exportPreviews.get(preview);
    if (record === undefined || record.version !== activeVersion || record.digest !== preview.contentDigest) {
      throw new TypeError('Only a current export preview issued by this exchange session can be acknowledged.');
    }
    const acknowledgement = Object.freeze({ acknowledged: true as const });
    acknowledgements.set(acknowledgement, Object.freeze({
      version: activeVersion,
      preview,
      digest: record.digest,
    }));
    return acknowledgement;
  };

  const emitExport: ProfileSampleBundleExchangeSession['emitExport'] = input => {
    let preview: ProfileSampleBundleExportPreview;
    let acknowledgement: Readonly<{ readonly acknowledged: true }> | undefined;
    try {
      const owner = recordValue(input, 'export request');
      preview = dataProperty(owner, 'preview', 'export request') as ProfileSampleBundleExportPreview;
      acknowledgement = optionalDataProperty(owner, 'acknowledgement') as typeof acknowledgement;
    } catch {
      return exportFailure(
        'DESIGNER_BUNDLE_EXPORT_PREVIEW_INVALID',
        'The export preview was not issued by this exchange session.',
      );
    }
    const record = exportPreviews.get(preview);
    if (record === undefined || record.digest !== preview.contentDigest) {
      return exportFailure(
        'DESIGNER_BUNDLE_SECRET_ACKNOWLEDGEMENT_MISMATCH',
        'The export acknowledgement does not match the current preview.',
      );
    }
    if (record.version !== activeVersion) {
      return exportFailure(
        'DESIGNER_BUNDLE_SECRET_ACKNOWLEDGEMENT_STALE',
        'The export preview became stale after active bundle state changed.',
      );
    }
    if (preview.findings.length > 0) {
      if (acknowledgement === undefined) {
        return exportFailure(
          'DESIGNER_BUNDLE_SECRET_ACKNOWLEDGEMENT_REQUIRED',
          'Explicit acknowledgement is required before emitting a bundle with likely secrets.',
        );
      }
      const acknowledged = isObject(acknowledgement)
        ? acknowledgements.get(acknowledgement)
        : undefined;
      if (
        acknowledged === undefined
        || acknowledged.version !== activeVersion
        || acknowledged.preview !== preview
        || acknowledged.digest !== record.digest
      ) {
        return exportFailure(
          'DESIGNER_BUNDLE_SECRET_ACKNOWLEDGEMENT_MISMATCH',
          'The export acknowledgement does not match the current preview.',
        );
      }
    }
    try {
      const codecInput = cloneOwned(record.envelope) as BundleEnvelope;
      const bytes = copyBytes(codec.encode(codecInput));
      if (bytes === null) throw new TypeError('Bundle codec returned invalid bytes.');
      return Object.freeze({
        ok: true as const,
        artifact: Object.freeze({
          kind: record.envelope.kind,
          bytes,
          members: preview.members,
        }),
        diagnostics: EMPTY_DIAGNOSTICS,
      });
    } catch {
      return exportFailure(
        'DESIGNER_BUNDLE_CODEC_FAILED',
        'The bundle could not be encoded by the configured container codec.',
      );
    }
  };

  const prepareImport: ProfileSampleBundleExchangeSession['prepareImport'] = source => {
    const ownedSource = copyBytes(source);
    if (ownedSource === null) {
      return importFailure(failedInspection(), [diagnostic(
        'DESIGNER_BUNDLE_MALFORMED',
        'The bundle payload is malformed.',
      )]);
    }

    let decoded: unknown;
    try {
      decoded = cloneOwned(codec.decode(ownedSource));
    } catch {
      return importFailure(failedInspection(), [diagnostic(
        'DESIGNER_BUNDLE_MALFORMED',
        'The bundle payload could not be decoded as inert data.',
      )]);
    }

    let root: Readonly<Record<string, unknown>>;
    try {
      root = recordValue(decoded, 'bundle');
    } catch {
      return importFailure(failedInspection(), [diagnostic(
        'DESIGNER_BUNDLE_MALFORMED',
        'The decoded bundle envelope is malformed.',
      )]);
    }
    let rawVersion: unknown;
    let rawKind: unknown;
    try {
      rawVersion = optionalDataProperty(root, 'schemaVersion');
      rawKind = optionalDataProperty(root, 'kind');
    } catch {
      return importFailure(failedInspection(), [diagnostic(
        'DESIGNER_BUNDLE_MALFORMED',
        'The decoded bundle envelope is malformed.',
      )]);
    }
    const bundleVersion = typeof rawVersion === 'number' && Number.isSafeInteger(rawVersion)
      ? rawVersion
      : null;
    const kind = isBundleKind(rawKind) ? rawKind : null;
    const keys = Object.keys(root).sort(compareProfileFolderPaths);
    const malformedEnvelope = (
      keys.length !== 3
      || keys[0] !== 'kind'
      || keys[1] !== 'members'
      || keys[2] !== 'schemaVersion'
    );
    let rawMembers: readonly unknown[];
    try {
      rawMembers = arrayValue(dataProperty(root, 'members', 'bundle'), 'bundle.members');
    } catch {
      return importFailure(inspectionFrom(bundleVersion, kind, Object.freeze([])), [diagnostic(
        'DESIGNER_BUNDLE_MALFORMED',
        'The decoded bundle member list is malformed.',
      )]);
    }
    const parsedMembers: Array<Readonly<{
      readonly path: string;
      readonly section: 'profile' | 'sample';
      readonly value: unknown;
      readonly index: number;
    }>> = [];
    const files: ProfileSampleBundleMemberPreview[] = [];
    let malformedMember = false;
    for (let index = 0; index < rawMembers.length; index += 1) {
      try {
        const member = recordValue(rawMembers[index], 'bundle member');
        const path = dataProperty(member, 'path', 'bundle member');
        const section = dataProperty(member, 'section', 'bundle member');
        if (typeof path !== 'string' || (section !== 'profile' && section !== 'sample')) {
          malformedMember = true;
          continue;
        }
        files.push(Object.freeze({ path, section }));
        const keys = Object.keys(member).sort(compareProfileFolderPaths);
        if (
          keys.length !== 3
          || keys[0] !== 'path'
          || keys[1] !== 'section'
          || keys[2] !== 'value'
        ) {
          malformedMember = true;
          continue;
        }
        const value = dataProperty(member, 'value', 'bundle member');
        parsedMembers.push(Object.freeze({ path, section, value, index }));
      } catch {
        malformedMember = true;
      }
    }
    let inspection = inspectionFrom(
      bundleVersion,
      kind,
      [...files].sort((left, right) => compareProfileFolderPaths(left.path, right.path)),
    );

    if (bundleVersion === null) {
      return importFailure(inspection, [diagnostic(
        'DESIGNER_BUNDLE_MALFORMED',
        'The decoded bundle schema version is malformed.',
        Object.freeze(['schemaVersion']),
      )]);
    }
    if (bundleVersion !== BUNDLE_SCHEMA_VERSION) {
      return importFailure(inspection, [diagnostic(
        'DESIGNER_BUNDLE_VERSION_UNSUPPORTED',
        'The bundle schema version is not supported.',
        Object.freeze(['schemaVersion']),
        Object.freeze({
          actualVersion: bundleVersion,
          supportedVersion: BUNDLE_SCHEMA_VERSION,
        }),
      )]);
    }
    if (kind === null || malformedEnvelope || malformedMember || parsedMembers.length !== rawMembers.length) {
      return importFailure(inspection, [diagnostic(
        'DESIGNER_BUNDLE_MALFORMED',
        'The decoded bundle envelope contains malformed members.',
      )]);
    }

    const unsafe = parsedMembers.some(member => {
      if (member.path === 'designer.yaml') return member.section !== 'profile';
      return member.section !== 'sample' || sampleIdFromPath(member.path) === null;
    });
    if (unsafe) {
      return importFailure(inspection, [diagnostic(
        'DESIGNER_BUNDLE_MEMBER_PATH_UNSAFE',
        'A bundle member does not use an admitted canonical relative identity.',
      )]);
    }

    const profileMembers = parsedMembers.filter(member => member.path === 'designer.yaml');
    const missingProfile = kind !== 'samples-only' && profileMembers.length === 0;
    const seenPaths = new Set<string>();
    let duplicate = false;
    for (const member of parsedMembers) {
      if (seenPaths.has(member.path)) duplicate = true;
      seenPaths.add(member.path);
    }
    const membershipDiagnostics: DesignerDiagnostic[] = [];
    if (missingProfile) {
      membershipDiagnostics.push(diagnostic(
        'DESIGNER_BUNDLE_PROFILE_MEMBER_MISSING',
        'The selected bundle kind requires designer.yaml.',
        Object.freeze(['designer.yaml']),
      ));
    }
    if (duplicate) {
      membershipDiagnostics.push(diagnostic(
        'DESIGNER_BUNDLE_MEMBER_DUPLICATE',
        'A canonical bundle member identity occurs more than once.',
      ));
    }
    const includesUnexpectedProfile = kind === 'samples-only' && profileMembers.length > 0;
    const includesUnexpectedSample = kind === 'profile-only'
      && parsedMembers.some(member => member.section === 'sample');
    if (includesUnexpectedProfile || includesUnexpectedSample || profileMembers.length > 1) {
      membershipDiagnostics.push(diagnostic(
        'DESIGNER_BUNDLE_KIND_MEMBERS_INVALID',
        'Bundle members do not match the selected bundle kind.',
      ));
    }
    if (membershipDiagnostics.length > 0) return importFailure(inspection, membershipDiagnostics);

    const ordered = [...parsedMembers].sort((left, right) =>
      compareProfileFolderPaths(left.path, right.path));
    const orderedFiles = Object.freeze(ordered.map(memberPreview));
    let profile: Readonly<Record<string, unknown>> | null = null;
    let profilePreview: DesignerProfileImportPreview | undefined;
    const migrations: ProfileSampleBundleMigrationPreview[] = [];
    const profileMember = ordered.find(member => member.section === 'profile');
    if (profileMember !== undefined) {
      const sourceVersion = sourceSchemaVersion(profileMember.value);
      if (sourceVersion === 0) {
        migrations.push(Object.freeze({
          memberPath: profileMember.path,
          sourceVersion,
          targetVersion: DESIGNER_PROFILE_SCHEMA_VERSION,
        }));
      }
      inspection = inspectionFrom(bundleVersion, kind, orderedFiles, migrations);
      try {
        const prepared = prepareProfileValue(profileMember.value);
        profile = prepared.profile;
        profilePreview = prepared.preview;
      } catch (failure) {
        return importFailure(inspection, sanitizeProfileFailure(failure));
      }
    } else {
      inspection = inspectionFrom(bundleVersion, kind, orderedFiles, migrations);
    }

    const samples: ProfileSampleBundleSample[] = [];
    try {
      for (const member of ordered) {
        if (member.section !== 'sample') continue;
        const id = sampleIdFromPath(member.path)!;
        samples.push(admitSample(member.value, id));
      }
    } catch {
      return importFailure(inspection, [diagnostic(
        'DESIGNER_BUNDLE_SAMPLE_INVALID',
        'A bundle sample member is invalid or does not match its canonical identity.',
      )]);
    }
    try {
      const prospective = Object.freeze({
        profile: kind === 'samples-only' ? active.profile : profile!,
        samples: kind === 'profile-only' ? active.samples : Object.freeze(samples),
      });
      assertInertJson(prospective, 64);
    } catch {
      return importFailure(inspection, [diagnostic(
        'DESIGNER_BUNDLE_STATE_LIMIT_EXCEEDED',
        'The imported sections cannot be merged within the active-state limits.',
      )]);
    }


    const diagnostics = profilePreview === undefined
      ? EMPTY_DIAGNOSTICS
      : sanitizeProfileDiagnostics(profilePreview.diagnostics);
    const preview: ProfileSampleBundleImportPreview = Object.freeze({
      kind,
      sections: Object.freeze({
        profile: kind === 'samples-only' ? null : profile,
        samples: kind === 'profile-only' ? null : Object.freeze(samples),
      }),
      inspection,
      diagnostics,
    });
    importPreviews.set(preview, Object.freeze({
      version: activeVersion,
      ...(profilePreview === undefined ? {} : { profilePreview }),
    }));
    return Object.freeze({
      ok: true as const,
      preview,
      inspection,
      diagnostics,
    });
  };

  const activateImport: ProfileSampleBundleExchangeSession['activateImport'] = preview => {
    const record = importPreviews.get(preview);
    if (record === undefined || record.version !== activeVersion) {
      return Object.freeze({
        ok: false as const,
        active,
        diagnostics: Object.freeze([diagnostic(
          'DESIGNER_BUNDLE_IMPORT_PREVIEW_INVALID',
          'The import preview is forged, modified, stale, or from another exchange session.',
        )]),
      });
    }
    let candidate: ProfileSampleBundleState;
    try {
      let profile = active.profile;
      let samples = active.samples;
      if (preview.sections.profile !== null) {
        if (record.profilePreview === undefined) throw new TypeError('Missing canonical profile preview.');
        profile = activateDesignerProfileImport(
          active.profile as unknown as DesignerProfile,
          record.profilePreview,
        ) as unknown as Readonly<Record<string, unknown>>;
      }
      if (preview.sections.samples !== null) samples = preview.sections.samples;
      candidate = Object.freeze({ profile, samples });
      assertInertJson(candidate, 64);
    } catch {
      return Object.freeze({
        ok: false as const,
        active,
        diagnostics: Object.freeze([diagnostic(
          'DESIGNER_BUNDLE_IMPORT_PREVIEW_INVALID',
          'The import preview could not be activated atomically.',
        )]),
      });
    }
    const published = candidate;
    active = published;
    activeVersion += 1;
    notifyActivation(published);
    return Object.freeze({
      ok: true as const,
      active: published,
      diagnostics: preview.diagnostics,
    });
  };

  return Object.freeze({
    getActiveState: () => active,
    previewExport,
    acknowledgeExport,
    emitExport,
    prepareImport,
    activateImport,
    subscribe: (listener: (active: ProfileSampleBundleState) => void): (() => void) => {
      if (typeof listener !== 'function') throw new TypeError('Bundle subscriber must be a function.');
      listeners.add(listener);
      let subscribed = true;
      return () => {
        if (!subscribed) return;
        subscribed = false;
        listeners.delete(listener);
      };
    },
  });
};
