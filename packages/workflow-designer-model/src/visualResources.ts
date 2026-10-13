/** The renderer-neutral families a trusted host may register. */
export type VisualResourceKind = 'icon' | 'component' | 'resource';

/** Trusted host metadata published behind a stable workflow-selectable ID. */
export interface VisualResourceRegistration<TContribution> {
  readonly id: string;
  readonly kind: VisualResourceKind;
  readonly contribution: TContribution;
  readonly accessibleLabel: string;
}

/** Complete, atomic bootstrap input for a visual-resource registry. */
export interface VisualResourceRegistryInput<TContribution> {
  readonly registrations: readonly VisualResourceRegistration<TContribution>[];
  readonly fallback: VisualResourceRegistration<TContribution>;
}

export interface ResolvedVisualResource<TContribution>
  extends VisualResourceRegistration<TContribution> {
  readonly status: 'resolved';
}

export type VisualResourceDenialCode =
  | 'INVALID_VISUAL_RESOURCE_CANDIDATE'
  | 'UNKNOWN_VISUAL_REFERENCE_ID';

/** Safe, deterministic provenance for a candidate denied by the registry. */
export interface VisualResourceDenial {
  readonly code: VisualResourceDenialCode;
  readonly reason: string;
}

export interface FallbackVisualResource<TContribution>
  extends VisualResourceRegistration<TContribution> {
  readonly status: 'fallback';
  readonly diagnostic: VisualResourceDenial;
}

export type VisualResourceResolution<TContribution> =
  | ResolvedVisualResource<TContribution>
  | FallbackVisualResource<TContribution>;

export type VisualResourceDiagnosticCode =
  | 'INVALID_VISUAL_REFERENCE_ID'
  | 'DUPLICATE_VISUAL_REFERENCE_ID'
  | 'UNSUPPORTED_VISUAL_RESOURCE_KIND'
  | 'MISSING_VISUAL_CONTRIBUTION'
  | 'INVALID_REGISTRATION_COLLECTION'
  | 'INVALID_ACCESSIBLE_LABEL';

/** A deterministic bootstrap failure identifying one invalid input field. */
export interface VisualResourceDiagnostic {
  readonly severity: 'error';
  readonly code: VisualResourceDiagnosticCode;
  readonly path: string;
  readonly value: unknown;
  readonly message: string;
}

/** Thrown only after the complete bootstrap input has been validated. */
export class VisualResourceRegistryBootstrapError extends Error {
  readonly diagnostics: readonly VisualResourceDiagnostic[];

  constructor(diagnostics: readonly VisualResourceDiagnostic[]) {
    super('Visual resource registry bootstrap failed.');
    this.name = 'VisualResourceRegistryBootstrapError';
    this.diagnostics = Object.freeze(
      diagnostics.map(diagnostic => Object.freeze({ ...diagnostic })),
    );
    Object.freeze(this);
  }
}

/** Immutable lookup surface published after successful atomic bootstrap. */
export interface VisualResourceRegistry<TContribution> {
  readonly resolve: (candidate: unknown) => VisualResourceResolution<TContribution>;
  readonly listRegistrations: () => readonly VisualResourceRegistration<TContribution>[];
}

interface OwnDataProperty {
  readonly present: boolean;
  readonly value: unknown;
}

const SUPPORTED_KINDS = new Set<VisualResourceKind>(['icon', 'component', 'resource']);

function ownDataProperty(value: unknown, property: string): OwnDataProperty {
  if (value === null || (typeof value !== 'object' && typeof value !== 'function')) {
    return { present: false, value: undefined };
  }
  try {
    const descriptor = Object.getOwnPropertyDescriptor(value, property);
    return descriptor && 'value' in descriptor
      ? { present: true, value: descriptor.value }
      : { present: false, value: undefined };
  } catch {
    return { present: false, value: undefined };
  }
}

function isNonBlankString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function hasPerceptibleText(value: unknown): value is string {
  return typeof value === 'string' && /[^\p{Z}\p{C}\p{M}]/u.test(value);
}

function isStableReferenceId(value: unknown): value is string {
  if (!isNonBlankString(value) || value !== value.trim()) return false;
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    const isDigit = code >= 48 && code <= 57;
    const isUppercase = code >= 65 && code <= 90;
    const isLowercase = code >= 97 && code <= 122;
    const isSeparator = code === 45 || code === 46 || code === 95;
    if (!isDigit && !isUppercase && !isLowercase && !isSeparator) return false;
  }
  const first = value.charCodeAt(0);
  return (first >= 48 && first <= 57) ||
    (first >= 65 && first <= 90) ||
    (first >= 97 && first <= 122);
}

function stableDiagnosticValue(value: unknown): unknown {
  if (value === null || value === undefined ||
    typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return value;
  }
  if (typeof value === 'bigint') return `${value}n`;
  if (typeof value === 'symbol') return `Symbol(${value.description ?? ''})`;
  return `[${typeof value}]`;
}

function diagnostic(
  code: VisualResourceDiagnosticCode,
  path: string,
  value: unknown,
  message: string,
): VisualResourceDiagnostic {
  return {
    severity: 'error',
    code,
    path,
    value: stableDiagnosticValue(value),
    message,
  };
}

function isSupportedKind(value: unknown): value is VisualResourceKind {
  return typeof value === 'string' && SUPPORTED_KINDS.has(value as VisualResourceKind);
}

function validateRegistration<TContribution>(
  candidate: unknown,
  path: string,
  seenIds: Set<string>,
  diagnostics: VisualResourceDiagnostic[],
): VisualResourceRegistration<TContribution> | undefined {
  const idProperty = ownDataProperty(candidate, 'id');
  const kindProperty = ownDataProperty(candidate, 'kind');
  const contributionProperty = ownDataProperty(candidate, 'contribution');
  const labelProperty = ownDataProperty(candidate, 'accessibleLabel');
  const id = idProperty.value;
  const kind = kindProperty.value;
  const contribution = contributionProperty.value as TContribution;
  const accessibleLabel = labelProperty.value;
  let valid = true;

  if (!idProperty.present || !isStableReferenceId(id)) {
    diagnostics.push(diagnostic(
      'INVALID_VISUAL_REFERENCE_ID', `${path}.id`, id,
      `${path}.id must be an own stable reference string.`,
    ));
    valid = false;
  } else if (seenIds.has(id)) {
    diagnostics.push(diagnostic(
      'DUPLICATE_VISUAL_REFERENCE_ID', `${path}.id`, id,
      `Visual reference ID '${id}' is already registered.`,
    ));
    valid = false;
  } else {
    seenIds.add(id);
  }

  if (!kindProperty.present || !isSupportedKind(kind)) {
    diagnostics.push(diagnostic(
      'UNSUPPORTED_VISUAL_RESOURCE_KIND', `${path}.kind`, kind,
      `${path}.kind must be 'icon', 'component', or 'resource'.`,
    ));
    valid = false;
  }

  if (!contributionProperty.present || contribution === undefined) {
    diagnostics.push(diagnostic(
      'MISSING_VISUAL_CONTRIBUTION', `${path}.contribution`, contribution,
      `${path}.contribution must be an own defined value.`,
    ));
    valid = false;
  }

  if (!labelProperty.present || !hasPerceptibleText(accessibleLabel)) {
    diagnostics.push(diagnostic(
      'INVALID_ACCESSIBLE_LABEL', `${path}.accessibleLabel`, accessibleLabel,
      `${path}.accessibleLabel must be an own string containing perceptible text.`,
    ));
    valid = false;
  }

  if (!valid) return undefined;
  return Object.freeze({
    id: id as string,
    kind: kind as VisualResourceKind,
    contribution,
    accessibleLabel: accessibleLabel as string,
  });
}

function extractReference(candidate: unknown): string | undefined {
  if (isStableReferenceId(candidate)) return candidate;
  if (candidate === null || typeof candidate !== 'object') return undefined;
  const refProperty = ownDataProperty(candidate, 'ref');
  return refProperty.present && isStableReferenceId(refProperty.value)
    ? refProperty.value
    : undefined;
}

/**
 * Publishes one trusted host allowlist atomically. Candidate workflow values can
 * select exact IDs only; the registry never interprets or executes their contents.
 */
export function bootstrapVisualResourceRegistry<TContribution>(
  input: VisualResourceRegistryInput<TContribution>,
): VisualResourceRegistry<TContribution> {
  const diagnostics: VisualResourceDiagnostic[] = [];
  const seenIds = new Set<string>();
  const registrations: VisualResourceRegistration<TContribution>[] = [];
  const registrationsProperty = ownDataProperty(input, 'registrations');
  /**
   * ⛔ FAIL CLOSED: A NON-ARRAY `registrations` IS A DEFECT, NOT AN EMPTY ALLOWLIST.
   *
   * This silently substituted `[]` with ZERO diagnostics, so a host that passed an object — or nothing —
   * got a registry that bootstrapped successfully and then answered the accessible fallback for every
   * `resolve()` call, for the lifetime of the process, with nothing anywhere saying why its icons had
   * vanished. Every other invalid input in this function is reported; this one was not.
   */
  if (registrationsProperty.present && !Array.isArray(registrationsProperty.value)) {
    diagnostics.push(diagnostic(
      'INVALID_REGISTRATION_COLLECTION', 'registrations', registrationsProperty.value,
      'registrations must be an own array when supplied.',
    ));
  }
  const registrationCandidates = Array.isArray(registrationsProperty.value)
    ? registrationsProperty.value
    : [];
  const registrationCount = ownDataProperty(registrationCandidates, 'length').value as number;

  for (let index = 0; index < registrationCount; index += 1) {
    const candidate = ownDataProperty(registrationCandidates, String(index)).value;
    const registration = validateRegistration<TContribution>(
      candidate,
      `registrations[${index}]`,
      seenIds,
      diagnostics,
    );
    if (registration) registrations.push(registration);
  }

  const fallbackProperty = ownDataProperty(input, 'fallback');
  const fallback = validateRegistration<TContribution>(
    fallbackProperty.value,
    'fallback',
    seenIds,
    diagnostics,
  );

  if (diagnostics.length > 0 || !fallback) {
    throw new VisualResourceRegistryBootstrapError(diagnostics);
  }

  const publishedRegistrations = Object.freeze(
    [...registrations].sort((left, right) => left.id < right.id ? -1 : left.id > right.id ? 1 : 0),
  );
  const registrationsById = new Map(
    publishedRegistrations.map(registration => [registration.id, registration]),
  );

  return Object.freeze({
    resolve(candidate: unknown): VisualResourceResolution<TContribution> {
      const reference = extractReference(candidate);
      const registration = reference === undefined
        ? undefined
        : registrationsById.get(reference);
      if (registration) {
        return Object.freeze({ status: 'resolved', ...registration });
      }

      const denial: VisualResourceDenial = Object.freeze(reference === undefined
        ? {
            code: 'INVALID_VISUAL_RESOURCE_CANDIDATE',
            reason: 'The visual candidate is not a stable reference string or own data-property ref.',
          }
        : {
            code: 'UNKNOWN_VISUAL_REFERENCE_ID',
            reason: `Visual reference '${reference}' is not registered.`,
          });
      return Object.freeze({ status: 'fallback', ...fallback, diagnostic: denial });
    },
    listRegistrations: (): readonly VisualResourceRegistration<TContribution>[] =>
      publishedRegistrations,
  });
}
