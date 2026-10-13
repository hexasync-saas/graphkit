import {
  DESIGNER_NODE_RULE_MATCH_FIELDS,
  type DesignerNodeRuleMatchField,
} from './designerNodeRule.js';
import {
  DESIGNER_SEMANTIC_TOKEN_KEYS,
  DESIGNER_THEME_RING_STYLES,
  DESIGNER_THEME_STYLE_PROPERTIES,
  DESIGNER_THEME_STYLE_REGIONS,
  type DesignerSemanticTokenKey,
  type DesignerThemeStyleProperty,
  type DesignerThemeStyleRegion,
} from './designerTheme.js';
import {
  numericSemanticTokenFields,
  numericStyleFields,
  styleEnums,
  themeFontWeightTextValues,
  themeNumberDomains,
} from './themeFieldVocabulary.js';

export const DESIGNER_PROFILE_AUTHORING_VOCABULARIES = Object.freeze([
  'semantic-token',
  'theme-style-region',
  'theme-style-property',
  'node-rule-match-field',
] as const);

export type DesignerProfileAuthoringVocabulary =
  typeof DESIGNER_PROFILE_AUTHORING_VOCABULARIES[number];

export interface DesignerProfileAuthoringVocabularyEntry {
  readonly vocabulary: DesignerProfileAuthoringVocabulary;
  readonly key: string;
  readonly valueType: string;
  readonly description: string;
  readonly group: string | null;
}

const semanticTokenDescriptions: Readonly<Record<DesignerSemanticTokenKey, string>> = Object.freeze({
  'canvas.background': 'The background paint of the workflow canvas.',
  'canvas.grid.dot': 'The paint used for each canvas grid dot.',
  'canvas.minimap.background': 'The background paint of the minimap.',
  'canvas.controls.background': 'The background paint of the canvas controls.',
  'canvas.controls.border': 'The border paint of the canvas controls.',
  'canvas.controls.icon': 'The icon paint used by the canvas controls.',
  'node.background': 'The default background paint of a node.',
  'node.border': 'The default border paint of a node.',
  'node.shadow': 'The default shadow paint of a node.',
  'node.radius': 'The default corner radius of a node.',
  'node.leadingIcon.background': 'The background paint behind a node’s leading icon.',
  'node.leadingIcon.foreground': 'The foreground paint of a node’s leading icon.',
  'node.trailingIcon.background': 'The background paint behind a node’s trailing icon.',
  'node.trailingIcon.foreground': 'The foreground paint of a node’s trailing icon.',
  'node.eyebrow.text': 'The text paint of a node eyebrow.',
  'node.title.text': 'The text paint of a node title.',
  'node.body.text': 'The text paint of a node body.',
  'node.badge.background': 'The background paint of a node badge.',
  'node.badge.text': 'The text paint of a node badge.',
  'typography.fontFamily': 'The default font family used throughout the diagram.',
  'typography.fontSize': 'The default font size used throughout the diagram.',
  'typography.fontWeight': 'The default numeric font weight used throughout the diagram.',
  'typography.lineHeight': 'The default line height used throughout the diagram.',
  'connection.stroke': 'The default stroke paint of a connection.',
  'connection.strokeWidth': 'The default stroke width of a connection.',
  'connection.label.background': 'The background paint behind a connection label.',
  'connection.label.text': 'The text paint of a connection label.',
  'connection.marker.fill': 'The fill paint of a connection marker.',
  'handle.background': 'The background paint of a connection handle.',
  'handle.border': 'The border paint of a connection handle.',
  'selection.outline': 'The outline paint used for a selected item.',
  'focus.outline': 'The outline paint used for keyboard focus.',
  'focus.ringStyle': 'The line style used for the keyboard focus ring.',
  'resize.handle.background': 'The background paint of a resize handle.',
  'resize.handle.border': 'The border paint of a resize handle.',
  'diagnostic.warning.background': 'The background paint of a warning decoration.',
  'diagnostic.warning.border': 'The border paint of a warning decoration.',
  'diagnostic.warning.text': 'The text paint of a warning decoration.',
  'diagnostic.error.background': 'The background paint of an error decoration.',
  'diagnostic.error.border': 'The border paint of an error decoration.',
  'diagnostic.error.text': 'The text paint of an error decoration.',
  'diagnostic.conflict.background': 'The background paint of a conflict decoration.',
  'diagnostic.conflict.border': 'The border paint of a conflict decoration.',
  'diagnostic.conflict.text': 'The text paint of a conflict decoration.',
});

const styleRegionDescriptions: Readonly<Record<DesignerThemeStyleRegion, string>> = Object.freeze({
  canvas: 'The drawing surface.',
  canvasGrid: 'The grid dots drawn on the surface.',
  minimap: 'The overview map.',
  controls: 'The zoom and fit controls.',
  node: 'The node box as a whole.',
  nodeLeadingIcon: 'The icon at the start of a node.',
  nodeEyebrow: 'The small line of text above a node title.',
  nodeTitle: 'A node title.',
  nodeBody: 'A node body.',
  nodeTrailingIcon: 'The icon at the end of a node.',
  nodeBadge: 'A badge on a node.',
  nodePort: 'A connection point on a node.',
  nodeResizeHandle: 'A resize grab handle.',
  connection: 'A connection line.',
  connectionLabel: 'The label on a connection.',
  connectionMarker: 'A connection arrowhead.',
  selection: 'The selected-item decoration.',
  focus: 'The keyboard focus decoration.',
  diagnosticWarning: 'The warning decoration.',
  diagnosticError: 'The error decoration.',
  diagnosticConflict: 'The conflict decoration.',
});

const stylePropertyDescriptions: Readonly<Record<DesignerThemeStyleProperty, string>> = Object.freeze({
  backgroundColor: 'The background paint of the addressed region.',
  borderColor: 'The border paint of the addressed region.',
  borderStyle: 'The line style of the addressed region’s border.',
  borderWidth: 'The width of the addressed region’s border.',
  color: 'The foreground or text paint of the addressed region.',
  fontFamily: 'The font family used by text in the addressed region.',
  fontSize: 'The font size used by text in the addressed region.',
  fontStyle: 'The font style used by text in the addressed region.',
  fontWeight: 'The numeric or named font weight used by text in the addressed region.',
  lineHeight: 'The line height used by text in the addressed region.',
  opacity: 'The opacity of the addressed region.',
  shadowBlur: 'The blur radius of the addressed region’s shadow.',
  shadowColor: 'The paint of the addressed region’s shadow.',
  shadowOffsetX: 'The horizontal offset of the addressed region’s shadow.',
  shadowOffsetY: 'The vertical offset of the addressed region’s shadow.',
  strokeColor: 'The stroke paint of the addressed region.',
  strokeDashArray: 'The renderer-neutral numeric dash pattern of the addressed region.',
  strokeLineCap: 'The shape used at the ends of the addressed region’s stroke.',
  strokeLineJoin: 'The shape used where segments of the addressed region’s stroke meet.',
  strokeWidth: 'The width of the addressed region’s stroke.',
  textDecoration: 'The decoration applied to text in the addressed region.',
  textTransform: 'The capitalization transform applied to text in the addressed region.',
});

const nodeRuleMatchFieldDescriptions: Readonly<Record<DesignerNodeRuleMatchField, string>> =
  Object.freeze({
    id: 'The step’s own identifier.',
    key: 'The step’s authoring key.',
    type: 'The step’s type.',
    displayType: 'The type the step asks to be shown as when it differs from its real type.',
    provider: 'The provider the step belongs to.',
    next: 'The identifier of the step this step hands off to.',
    rootStep: 'The boolean `true` marker for the workflow’s root or entry step.',
  });

const enumValueType = (values: readonly string[]): string =>
  `text: ${values.map(value => `\`${value}\``).join(', ')}`;

const numericValueType = (key: DesignerSemanticTokenKey | DesignerThemeStyleProperty): string => {
  const domain = themeNumberDomains[key];
  if (domain === undefined) return 'number';
  if (domain.max !== undefined) return `number from ${domain.min} to ${domain.max}`;
  return domain.exclusiveMin === true
    ? `number greater than ${domain.min}`
    : `number at least ${domain.min}`;
};

const semanticTokenValueType = (key: DesignerSemanticTokenKey): string => {
  if (numericSemanticTokenFields[key as keyof typeof numericSemanticTokenFields] === true) {
    return numericValueType(key);
  }
  if (key === 'focus.ringStyle') return enumValueType(DESIGNER_THEME_RING_STYLES);
  if (key === 'typography.fontFamily') return 'font-family text';
  return 'paint text';
};

const stylePropertyValueType = (key: DesignerThemeStyleProperty): string => {
  if (numericStyleFields[key] === true) return numericValueType(key);
  if (key === 'fontWeight') {
    return `${numericValueType(key)} or ${enumValueType(themeFontWeightTextValues)}`;
  }
  const values = styleEnums[key];
  if (values !== undefined) return enumValueType(values);
  if (key === 'fontFamily') return 'font-family text';
  if (key === 'strokeDashArray') return 'numeric dash-array text';
  return 'paint text';
};

const entry = (
  vocabulary: DesignerProfileAuthoringVocabulary,
  key: string,
  valueType: string,
  description: string | undefined,
  group: string | null = null,
): DesignerProfileAuthoringVocabularyEntry => {
  if (description === undefined || description.length === 0) {
    throw new Error(`Authoring vocabulary metadata is missing: ${vocabulary}/${key}/description.`);
  }
  if (valueType.length === 0) {
    throw new Error(`Authoring vocabulary metadata is missing: ${vocabulary}/${key}/valueType.`);
  }
  return Object.freeze({ vocabulary, key, valueType, description, group });
};

export const DESIGNER_PROFILE_AUTHORING_VOCABULARY: readonly DesignerProfileAuthoringVocabularyEntry[] =
  Object.freeze([
    ...DESIGNER_SEMANTIC_TOKEN_KEYS.map(key => entry(
      'semantic-token',
      key,
      semanticTokenValueType(key),
      semanticTokenDescriptions[key],
      key.slice(0, key.indexOf('.')),
    )),
    ...DESIGNER_THEME_STYLE_REGIONS.map(key => entry(
      'theme-style-region',
      key,
      'theme style object',
      styleRegionDescriptions[key],
    )),
    ...DESIGNER_THEME_STYLE_PROPERTIES.map(key => entry(
      'theme-style-property',
      key,
      stylePropertyValueType(key),
      stylePropertyDescriptions[key],
    )),
    ...DESIGNER_NODE_RULE_MATCH_FIELDS.map(key => entry(
      'node-rule-match-field',
      key,
      'JSON primitive',
      nodeRuleMatchFieldDescriptions[key],
    )),
  ]);
