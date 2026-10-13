/**
 * Story 9.7 — the framework-free shape authoring command layer. A command is one thing a designer asks of the
 * Shape Studio; planning turns it into exactly ONE candidate `DesignerProfile`, validated by the profile contract
 * (`compileDesignerProfile`) before anything is applied, so an invalid value is refused at the control that produced
 * it — with its reason — rather than accepted and failed at save.
 *
 * The geometry vocabulary and the dimension bounds are the published contract's own (`DESIGNER_SHAPE_GEOMETRY_KINDS`,
 * `DESIGNER_SHAPE_DIMENSION_MIN`/`MAX`); nothing is restated. The catalogue is re-serialized canonically (shapes by
 * id, sizing fields in contract order), so a replayed command sequence yields byte-identical profiles.
 */
import {
  DESIGNER_DIAGNOSTIC_SCHEMA_VERSION,
  DESIGNER_SHAPE_DIMENSION_MAX,
  DESIGNER_SHAPE_DIMENSION_MIN,
  DESIGNER_SHAPE_GEOMETRY_KINDS,
  DesignerProfileValidationError,
  compileDesignerProfile,
  isDesignerShapeDimension,
  type DesignerDiagnostic,
  type DesignerProfile,
  type DesignerShapeDeclaration,
  type DesignerShapeDeclarations,
  type DesignerShapeGeometryKind,
} from '@beehexa/workflow-designer-core';
import { PLAYGROUND_CANVAS_AUTHORING_REFUSED } from './canvasAuthoring.js';

export type PlaygroundShapeSizingMode = 'fixed' | 'resizable';

/**
 * A shape dimension as the Shape Studio names it. `width`/`height` are the exact size: `width`/`height` of a fixed
 * shape, `initialWidth`/`initialHeight` of a resizable one. The bounds exist only on resizable shapes.
 */
export type PlaygroundShapeDimension = 'width' | 'height' | 'minWidth' | 'minHeight' | 'maxWidth' | 'maxHeight';

export type PlaygroundShapeAuthoringCommand =
  /** Declares a fixed-size shape (160×80, or 80×80 for the equal-axis square and circle). */
  | Readonly<{ readonly kind: 'createShape'; readonly shapeId: string; readonly geometry: string }>
  | Readonly<{ readonly kind: 'setShapeGeometry'; readonly shapeId: string; readonly geometry: string }>
  /** Switching mode carries the exact size across; switching to `fixed` drops the bounds. */
  | Readonly<{ readonly kind: 'setShapeSizingMode'; readonly shapeId: string; readonly mode: string }>
  /** `null` clears an optional bound. On square and circle an axis edit sets both axes. */
  | Readonly<{
      readonly kind: 'setShapeDimension';
      readonly shapeId: string;
      readonly dimension: PlaygroundShapeDimension;
      readonly value: number | null;
    }>
  /** `null` removes the content key. */
  | Readonly<{ readonly kind: 'setShapeContentKey'; readonly shapeId: string; readonly contentKey: string | null }>
  /** Refused while a node rule's `result.shapeId` names the shape, and for the compiler's fallback shapes. */
  | Readonly<{ readonly kind: 'deleteShape'; readonly shapeId: string }>;

/** Which part of a command a refusal is about, so an editor marks the control that produced it. */
export type PlaygroundShapeAuthoringField = 'shapeId' | 'geometry' | 'mode' | 'dimension' | 'value' | 'contentKey';

export type PlaygroundShapeAuthoringPlan =
  | Readonly<{
      readonly ok: true;
      /** The complete candidate portable profile, already accepted by `compileDesignerProfile`. */
      readonly profile: DesignerProfile;
      /** `true` when the candidate equals the current profile, so applying it would record an empty entry. */
      readonly unchanged: boolean;
      readonly announcement: string;
      readonly attempt: string;
    }>
  | Readonly<{
      readonly ok: false;
      readonly attempt: string;
      readonly field: PlaygroundShapeAuthoringField;
      readonly diagnostic: DesignerDiagnostic;
    }>;

/** The shapes the compiler falls back to: `default` when no rule classifies a step, `unknown` when a rule fails. */
const FALLBACK_SHAPES: Readonly<Record<string, string>> = Object.freeze({
  default: 'the fallback shape for steps no node rule classifies',
  unknown: 'the fallback shape for steps whose node rule cannot be evaluated',
});
/** Square and circle: the contract requires equal axes and equal bound pairs. */
const EQUAL_AXIS_GEOMETRIES: Readonly<Partial<Record<string, true>>> = Object.freeze({ square: true, circle: true });
const AXIS_PARTNER: Readonly<Record<PlaygroundShapeDimension, PlaygroundShapeDimension>> = Object.freeze({
  width: 'height', height: 'width', minWidth: 'minHeight', minHeight: 'minWidth', maxWidth: 'maxHeight', maxHeight: 'maxWidth',
});
const DIMENSION_NAMES: Readonly<Record<PlaygroundShapeDimension, string>> = Object.freeze({
  width: 'Width', height: 'Height', minWidth: 'Minimum width', minHeight: 'Minimum height',
  maxWidth: 'Maximum width', maxHeight: 'Maximum height',
});
const BOUNDS_TEXT = `from ${DESIGNER_SHAPE_DIMENSION_MIN} to ${DESIGNER_SHAPE_DIMENSION_MAX}`;

class ShapeAuthoringRefusal extends Error {
  public constructor(message: string, public readonly field: PlaygroundShapeAuthoringField) {
    super(message);
  }
}

const refuse = (message: string, field: PlaygroundShapeAuthoringField): never => {
  throw new ShapeAuthoringRefusal(message, field);
};

const quoted = (value: string): string => `"${value}"`;

/** Both axes of the edited shape, in one record, whichever sizing mode it has. */
type MutableSizing = {
  mode: PlaygroundShapeSizingMode;
  width: number;
  height: number;
  minWidth?: number;
  minHeight?: number;
  maxWidth?: number;
  maxHeight?: number;
};

type MutableShape = { geometry: DesignerShapeGeometryKind; sizing: MutableSizing; contentKey?: string };

const mutableShape = (declaration: DesignerShapeDeclaration): MutableShape => {
  const sizing = declaration.sizing;
  return {
    geometry: declaration.geometry,
    sizing: sizing.mode === 'fixed'
      ? { mode: 'fixed', width: sizing.width, height: sizing.height }
      : {
          mode: 'resizable',
          width: sizing.initialWidth,
          height: sizing.initialHeight,
          ...(sizing.minWidth === undefined ? {} : { minWidth: sizing.minWidth }),
          ...(sizing.minHeight === undefined ? {} : { minHeight: sizing.minHeight }),
          ...(sizing.maxWidth === undefined ? {} : { maxWidth: sizing.maxWidth }),
          ...(sizing.maxHeight === undefined ? {} : { maxHeight: sizing.maxHeight }),
        },
    ...(declaration.contentKey === undefined ? {} : { contentKey: declaration.contentKey }),
  };
};

/** Re-serializes the catalogue canonically: shapes by id; sizing fields in contract order. */
const canonicalShapes = (catalog: Readonly<Record<string, MutableShape>>): DesignerShapeDeclarations => {
  const shapes: Record<string, unknown> = {};
  for (const shapeId of Object.keys(catalog).sort()) {
    const { geometry, sizing, contentKey } = catalog[shapeId]!;
    const bounds: Record<string, number> = {};
    for (const bound of ['minWidth', 'minHeight', 'maxWidth', 'maxHeight'] as const) {
      if (sizing[bound] !== undefined) bounds[bound] = sizing[bound];
    }
    shapes[shapeId] = {
      geometry,
      sizing: sizing.mode === 'fixed'
        ? { mode: 'fixed', width: sizing.width, height: sizing.height }
        : { mode: 'resizable', initialWidth: sizing.width, initialHeight: sizing.height, ...bounds },
      ...(contentKey === undefined ? {} : { contentKey }),
    };
  }
  return shapes as DesignerShapeDeclarations;
};

const catalogOf = (profile: DesignerProfile): Record<string, MutableShape> => {
  const catalog: Record<string, MutableShape> = {};
  for (const shapeId of Object.keys(profile.shapes ?? {})) catalog[shapeId] = mutableShape(profile.shapes[shapeId]!);
  return catalog;
};

const ATTEMPTS: Readonly<Record<PlaygroundShapeAuthoringCommand['kind'], string>> = Object.freeze({
  createShape: 'create the shape',
  setShapeGeometry: 'set the shape geometry',
  setShapeSizingMode: 'set the shape sizing',
  setShapeDimension: 'set the shape dimension',
  setShapeContentKey: 'set the shape content key',
  deleteShape: 'delete the shape',
});

/** The field a contract refusal is reported against, for each command. */
const CONTRACT_FIELDS: Readonly<Record<PlaygroundShapeAuthoringCommand['kind'], PlaygroundShapeAuthoringField>> =
  Object.freeze({
    createShape: 'shapeId',
    setShapeGeometry: 'geometry',
    setShapeSizingMode: 'mode',
    setShapeDimension: 'value',
    setShapeContentKey: 'contentKey',
    deleteShape: 'shapeId',
  });

const geometryOf = (value: string): DesignerShapeGeometryKind => {
  if (!(DESIGNER_SHAPE_GEOMETRY_KINDS as readonly string[]).includes(value)) {
    refuse(`Geometry ${quoted(String(value))} is not a version-1 shape; choose ${DESIGNER_SHAPE_GEOMETRY_KINDS.join(', ')}.`,
      'geometry');
  }
  return value as DesignerShapeGeometryKind;
};

const planOne = (
  profile: DesignerProfile,
  command: PlaygroundShapeAuthoringCommand,
): Readonly<{ catalog: Record<string, MutableShape>; announcement: string }> => {
  const catalog = catalogOf(profile);
  const editable = (shapeId: string): MutableShape => {
    if (typeof shapeId !== 'string' || !Object.hasOwn(catalog, shapeId)) {
      refuse(`Shape ${quoted(String(shapeId))} is not declared.`, 'shapeId');
    }
    return catalog[shapeId]!;
  };

  switch (command.kind) {
    case 'createShape': {
      const shapeId = command.shapeId;
      if (typeof shapeId !== 'string' || shapeId.trim().length === 0) refuse('Enter a shape ID for the new shape.', 'shapeId');
      if (shapeId !== shapeId.trim()) refuse('A shape ID must not start or end with spaces.', 'shapeId');
      if (Object.hasOwn(catalog, shapeId)) refuse(`Shape ${quoted(shapeId)} already exists; choose another shape ID.`, 'shapeId');
      const geometry = geometryOf(command.geometry);
      const width = EQUAL_AXIS_GEOMETRIES[geometry] === true ? 80 : 160;
      catalog[shapeId] = { geometry, sizing: { mode: 'fixed', width, height: 80 } };
      return {
        catalog,
        announcement: `Created shape ${quoted(shapeId)}: ${geometry}, fixed ${width}×80.`,
      };
    }
    case 'setShapeGeometry': {
      const shape = editable(command.shapeId);
      const geometry = geometryOf(command.geometry);
      const sizing = shape.sizing;
      const equalAxes = sizing.width === sizing.height
        && sizing.minWidth === sizing.minHeight
        && sizing.maxWidth === sizing.maxHeight;
      if (EQUAL_AXIS_GEOMETRIES[geometry] === true && !equalAxes) {
        refuse(`A ${geometry} needs equal width and height (and equal bound pairs); `
          + `${quoted(command.shapeId)} is ${shape.sizing.width}×${shape.sizing.height}. Set them equal first.`, 'geometry');
      }
      shape.geometry = geometry;
      return { catalog, announcement: `${quoted(command.shapeId)} is now a ${geometry}.` };
    }
    case 'setShapeSizingMode': {
      const shape = editable(command.shapeId);
      const mode = command.mode;
      if (mode !== 'fixed' && mode !== 'resizable') refuse('Shape sizing must be fixed or resizable.', 'mode');
      // Fixed sizing has no bounds; either direction keeps the exact size.
      shape.sizing = { mode: mode as PlaygroundShapeSizingMode, width: shape.sizing.width, height: shape.sizing.height };
      return {
        catalog,
        announcement: `${quoted(command.shapeId)} is now ${mode} at ${shape.sizing.width}×${shape.sizing.height}.`,
      };
    }
    case 'setShapeDimension': {
      const shape = editable(command.shapeId);
      const dimension = command.dimension;
      if (!Object.hasOwn(DIMENSION_NAMES, dimension)) {
        refuse(`Shape dimension ${quoted(String(dimension))} is not a published shape dimension.`, 'dimension');
      }
      const name = DIMENSION_NAMES[dimension];
      const exact = dimension === 'width' || dimension === 'height';
      const value = command.value;
      if (value === null) {
        if (exact) refuse(`${name} needs a value ${BOUNDS_TEXT}.`, 'value');
      } else if (!isDesignerShapeDimension(value)) {
        refuse(`${name} must be a number ${BOUNDS_TEXT}.`, 'value');
      }
      if (!exact && shape.sizing.mode === 'fixed') {
        refuse('Minimum and maximum dimensions apply only to resizable shapes; set Sizing to resizable first.', 'value');
      }
      const sizing = shape.sizing;
      const equalAxes = EQUAL_AXIS_GEOMETRIES[shape.geometry] === true;
      for (const target of equalAxes ? [dimension, AXIS_PARTNER[dimension]] : [dimension]) {
        // Only an optional bound reaches here as `null`; the exact size was refused above.
        if (value === null) delete (sizing as Partial<MutableSizing>)[target];
        else sizing[target] = value;
      }
      for (const [axis, label] of [['Width', 'width'], ['Height', 'height']] as const) {
        const min = sizing[`min${axis}` as const];
        const max = sizing[`max${axis}` as const];
        if (min !== undefined && max !== undefined && min > max) {
          refuse(`Minimum ${label} (${min}) must not exceed maximum ${label} (${max}).`, 'value');
        }
        const size = sizing[label];
        if ((min !== undefined && size < min) || (max !== undefined && size > max)) {
          refuse(`${axis} (${size}) must be within its bounds: minimum ${min ?? 'none'}, maximum ${max ?? 'none'}.`, 'value');
        }
      }
      const subject = equalAxes ? `${name} and ${DIMENSION_NAMES[AXIS_PARTNER[dimension]].toLowerCase()}` : name;
      return {
        catalog,
        announcement: value === null
          ? `Cleared ${subject.toLowerCase()} of ${quoted(command.shapeId)}.`
          : `Set ${subject.toLowerCase()} of ${quoted(command.shapeId)} to ${value}.`,
      };
    }
    case 'setShapeContentKey': {
      const shape = editable(command.shapeId);
      const contentKey = command.contentKey;
      if (contentKey === null) {
        delete shape.contentKey;
        return { catalog, announcement: `Removed the content key of ${quoted(command.shapeId)}.` };
      }
      if (typeof contentKey !== 'string' || contentKey.trim().length === 0) {
        refuse('A shape content key must not be blank; leave the field empty to remove it.', 'contentKey');
      }
      shape.contentKey = contentKey;
      return { catalog, announcement: `Set the content key of ${quoted(command.shapeId)} to ${quoted(contentKey)}.` };
    }
    case 'deleteShape': {
      const shapeId = command.shapeId;
      editable(shapeId);
      const fallback = FALLBACK_SHAPES[shapeId];
      if (fallback !== undefined) refuse(`Shape ${quoted(shapeId)} is ${fallback}; it cannot be deleted.`, 'shapeId');
      const referencing = (profile.nodeRules ?? [])
        .filter(rule => rule.result?.shapeId === shapeId)
        .map(rule => quoted(rule.id));
      if (referencing.length > 0) {
        refuse(`Shape ${quoted(shapeId)} is used by node rule${referencing.length === 1 ? '' : 's'} ${referencing.join(', ')}; `
          + 'change or delete those rules first.', 'shapeId');
      }
      delete catalog[shapeId];
      return { catalog, announcement: `Deleted shape ${quoted(shapeId)}.` };
    }
  }
  return refuse('The shape command is not valid.', 'value');
};

/**
 * Plans one shape command against the current portable profile. A refusal names the reason and the field before
 * anything is applied; an accepted plan is one complete candidate profile the contract has already accepted.
 */
export const planPlaygroundShapeAuthoringEdit = (
  profile: DesignerProfile,
  command: PlaygroundShapeAuthoringCommand,
): PlaygroundShapeAuthoringPlan => {
  const known = Object.hasOwn(ATTEMPTS, command?.kind ?? '');
  const attempt = known ? ATTEMPTS[command.kind] : 'edit the shape';
  try {
    const planned = planOne(profile, command);
    const shapes = canonicalShapes(planned.catalog);
    const candidate: DesignerProfile = { ...profile, shapes };
    try {
      compileDesignerProfile(candidate);
    } catch (error) {
      const field = known ? CONTRACT_FIELDS[command.kind] : 'value';
      throw new ShapeAuthoringRefusal(error instanceof DesignerProfileValidationError
        ? `${error.message} (${error.code} at ${error.path})`
        : 'The profile contract refused the shape edit.', field);
    }
    const unchanged = JSON.stringify(shapes) === JSON.stringify(canonicalShapes(catalogOf(profile)));
    return Object.freeze({ ok: true, profile: candidate, unchanged, announcement: planned.announcement, attempt });
  } catch (error) {
    const refusal = error instanceof ShapeAuthoringRefusal
      ? error
      : new ShapeAuthoringRefusal('The shape command is not valid.', 'value');
    return Object.freeze({
      ok: false,
      attempt,
      field: refusal.field,
      diagnostic: Object.freeze({
        schemaVersion: DESIGNER_DIAGNOSTIC_SCHEMA_VERSION,
        id: JSON.stringify([PLAYGROUND_CANVAS_AUTHORING_REFUSED, 'shape', attempt, refusal.message]),
        code: PLAYGROUND_CANVAS_AUTHORING_REFUSED,
        severity: 'error',
        phase: 'profile',
        workflowPath: Object.freeze([]),
        sourcePath: Object.freeze(['$["shapes"]']),
        safeMessage: refusal.message,
        safeDetails: Object.freeze({ command: attempt, field: refusal.field }),
      }) as DesignerDiagnostic,
    });
  }
};
