import { captureAdmittedTree, type AdmissionValue } from './boundedAdmission.js';

/** JSON-compatible presentation values owned and interpreted by renderers. */
export type PresentationPrimitive = string | number | boolean | null;
export interface PresentationArray extends ReadonlyArray<PresentationValue> {}
export interface PresentationObject {
  readonly [property: string]: PresentationValue;
}
export type PresentationValue =
  | PresentationPrimitive
  | PresentationArray
  | PresentationObject;

export type PresentationValues = Readonly<Record<string, PresentationValue>>;

export interface PresentationTheme {
  readonly id: string;
  readonly base: PresentationValues;
  readonly appearances: Readonly<Record<string, PresentationValues>>;
}

export type PresentationRuleLevel = 'workflow' | 'step';

export interface PresentationRuleMatch {
  readonly identity?: string;
  readonly discriminator?: string;
}

export interface PresentationRule {
  readonly id: string;
  readonly level: PresentationRuleLevel;
  readonly workflowPath: readonly string[];
  readonly match?: PresentationRuleMatch;
  readonly values: PresentationValues;
}

export interface PresentationResolverInput {
  readonly themes: readonly PresentationTheme[];
  readonly rules: readonly PresentationRule[];
}

export interface PresentationInstanceDesign {
  readonly values: PresentationValues;
}

export interface PresentationResolutionInput {
  readonly themeId: string;
  readonly appearanceKey?: string;
  readonly workflowPath: readonly string[];
  readonly stepIdentity: string;
  readonly discriminator: string;
  readonly instanceDesign?: PresentationInstanceDesign;
}

export type PresentationDiagnosticCode =
  | 'INVALID_PRESENTATION_THEME'
  | 'DUPLICATE_PRESENTATION_THEME_ID'
  | 'INVALID_PRESENTATION_RULE'
  | 'DUPLICATE_PRESENTATION_RULE_ID'
  | 'UNKNOWN_PRESENTATION_ROLE'
  | 'UNSUPPORTED_PRESENTATION_VALUE'
  | 'ACCESSOR_PRESENTATION_VALUE'
  | 'NON_PLAIN_PRESENTATION_VALUES'
  | 'INVALID_PRESENTATION_RESOLUTION'
  | 'UNKNOWN_PRESENTATION_THEME';

export interface PresentationDiagnostic {
  readonly severity: 'error';
  readonly code: PresentationDiagnosticCode;
  readonly path: string;
  readonly message: string;
}

export interface ResolvedPresentation {
  readonly status: 'resolved';
  readonly presentation: PresentationValues;
}

export interface DiagnosticPresentation {
  readonly status: 'diagnostic';
  readonly diagnostic?: PresentationDiagnostic;
  readonly diagnostics?: readonly PresentationDiagnostic[];
}

export type PresentationResolution = ResolvedPresentation | DiagnosticPresentation;

export interface PresentationResolver {
  readonly resolve: (input: PresentationResolutionInput) => PresentationResolution;
}

export class PresentationResolverBootstrapError extends Error {
  readonly diagnostics: readonly PresentationDiagnostic[];

  constructor(diagnostics: readonly PresentationDiagnostic[]) {
    super('Presentation resolver bootstrap failed.');
    this.name = 'PresentationResolverBootstrapError';
    this.diagnostics = freezeDiagnostics(diagnostics);
    Object.freeze(this);
  }
}

interface OwnDataProperty {
  readonly present: boolean;
  readonly value: unknown;
  readonly accessor: boolean;
}

interface ValidatedTheme {
  readonly id: string;
  readonly base: PresentationValues;
  readonly appearances: Readonly<Record<string, PresentationValues>>;
}

interface ValidatedRule {
  readonly id: string;
  readonly level: PresentationRuleLevel;
  readonly workflowPath: readonly string[];
  readonly match?: Readonly<{ identity?: string; discriminator?: string }>;
  readonly values: PresentationValues;
}

const ALLOWED_ROLES = new Set([
  'content.color',
  'diagnostic.background',
  'diagnostic.color',
  'edge.stroke',
  'marker.fill',
  'marker.stroke',
  'node.background',
  'node.borderColor',
  'port.fill',
  'port.stroke',
  'region.background',
  'region.borderColor',
  'selection.outline',
  'title.color',
]);

function ownDataProperty(value: unknown, property: string): OwnDataProperty {
  if (value === null || (typeof value !== 'object' && typeof value !== 'function')) {
    return { present: false, value: undefined, accessor: false };
  }
  const descriptor = Object.getOwnPropertyDescriptor(value, property);
  if (!descriptor) return { present: false, value: undefined, accessor: false };
  return 'value' in descriptor
    ? { present: true, value: descriptor.value, accessor: false }
    : { present: true, value: undefined, accessor: true };
}

function isPlainRecord(value: unknown, allowNullPrototype = true): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || (allowNullPrototype && prototype === null);
}

function isNonBlankString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function diagnostic(
  code: PresentationDiagnosticCode,
  path: string,
  message: string,
): PresentationDiagnostic {
  return { severity: 'error', code, path, message };
}

function freezeDiagnostics(
  diagnostics: readonly PresentationDiagnostic[],
): readonly PresentationDiagnostic[] {
  return Object.freeze(diagnostics.map(item => Object.freeze({ ...item })));
}

function diagnosticResult(
  diagnostics: readonly PresentationDiagnostic[],
): DiagnosticPresentation {
  const published = freezeDiagnostics(diagnostics);
  return Object.freeze({
    status: 'diagnostic',
    ...(published.length === 1 ? { diagnostic: published[0] } : { diagnostics: published }),
  });
}

function sortedOwnStringKeys(value: object): readonly string[] {
  return Object.getOwnPropertyNames(value).sort((left, right) => left < right ? -1 : left > right ? 1 : 0);
}

const INVALID_PRESENTATION_VALUE = Symbol('invalid-presentation-value');

function snapshotJsonValue(value: unknown): PresentationValue | undefined {
  try {
    return captureAdmittedTree(value, '', {
      propertyPath: path => path,
      primitive: current => {
        if (current === null || typeof current === 'string' || typeof current === 'boolean') return current;
        if (typeof current === 'number' && Number.isFinite(current)) return current;
        if (typeof current !== 'object') throw INVALID_PRESENTATION_VALUE;
        return undefined;
      },
      container: (current, _path, _depth, active) => {
        if (active.has(current)) throw INVALID_PRESENTATION_VALUE;
        if (Array.isArray(current)) {
          if (Object.getOwnPropertySymbols(current).length > 0) throw INVALID_PRESENTATION_VALUE;
          for (const key of Object.getOwnPropertyNames(current)) {
            if (key === 'length') continue;
            const numericIndex = Number(key);
            if (!Number.isInteger(numericIndex) || numericIndex < 0 || String(numericIndex) !== key) throw INVALID_PRESENTATION_VALUE;
          }
          // Keep live length reads: authored array proxies may expose a changing length.
          return { source: current, target: [], get length(): number { return current.length; } };
        }
        if (!isPlainRecord(current) || Object.getOwnPropertySymbols(current).length > 0) throw INVALID_PRESENTATION_VALUE;
        // A fresh null-prototype object is an empty owned JSON record, not an authored value.
        const target = Object.create(null) as Record<string, AdmissionValue>;
        return { source: current, target, keys: sortedOwnStringKeys(current) };
      },
      read: (source, key) => {
        const property = ownDataProperty(source, key);
        if (!property.present || property.accessor) throw INVALID_PRESENTATION_VALUE;
        return property.value;
      },
      finish: Object.freeze,
    });
  } catch {
    return undefined;
  }
}

function validateValues(
  candidate: unknown,
  path: string,
  diagnostics: PresentationDiagnostic[],
): PresentationValues | undefined {
  if (!isPlainRecord(candidate)) {
    diagnostics.push(diagnostic(
      'NON_PLAIN_PRESENTATION_VALUES', path,
      `${path} must be a plain object containing renderer-owned presentation roles.`,
    ));
    return undefined;
  }

  const output = Object.create(null) as Record<string, PresentationValue>;
  for (const role of Object.getOwnPropertyNames(candidate)) {
    const rolePath = `${path}.${role}`;
    const property = ownDataProperty(candidate, role);
    if (property.accessor) {
      diagnostics.push(diagnostic(
        'ACCESSOR_PRESENTATION_VALUE', rolePath,
        `${rolePath} must be an own data property.`,
      ));
      continue;
    }
    if (!ALLOWED_ROLES.has(role)) {
      diagnostics.push(diagnostic(
        'UNKNOWN_PRESENTATION_ROLE', rolePath,
        `Presentation role '${role}' is not registered by the core renderer contract.`,
      ));
      continue;
    }
    const value = snapshotJsonValue(property.value);
    if (value === undefined) {
      diagnostics.push(diagnostic(
        'UNSUPPORTED_PRESENTATION_VALUE', rolePath,
        `${rolePath} must contain only finite JSON-compatible own data.`,
      ));
      continue;
    }
    output[role] = value;
  }
  if (Object.getOwnPropertySymbols(candidate).length > 0) {
    diagnostics.push(diagnostic(
      'UNSUPPORTED_PRESENTATION_VALUE', path,
      `${path} cannot contain symbol-keyed presentation values.`,
    ));
  }
  return Object.freeze(output);
}

function readArrayEntries(value: unknown): readonly unknown[] {
  if (!Array.isArray(value)) return [];
  const entries: unknown[] = [];
  for (let index = 0; index < value.length; index += 1) {
    entries.push(ownDataProperty(value, String(index)).value);
  }
  return entries;
}

function validatePath(value: unknown): readonly string[] | undefined {
  if (!Array.isArray(value) || value.length === 0) return undefined;
  const path: string[] = [];
  for (let index = 0; index < value.length; index += 1) {
    const segment = ownDataProperty(value, String(index));
    if (!segment.present || !isNonBlankString(segment.value)) return undefined;
    path.push(segment.value);
  }
  return Object.freeze(path);
}

function pathsEqual(left: readonly string[], right: readonly string[]): boolean {
  if (left.length !== right.length) return false;
  for (let index = 0; index < left.length; index += 1) {
    if (left[index] !== right[index]) return false;
  }
  return true;
}

function validateTheme(
  candidate: unknown,
  index: number,
  seenIds: Set<string>,
  diagnostics: PresentationDiagnostic[],
): ValidatedTheme | undefined {
  const path = `themes[${index}]`;
  if (!isPlainRecord(candidate, false)) {
    diagnostics.push(diagnostic('INVALID_PRESENTATION_THEME', path, `${path} must be a plain object.`));
    return undefined;
  }
  const id = ownDataProperty(candidate, 'id').value;
  let valid = true;
  if (!isNonBlankString(id)) {
    diagnostics.push(diagnostic('INVALID_PRESENTATION_THEME', `${path}.id`, `${path}.id must be a non-blank string.`));
    valid = false;
  } else if (seenIds.has(id)) {
    diagnostics.push(diagnostic('DUPLICATE_PRESENTATION_THEME_ID', `${path}.id`, `Theme '${id}' is already registered.`));
    valid = false;
  } else {
    seenIds.add(id);
  }

  const base = validateValues(ownDataProperty(candidate, 'base').value, `${path}.base`, diagnostics);
  const appearanceCandidate = ownDataProperty(candidate, 'appearances').value;
  const appearances = Object.create(null) as Record<string, PresentationValues>;
  if (!isPlainRecord(appearanceCandidate)) {
    diagnostics.push(diagnostic('INVALID_PRESENTATION_THEME', `${path}.appearances`, `${path}.appearances must be a plain object.`));
    valid = false;
  } else {
    for (const key of sortedOwnStringKeys(appearanceCandidate)) {
      const property = ownDataProperty(appearanceCandidate, key);
      if (property.accessor) {
        diagnostics.push(diagnostic('INVALID_PRESENTATION_THEME', `${path}.appearances.${key}`, 'Appearance entries must be own data properties.'));
        valid = false;
        continue;
      }
      const values = validateValues(property.value, `${path}.appearances.${key}`, diagnostics);
      if (values) appearances[key] = values;
    }
    if (Object.getOwnPropertySymbols(appearanceCandidate).length > 0) {
      diagnostics.push(diagnostic(
        'UNSUPPORTED_PRESENTATION_VALUE', `${path}.appearances`,
        `${path}.appearances cannot contain symbol-keyed entries.`,
      ));
      valid = false;
    }
  }
  if (!base) valid = false;
  if (!valid || !isNonBlankString(id) || !base) return undefined;
  return Object.freeze({ id, base, appearances: Object.freeze(appearances) });
}

function validateMatch(value: unknown): ValidatedRule['match'] | undefined {
  if (value === undefined) return undefined;
  if (!isPlainRecord(value, false)) return undefined;
  const identity = ownDataProperty(value, 'identity').value;
  const discriminator = ownDataProperty(value, 'discriminator').value;
  if (identity !== undefined && !isNonBlankString(identity)) return undefined;
  if (discriminator !== undefined && !isNonBlankString(discriminator)) return undefined;
  if (identity === undefined && discriminator === undefined) return undefined;
  return Object.freeze({
    ...(isNonBlankString(identity) ? { identity } : {}),
    ...(isNonBlankString(discriminator) ? { discriminator } : {}),
  });
}

function validateRule(
  candidate: unknown,
  index: number,
  seenIds: Set<string>,
  diagnostics: PresentationDiagnostic[],
): ValidatedRule | undefined {
  const path = `rules[${index}]`;
  if (!isPlainRecord(candidate, false)) {
    diagnostics.push(diagnostic('INVALID_PRESENTATION_RULE', path, `${path} must be a plain object.`));
    return undefined;
  }
  const id = ownDataProperty(candidate, 'id').value;
  const level = ownDataProperty(candidate, 'level').value;
  const workflowPath = validatePath(ownDataProperty(candidate, 'workflowPath').value);
  const rawMatch = ownDataProperty(candidate, 'match').value;
  const match = validateMatch(rawMatch);
  let valid = true;

  if (!isNonBlankString(id)) {
    diagnostics.push(diagnostic('INVALID_PRESENTATION_RULE', `${path}.id`, `${path}.id must be a non-blank string.`));
    valid = false;
  } else if (seenIds.has(id)) {
    diagnostics.push(diagnostic('DUPLICATE_PRESENTATION_RULE_ID', `${path}.id`, `Rule '${id}' is already registered.`));
    valid = false;
  } else {
    seenIds.add(id);
  }
  if (level !== 'workflow' && level !== 'step') {
    diagnostics.push(diagnostic('INVALID_PRESENTATION_RULE', `${path}.level`, `${path}.level must be 'workflow' or 'step'.`));
    valid = false;
  }
  if (!workflowPath) {
    diagnostics.push(diagnostic('INVALID_PRESENTATION_RULE', `${path}.workflowPath`, `${path}.workflowPath must contain non-blank string segments.`));
    valid = false;
  }
  if (level === 'step' && !match) {
    diagnostics.push(diagnostic('INVALID_PRESENTATION_RULE', `${path}.match`, `${path}.match must select an identity or discriminator.`));
    valid = false;
  }
  if (rawMatch !== undefined && !match) {
    if (level !== 'step') {
      diagnostics.push(diagnostic('INVALID_PRESENTATION_RULE', `${path}.match`, `${path}.match is malformed.`));
    }
    valid = false;
  } else if (level === 'workflow' && match) {
    diagnostics.push(diagnostic(
      'INVALID_PRESENTATION_RULE', `${path}.match`,
      `${path}.match is supported only for step-level rules.`,
    ));
    valid = false;
  }
  const values = validateValues(ownDataProperty(candidate, 'values').value, `${path}.values`, diagnostics);
  if (!values) valid = false;
  if (!valid || !isNonBlankString(id) || (level !== 'workflow' && level !== 'step') || !workflowPath || !values) {
    return undefined;
  }
  return Object.freeze({ id, level, workflowPath, ...(match ? { match } : {}), values });
}

function applyValues(target: Record<string, PresentationValue>, values: PresentationValues): void {
  for (const role of sortedOwnStringKeys(values)) target[role] = values[role];
}

interface ValidatedResolutionInput {
  readonly themeId: string;
  readonly appearanceKey?: string;
  readonly workflowPath: readonly string[];
  readonly stepIdentity: string;
  readonly discriminator: string;
  readonly instanceDesign?: unknown;
}

function validateResolutionInput(
  input: PresentationResolutionInput,
): ValidatedResolutionInput | DiagnosticPresentation {
  const diagnostics: PresentationDiagnostic[] = [];
  const theme = ownDataProperty(input, 'themeId');
  const appearance = ownDataProperty(input, 'appearanceKey');
  const workflowPathProperty = ownDataProperty(input, 'workflowPath');
  const identity = ownDataProperty(input, 'stepIdentity');
  const discriminator = ownDataProperty(input, 'discriminator');
  const instance = ownDataProperty(input, 'instanceDesign');
  const workflowPath = workflowPathProperty.accessor
    ? undefined
    : validatePath(workflowPathProperty.value);

  if (theme.accessor || !isNonBlankString(theme.value)) {
    diagnostics.push(diagnostic('INVALID_PRESENTATION_RESOLUTION', 'themeId', 'themeId must be an own non-blank string data property.'));
  }
  if (appearance.accessor || (appearance.present && appearance.value !== undefined && !isNonBlankString(appearance.value))) {
    diagnostics.push(diagnostic('INVALID_PRESENTATION_RESOLUTION', 'appearanceKey', 'appearanceKey must be an own non-blank string data property when present.'));
  }
  if (!workflowPath) {
    diagnostics.push(diagnostic('INVALID_PRESENTATION_RESOLUTION', 'workflowPath', 'workflowPath must be an own non-empty array of non-blank strings.'));
  }
  if (identity.accessor || !isNonBlankString(identity.value)) {
    diagnostics.push(diagnostic('INVALID_PRESENTATION_RESOLUTION', 'stepIdentity', 'stepIdentity must be an own non-blank string data property.'));
  }
  if (discriminator.accessor || !isNonBlankString(discriminator.value)) {
    diagnostics.push(diagnostic('INVALID_PRESENTATION_RESOLUTION', 'discriminator', 'discriminator must be an own non-blank string data property.'));
  }
  if (instance.accessor) {
    diagnostics.push(diagnostic('INVALID_PRESENTATION_RESOLUTION', 'instanceDesign', 'instanceDesign must be an own data property when present.'));
  }
  if (diagnostics.length > 0 || !isNonBlankString(theme.value) || !workflowPath
    || !isNonBlankString(identity.value) || !isNonBlankString(discriminator.value)) {
    return diagnosticResult(diagnostics);
  }
  return Object.freeze({
    themeId: theme.value,
    ...(isNonBlankString(appearance.value) ? { appearanceKey: appearance.value } : {}),
    workflowPath,
    stepIdentity: identity.value,
    discriminator: discriminator.value,
    ...(instance.present ? { instanceDesign: instance.value } : {}),
  });
}

function ruleMatches(rule: ValidatedRule, input: ValidatedResolutionInput): boolean {
  if (!pathsEqual(rule.workflowPath, input.workflowPath)) return false;
  if (rule.level === 'workflow') return true;
  if (!rule.match) return false;
  return (rule.match.identity === undefined || rule.match.identity === input.stepIdentity)
    && (rule.match.discriminator === undefined || rule.match.discriminator === input.discriminator);
}

/** Validates complete configuration before publishing an immutable presentation resolver. */
export function bootstrapPresentationResolver(input: PresentationResolverInput): PresentationResolver {
  const diagnostics: PresentationDiagnostic[] = [];
  const themes: ValidatedTheme[] = [];
  const themeIds = new Set<string>();
  const themesProperty = ownDataProperty(input, 'themes');
  if (themesProperty.accessor || !Array.isArray(themesProperty.value)) {
    diagnostics.push(diagnostic('INVALID_PRESENTATION_THEME', 'themes', 'themes must be an own array data property.'));
  }
  for (const [index, candidate] of readArrayEntries(themesProperty.value).entries()) {
    const theme = validateTheme(candidate, index, themeIds, diagnostics);
    if (theme) themes.push(theme);
  }

  const rules: ValidatedRule[] = [];
  const ruleIds = new Set<string>();
  const rulesProperty = ownDataProperty(input, 'rules');
  if (rulesProperty.accessor || !Array.isArray(rulesProperty.value)) {
    diagnostics.push(diagnostic('INVALID_PRESENTATION_RULE', 'rules', 'rules must be an own array data property.'));
  }
  for (const [index, candidate] of readArrayEntries(rulesProperty.value).entries()) {
    const rule = validateRule(candidate, index, ruleIds, diagnostics);
    if (rule) rules.push(rule);
  }
  if (diagnostics.length > 0) throw new PresentationResolverBootstrapError(diagnostics);

  themes.sort((left, right) => left.id < right.id ? -1 : left.id > right.id ? 1 : 0);
  rules.sort((left, right) => left.id < right.id ? -1 : left.id > right.id ? 1 : 0);
  const themesById = new Map(themes.map(theme => [theme.id, theme] as const));
  const workflowRules = rules.filter(rule => rule.level === 'workflow');
  const stepRules = rules.filter(rule => rule.level === 'step');

  const resolver: PresentationResolver = Object.freeze({
    resolve: (resolutionInput: PresentationResolutionInput): PresentationResolution => {
      const validated = validateResolutionInput(resolutionInput);
      if ('status' in validated) return validated;
      const theme = themesById.get(validated.themeId);
      if (!theme) {
        return diagnosticResult([diagnostic(
          'UNKNOWN_PRESENTATION_THEME', 'themeId',
          `Presentation theme '${validated.themeId}' is not registered.`,
        )]);
      }

      const presentation = Object.create(null) as Record<string, PresentationValue>;
      applyValues(presentation, theme.base);
      if (validated.appearanceKey !== undefined) {
        const appearance = ownDataProperty(theme.appearances, validated.appearanceKey);
        if (appearance.present) applyValues(presentation, appearance.value as PresentationValues);
      }
      for (const rule of workflowRules) if (ruleMatches(rule, validated)) applyValues(presentation, rule.values);
      for (const rule of stepRules) if (ruleMatches(rule, validated)) applyValues(presentation, rule.values);

      const instance = validated.instanceDesign;
      if (instance !== undefined) {
        const instanceDiagnostics: PresentationDiagnostic[] = [];
        const values = isPlainRecord(instance, false)
          ? validateValues(ownDataProperty(instance, 'values').value, 'instanceDesign.values', instanceDiagnostics)
          : undefined;
        if (!isPlainRecord(instance, false)) {
          instanceDiagnostics.push(diagnostic('NON_PLAIN_PRESENTATION_VALUES', 'instanceDesign', 'instanceDesign must be a plain object.'));
        }
        if (instanceDiagnostics.length > 0 || !values) return diagnosticResult(instanceDiagnostics);
        applyValues(presentation, values);
      }

      const canonical = Object.create(null) as Record<string, PresentationValue>;
      for (const role of sortedOwnStringKeys(presentation)) canonical[role] = presentation[role];
      return Object.freeze({ status: 'resolved', presentation: Object.freeze(canonical) });
    },
  });
  return resolver;
}
