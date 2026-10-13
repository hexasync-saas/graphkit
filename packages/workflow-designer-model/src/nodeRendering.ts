/** A framework-neutral description of a node's visual shape. */
export interface NodeShapeDescriptor {
  readonly id: string;
  readonly [property: string]: unknown;
}

/** A trusted host renderer selected by an inert workflow discriminator. */
export interface NodeRendererRegistration<TRenderer> {
  readonly discriminator: string;
  readonly renderer: TRenderer;
  readonly shapeId: string;
}

/** The trusted renderer and shape used when no discriminator is registered. */
export interface NodeRenderingFallback<TRenderer> {
  readonly renderer: TRenderer;
  readonly shapeId: string;
}

/** Complete, atomic bootstrap input for a node-rendering registry. */
export interface NodeRenderingRegistryInput<TRenderer> {
  readonly discriminatorFields: readonly string[];
  readonly renderers: readonly NodeRendererRegistration<TRenderer>[];
  readonly shapes: readonly NodeShapeDescriptor[];
  readonly fallback: NodeRenderingFallback<TRenderer>;
}

/** The source field and string value inspected during renderer resolution. */
export interface NodeRenderingDiscriminator {
  readonly field: string;
  readonly value: string;
}

export interface ResolvedNodeRendering<TRenderer> {
  readonly status: 'resolved';
  readonly renderer: TRenderer;
  readonly shape: NodeShapeDescriptor;
  readonly discriminator: NodeRenderingDiscriminator;
}

export interface FallbackNodeRendering<TRenderer> {
  readonly status: 'fallback';
  readonly renderer: TRenderer;
  readonly shape: NodeShapeDescriptor;
  readonly inspected: readonly NodeRenderingDiscriminator[];
}

export type NodeRenderingResolution<TRenderer> =
  | ResolvedNodeRendering<TRenderer>
  | FallbackNodeRendering<TRenderer>;

export type NodeRenderingDiagnosticCode =
  | 'INVALID_DISCRIMINATOR_FIELD'
  | 'DUPLICATE_DISCRIMINATOR_FIELD'
  | 'INVALID_RENDERER_REGISTRATION'
  | 'DUPLICATE_RENDERER_DISCRIMINATOR'
  | 'INVALID_SHAPE_DESCRIPTOR'
  | 'DUPLICATE_SHAPE_ID'
  | 'MISSING_SHAPE_REFERENCE'
  | 'INVALID_REGISTRY_COLLECTION'
  | 'INVALID_FALLBACK';

/** A deterministic bootstrap failure identifying one invalid input value. */
export interface NodeRenderingDiagnostic {
  readonly severity: 'error';
  readonly code: NodeRenderingDiagnosticCode;
  readonly path: string;
  readonly value?: unknown;
  readonly message: string;
}

/** Thrown only after the complete bootstrap input has been validated. */
export class NodeRenderingRegistryBootstrapError extends Error {
  readonly diagnostics: readonly NodeRenderingDiagnostic[];

  constructor(diagnostics: readonly NodeRenderingDiagnostic[]) {
    super('Node rendering registry bootstrap failed.');
    this.name = 'NodeRenderingRegistryBootstrapError';
    this.diagnostics = Object.freeze(
      diagnostics.map(diagnostic => Object.freeze({ ...diagnostic })),
    );
    Object.freeze(this);
  }
}

/** Immutable lookup surface published after successful atomic bootstrap. */
export interface NodeRenderingRegistry<TRenderer> {
  readonly resolve: (step: object) => NodeRenderingResolution<TRenderer>;
  readonly listRenderers: () => readonly NodeRendererRegistration<TRenderer>[];
  readonly listShapes: () => readonly NodeShapeDescriptor[];
}

type MutableRow = Record<PropertyKey, unknown>;

interface OwnDataProperty {
  readonly present: boolean;
  readonly value: unknown;
}

const CORE_SHAPES: readonly NodeShapeDescriptor[] = deepFreeze([
  { id: 'task', kind: 'rectangle' },
  { id: 'decision', kind: 'diamond' },
  { id: 'start', kind: 'ellipse' },
  { id: 'end', kind: 'ellipse' },
  { id: 'exception', kind: 'rectangle' },
  { id: 'unknown', kind: 'rectangle' },
].sort(compareById));

function deepFreeze<T>(value: T, seen = new WeakSet<object>()): T {
  if ((typeof value !== 'object' || value === null) && typeof value !== 'function') {
    return value;
  }
  const object = value as object;
  if (seen.has(object)) return value;
  seen.add(object);
  for (const key of Reflect.ownKeys(object)) {
    const descriptor = Object.getOwnPropertyDescriptor(object, key);
    if (descriptor && 'value' in descriptor) deepFreeze(descriptor.value, seen);
  }
  return Object.freeze(value);
}

function snapshot<T>(
  value: T,
  seen = new WeakMap<object, unknown>(),
  rootShapeId?: string,
): T {
  if (typeof value !== 'object' || value === null) {
    if (typeof value === 'function') {
      throw new TypeError('Shape descriptors must contain only inert data.');
    }
    return value;
  }
  const existing = seen.get(value);
  if (existing !== undefined) return existing as T;
  const prototype = Object.getPrototypeOf(value);
  if (!Array.isArray(value) && prototype !== Object.prototype && prototype !== null) {
    throw new TypeError('Shape descriptors must contain only plain objects and arrays.');
  }
  const copy: unknown[] | MutableRow = Array.isArray(value)
    ? new Array(value.length)
    : Object.create(prototype === null ? null : Object.prototype) as MutableRow;
  seen.set(value, copy);
  if (rootShapeId !== undefined) {
    Object.defineProperty(copy, 'id', {
      configurable: false,
      enumerable: true,
      writable: false,
      value: rootShapeId,
    });
  }
  for (const key of Reflect.ownKeys(value)) {
    if (Array.isArray(value) && key === 'length') continue;
    if (rootShapeId !== undefined && key === 'id') continue;
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (!descriptor || !('value' in descriptor)) {
      throw new TypeError('Shape descriptors cannot contain accessors.');
    }
    Object.defineProperty(copy, key, {
      configurable: false,
      enumerable: descriptor.enumerable,
      writable: false,
      value: snapshot(descriptor.value, seen),
    });
  }
  return Object.freeze(copy) as T;
}

function compareStrings(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

function compareById(left: NodeShapeDescriptor, right: NodeShapeDescriptor): number {
  return compareStrings(left.id, right.id);
}

function isNonBlankString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function ownDataProperty(value: unknown, property: string): OwnDataProperty {
  if (value === null || (typeof value !== 'object' && typeof value !== 'function')) {
    return { present: false, value: undefined };
  }
  const descriptor = Object.getOwnPropertyDescriptor(value, property);
  return descriptor && 'value' in descriptor
    ? { present: true, value: descriptor.value }
    : { present: false, value: undefined };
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
  code: NodeRenderingDiagnosticCode,
  path: string,
  value: unknown,
  message: string,
): NodeRenderingDiagnostic {
  return { severity: 'error', code, path, value: stableDiagnosticValue(value), message };
}

/**
 * Validates and publishes a registry in one operation. Workflow values can only
 * select trusted renderer registrations; they are never treated as executable code.
 */
export function bootstrapNodeRenderingRegistry<TRenderer>(
  input: NodeRenderingRegistryInput<TRenderer>,
): NodeRenderingRegistry<TRenderer> {
  const diagnostics: NodeRenderingDiagnostic[] = [];
  const discriminatorFields: string[] = [];
  const seenFields = new Set<string>();

  /**
   * ⛔ THE THREE COLLECTIONS ARE VALIDATED BEFORE THEY ARE WALKED.
   *
   * `input.discriminatorFields.forEach(...)`, `input.shapes.forEach(...)` and
   * `input.renderers.forEach(...)` each read a host-supplied field and iterated it unchecked, so an
   * absent or non-array collection threw a raw `TypeError` out of bootstrap. This function's contract is
   * that every rejection arrives as a NodeRenderingRegistryBootstrapError carrying the full diagnostic
   * set — a raw TypeError is neither atomic nor diagnosable, and it names an internal line rather than
   * the host field at fault.
   */
  const collectionOf = (value: unknown, field: 'discriminatorFields' | 'shapes' | 'renderers'):
  readonly unknown[] => {
    if (Array.isArray(value)) return value;
    diagnostics.push(diagnostic(
      'INVALID_REGISTRY_COLLECTION', field, undefined, `${field} must be an array.`,
    ));
    return [];
  };
  const inputRecord = (input ?? {}) as unknown as Record<string, unknown>;
  const inputDiscriminatorFields = collectionOf(
    inputRecord['discriminatorFields'],
    'discriminatorFields',
  );
  const inputShapes = collectionOf(inputRecord['shapes'], 'shapes');
  const inputRenderers = collectionOf(inputRecord['renderers'], 'renderers');

  inputDiscriminatorFields.forEach((field, index) => {
    const path = `discriminatorFields[${index}]`;
    if (!isNonBlankString(field)) {
      diagnostics.push(diagnostic(
        'INVALID_DISCRIMINATOR_FIELD', path, field, `${path} must be a non-blank string.`,
      ));
      return;
    }
    if (seenFields.has(field)) {
      diagnostics.push(diagnostic(
        'DUPLICATE_DISCRIMINATOR_FIELD', path, field, `${path} duplicates field '${field}'.`,
      ));
      return;
    }
    seenFields.add(field);
    discriminatorFields.push(field);
  });

  const shapes: NodeShapeDescriptor[] = [...CORE_SHAPES];
  const knownShapeIds = new Set(CORE_SHAPES.map(shape => shape.id));
  inputShapes.forEach((shape, index) => {
    const path = `shapes[${index}]`;
    const idProperty = ownDataProperty(shape, 'id');
    const shapeId = idProperty.value;
    if (!shape || typeof shape !== 'object' || Array.isArray(shape) ||
      !idProperty.present || !isNonBlankString(shapeId)) {
      diagnostics.push(diagnostic(
        'INVALID_SHAPE_DESCRIPTOR', path, shapeId, `${path}.id must be an own non-blank string.`,
      ));
      return;
    }
    if (knownShapeIds.has(shapeId)) {
      diagnostics.push(diagnostic(
        'DUPLICATE_SHAPE_ID', `${path}.id`, shapeId, `Shape ID '${shapeId}' is already registered.`,
      ));
      return;
    }
    try {
      const publishedShape = snapshot(shape as NodeShapeDescriptor, new WeakMap(), shapeId);
      shapes.push(publishedShape);
      knownShapeIds.add(shapeId);
    } catch {
      diagnostics.push(diagnostic(
        'INVALID_SHAPE_DESCRIPTOR', path, shapeId, `Shape '${shapeId}' is not a plain descriptor.`,
      ));
    }
  });

  const renderers: NodeRendererRegistration<TRenderer>[] = [];
  const seenDiscriminators = new Set<string>();
  inputRenderers.forEach((registration, index) => {
    const path = `renderers[${index}]`;
    const discriminatorProperty = ownDataProperty(registration, 'discriminator');
    const rendererProperty = ownDataProperty(registration, 'renderer');
    const shapeProperty = ownDataProperty(registration, 'shapeId');
    const discriminatorValue = discriminatorProperty.value;
    const renderer = rendererProperty.value as TRenderer;
    const shapeId = shapeProperty.value;
    let valid = true;
    if (!discriminatorProperty.present || !isNonBlankString(discriminatorValue) ||
      !shapeProperty.present || !isNonBlankString(shapeId) ||
      !rendererProperty.present || renderer === undefined) {
      diagnostics.push(diagnostic(
        'INVALID_RENDERER_REGISTRATION', path, discriminatorValue,
        `${path} requires a non-blank discriminator, renderer, and shapeId.`,
      ));
      valid = false;
    }
    if (isNonBlankString(discriminatorValue)) {
      if (seenDiscriminators.has(discriminatorValue)) {
        diagnostics.push(diagnostic(
          'DUPLICATE_RENDERER_DISCRIMINATOR', `${path}.discriminator`, discriminatorValue,
          `Renderer discriminator '${discriminatorValue}' is already registered.`,
        ));
        valid = false;
      } else {
        seenDiscriminators.add(discriminatorValue);
      }
    }
    if (isNonBlankString(shapeId) && !knownShapeIds.has(shapeId)) {
      const rendererLabel = isNonBlankString(discriminatorValue)
        ? `Renderer '${discriminatorValue}'`
        : `Renderer at ${path}`;
      diagnostics.push(diagnostic(
        'MISSING_SHAPE_REFERENCE', `${path}.shapeId`, shapeId,
        `${rendererLabel} references missing shape '${shapeId}'.`,
      ));
      valid = false;
    }
    if (valid) {
      renderers.push(Object.freeze({
        discriminator: discriminatorValue as string,
        renderer,
        shapeId: shapeId as string,
      }));
    }
  });

  const fallbackProperty = ownDataProperty(input, 'fallback');
  const fallback = fallbackProperty.value;
  const fallbackRendererProperty = ownDataProperty(fallback, 'renderer');
  const fallbackShapeProperty = ownDataProperty(fallback, 'shapeId');
  const fallbackRenderer = fallbackRendererProperty.value as TRenderer;
  const fallbackShapeId = fallbackShapeProperty.value;
  if (!fallbackProperty.present || !fallbackRendererProperty.present ||
    fallbackRenderer === undefined) {
    diagnostics.push(diagnostic(
      'INVALID_FALLBACK', 'fallback.renderer', fallbackRenderer,
      'fallback.renderer must be an own defined value.',
    ));
  }
  if (!fallbackProperty.present || !fallbackShapeProperty.present ||
    !isNonBlankString(fallbackShapeId)) {
    diagnostics.push(diagnostic(
      'INVALID_FALLBACK', 'fallback.shapeId', fallbackShapeId,
      'fallback.shapeId must be an own non-blank string.',
    ));
  } else if (!knownShapeIds.has(fallbackShapeId)) {
    diagnostics.push(diagnostic(
      'MISSING_SHAPE_REFERENCE', 'fallback.shapeId', fallbackShapeId,
      `Fallback references missing shape '${fallbackShapeId}'.`,
    ));
  }

  if (diagnostics.length > 0) throw new NodeRenderingRegistryBootstrapError(diagnostics);

  const publishedFields = Object.freeze([...discriminatorFields]);
  const publishedShapes = Object.freeze([...shapes].sort(compareById));
  const publishedRenderers = Object.freeze(
    [...renderers].sort((left, right) => compareStrings(left.discriminator, right.discriminator)),
  );
  const shapesById = new Map(publishedShapes.map(shape => [shape.id, shape]));
  const renderersByDiscriminator = new Map(
    publishedRenderers.map(registration => [registration.discriminator, registration]),
  );
  const fallbackShape = shapesById.get(fallbackShapeId as string)!;

  return Object.freeze({
    resolve(step: object): NodeRenderingResolution<TRenderer> {
      const inspected: NodeRenderingDiscriminator[] = [];
      for (const field of publishedFields) {
        // ⛔ REFLECTION ON A HOST-SUPPLIED STEP CAN THROW, AND THE FALLBACK EXISTS FOR EXACTLY THAT.
        // `ownDataProperty` and the shape snapshot in this module both guard their reflection; this hot
        // path did not, so one proxy-backed or otherwise hostile step object from a host adapter threw
        // a raw error straight out of `resolve` — past the NodeRenderingRegistryBootstrapError contract
        // — and took down the whole render pass instead of rendering as `status: 'fallback'`.
        let property: PropertyDescriptor | undefined;
        try {
          property = step !== null && typeof step === 'object'
            ? Object.getOwnPropertyDescriptor(step, field)
            : undefined;
        } catch {
          property = undefined;
        }
        if (!property || !('value' in property) || !isNonBlankString(property.value)) continue;
        const candidate = Object.freeze({ field, value: property.value });
        inspected.push(candidate);
        const registration = renderersByDiscriminator.get(property.value);
        if (registration) {
          return Object.freeze({
            status: 'resolved',
            renderer: registration.renderer,
            shape: shapesById.get(registration.shapeId)!,
            discriminator: candidate,
          });
        }
      }
      return Object.freeze({
        status: 'fallback',
        renderer: fallbackRenderer,
        shape: fallbackShape,
        inspected: Object.freeze(inspected),
      });
    },
    listRenderers: (): readonly NodeRendererRegistration<TRenderer>[] => publishedRenderers,
    listShapes: (): readonly NodeShapeDescriptor[] => publishedShapes,
  });
}
