import {
  DESIGNER_PROFILE_LIMITS,
  hasLoneUtf16Surrogate,
} from './designerProfile.js';
import {
  createCatalogBoundary,
  failProfileValidation as fail,
  profilePropertyPath as propertyPath,
} from './catalogBoundary.js';

export const DESIGNER_SHAPE_GEOMETRY_KINDS = Object.freeze([
  'rectangle',
  'square',
  'triangle-up',
  'triangle-right',
  'triangle-down',
  'triangle-left',
  'diamond',
  'ellipse',
  'circle',
  'hexagon',
] as const);

export type DesignerShapeGeometryKind = typeof DESIGNER_SHAPE_GEOMETRY_KINDS[number];

export const DESIGNER_SHAPE_DIMENSION_MIN = 1;
export const DESIGNER_SHAPE_DIMENSION_MAX = 1_000_000;

export const isDesignerShapeDimension = (value: unknown): value is number =>
  typeof value === 'number'
  && Number.isFinite(value)
  && value >= DESIGNER_SHAPE_DIMENSION_MIN
  && value <= DESIGNER_SHAPE_DIMENSION_MAX;

export interface DesignerFixedShapeSizing {
  readonly mode: 'fixed';
  readonly width: number;
  readonly height: number;
}

export interface DesignerResizableShapeSizing {
  readonly mode: 'resizable';
  readonly initialWidth: number;
  readonly initialHeight: number;
  readonly minWidth?: number;
  readonly minHeight?: number;
  readonly maxWidth?: number;
  readonly maxHeight?: number;
}

export type DesignerShapeSizing = DesignerFixedShapeSizing | DesignerResizableShapeSizing;

export interface DesignerShapeDeclaration {
  readonly geometry: DesignerShapeGeometryKind;
  readonly sizing: DesignerShapeSizing;
  readonly contentKey?: string;
}

export type DesignerShapeDeclarations = Readonly<Record<string, DesignerShapeDeclaration>>;
export type CompiledDesignerShapeCatalog = DesignerShapeDeclarations;

const DECLARATION_FIELDS = Object.freeze(['geometry', 'sizing', 'contentKey'] as const);
const FIXED_SIZING_FIELDS = Object.freeze(['mode', 'width', 'height'] as const);
const RESIZABLE_SIZING_FIELDS = Object.freeze([
  'mode',
  'initialWidth',
  'initialHeight',
  'minWidth',
  'minHeight',
  'maxWidth',
  'maxHeight',
] as const);

const { record, keys, field, optionalField, assertFields } =
  /* @__PURE__ */ createCatalogBoundary('shape');

const positiveDimension = (value: unknown, path: string): number => {
  if (!isDesignerShapeDimension(value)) {
    return fail(
      'DESIGNER_PROFILE_INVALID_INPUT',
      path,
      `Shape dimensions must be finite numbers from ${DESIGNER_SHAPE_DIMENSION_MIN} to ${DESIGNER_SHAPE_DIMENSION_MAX}.`,
    );
  }
  return value;
};

const contentKey = (value: unknown, path: string): string => {
  if (typeof value !== 'string' || value.trim().length === 0 || hasLoneUtf16Surrogate(value)) {
    return fail(
      'DESIGNER_PROFILE_INVALID_INPUT',
      path,
      'Shape content keys must be non-blank valid-Unicode strings.',
    );
  }
  if (value.length > DESIGNER_PROFILE_LIMITS.maxStringLength) {
    return fail(
      'DESIGNER_PROFILE_STRING_LIMIT_EXCEEDED',
      path,
      'Shape content key exceeds the fixed profile string limit.',
    );
  }
  return value;
};

const optionalDimension = (
  source: Record<string, unknown>,
  key: string,
  path: string,
): number | undefined => {
  const candidate = optionalField(source, key, path);
  return candidate.present
    ? positiveDimension(candidate.value, propertyPath(path, key))
    : undefined;
};

const geometryKind = (value: unknown, path: string): DesignerShapeGeometryKind => {
  if (typeof value !== 'string' || !DESIGNER_SHAPE_GEOMETRY_KINDS.includes(value as DesignerShapeGeometryKind)) {
    return fail(
      'DESIGNER_PROFILE_SHAPE_GEOMETRY_UNSUPPORTED',
      path,
      'Shape geometry must identify a supported version-1 shape.',
    );
  }
  return value as DesignerShapeGeometryKind;
};

const assertEqualAxisSizing = (
  geometry: DesignerShapeGeometryKind,
  sizing: DesignerShapeSizing,
  path: string,
): void => {
  if (geometry !== 'square' && geometry !== 'circle') return;
  if (sizing.mode === 'fixed') {
    if (sizing.width !== sizing.height) {
      fail('DESIGNER_PROFILE_INVALID_INPUT', path, 'Square and circle dimensions must be equal.');
    }
    return;
  }
  const minPresenceMismatch = (sizing.minWidth === undefined) !== (sizing.minHeight === undefined);
  const maxPresenceMismatch = (sizing.maxWidth === undefined) !== (sizing.maxHeight === undefined);
  const minValueMismatch = sizing.minWidth !== undefined
    && sizing.minHeight !== undefined
    && sizing.minWidth !== sizing.minHeight;
  const maxValueMismatch = sizing.maxWidth !== undefined
    && sizing.maxHeight !== undefined
    && sizing.maxWidth !== sizing.maxHeight;
  if (
    sizing.initialWidth !== sizing.initialHeight
    || minPresenceMismatch
    || maxPresenceMismatch
    || minValueMismatch
    || maxValueMismatch
  ) {
    fail(
      'DESIGNER_PROFILE_INVALID_INPUT',
      path,
      'Square and circle dimensions and optional bound pairs must be equal.',
    );
  }
};

const validateSizing = (
  value: unknown,
  geometry: DesignerShapeGeometryKind,
  path: string,
): DesignerShapeSizing => {
  const source = record(value, path);
  const mode = field(source, 'mode', path);
  if (mode === 'fixed') {
    assertFields(source, path, FIXED_SIZING_FIELDS);
    const result: DesignerFixedShapeSizing = Object.freeze({
      mode,
      width: positiveDimension(field(source, 'width', path), propertyPath(path, 'width')),
      height: positiveDimension(field(source, 'height', path), propertyPath(path, 'height')),
    });
    assertEqualAxisSizing(geometry, result, path);
    return result;
  }
  if (mode !== 'resizable') {
    return fail('DESIGNER_PROFILE_INVALID_INPUT', propertyPath(path, 'mode'), 'Shape sizing mode must be fixed or resizable.');
  }

  assertFields(source, path, RESIZABLE_SIZING_FIELDS);
  const minWidth = optionalDimension(source, 'minWidth', path);
  const minHeight = optionalDimension(source, 'minHeight', path);
  const maxWidth = optionalDimension(source, 'maxWidth', path);
  const maxHeight = optionalDimension(source, 'maxHeight', path);
  if ((minWidth !== undefined && maxWidth !== undefined && minWidth > maxWidth)
    || (minHeight !== undefined && maxHeight !== undefined && minHeight > maxHeight)) {
    return fail(
      'DESIGNER_PROFILE_SHAPE_BOUNDS_CONTRADICTORY',
      path,
      'Shape minimum dimensions must not exceed maximum dimensions.',
    );
  }
  const initialWidth = positiveDimension(
    field(source, 'initialWidth', path),
    propertyPath(path, 'initialWidth'),
  );
  const initialHeight = positiveDimension(
    field(source, 'initialHeight', path),
    propertyPath(path, 'initialHeight'),
  );
  if (
    (minWidth !== undefined && initialWidth < minWidth)
    || (maxWidth !== undefined && initialWidth > maxWidth)
    || (minHeight !== undefined && initialHeight < minHeight)
    || (maxHeight !== undefined && initialHeight > maxHeight)
  ) {
    return fail(
      'DESIGNER_PROFILE_INVALID_INPUT',
      path,
      'Shape initial dimensions must be within their declared bounds.',
    );
  }
  const result: DesignerResizableShapeSizing = Object.freeze({
    mode,
    initialWidth,
    initialHeight,
    ...(minWidth === undefined ? {} : { minWidth }),
    ...(minHeight === undefined ? {} : { minHeight }),
    ...(maxWidth === undefined ? {} : { maxWidth }),
    ...(maxHeight === undefined ? {} : { maxHeight }),
  });
  assertEqualAxisSizing(geometry, result, path);
  return result;
};

/** Validates, detaches, orders, and freezes the complete DesignerProfile v1 shape catalog. */
export const validateDesignerShapeDeclarations = (
  declarations: unknown,
): DesignerShapeDeclarations => {
  const source = record(declarations, '$["shapes"]');
  const shapeIds = keys(source, '$["shapes"]', DESIGNER_PROFILE_LIMITS.maxShapes);

  const result: Record<string, DesignerShapeDeclaration> = Object.create(null) as Record<
    string,
    DesignerShapeDeclaration
  >;
  for (const id of shapeIds) {
    const path = propertyPath('$["shapes"]', id);
    const declaration = record(field(source, id, '$["shapes"]'), path);
    assertFields(declaration, path, DECLARATION_FIELDS);
    const geometry = geometryKind(field(declaration, 'geometry', path), propertyPath(path, 'geometry'));
    const declaredContentKey = optionalField(declaration, 'contentKey', path);
    result[id] = Object.freeze({
      geometry,
      sizing: validateSizing(field(declaration, 'sizing', path), geometry, propertyPath(path, 'sizing')),
      ...(declaredContentKey.present
        ? { contentKey: contentKey(declaredContentKey.value, propertyPath(path, 'contentKey')) }
        : {}),
    });
  }
  return Object.freeze(result);
};
