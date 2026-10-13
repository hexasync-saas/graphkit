/**
 * Story 9.7 — the Shape authoring panel the Shape Studio shows above the live canvas. Internal: the workspace owns
 * it and no public entry re-exports it.
 *
 * Every affordance is a native, labelled `<input>`, `<select>` or `<button>`. The geometry choices and the dimension
 * bounds are the published contract's (`DESIGNER_SHAPE_GEOMETRY_KINDS`, `DESIGNER_SHAPE_DIMENSION_MIN`/`MAX`). A
 * refused value stays visible in its control, which says `aria-invalid` and is described by the reason; nothing is
 * applied. Controls are created once and reused, so the control a user just operated keeps focus after the edit
 * re-renders the panel.
 */
import {
  DESIGNER_SHAPE_DIMENSION_MAX,
  DESIGNER_SHAPE_DIMENSION_MIN,
  DESIGNER_SHAPE_GEOMETRY_KINDS,
  type CompiledDesignerProfile,
} from '@beehexa/workflow-designer-core';
import type {
  PlaygroundShapeAuthoringCommand,
  PlaygroundShapeAuthoringField,
  PlaygroundShapeDimension,
} from './shapeAuthoring.js';

export type ShapeAuthoringOutcome =
  | Readonly<{ readonly ok: true }>
  | Readonly<{ readonly ok: false; readonly reason: string; readonly field: PlaygroundShapeAuthoringField }>;

export interface ShapeAuthoringPanelHost {
  /** Applies one command; `onOutcome` runs inside the transaction, before its settlement is observable. */
  readonly authorShape: (
    command: PlaygroundShapeAuthoringCommand,
    onOutcome: (outcome: ShapeAuthoringOutcome) => void,
  ) => void;
}

export interface ShapeAuthoringPanel {
  readonly element: HTMLElement;
  readonly update: (profile: CompiledDesignerProfile) => void;
  readonly announce: (message: string) => void;
}

type Control = HTMLInputElement | HTMLSelectElement | HTMLButtonElement;

const DIMENSIONS: readonly (readonly [PlaygroundShapeDimension, string])[] = Object.freeze([
  ['width', 'Width'],
  ['height', 'Height'],
  ['minWidth', 'Minimum width'],
  ['minHeight', 'Minimum height'],
  ['maxWidth', 'Maximum width'],
  ['maxHeight', 'Maximum height'],
] as const);
const FIXED_BOUNDS_NOTE =
  'Minimum and maximum dimensions apply only to resizable shapes; set Sizing to resizable to bound this shape.';
const RESIZABLE_BOUNDS_NOTE = 'Minimum and maximum dimensions are optional; leave one empty for no bound.';

let panelInstance = 0;

export const createShapeAuthoringPanel = (
  document: Document,
  host: ShapeAuthoringPanelHost,
): ShapeAuthoringPanel => {
  panelInstance += 1;
  const idPrefix = `playground-shape-authoring-${panelInstance}`;
  let controlCount = 0;
  let profile: CompiledDesignerProfile | null = null;
  let editingShapeId = '';
  let synced: Readonly<{ profile: CompiledDesignerProfile; editingShapeId: string }> | null = null;
  const errors = new Map<Control, HTMLElement>();

  const element = document.createElement('section');
  element.setAttribute('role', 'region');
  element.setAttribute('aria-label', 'Shape authoring');
  const heading = document.createElement('h2');
  heading.textContent = 'Shape authoring';
  const status = document.createElement('p');
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  status.setAttribute('aria-label', 'Shape authoring status');
  element.append(heading, status);

  const announce = (message: string): void => {
    status.textContent = message;
  };

  const group = (legend: string): HTMLFieldSetElement => {
    const fieldset = document.createElement('fieldset');
    const caption = document.createElement('legend');
    caption.textContent = legend;
    fieldset.append(caption);
    element.append(fieldset);
    return fieldset;
  };

  /** Registers the element that carries `control`'s refusal text, and describes the control by it. */
  const describe = (control: Control, describedBy: readonly string[], parent: HTMLElement): void => {
    controlCount += 1;
    const error = document.createElement('span');
    error.id = `${idPrefix}-error-${controlCount}`;
    control.setAttribute('aria-describedby', [...describedBy, error.id].join(' '));
    errors.set(control, error);
    parent.append(error);
  };

  /** A labelled native control on its own line, described by its own refusal text (and any further descriptions). */
  const labelled = <T extends HTMLInputElement | HTMLSelectElement>(
    parent: HTMLElement,
    name: string,
    control: T,
    describedBy: readonly string[] = [],
  ): T => {
    const line = document.createElement('div');
    const label = document.createElement('label');
    const caption = document.createElement('span');
    caption.textContent = `${name} `;
    control.setAttribute('aria-label', name);
    label.append(caption, control);
    line.append(label);
    describe(control, describedBy, label);
    parent.append(line);
    return control;
  };

  const input = (type: string): HTMLInputElement => {
    const control = document.createElement('input');
    control.type = type;
    return control;
  };

  const select = (entries: readonly string[]): HTMLSelectElement => {
    const control = document.createElement('select');
    syncOptions(control, entries.map(entry => [entry, entry] as const));
    return control;
  };

  const button = (parent: HTMLElement, text: string): HTMLButtonElement => {
    const control = document.createElement('button');
    control.type = 'button';
    control.textContent = text;
    parent.append(control);
    describe(control, [], parent);
    return control;
  };

  function syncOptions(control: HTMLSelectElement, entries: readonly (readonly [string, string])[]): void {
    const signature = JSON.stringify(entries);
    if (control.dataset.options === signature) return;
    const previous = control.value;
    control.replaceChildren(...entries.map(([value, text]) => {
      const option = document.createElement('option');
      option.value = value;
      option.textContent = text;
      return option;
    }));
    control.dataset.options = signature;
    if (entries.some(([value]) => value === previous)) control.value = previous;
  }

  const clearRefusal = (control: Control): void => {
    control.removeAttribute('aria-invalid');
    const error = errors.get(control);
    if (error !== undefined) error.textContent = '';
  };

  const markRefusal = (control: Control, reason: string): void => {
    // A button is not an input that can be invalid; its refusal is the text it is described by.
    if (control.tagName !== 'BUTTON') control.setAttribute('aria-invalid', 'true');
    const error = errors.get(control);
    if (error !== undefined) error.textContent = reason;
  };

  /** Submits one command from `origin`; a refusal marks the control the refused field belongs to. */
  const submit = (
    origin: Control,
    command: PlaygroundShapeAuthoringCommand,
    targets: Partial<Record<PlaygroundShapeAuthoringField, Control>> = {},
    accepted: () => void = () => undefined,
  ): void => {
    clearRefusal(origin);
    for (const target of Object.values(targets)) clearRefusal(target);
    host.authorShape(command, outcome => {
      if (outcome.ok) {
        accepted();
        return;
      }
      markRefusal(targets[outcome.field] ?? origin, outcome.reason);
    });
  };

  // The catalogue: which shape is edited, a new shape, and deleting the edited one.
  const catalogueGroup = group('Shapes');
  const editingSelect = labelled(catalogueGroup, 'Editing shape', document.createElement('select'));
  editingSelect.addEventListener('change', () => {
    editingShapeId = editingSelect.value;
    sync(false);
  });
  const newIdInput = labelled(catalogueGroup, 'New shape ID', input('text'));
  const newGeometrySelect = labelled(catalogueGroup, 'New shape geometry', select(DESIGNER_SHAPE_GEOMETRY_KINDS));
  newIdInput.addEventListener('change', () => clearRefusal(newIdInput));
  newGeometrySelect.addEventListener('change', () => clearRefusal(newGeometrySelect));
  const createButton = button(catalogueGroup, 'Create shape');
  createButton.addEventListener('click', () => {
    const shapeId = newIdInput.value;
    submit(newIdInput, { kind: 'createShape', shapeId, geometry: newGeometrySelect.value }, {
      shapeId: newIdInput,
      geometry: newGeometrySelect,
    }, () => {
      editingShapeId = shapeId;
      newIdInput.value = '';
      sync(true);
    });
  });
  const deleteButton = button(catalogueGroup, 'Delete shape');
  deleteButton.addEventListener('click', () => {
    submit(deleteButton, { kind: 'deleteShape', shapeId: editingShapeId });
  });

  // The edited shape: geometry, sizing mode, exact size, optional bounds and content key.
  const shapeGroup = group('Shape');
  const geometrySelect = labelled(shapeGroup, 'Geometry', select(DESIGNER_SHAPE_GEOMETRY_KINDS));
  geometrySelect.addEventListener('change', () => {
    submit(geometrySelect, { kind: 'setShapeGeometry', shapeId: editingShapeId, geometry: geometrySelect.value });
  });
  const sizingSelect = labelled(shapeGroup, 'Sizing', select(['fixed', 'resizable']));
  sizingSelect.addEventListener('change', () => {
    submit(sizingSelect, { kind: 'setShapeSizingMode', shapeId: editingShapeId, mode: sizingSelect.value });
  });
  const boundsNote = document.createElement('p');
  boundsNote.id = `${idPrefix}-bounds`;
  boundsNote.setAttribute('aria-label', 'Dimension bounds');
  const dimensionInputs = DIMENSIONS.map(([dimension, name]) => {
    const bound = dimension !== 'width' && dimension !== 'height';
    const numeric = labelled(shapeGroup, name, input('number'), bound ? [boundsNote.id] : []);
    numeric.min = String(DESIGNER_SHAPE_DIMENSION_MIN);
    numeric.max = String(DESIGNER_SHAPE_DIMENSION_MAX);
    numeric.step = 'any';
    numeric.addEventListener('change', () => {
      const raw = numeric.value;
      const value = raw.trim() === '' ? null : Number(raw);
      if (numeric.validity?.badInput === true || (value !== null && !Number.isFinite(value))) {
        const reason = `${name} must be a number from ${DESIGNER_SHAPE_DIMENSION_MIN} to ${DESIGNER_SHAPE_DIMENSION_MAX}.`;
        markRefusal(numeric, reason);
        announce(`Could not set the shape dimension: ${reason}`);
        return;
      }
      submit(numeric, { kind: 'setShapeDimension', shapeId: editingShapeId, dimension, value });
    });
    return [dimension, numeric] as const;
  });
  shapeGroup.append(boundsNote);
  const contentKeyInput = labelled(shapeGroup, 'Content key', input('text'));
  contentKeyInput.addEventListener('change', () => {
    const contentKey = contentKeyInput.value === '' ? null : contentKeyInput.value;
    submit(contentKeyInput, { kind: 'setShapeContentKey', shapeId: editingShapeId, contentKey });
  });

  /** Re-shows the committed profile; a new profile also clears refusals, since their controls now show it. */
  const sync = (force: boolean): void => {
    if (profile === null) return;
    const current = profile;
    const shapeIds = Object.keys(current.shapes).sort();
    if (!shapeIds.includes(editingShapeId)) editingShapeId = shapeIds[0] ?? '';
    if (!force && synced !== null && synced.profile === current && synced.editingShapeId === editingShapeId) return;
    if (synced === null || synced.profile !== current) {
      for (const control of errors.keys()) clearRefusal(control);
    }
    synced = { profile: current, editingShapeId };

    syncOptions(editingSelect, shapeIds.length === 0
      ? [['', 'No shape — create one to edit it']]
      : shapeIds.map(id => [id, id] as const));
    editingSelect.value = editingShapeId;
    const declaration = editingShapeId === '' ? undefined : current.shapes[editingShapeId];
    for (const control of [deleteButton, geometrySelect, sizingSelect, contentKeyInput]) {
      control.disabled = declaration === undefined;
    }
    geometrySelect.value = declaration?.geometry ?? '';
    const sizing = declaration?.sizing;
    sizingSelect.value = sizing?.mode ?? '';
    const values: Readonly<Partial<Record<PlaygroundShapeDimension, number>>> = sizing === undefined
      ? {}
      : sizing.mode === 'fixed'
        ? { width: sizing.width, height: sizing.height }
        : {
            width: sizing.initialWidth,
            height: sizing.initialHeight,
            minWidth: sizing.minWidth,
            minHeight: sizing.minHeight,
            maxWidth: sizing.maxWidth,
            maxHeight: sizing.maxHeight,
          };
    for (const [dimension, numeric] of dimensionInputs) {
      const value = values[dimension];
      numeric.value = value === undefined ? '' : String(value);
      const bound = dimension !== 'width' && dimension !== 'height';
      numeric.disabled = sizing === undefined || (bound && sizing.mode !== 'resizable');
    }
    boundsNote.textContent = sizing?.mode === 'resizable' ? RESIZABLE_BOUNDS_NOTE : FIXED_BOUNDS_NOTE;
    contentKeyInput.value = declaration?.contentKey ?? '';
  };

  return Object.freeze({
    element,
    update: (next: CompiledDesignerProfile): void => {
      profile = next;
      sync(false);
    },
    announce,
  });
};
