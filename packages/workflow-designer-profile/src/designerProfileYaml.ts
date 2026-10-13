import { qaPipelineObserver, endQaPipelinePhase } from './qaPipelineObservation.js';
import { freezeProfileSnapshot as deepFreeze } from './profileBoundaryTraversal.js';
import {
  CST,
  Lexer,
  Parser,
  isAlias,
  isMap,
  isScalar,
  isSeq,
  parseDocument,
  stringify,
  type ParsedNode,
  type Scalar,
  type ScalarTag,
  type Tags,
} from 'yaml';

import { DESIGNER_DIAGNOSTIC_SCHEMA_VERSION, DESIGNER_PROFILE_SCHEMA_VERSION } from './protocolVersions.js';
import {
  DESIGNER_PROFILE_LIMITS,
  DesignerProfileValidationError,
  DesignerThemeInheritanceError,
  compareDesignerDiagnostics,
  compileDesignerProfile,
  createDesignerProfileVersionUnsupportedDiagnostic,
  preflightDesignerProfileSchemaVersion,
  designerThemeStyleDiagnostics,
  type CompiledDesignerProfile,
  type DesignerDiagnostic,
  type DesignerDiagnosticCode,
  type DesignerProfile,
  type DesignerProfileJsonPrimitive,
  type DesignerProfileJsonValue,
  type DesignerProfileValidationErrorCode,
} from './designerProfile.js';

export interface DesignerProfileImportPreview {
  readonly sourceSchemaVersion: number;
  readonly targetSchemaVersion: typeof DESIGNER_PROFILE_SCHEMA_VERSION;
  readonly profile: CompiledDesignerProfile;
  readonly diagnostics: readonly DesignerDiagnostic[];
}

export interface DesignerProfileImportSuccess {
  readonly ok: true;
  readonly preview: DesignerProfileImportPreview;
  readonly diagnostics: readonly DesignerDiagnostic[];
}

export interface DesignerProfileImportFailure {
  readonly ok: false;
  readonly preview?: never;
  readonly diagnostics: readonly DesignerDiagnostic[];
}

export type DesignerProfileImportResult =
  | DesignerProfileImportSuccess
  | DesignerProfileImportFailure;

type PendingDiagnostic = Readonly<{
  code: DesignerDiagnosticCode;
  path: string;
  safeMessage: string;
  safeDetails?: Readonly<Record<string, DesignerProfileJsonValue>>;
}>;

type MutableJson =
  | DesignerProfileJsonPrimitive
  | MutableJson[]
  | { [key: string]: MutableJson };

// Upstream scalar resolution is receiver-free; do not retain a namespace-method call.
const resolveYamlScalar = CST.resolveAsScalar;

const decoder = new TextDecoder('utf-8', { fatal: true });
const encoder = new TextEncoder();
const issuedPreviews = new WeakSet<DesignerProfileImportPreview>();
const typedArrayPrototype = Object.getPrototypeOf(Uint8Array.prototype) as object;
const typedArrayTag = Object.getOwnPropertyDescriptor(
  typedArrayPrototype,
  Symbol.toStringTag,
)!.get!;
const typedArrayByteLength = Object.getOwnPropertyDescriptor(
  typedArrayPrototype,
  'byteLength',
)!.get!;
const typedArrayByteOffset = Object.getOwnPropertyDescriptor(
  typedArrayPrototype,
  'byteOffset',
)!.get!;
const typedArrayBuffer = Object.getOwnPropertyDescriptor(
  typedArrayPrototype,
  'buffer',
)!.get!;
const typedArraySet = Uint8Array.prototype.set;
const own = Object.prototype.hasOwnProperty;
const PATH_TEXT_LIMIT = 4_096;
// Root node plus the four non-captured v1 root fields and three metadata fields.
const MAX_PROFILE_TREE_ITEMS = DESIGNER_PROFILE_LIMITS.maxItems + 8;

const V0_FIELDS: Readonly<Record<string, true>> = Object.freeze({
  schemaVersion: true,
  id: true,
  name: true,
  activeThemeId: true,
  themes: true,
  tokens: true,
  shapes: true,
  nodeRules: true,
  connectivityRules: true,
  canvas: true,
  sampleWorkflows: true,
});

const CORE_TAGS: Readonly<Record<string, true>> = Object.freeze({
  'tag:yaml.org,2002:null': true,
  'tag:yaml.org,2002:bool': true,
  'tag:yaml.org,2002:int': true,
  'tag:yaml.org,2002:float': true,
  'tag:yaml.org,2002:str': true,
  'tag:yaml.org,2002:map': true,
  'tag:yaml.org,2002:seq': true,
});

const FORBIDDEN_PORTABLE_FIELDS: Readonly<Record<string, true>> = Object.freeze({
  callback: true,
  callbacks: true,
  component: true,
  components: true,
  css: true,
  function: true,
  functions: true,
  hostclass: true,
  hostcode: true,
  hostcodes: true,
  hostclasses: true,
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

const ROOT_REGISTRIES: Readonly<Record<string, true>> = Object.freeze({
  shapes: true,
  themes: true,
  tokens: true,
});

const CAPTURED_ROOT_FIELDS: Readonly<Record<string, true>> = Object.freeze({
  canvas: true,
  connectivityRules: true,
  nodeRules: true,
  sampleWorkflows: true,
  shapes: true,
  themes: true,
  tokens: true,
});

type PathReference = Readonly<{
  parent?: PathReference;
  property?: string;
  index?: number;
}>;

const ROOT_PATH: PathReference = Object.freeze({});

const propertyPathReference = (parent: PathReference, property: string): PathReference => ({
  parent,
  property,
});

const indexPathReference = (parent: PathReference, index: number): PathReference => ({
  parent,
  index,
});

const materializePath = (reference: PathReference): string => {
  const segments: PathReference[] = [];
  let cursor: PathReference | undefined = reference;
  while (cursor?.parent !== undefined) {
    segments.push(cursor);
    cursor = cursor.parent;
  }
  let path = '$';
  for (let index = segments.length - 1; index >= 0 && path.length < PATH_TEXT_LIMIT; index -= 1) {
    const segment = segments[index]!;
    if (segment.property === undefined) {
      const encodedIndex = `[${segment.index}]`;
      path += encodedIndex.slice(0, PATH_TEXT_LIMIT - path.length);
      continue;
    }
    path += '["'.slice(0, PATH_TEXT_LIMIT - path.length);
    for (
      let offset = 0;
      offset < segment.property.length && path.length < PATH_TEXT_LIMIT;
    ) {
      const first = segment.property.charCodeAt(offset);
      const width = first >= 0xd800
        && first <= 0xdbff
        && offset + 1 < segment.property.length
        && segment.property.charCodeAt(offset + 1) >= 0xdc00
        && segment.property.charCodeAt(offset + 1) <= 0xdfff
        ? 2
        : 1;
      const encodedCharacter = JSON.stringify(segment.property.slice(offset, offset + width))
        .slice(1, -1);
      path += encodedCharacter.slice(0, PATH_TEXT_LIMIT - path.length);
      offset += width;
    }
    if (path.length < PATH_TEXT_LIMIT) {
      path += '"]'.slice(0, PATH_TEXT_LIMIT - path.length);
    }
  }
  return path;
};

type StreamCollectionItem = Readonly<{
  start: readonly Readonly<{ type: string }>[];
  explicitKey?: true;
  key?: unknown;
  sep?: unknown;
  value?: unknown;
}>;

type StreamCollection = Readonly<{
  type: 'block-map' | 'block-seq' | 'flow-collection';
  items: readonly StreamCollectionItem[];
}>;

const boundedPath = (path: string): string => {
  if (path.length <= PATH_TEXT_LIMIT) return path;
  const finalUnit = path.charCodeAt(PATH_TEXT_LIMIT - 1);
  const nextUnit = path.charCodeAt(PATH_TEXT_LIMIT);
  const boundarySplitsSurrogatePair = finalUnit >= 0xd800
    && finalUnit <= 0xdbff
    && nextUnit >= 0xdc00
    && nextUnit <= 0xdfff;
  return path.slice(0, boundarySplitsSurrogatePair ? PATH_TEXT_LIMIT - 1 : PATH_TEXT_LIMIT);
};

const propertyPath = (base: string, key: string): string =>
  boundedPath(`${base}[${JSON.stringify(key)}]`);

const indexPath = (base: string, index: number): string => boundedPath(`${base}[${index}]`);

const numberBytes = new ArrayBuffer(8);
const numberView = new DataView(numberBytes);

const finiteNumberParts = (value: number): Readonly<{
  negative: boolean;
  coefficient: bigint;
  binaryExponent: number;
}> => {
  numberView.setFloat64(0, value, false);
  const bits = numberView.getBigUint64(0, false);
  const exponentBits = Number((bits >> 52n) & 0x7ffn);
  const fraction = bits & 0x000f_ffff_ffff_ffffn;
  return {
    negative: (bits >> 63n) === 1n,
    coefficient: exponentBits === 0 ? fraction : (1n << 52n) | fraction,
    binaryExponent: exponentBits === 0 ? -1_074 : exponentBits - 1_075,
  };
};

const exactFiniteNumberText = (value: number): string => {
  if (Object.is(value, -0)) return '-0';
  if (value === 0) return '0';
  const { negative, coefficient: initialCoefficient, binaryExponent: initialExponent } =
    finiteNumberParts(value);
  let coefficient = initialCoefficient;
  let binaryExponent = initialExponent;
  while (binaryExponent < 0 && (coefficient & 1n) === 0n) {
    coefficient >>= 1n;
    binaryExponent += 1;
  }
  let text: string;
  if (binaryExponent >= 0) {
    text = (coefficient << BigInt(binaryExponent)).toString();
  } else {
    const decimalPlaces = -binaryExponent;
    const digits = (coefficient * (5n ** BigInt(decimalPlaces))).toString()
      .padStart(decimalPlaces + 1, '0');
    text = `${digits.slice(0, -decimalPlaces)}.${digits.slice(-decimalPlaces)}`;
  }
  return negative ? `-${text}` : text;
};

const exactNumberStringify = (node: Scalar): string => {
  const value = node.value;
  return typeof value === 'number' && Number.isFinite(value)
    ? exactFiniteNumberText(value)
    : String(value);
};

const exactNumberTags = (tags: Tags): Tags => tags.map(tag =>
  typeof tag !== 'string'
  && (tag.tag === 'tag:yaml.org,2002:int' || tag.tag === 'tag:yaml.org,2002:float')
    ? { ...tag, stringify: exactNumberStringify } as ScalarTag
    : tag);

const DECIMAL_NUMBER = /^([+-]?)(?:(\d+)(?:\.(\d*))?|\.(\d+))(?:[eE]([+-]?\d+))?$/u;

const decimalSourceEqualsNumber = (source: string, value: number): boolean => {
  const match = DECIMAL_NUMBER.exec(source);
  if (match === null) return false;
  const negative = match[1] === '-';
  const integerDigits = match[2] ?? '';
  const fractionDigits = match[3] ?? match[4] ?? '';
  const coefficientText = `${integerDigits}${fractionDigits}`.replace(/^0+/u, '') || '0';
  const coefficient = BigInt(coefficientText);
  if (coefficient === 0n) {
    return value === 0 && Object.is(value, -0) === negative;
  }
  if (value === 0 || (value < 0) !== negative) return false;
  const explicitExponent = match[5] === undefined ? 0 : Number(match[5]);
  if (!Number.isSafeInteger(explicitExponent)) return false;
  const decimalExponent = explicitExponent - fractionDigits.length;
  const decimalMagnitude = coefficientText.length + decimalExponent;
  if (decimalMagnitude < -323 || decimalMagnitude > 309) return false;

  let sourceNumerator = coefficient;
  let sourceDenominator = 1n;
  if (decimalExponent >= 0) {
    sourceNumerator *= 10n ** BigInt(decimalExponent);
  } else {
    sourceDenominator = 10n ** BigInt(-decimalExponent);
  }

  const numberParts = finiteNumberParts(Math.abs(value));
  let numberNumerator = numberParts.coefficient;
  let numberDenominator = 1n;
  if (numberParts.binaryExponent >= 0) {
    numberNumerator <<= BigInt(numberParts.binaryExponent);
  } else {
    numberDenominator <<= BigInt(-numberParts.binaryExponent);
  }
  return sourceNumerator * numberDenominator === numberNumerator * sourceDenominator;
};

const normalizedField = (key: string): string =>
  key.replace(/[\p{P}\p{S}\p{Z}\s]+/gu, '').toLowerCase();

const isForbiddenPortableField = (key: string): boolean =>
  FORBIDDEN_PORTABLE_FIELDS[normalizedField(key)] === true;


const validationFailure = (
  code: DesignerProfileValidationErrorCode,
  path: string,
  message: string,
): never => {
  throw new DesignerProfileValidationError(code, boundedPath(path), message);
};

const assertPortableFields = (root: unknown): void => {
  if (root === null || typeof root !== 'object') return;
  const pending: Array<Readonly<{
    value: object;
    path: PathReference;
    registryIdentifiers: boolean;
  }>> = [{ value: root, path: ROOT_PATH, registryIdentifiers: false }];
  const seenContexts = new WeakMap<object, number>();
  let items = 0;

  while (pending.length > 0) {
    const { value, path, registryIdentifiers } = pending.pop()!;
    const contextFlag = registryIdentifiers ? 1 : 2;
    const seen = seenContexts.get(value) ?? 0;
    if ((seen & contextFlag) !== 0) continue;
    seenContexts.set(value, seen | contextFlag);
    let keys: readonly PropertyKey[];
    try {
      keys = Reflect.ownKeys(value);
    } catch {
      return;
    }
    const stringKeys = keys.filter((key): key is string => typeof key === 'string').sort();
    for (const key of stringKeys) {
      if (Array.isArray(value) && key === 'length') continue;
      const childPath = Array.isArray(value) && /^(?:0|[1-9]\d*)$/.test(key)
        ? indexPathReference(path, Number(key))
        : propertyPathReference(path, key);
      if (!Array.isArray(value) && !registryIdentifiers && isForbiddenPortableField(key)) {
        validationFailure(
          'DESIGNER_PROFILE_PORTABLE_FIELD_FORBIDDEN',
          materializePath(childPath),
          'Field is not allowed in a portable DesignerProfile.',
        );
      }
      let descriptor: PropertyDescriptor | undefined;
      try {
        descriptor = Object.getOwnPropertyDescriptor(value, key);
      } catch {
        continue;
      }
      if (descriptor === undefined || !('value' in descriptor)) continue;
      const child: unknown = descriptor.value;
      items += 1;
      if (items > MAX_PROFILE_TREE_ITEMS) return;
      if (child !== null && typeof child === 'object') {
        pending.push({
          value: child,
          path: childPath,
          registryIdentifiers: path === ROOT_PATH && ROOT_REGISTRIES[key] === true,
        });
      }
    }
  }
};

const utf8ByteLengthOver = (value: string, remaining: number): number => {
  let byteLength = 0;
  for (let index = 0; index < value.length; index += 1) {
    const codeUnit = value.charCodeAt(index);
    if (codeUnit <= 0x7f) {
      byteLength += 1;
    } else if (codeUnit <= 0x7ff) {
      byteLength += 2;
    } else if (
      codeUnit >= 0xd800
      && codeUnit <= 0xdbff
      && index + 1 < value.length
      && value.charCodeAt(index + 1) >= 0xdc00
      && value.charCodeAt(index + 1) <= 0xdfff
    ) {
      byteLength += 4;
      index += 1;
    } else {
      byteLength += 3;
    }
    if (byteLength > remaining) return byteLength;
  }
  return byteLength;
};

const assertCanonicalYamlCanFit = (root: CompiledDesignerProfile): void => {
  const pending: unknown[] = [root];
  let minimumBytes = 0;
  while (pending.length > 0) {
    const value = pending.pop();
    if (typeof value === 'string') {
      minimumBytes += utf8ByteLengthOver(
        value,
        DESIGNER_PROFILE_LIMITS.maxYamlBytes - minimumBytes,
      );
    } else if (typeof value === 'number') {
      minimumBytes += exactFiniteNumberText(value).length;
    } else if (Array.isArray(value)) {
      for (let index = value.length - 1; index >= 0; index -= 1) pending.push(value[index]);
    } else if (value !== null && typeof value === 'object') {
      const record = value as Readonly<Record<string, unknown>>;
      for (const key of Object.keys(record)) {
        minimumBytes += utf8ByteLengthOver(
          key,
          DESIGNER_PROFILE_LIMITS.maxYamlBytes - minimumBytes,
        );
        pending.push(record[key]);
        if (minimumBytes > DESIGNER_PROFILE_LIMITS.maxYamlBytes) break;
      }
    }
    if (minimumBytes > DESIGNER_PROFILE_LIMITS.maxYamlBytes) {
      validationFailure(
        'DESIGNER_PROFILE_YAML_SIZE_LIMIT_EXCEEDED',
        '$',
        'Canonical DesignerProfile YAML exceeds its fixed byte limit.',
      );
    }
  }
};

const intrinsicUint8ArrayByteLength = (source: Uint8Array): number | undefined => {
  try {
    if (typedArrayTag.call(source) !== 'Uint8Array') return undefined;
    return typedArrayByteLength.call(source) as number;
  } catch {
    return undefined;
  }
};

const snapshotUint8Array = (source: Uint8Array, byteLength: number): Uint8Array | undefined => {
  try {
    const byteOffset = typedArrayByteOffset.call(source) as number;
    const buffer = typedArrayBuffer.call(source) as ArrayBufferLike;
    const fixedView = new Uint8Array(buffer, byteOffset, byteLength);
    const bytes = new Uint8Array(byteLength);
    typedArraySet.call(bytes, fixedView);
    return bytes;
  } catch {
    return undefined;
  }
};

const diagnosticFromPending = (pending: PendingDiagnostic, index: number): DesignerDiagnostic =>
  deepFreeze({
    schemaVersion: DESIGNER_DIAGNOSTIC_SCHEMA_VERSION,
    id: `designer:profile:${pending.code.toLowerCase()}:${String(index).padStart(4, '0')}`,
    code: pending.code,
    severity: 'error' as const,
    phase: 'profile' as const,
    workflowPath: [],
    sourcePath: [boundedPath(pending.path)],
    safeMessage: pending.safeMessage,
    safeDetails: pending.safeDetails ?? {},
  });

const pendingOrder = (left: PendingDiagnostic, right: PendingDiagnostic): number => {
  const leftOffset = left.safeDetails?.startOffset;
  const rightOffset = right.safeDetails?.startOffset;
  const numericLeftOffset = typeof leftOffset === 'number' ? leftOffset : Number.POSITIVE_INFINITY;
  const numericRightOffset = typeof rightOffset === 'number' ? rightOffset : Number.POSITIVE_INFINITY;
  if (numericLeftOffset !== numericRightOffset) return numericLeftOffset - numericRightOffset;
  if (left.code < right.code) return -1;
  if (left.code > right.code) return 1;
  if (left.path < right.path) return -1;
  if (left.path > right.path) return 1;
  return 0;
};

const failure = (diagnostics: readonly DesignerDiagnostic[]): DesignerProfileImportFailure =>
  deepFreeze({ ok: false as const, diagnostics: [...diagnostics].sort(compareDesignerDiagnostics) });

const pendingFailure = (pending: readonly PendingDiagnostic[]): DesignerProfileImportFailure => {
  const diagnostics = [...pending]
    .sort(pendingOrder)
    .slice(0, DESIGNER_PROFILE_LIMITS.maxDiagnostics)
    .map(diagnosticFromPending);
  return failure(diagnostics);
};

const validationDiagnostic = (error: DesignerProfileValidationError): DesignerDiagnostic => {
  const inheritanceDetails = error instanceof DesignerThemeInheritanceError
    ? {
        involvedThemeIds: error.involvedThemeIds
          .slice(0, DESIGNER_PROFILE_LIMITS.maxThemes + 1)
          .map(boundedPath),
        inheritancePath: error.inheritancePath
          .slice(0, DESIGNER_PROFILE_LIMITS.maxThemes + 1)
          .map(boundedPath),
      }
    : undefined;
  return diagnosticFromPending({
    code: error.code,
    path: error.path,
    safeMessage: error.message,
    ...(inheritanceDetails === undefined ? {} : { safeDetails: inheritanceDetails }),
  }, 0);
};

const malformedFailure = (): DesignerProfileImportFailure => pendingFailure([{
  code: 'DESIGNER_PROFILE_YAML_MALFORMED',
  path: '$',
  safeMessage: 'Designer profile YAML is malformed.',
}]);

const scalarKey = (node: unknown): string | undefined =>
  isScalar(node) && typeof node.value === 'string' ? node.value : undefined;

const CST_NODE_TYPES: Readonly<Record<string, true>> = Object.freeze({
  alias: true,
  scalar: true,
  'single-quoted-scalar': true,
  'double-quoted-scalar': true,
  'block-scalar': true,
  'block-map': true,
  'block-seq': true,
  'flow-collection': true,
});

const isStreamCollection = (token: Readonly<{ type: string }>): token is StreamCollection =>
  token.type === 'block-map' || token.type === 'block-seq' || token.type === 'flow-collection';

const isStreamCollectionEntry = (
  collection: StreamCollection,
  item: StreamCollectionItem,
): boolean => collection.type === 'block-map'
  ? item.explicitKey === true || own.call(item, 'key') || own.call(item, 'sep')
  : collection.type === 'block-seq'
    ? own.call(item, 'value') || item.start[0]?.type === 'seq-item-ind'
    : own.call(item, 'key')
      || own.call(item, 'sep')
      || own.call(item, 'value')
      || item.start[0]?.type === 'explicit-key-ind';

const preflightYamlStream = (text: string): readonly PendingDiagnostic[] => {
  const lexer = new Lexer();
  const parser = new Parser();
  const observedCollectionSizes = new WeakMap<object, number>();
  const countedCollectionItems = new WeakSet<object>();
  const scaffoldCollectionItems = new WeakSet<object>();
  const scaffoldCollections = new WeakSet<object>();
  const scaffoldRootFields: Record<string, true> = Object.create(null);
  const scaffoldMetadataFields: Record<string, true> = Object.create(null);
  const inspectedScalars = new WeakSet<object>();
  let rootCollection: StreamCollection | undefined;
  let documentCount = 0;
  let collectionItems = 0;
  let scaffoldItems = 0;
  let streamFailure: PendingDiagnostic | undefined;

  const depthDiagnostic = (): PendingDiagnostic => ({
    code: 'DESIGNER_PROFILE_DEPTH_LIMIT_EXCEEDED',
    path: '$',
    safeMessage: 'Designer profile exceeds its fixed nesting-depth limit.',
  });
  const itemDiagnostic = (): PendingDiagnostic => ({
    code: 'DESIGNER_PROFILE_ITEM_LIMIT_EXCEEDED',
    path: '$',
    safeMessage: 'Designer profile exceeds its fixed decoded-item limit.',
  });
  const scalarDiagnostic = (offset: number): PendingDiagnostic => ({
    code: 'DESIGNER_PROFILE_STRING_LIMIT_EXCEEDED',
    path: `$@${offset}`,
    safeMessage: 'YAML scalar exceeds the fixed decoded-string limit.',
    safeDetails: { startOffset: offset },
  });
  const exceedsDepthLimit = (): boolean => {
    let nodeCount = 0;
    for (const token of parser.stack) {
      if (CST_NODE_TYPES[token.type] === true) nodeCount += 1;
    }
    return nodeCount > DESIGNER_PROFILE_LIMITS.maxDepth + 1;
  };
  const markScaffoldItem = (item: StreamCollectionItem): void => {
    if (scaffoldCollectionItems.has(item)) return;
    scaffoldCollectionItems.add(item);
    scaffoldItems += 1;
  };
  const streamScalarText = (token: unknown): string | undefined => {
    if (token === null || typeof token !== 'object' || !('type' in token)) return undefined;
    const scalar = token as Readonly<{ type: string }>;
    if (
      scalar.type !== 'scalar'
      && scalar.type !== 'single-quoted-scalar'
      && scalar.type !== 'double-quoted-scalar'
      && scalar.type !== 'block-scalar'
    ) {
      return undefined;
    }
    try {
      return resolveYamlScalar(token as CST.Token, true, () => undefined)?.value;
    } catch {
      return undefined;
    }
  };
  const inspectScalarToken = (token: unknown): void => {
    if (
      streamFailure !== undefined
      || token === null
      || typeof token !== 'object'
      || inspectedScalars.has(token)
      || !('type' in token)
    ) {
      return;
    }
    const scalar = token as Readonly<{ type: string; offset?: unknown }>;
    const value = streamScalarText(token);
    if (value === undefined) return;
    inspectedScalars.add(token);
    if (value.length > DESIGNER_PROFILE_LIMITS.maxStringLength) {
      streamFailure = scalarDiagnostic(typeof scalar.offset === 'number' ? scalar.offset : 0);
    }
  };
  const scanCollection = (collection: StreamCollection): void => {
    const previousLength = observedCollectionSizes.get(collection) ?? 0;
    const start = Math.max(0, previousLength - 1);
    for (let index = start; index < collection.items.length && streamFailure === undefined; index += 1) {
      const item = collection.items[index]!;
      const rootKey = collection === rootCollection ? streamScalarText(item.key) : undefined;
      if (
        collection === rootCollection
        && rootKey !== undefined
        && CAPTURED_ROOT_FIELDS[rootKey] !== true
        && scaffoldRootFields[rootKey] !== true
        && (
          rootKey === 'schemaVersion'
          || rootKey === 'metadata'
          || rootKey === 'id'
          || rootKey === 'name'
          || rootKey === 'activeThemeId'
          || rootKey === 'fallbackContentKey'
        )
      ) {
        scaffoldRootFields[rootKey] = true;
        markScaffoldItem(item);
      } else if (scaffoldCollections.has(collection)) {
        const metadataKey = streamScalarText(item.key);
        if (
          metadataKey !== undefined
          && scaffoldMetadataFields[metadataKey] !== true
          && (
            metadataKey === 'id'
            || metadataKey === 'name'
            || metadataKey === 'description'
          )
        ) {
          scaffoldMetadataFields[metadataKey] = true;
          markScaffoldItem(item);
        }
      }
      if (!countedCollectionItems.has(item) && isStreamCollectionEntry(collection, item)) {
        countedCollectionItems.add(item);
        collectionItems += 1;
      }
      inspectScalarToken(item.key);
      inspectScalarToken(item.value);
      if (rootKey === 'metadata' && item.value !== null && typeof item.value === 'object') {
        const value = item.value as Readonly<{ type?: string }>;
        if (value.type !== undefined && isStreamCollection(value as Readonly<{ type: string }>)) {
          scaffoldCollections.add(value);
        }
      }
      if (collectionItems - scaffoldItems > DESIGNER_PROFILE_LIMITS.maxItems) {
        streamFailure = itemDiagnostic();
      }
    }
    observedCollectionSizes.set(collection, collection.items.length);
  };
  const scanCompletedToken = (token: unknown): void => {
    if (streamFailure !== undefined || token === null || typeof token !== 'object' || !('type' in token)) {
      return;
    }
    const typed = token as Readonly<{ type: string; value?: unknown }>;
    inspectScalarToken(typed);
    if (typed.type === 'document') {
      if (typed.value !== undefined) scanCompletedToken(typed.value);
      return;
    }
    if (!isStreamCollection(typed)) return;
    rootCollection ??= typed;
    scanCollection(typed);
    for (const item of typed.items) {
      if (own.call(item, 'key')) scanCompletedToken(item.key);
      if (own.call(item, 'value')) scanCompletedToken(item.value);
    }
  };
  const scanStack = (): void => {
    const collections: StreamCollection[] = [];
    for (const token of parser.stack) {
      if (isStreamCollection(token)) collections.push(token);
    }
    rootCollection ??= collections[0];
    if (rootCollection !== undefined) {
      const activeRootItem = rootCollection.items.at(-1);
      if (activeRootItem !== undefined && streamScalarText(activeRootItem.key) === 'metadata') {
        const rootIndex = collections.indexOf(rootCollection);
        const metadataCollection = collections[rootIndex + 1];
        if (metadataCollection !== undefined) scaffoldCollections.add(metadataCollection);
      }
    }
    for (const collection of collections) scanCollection(collection);
  };
  const acceptToken = (token: Readonly<{ type: string }>): void => {
    if (token.type === 'document') documentCount += 1;
    scanCompletedToken(token);
  };

  try {
    for (const lexeme of lexer.lex(text)) {
      for (const token of parser.next(lexeme)) {
        acceptToken(token);
        if (streamFailure !== undefined) return [streamFailure];
        if (exceedsDepthLimit()) return [depthDiagnostic()];
        scanStack();
        if (streamFailure !== undefined) return [streamFailure];
      }
      if (exceedsDepthLimit()) return [depthDiagnostic()];
      scanStack();
      if (streamFailure !== undefined) return [streamFailure];
    }
    for (const token of parser.end()) {
      acceptToken(token);
      if (streamFailure !== undefined) return [streamFailure];
      if (exceedsDepthLimit()) return [depthDiagnostic()];
      scanStack();
      if (streamFailure !== undefined) return [streamFailure];
    }
  } catch {
    return [{
      code: 'DESIGNER_PROFILE_YAML_MALFORMED',
      path: '$',
      safeMessage: 'Designer profile YAML is malformed.',
    }];
  }

  if (documentCount !== 1) {
    return [{
      code: 'DESIGNER_PROFILE_YAML_MALFORMED',
      path: '$@0',
      safeMessage: 'Designer profile YAML must contain exactly one document.',
      safeDetails: {
        documentCount,
        parserCode: documentCount > 1 ? 'MULTIPLE_DOCS' : 'DOCUMENT_COUNT_INVALID',
        startOffset: 0,
      },
    }];
  }
  return [];
};

const inspectParsedTree = (
  root: ParsedNode | null,
  maxDiagnostics: number = DESIGNER_PROFILE_LIMITS.maxDiagnostics,
): readonly PendingDiagnostic[] => {
  if (root === null) return [];
  const diagnostics: PendingDiagnostic[] = [];
  const pending: Array<Readonly<{
    node: ParsedNode;
    path: PathReference;
    depth: number;
    registryIdentifiers: boolean;
  }>> = [
    { node: root, path: ROOT_PATH, depth: 0, registryIdentifiers: false },
  ];
  let items = 1;
  let itemLimitReported = false;

  const addDiagnostic = (diagnostic: PendingDiagnostic): boolean => {
    if (diagnostics.length >= maxDiagnostics) return false;
    diagnostics.push(diagnostic);
    return diagnostics.length < maxDiagnostics;
  };
  const addItemLimitDiagnostic = (path: PathReference): void => {
    if (itemLimitReported) return;
    addDiagnostic({
      code: 'DESIGNER_PROFILE_ITEM_LIMIT_EXCEEDED',
      path: materializePath(path),
      safeMessage: 'Designer profile exceeds its fixed decoded-item limit.',
    });
    itemLimitReported = true;
  };
  const inspectNodeMetadata = (
    node: ParsedNode,
    path: PathReference,
    depth: number,
  ): boolean => {
    if (depth > DESIGNER_PROFILE_LIMITS.maxDepth) {
      addDiagnostic({
        code: 'DESIGNER_PROFILE_DEPTH_LIMIT_EXCEEDED',
        path: materializePath(path),
        safeMessage: 'Designer profile exceeds its fixed nesting-depth limit.',
      });
      return false;
    }
    if (isAlias(node)) {
      addDiagnostic({
        code: 'DESIGNER_PROFILE_YAML_ALIAS_FORBIDDEN',
        path: materializePath(path),
        safeMessage: 'YAML aliases are not allowed in DesignerProfile imports.',
      });
      return false;
    }
    if ('anchor' in node && typeof node.anchor === 'string') {
      if (!addDiagnostic({
        code: 'DESIGNER_PROFILE_YAML_ALIAS_FORBIDDEN',
        path: materializePath(path),
        safeMessage: 'YAML anchors are not allowed in DesignerProfile imports.',
      })) return false;
    }
    if (node.tag !== undefined && CORE_TAGS[node.tag] !== true) {
      if (!addDiagnostic({
        code: 'DESIGNER_PROFILE_YAML_TAG_FORBIDDEN',
        path: materializePath(path),
        safeMessage: 'Custom YAML tags are not allowed in DesignerProfile imports.',
      })) return false;
    }
    return diagnostics.length < maxDiagnostics;
  };

  while (pending.length > 0 && diagnostics.length < maxDiagnostics) {
    const { node, path, depth, registryIdentifiers } = pending.pop()!;
    if (!inspectNodeMetadata(node, path, depth)) continue;

    if (isSeq(node)) {
      const remaining = MAX_PROFILE_TREE_ITEMS - items;
      const admitted = Math.min(node.items.length, Math.max(remaining, 0));
      items += admitted;
      if (admitted < node.items.length) {
        addItemLimitDiagnostic(indexPathReference(path, admitted));
      }
      for (let index = admitted - 1; index >= 0; index -= 1) {
        const child = node.items[index];
        if (child !== null && (isAlias(child) || isMap(child) || isScalar(child) || isSeq(child))) {
          pending.push({
            node: child,
            path: indexPathReference(path, index),
            depth: depth + 1,
            registryIdentifiers: false,
          });
        }
      }
      continue;
    }
    if (isMap(node)) {
      const remaining = MAX_PROFILE_TREE_ITEMS - items;
      const admitted = Math.min(node.items.length, Math.max(remaining, 0));
      items += admitted;
      if (admitted < node.items.length) {
        const pair = node.items[admitted]!;
        const key = scalarKey(pair.key);
        addItemLimitDiagnostic(propertyPathReference(path, key ?? `?${admitted}`));
      }
      const seenKeys = new Map<string, number>();
      for (
        let index = 0;
        index < admitted && diagnostics.length < maxDiagnostics;
        index += 1
      ) {
        const pair = node.items[index]!;
        const key = scalarKey(pair.key);
        const childPath = propertyPathReference(path, key ?? `?${index}`);
        if (key !== undefined) {
          const keyOffset = isScalar(pair.key) && Array.isArray(pair.key.range)
            ? pair.key.range[0]
            : 0;
          if (seenKeys.has(key)) {
            if (!addDiagnostic({
              code: 'DESIGNER_PROFILE_YAML_MALFORMED',
              path: `$@${keyOffset}`,
              safeMessage: 'Designer profile YAML contains a duplicate mapping key.',
              safeDetails: {
                parserCode: 'DUPLICATE_KEY',
                parserSeverity: 'error',
                startOffset: keyOffset,
                endOffset: isScalar(pair.key) && Array.isArray(pair.key.range)
                  ? pair.key.range[1]
                  : keyOffset,
              },
            })) break;
          } else {
            seenKeys.set(key, keyOffset);
          }
          if (!registryIdentifiers && isForbiddenPortableField(key)) {
            if (!addDiagnostic({
              code: 'DESIGNER_PROFILE_PORTABLE_FIELD_FORBIDDEN',
              path: materializePath(childPath),
              safeMessage: 'Field is not allowed in a portable DesignerProfile.',
            })) break;
          }
        }
        if (pair.key !== null && (
          isAlias(pair.key) || isMap(pair.key) || isScalar(pair.key) || isSeq(pair.key)
        )) {
          inspectNodeMetadata(pair.key, childPath, depth + 1);
        }
      }
      if (diagnostics.length >= maxDiagnostics) continue;
      for (let index = admitted - 1; index >= 0; index -= 1) {
        const pair = node.items[index]!;
        const key = scalarKey(pair.key);
        const childPath = propertyPathReference(path, key ?? `?${index}`);
        if (pair.value !== null && (
          isAlias(pair.value) || isMap(pair.value) || isScalar(pair.value) || isSeq(pair.value)
        )) {
          pending.push({
            node: pair.value,
            path: childPath,
            depth: depth + 1,
            registryIdentifiers: path === ROOT_PATH
              && key !== undefined
              && ROOT_REGISTRIES[key] === true,
          });
        }
      }
    }
  }
  return diagnostics;
};

const parsedNodeToJson = (node: ParsedNode | null, path: string): MutableJson => {
  if (node === null) return null;
  if (isAlias(node)) {
    return validationFailure(
      'DESIGNER_PROFILE_YAML_ALIAS_FORBIDDEN',
      path,
      'YAML aliases are not allowed in DesignerProfile imports.',
    );
  }
  if (isScalar(node)) {
    const value: unknown = node.value;
    if (typeof value === 'bigint') {
      const numberValue = Number(value);
      if (!Number.isFinite(numberValue) || BigInt(numberValue) !== value) {
        return validationFailure(
          'DESIGNER_PROFILE_NON_JSON_VALUE',
          path,
          'YAML integer is not exactly representable as a JSON number.',
        );
      }
      return value === 0n && node.source.startsWith('-') ? -0 : numberValue;
    }
    if (typeof value === 'number') {
      if (!Number.isFinite(value) || !decimalSourceEqualsNumber(node.source, value)) {
        return validationFailure(
          'DESIGNER_PROFILE_NON_JSON_VALUE',
          path,
          'YAML number is not exactly representable as its resolved JSON number.',
        );
      }
      return value;
    }
    if (value === null || typeof value === 'string' || typeof value === 'boolean') {
      return value;
    }
    return validationFailure(
      'DESIGNER_PROFILE_NON_JSON_VALUE',
      path,
      'YAML value is not JSON-safe.',
    );
  }
  if (isSeq(node)) {
    return node.items.map((child, index) => {
      if (child === null || isAlias(child) || isMap(child) || isScalar(child) || isSeq(child)) {
        return parsedNodeToJson(child, indexPath(path, index));
      }
      return validationFailure(
        'DESIGNER_PROFILE_YAML_MALFORMED',
        indexPath(path, index),
        'Designer profile YAML contains an invalid sequence value.',
      );
    });
  }
  if (isMap(node)) {
    const result = Object.create(null) as { [key: string]: MutableJson };
    for (let index = 0; index < node.items.length; index += 1) {
      const pair = node.items[index]!;
      const key = scalarKey(pair.key);
      if (key === undefined) {
        return validationFailure(
          'DESIGNER_PROFILE_YAML_MALFORMED',
          propertyPath(path, `?${index}`),
          'Designer profile YAML mapping keys must be strings.',
        );
      }
      result[key] = parsedNodeToJson(pair.value, propertyPath(path, key));
    }
    return result;
  }
  return validationFailure(
    'DESIGNER_PROFILE_YAML_MALFORMED',
    path,
    'Designer profile YAML contains an invalid value.',
  );
};

const migrateV0 = (source: Record<string, MutableJson>): Record<string, MutableJson> => {
  for (const key of Object.keys(source).sort()) {
    if (V0_FIELDS[key] !== true) {
      validationFailure(
        'DESIGNER_PROFILE_UNKNOWN_FIELD',
        propertyPath('$', key),
        'Field is not part of DesignerProfile v0.',
      );
    }
  }
  const metadata = Object.create(null) as Record<string, MutableJson>;
  if (own.call(source, 'id')) metadata.id = source.id!;
  if (own.call(source, 'name')) metadata.name = source.name!;
  const migrated = Object.create(null) as Record<string, MutableJson>;
  migrated.schemaVersion = DESIGNER_PROFILE_SCHEMA_VERSION;
  migrated.metadata = metadata;
  for (const key of Object.keys(source)) {
    if (key !== 'schemaVersion' && key !== 'id' && key !== 'name') migrated[key] = source[key]!;
  }
  return migrated;
};

const asRecord = (value: MutableJson): Record<string, MutableJson> | undefined =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, MutableJson>
    : undefined;

/** Validate, detach, and serialize one DesignerProfile as canonical UTF-8 YAML. */
export const exportDesignerProfileYaml = (profile: unknown): Uint8Array => {
  preflightDesignerProfileSchemaVersion(profile);
  assertPortableFields(profile);
  const compiled = compileDesignerProfile(profile);
  assertCanonicalYamlCanFit(compiled);
  const text = stringify(compiled, {
    aliasDuplicateObjects: false,
    blockQuote: false,
    customTags: exactNumberTags,
    lineWidth: 0,
    version: '1.2',
  });
  const bytes = encoder.encode(`${text.replace(/\n+$/u, '')}\n`);
  if (bytes.byteLength > DESIGNER_PROFILE_LIMITS.maxYamlBytes) {
    validationFailure(
      'DESIGNER_PROFILE_YAML_SIZE_LIMIT_EXCEEDED',
      '$',
      'Canonical DesignerProfile YAML exceeds its fixed byte limit.',
    );
  }
  return bytes;
};

export type DesignerYamlDocumentImportResult =
  | Readonly<{ readonly ok: true; readonly value: DesignerProfileJsonValue; readonly diagnostics: readonly DesignerDiagnostic[] }>
  | DesignerProfileImportFailure;

/** Parse a bounded YAML 1.2 document into JSON data, without profile-specific semantics. */
export const prepareDesignerYamlDocumentImport = (source: Uint8Array): DesignerYamlDocumentImportResult => {
  const byteLength = intrinsicUint8ArrayByteLength(source);
  if (byteLength === undefined) return malformedFailure();
  if (byteLength > DESIGNER_PROFILE_LIMITS.maxYamlBytes) {
    return pendingFailure([{
      code: 'DESIGNER_PROFILE_YAML_SIZE_LIMIT_EXCEEDED',
      path: '$',
      safeMessage: 'Designer profile YAML exceeds its fixed byte limit.',
      safeDetails: {
        actualBytes: byteLength,
        maximumBytes: DESIGNER_PROFILE_LIMITS.maxYamlBytes,
      },
    }]);
  }
  const snapshot = snapshotUint8Array(source, byteLength);
  if (snapshot === undefined) return malformedFailure();

  let text: string;
  try {
    text = decoder.decode(snapshot);
  } catch {
    return malformedFailure();
  }

  const streamDiagnostics = preflightYamlStream(text);
  if (streamDiagnostics.length > 0) return pendingFailure(streamDiagnostics);

  try {
    const qaParse = qaPipelineObserver === undefined ? -1 : performance.now();
    const document = parseDocument(text, {
      customTags: [],
      intAsBigInt: true,
      logLevel: 'silent',
      merge: false,
      prettyErrors: false,
      resolveKnownTags: false,
      schema: 'core',
      strict: true,
      stringKeys: true,
      uniqueKeys: false,
      version: '1.2',
    });
    const syntaxDiagnostics: PendingDiagnostic[] = [];
    const retainParserDiagnostic = (diagnostic: PendingDiagnostic): void => {
      let low = 0;
      let high = syntaxDiagnostics.length;
      while (low < high) {
        const middle = (low + high) >>> 1;
        if (pendingOrder(syntaxDiagnostics[middle]!, diagnostic) <= 0) {
          low = middle + 1;
        } else {
          high = middle;
        }
      }
      if (low >= DESIGNER_PROFILE_LIMITS.maxDiagnostics) return;
      syntaxDiagnostics.splice(low, 0, diagnostic);
      if (syntaxDiagnostics.length > DESIGNER_PROFILE_LIMITS.maxDiagnostics) {
        syntaxDiagnostics.pop();
      }
    };
    const retainParserIssue = (
      issue: Readonly<{
        code: string;
        pos: readonly [number, number];
      }>,
      parserSeverity: 'error' | 'warning',
    ): void => {
      retainParserDiagnostic({
        code: 'DESIGNER_PROFILE_YAML_MALFORMED',
        path: `$@${issue.pos[0]}`,
        safeMessage: parserSeverity === 'error'
          ? 'Designer profile YAML is malformed.'
          : 'Designer profile YAML produced a parser warning.',
        safeDetails: {
          parserCode: issue.code,
          parserSeverity,
          startOffset: issue.pos[0],
          endOffset: issue.pos[1],
        },
      });
    };
    for (const error of document.errors) retainParserIssue(error, 'error');
    for (const warning of document.warnings) retainParserIssue(warning, 'warning');
    if (document.directives.yaml.explicit && document.directives.yaml.version !== '1.2') {
      retainParserDiagnostic({
        code: 'DESIGNER_PROFILE_YAML_MALFORMED',
        path: '$@0',
        safeMessage: 'Designer profile YAML must use version 1.2.',
        safeDetails: {
          directiveVersion: document.directives.yaml.version,
          parserCode: 'YAML_VERSION_UNSUPPORTED',
          startOffset: 0,
        },
      });
    }
    if (syntaxDiagnostics.length < DESIGNER_PROFILE_LIMITS.maxDiagnostics) {
      const remainingDiagnostics = DESIGNER_PROFILE_LIMITS.maxDiagnostics - syntaxDiagnostics.length;
      for (const diagnostic of inspectParsedTree(document.contents, remainingDiagnostics)) {
        syntaxDiagnostics.push(diagnostic);
      }
    }
    if (syntaxDiagnostics.length > 0) return pendingFailure(syntaxDiagnostics);

    const decoded = parsedNodeToJson(document.contents, '$');
    if (qaParse >= 0) endQaPipelinePhase('parse', qaParse);
    return deepFreeze({ ok: true as const, value: decoded, diagnostics: [] });
  } catch (error) {
    if (error instanceof DesignerProfileValidationError) {
      return failure([validationDiagnostic(error)]);
    }
    return malformedFailure();
  }
};

/** Parse, migrate, and validate YAML without changing the caller's active profile. */
export const prepareDesignerProfileYamlImport = (source: Uint8Array): DesignerProfileImportResult => {
  const parsed = prepareDesignerYamlDocumentImport(source);
  if (!parsed.ok) return parsed;
  try {
    const decoded = parsed.value as MutableJson;
    const root = asRecord(decoded);
    const sourceSchemaVersion = root?.schemaVersion;
    if (
      root !== undefined
      && own.call(root, 'schemaVersion')
      && sourceSchemaVersion !== 0
      && sourceSchemaVersion !== DESIGNER_PROFILE_SCHEMA_VERSION
    ) {
      return failure([createDesignerProfileVersionUnsupportedDiagnostic(sourceSchemaVersion)]);
    }
    const qaMigrate = qaPipelineObserver === undefined ? -1 : performance.now();
    const migrated = sourceSchemaVersion === 0 ? migrateV0(root!) : decoded;
    if (qaMigrate >= 0) endQaPipelinePhase('migrate', qaMigrate);
    const compiled = compileDesignerProfile(migrated);
    const diagnostics = designerThemeStyleDiagnostics(compiled.themes);
    const preview: DesignerProfileImportPreview = deepFreeze({
      sourceSchemaVersion: sourceSchemaVersion as number,
      targetSchemaVersion: DESIGNER_PROFILE_SCHEMA_VERSION,
      profile: compiled,
      diagnostics,
    });
    issuedPreviews.add(preview);
    return deepFreeze({ ok: true as const, preview, diagnostics });
  } catch (error) {
    if (error instanceof DesignerProfileValidationError) {
      return failure([validationDiagnostic(error)]);
    }
    return malformedFailure();
  }
};

/** Commit only an unmodified preview issued by prepareDesignerProfileYamlImport. */
export const activateDesignerProfileImport = (
  _current: DesignerProfile | CompiledDesignerProfile,
  preview: DesignerProfileImportPreview,
): CompiledDesignerProfile => {
  if (!issuedPreviews.has(preview)) {
    validationFailure(
      'DESIGNER_PROFILE_IMPORT_PREVIEW_INVALID',
      '$["preview"]',
      'Designer profile import preview was not issued by this module.',
    );
  }
  return preview.profile;
};
