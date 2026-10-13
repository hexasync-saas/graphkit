/**
 * Story 9.6 — the Theme authoring panel the Theme Studio shows above the live canvas. Internal: the workspace owns
 * it and no public entry re-exports it.
 *
 * Every affordance is a native, labelled `<input>`, `<select>` or `<button>` whose input type comes from the
 * published contract (`describePlaygroundThemeFieldControl`). A refused value stays visible in its control, which
 * says `aria-invalid` and is described by the reason; nothing is applied. Controls are created once and reused, so
 * the control a user just operated keeps focus after the edit re-renders the panel.
 */
import {
  BUILT_IN_DESIGNER_THEME_IDS,
  DESIGNER_SEMANTIC_TOKEN_KEYS,
  DESIGNER_THEME_STYLE_PROPERTIES,
  DESIGNER_THEME_STYLE_REGIONS,
  DESIGNER_THEME_STYLE_REGION_DISPOSITIONS,
  resolveDesignerTheme,
  type CompiledDesignerProfile,
  type DesignerThemeStyleRegion,
  type DesignerThemeStyleRegionDisposition,
} from '@beehexa/workflow-designer-core';
import {
  describePlaygroundThemeFieldControl,
  type PlaygroundThemeAuthoringCommand,
  type PlaygroundThemeAuthoringField,
  type PlaygroundThemeAuthoringValue,
  type PlaygroundThemeFieldControl,
} from './themeAuthoring.js';

export type ThemeAuthoringOutcome =
  | Readonly<{ readonly ok: true }>
  | Readonly<{ readonly ok: false; readonly reason: string; readonly field: PlaygroundThemeAuthoringField }>;

export interface ThemeAuthoringPanelHost {
  /** Applies one command; `onOutcome` runs inside the transaction, before its settlement is observable. */
  readonly authorTheme: (
    command: PlaygroundThemeAuthoringCommand,
    onOutcome: (outcome: ThemeAuthoringOutcome) => void,
  ) => void;
}

export interface ThemeAuthoringPanel {
  readonly element: HTMLElement;
  readonly update: (profile: CompiledDesignerProfile) => void;
  readonly announce: (message: string) => void;
}

type ValueControl = HTMLInputElement | HTMLSelectElement;

/** One editable theme field: its controls, and how to read a committed value out of the control that changed. */
interface FieldRow {
  readonly caption: HTMLElement;
  readonly key: string;
  readonly control: PlaygroundThemeFieldControl;
  readonly primary: ValueControl;
  /** Exact paint value for colours; closed keyword choice for numeric-or-keyword fields. */
  readonly secondary: ValueControl | null;
}

const DISPOSITIONS = Object.fromEntries(
  DESIGNER_THEME_STYLE_REGION_DISPOSITIONS.map(row => [row.region, row]),
) as Readonly<Record<DesignerThemeStyleRegion, DesignerThemeStyleRegionDisposition>>;

/** The `#rrggbb` a colour picker can show for a paint, or `null` when the paint is not a plain opaque hex colour. */
const pickerColour = (value: unknown): string | null => {
  if (typeof value !== 'string') return null;
  if (/^#[0-9a-f]{6}$/i.test(value)) return value.toLowerCase();
  const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(value);
  return short === null ? null : `#${short[1]}${short[1]}${short[2]}${short[2]}${short[3]}${short[3]}`.toLowerCase();
};

let panelInstance = 0;

export const createThemeAuthoringPanel = (
  document: Document,
  host: ThemeAuthoringPanelHost,
): ThemeAuthoringPanel => {
  panelInstance += 1;
  const idPrefix = `playground-theme-authoring-${panelInstance}`;
  let controlCount = 0;
  let profile: CompiledDesignerProfile | null = null;
  let editingThemeId = '';
  let region: DesignerThemeStyleRegion = 'node';
  let synced: Readonly<{ profile: CompiledDesignerProfile; editingThemeId: string; region: string }> | null = null;
  const errors = new Map<ValueControl, HTMLElement>();

  const element = document.createElement('section');
  element.setAttribute('role', 'region');
  element.setAttribute('aria-label', 'Theme authoring');
  const heading = document.createElement('h2');
  heading.textContent = 'Theme authoring';
  const status = document.createElement('p');
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  status.setAttribute('aria-label', 'Theme authoring status');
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

  /** A labelled native control described by its own refusal text (and any further descriptions). */
  const labelled = <T extends ValueControl>(
    parent: HTMLElement,
    name: string,
    control: T,
    describedBy: readonly string[] = [],
  ): Readonly<{ control: T; caption: HTMLElement }> => {
    controlCount += 1;
    const label = document.createElement('label');
    const caption = document.createElement('span');
    caption.textContent = `${name} `;
    const error = document.createElement('span');
    error.id = `${idPrefix}-error-${controlCount}`;
    control.setAttribute('aria-label', name);
    control.setAttribute('aria-describedby', [...describedBy, error.id].join(' '));
    errors.set(control, error);
    label.append(caption, control, error);
    parent.append(label);
    return { control, caption };
  };

  const input = (type: string): HTMLInputElement => {
    const control = document.createElement('input');
    control.type = type;
    return control;
  };

  const syncOptions = (control: HTMLSelectElement, entries: readonly (readonly [string, string])[]): void => {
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
  };

  const clearRefusal = (control: ValueControl): void => {
    control.removeAttribute('aria-invalid');
    const error = errors.get(control);
    if (error !== undefined) error.textContent = '';
  };

  const markRefusal = (control: ValueControl, reason: string): void => {
    control.setAttribute('aria-invalid', 'true');
    const error = errors.get(control);
    if (error !== undefined) error.textContent = reason;
  };

  /** Submits one command from `origin`; a refusal marks the control the refused field belongs to. */
  const submit = (
    origin: ValueControl,
    command: PlaygroundThemeAuthoringCommand,
    targets: Partial<Record<PlaygroundThemeAuthoringField, ValueControl>> = {},
    accepted: () => void = () => undefined,
  ): void => {
    clearRefusal(origin);
    for (const target of Object.values(targets)) clearRefusal(target);
    host.authorTheme(command, outcome => {
      if (outcome.ok) {
        accepted();
        return;
      }
      markRefusal(targets[outcome.field] ?? origin, outcome.reason);
    });
  };

  /** Reads a committed value; `undefined` means the control holds no readable value and was refused locally. */
  const committedValue = (row: FieldRow, source: ValueControl): PlaygroundThemeAuthoringValue | undefined => {
    const raw = source.value;
    if (raw.trim() === '') return null;
    if (row.control.input === 'number' && source === row.primary) {
      const value = Number(raw);
      if ((source as HTMLInputElement).validity?.badInput === true || !Number.isFinite(value)) {
        const reason = `${row.key} must be a number.`;
        markRefusal(source, reason);
        announce(`Could not set ${row.key}: ${reason}`);
        return undefined;
      }
      return value;
    }
    return raw;
  };

  const fieldRow = (
    parent: HTMLElement,
    key: string,
    name: string,
    control: PlaygroundThemeFieldControl,
    commit: (value: PlaygroundThemeAuthoringValue, source: ValueControl) => void,
    describedBy: readonly string[] = [],
  ): FieldRow => {
    let primary: ValueControl;
    let secondary: ValueControl | null = null;
    let caption: HTMLElement;
    // One line per field, so a field's controls read together.
    const line = document.createElement('div');
    parent.append(line);
    switch (control.input) {
      case 'number': {
        const numeric = input('number');
        numeric.step = 'any';
        if (control.domain !== null) {
          numeric.min = String(control.domain.min);
          if (control.domain.max !== undefined) numeric.max = String(control.domain.max);
        }
        ({ control: primary, caption } = labelled(line, name, numeric, describedBy));
        if (control.keywords.length > 0) {
          const keywords = document.createElement('select');
          syncOptions(keywords, [['', '(unset)'], ...control.keywords.map(keyword => [keyword, keyword] as const)]);
          secondary = labelled(line, `${name} keyword`, keywords, describedBy).control;
        }
        break;
      }
      case 'select': {
        const select = document.createElement('select');
        syncOptions(select, [['', '(inherited)'], ...control.options.map(option => [option, option] as const)]);
        ({ control: primary, caption } = labelled(line, name, select, describedBy));
        break;
      }
      case 'color':
        ({ control: primary, caption } = labelled(line, name, input('color'), describedBy));
        secondary = labelled(line, `${name} value`, input('text'), describedBy).control;
        break;
      case 'text':
        ({ control: primary, caption } = labelled(line, name, input('text'), describedBy));
        break;
    }
    const row: FieldRow = { caption, key, control, primary, secondary };
    for (const source of secondary === null ? [primary] : [primary, secondary]) {
      source.addEventListener('change', () => {
        const value = committedValue(row, source);
        if (value !== undefined) commit(value, source);
      });
    }
    return row;
  };

  // Themes: the active theme, a new custom theme with exactly one parent, and the custom theme being edited.
  const themesGroup = group('Themes');
  const activeSelect = labelled(themesGroup, 'Active theme', document.createElement('select')).control;
  activeSelect.addEventListener('change', () => {
    submit(activeSelect, { kind: 'setActiveTheme', themeId: activeSelect.value });
  });
  const newIdInput = labelled(themesGroup, 'New theme ID', input('text')).control;
  const newParentSelect = labelled(themesGroup, 'New theme parent', document.createElement('select')).control;
  newIdInput.addEventListener('change', () => clearRefusal(newIdInput));
  newParentSelect.addEventListener('change', () => clearRefusal(newParentSelect));
  const createButton = document.createElement('button');
  createButton.type = 'button';
  createButton.textContent = 'Create theme';
  createButton.addEventListener('click', () => {
    const themeId = newIdInput.value;
    submit(newIdInput, { kind: 'createTheme', themeId, parentId: newParentSelect.value }, {
      themeId: newIdInput,
      parentId: newParentSelect,
    }, () => {
      editingThemeId = themeId;
      newIdInput.value = '';
      sync(true);
    });
  });
  themesGroup.append(createButton);
  const editingSelect = labelled(themesGroup, 'Editing theme', document.createElement('select')).control;
  editingSelect.addEventListener('change', () => {
    editingThemeId = editingSelect.value;
    sync(false);
  });
  const parentSelect = labelled(themesGroup, 'Editing theme parent', document.createElement('select')).control;
  parentSelect.addEventListener('change', () => {
    submit(parentSelect, { kind: 'setThemeParent', themeId: editingThemeId, parentId: parentSelect.value });
  });

  // Semantic tokens of the edited theme.
  const tokensGroup = group('Semantic tokens');
  const tokenRows = DESIGNER_SEMANTIC_TOKEN_KEYS.map(token => fieldRow(
    tokensGroup, token, token, describePlaygroundThemeFieldControl('token', token),
    (value, source) => submit(source, { kind: 'setThemeToken', themeId: editingThemeId, token, value }),
  ));

  // Style regions: one region at a time from the closed region vocabulary, every property of it.
  const stylesGroup = group('Style regions');
  const projectionNote = document.createElement('p');
  projectionNote.id = `${idPrefix}-projection`;
  projectionNote.setAttribute('aria-label', 'Region projection');
  const regionSelect = labelled(stylesGroup, 'Style region', document.createElement('select'), [projectionNote.id]).control;
  syncOptions(regionSelect, DESIGNER_THEME_STYLE_REGIONS.map(candidate => [
    candidate,
    DISPOSITIONS[candidate].disposition === 'non-projecting' ? `${candidate} — carries no projected style` : candidate,
  ] as const));
  regionSelect.addEventListener('change', () => {
    const next = DESIGNER_THEME_STYLE_REGIONS.find(candidate => candidate === regionSelect.value);
    if (next !== undefined) region = next;
    sync(false);
  });
  stylesGroup.append(projectionNote);
  const styleRows = DESIGNER_THEME_STYLE_PROPERTIES.map(property => fieldRow(
    stylesGroup, property, `Style ${property}`, describePlaygroundThemeFieldControl('style', property),
    (value, source) => submit(source, { kind: 'setThemeStyle', themeId: editingThemeId, region, property, value }),
    [projectionNote.id],
  ));

  const showValue = (row: FieldRow, resolved: unknown, override: unknown): void => {
    switch (row.control.input) {
      case 'number':
        row.primary.value = typeof resolved === 'number' ? String(resolved) : '';
        if (row.secondary !== null) row.secondary.value = typeof resolved === 'string' ? resolved : '';
        break;
      case 'select':
        row.primary.value = typeof override === 'string' ? override : '';
        (row.primary as HTMLSelectElement).options[0]!.textContent = typeof resolved !== 'string'
          ? '(unset)'
          : override === undefined ? `(inherited: ${resolved})` : '(inherited)';
        break;
      case 'color':
        row.primary.value = pickerColour(resolved) ?? '#000000';
        row.secondary!.value = typeof resolved === 'string' ? resolved : '';
        break;
      case 'text':
        row.primary.value = typeof resolved === 'string' ? resolved : '';
        break;
    }
  };

  /** Re-shows the committed profile; a new profile also clears refusals, since their controls now show it. */
  const sync = (force: boolean): void => {
    if (profile === null) return;
    const current = profile;
    const customIds = Object.keys(current.themes).sort();
    if (!customIds.includes(editingThemeId)) {
      editingThemeId = customIds.includes(current.activeThemeId) ? current.activeThemeId : customIds[0] ?? '';
    }
    if (!force && synced !== null && synced.profile === current
      && synced.editingThemeId === editingThemeId && synced.region === region) return;
    if (synced === null || synced.profile !== current) {
      for (const control of errors.keys()) clearRefusal(control);
    }
    synced = { profile: current, editingThemeId, region };

    const themeOptions = [...BUILT_IN_DESIGNER_THEME_IDS, ...customIds].map(id => [id, id] as const);
    syncOptions(activeSelect, themeOptions);
    activeSelect.value = current.activeThemeId;
    syncOptions(newParentSelect, [['', 'Choose a parent'], ...themeOptions]);
    if (newParentSelect.dataset.initialized === undefined) {
      newParentSelect.value = BUILT_IN_DESIGNER_THEME_IDS[0];
      newParentSelect.dataset.initialized = 'true';
    }
    syncOptions(editingSelect, customIds.length === 0
      ? [['', 'No custom theme — create one to edit tokens and styles']]
      : customIds.map(id => [id, id] as const));
    editingSelect.value = editingThemeId;
    const declaration = editingThemeId === '' ? undefined : current.themes[editingThemeId];
    syncOptions(parentSelect, declaration === undefined ? [['', 'Built-in themes have no parent']] : themeOptions);
    parentSelect.value = declaration?.parentId ?? '';

    const resolved = resolveDesignerTheme(editingThemeId === '' ? current.activeThemeId : editingThemeId, current.themes);
    tokenRows.forEach((row, index) => {
      const token = DESIGNER_SEMANTIC_TOKEN_KEYS[index]!;
      const override = declaration?.tokens?.[token];
      row.caption.textContent = `${token}${override === undefined ? ' (inherited)' : ` (set in ${editingThemeId})`} `;
      showValue(row, resolved.tokens[token], override);
    });

    regionSelect.value = region;
    const disposition = DISPOSITIONS[region];
    projectionNote.textContent = disposition.disposition === 'non-projecting'
      ? `${region} carries no projected style: ${disposition.reason} This changes when: ${disposition.revisitTrigger}`
      : disposition.properties === 'all'
        ? `${region} projects every style property.`
        : `${region} projects only ${disposition.properties.join(', ')}; other properties are accepted but not projected.`;
    const regionStyle = resolved.styles[region] as Readonly<Record<string, unknown>> | undefined;
    const regionOverride = declaration?.styles?.[region] as Readonly<Record<string, unknown>> | undefined;
    styleRows.forEach((row, index) => {
      const property = DESIGNER_THEME_STYLE_PROPERTIES[index]!;
      const projected = disposition.disposition === 'projecting'
        && (disposition.properties === 'all' || disposition.properties.includes(property));
      row.caption.textContent = `Style ${property}${projected ? '' : ' (not projected)'} `;
      showValue(row, regionStyle?.[property], regionOverride?.[property]);
    });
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
