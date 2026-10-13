import { freezeProfileSnapshot as deepFreeze } from './profileBoundaryTraversal.js';
import {
  numericSemanticTokenFields,
  numericStyleFields,
  styleEnums,
  themeRingStyles,
} from './themeFieldVocabulary.js';
import {
  DESIGNER_CONNECTIVITY_EDGE_PATHS,
  DESIGNER_CONNECTIVITY_HANDLE_FORMS,
  DESIGNER_CONNECTIVITY_MARKER_FORMS,
  DESIGNER_CONNECTIVITY_MARKER_PLACEMENTS,
  DESIGNER_CONNECTIVITY_STROKES,
} from './designerConnectivityRule.js';
import {
  DESIGNER_PROFILE_AUTHORING_VOCABULARY,
  type DesignerProfileAuthoringVocabulary,
} from './designerAuthoringVocabulary.js';
import {
  DESIGNER_NODE_RULE_MATCH_FIELDS,
  DESIGNER_NODE_RULE_RESULT_FIELDS,
} from './designerNodeRule.js';
import { DESIGNER_PROFILE_SCHEMA_VERSION } from './protocolVersions.js';
import { DESIGNER_PROFILE_LIMITS } from './designerProfile.js';
import {
  DESIGNER_SHAPE_DIMENSION_MAX,
  DESIGNER_SHAPE_DIMENSION_MIN,
  DESIGNER_SHAPE_GEOMETRY_KINDS,
} from './designerShape.js';
import {
  DESIGNER_SEMANTIC_TOKEN_KEYS,
  DESIGNER_THEME_STYLE_PROPERTIES,
  DESIGNER_THEME_STYLE_REGIONS,
} from './designerTheme.js';

export type DesignerProfileJsonSchema = Readonly<Record<string, unknown>>;

const nonemptyString = {
  type: 'string',
  minLength: 1,
  maxLength: DESIGNER_PROFILE_LIMITS.maxStringLength,
};
const optionalStringProperties = (keys: readonly string[]): Record<string, unknown> =>
  Object.fromEntries(keys.map(key => [key, nonemptyString]));

const vocabularyMetadataByIdentity: Readonly<Record<string, Readonly<{
  readonly vocabulary: DesignerProfileAuthoringVocabulary;
  readonly valueType: string;
  readonly description: string;
}>>> = Object.freeze(Object.fromEntries(
  DESIGNER_PROFILE_AUTHORING_VOCABULARY.map(value => [
    `${value.vocabulary}\u0000${value.key}`,
    value,
  ]),
));
const vocabularyMetadata = (
  vocabulary: DesignerProfileAuthoringVocabulary,
  key: string,
): Readonly<Record<string, unknown>> => {
  const metadata = vocabularyMetadataByIdentity[`${vocabulary}\u0000${key}`];
  if (metadata === undefined) {
    throw new Error(`Authoring vocabulary metadata is missing: ${vocabulary}/${key}.`);
  }
  return {
    description: metadata.description,
    'x-designer-vocabulary': metadata.vocabulary,
    'x-designer-value-type': metadata.valueType,
  };
};

const themeTokenProperties = Object.fromEntries(DESIGNER_SEMANTIC_TOKEN_KEYS.map(key => [
  key,
  {
    ...(numericSemanticTokenFields[key as keyof typeof numericSemanticTokenFields] === true
      ? { type: 'number' }
      : key === 'focus.ringStyle'
        ? { enum: themeRingStyles }
        : { type: 'string', minLength: 1, maxLength: DESIGNER_PROFILE_LIMITS.maxStringLength }),
    ...vocabularyMetadata('semantic-token', key),
  },
]));

const themeStyleProperties = Object.fromEntries(DESIGNER_THEME_STYLE_PROPERTIES.map(key => [
  key,
  {
    ...(numericStyleFields[key] === true
      ? { type: 'number' }
      : styleEnums[key] === undefined
        ? {
            anyOf: [
              {
                type: 'string',
                minLength: 1,
                maxLength: DESIGNER_PROFILE_LIMITS.maxStringLength,
              },
              { type: 'number' },
            ],
          }
        : { enum: styleEnums[key] }),
    ...vocabularyMetadata('theme-style-property', key),
  },
]));
const themeRegionProperties = Object.fromEntries(DESIGNER_THEME_STYLE_REGIONS.map(region => [
  region,
  {
    type: 'object',
    additionalProperties: false,
    properties: themeStyleProperties,
    ...vocabularyMetadata('theme-style-region', region),
  },
]));

const dimension = {
  type: 'number',
  minimum: DESIGNER_SHAPE_DIMENSION_MIN,
  maximum: DESIGNER_SHAPE_DIMENSION_MAX,
};
const handleSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['form'],
  properties: { form: { enum: DESIGNER_CONNECTIVITY_HANDLE_FORMS } },
};

/**
 * Canonical Draft 2020-12 schema for the complete portable DesignerProfile/v1 shape.
 * Semantic cross-reference checks remain the responsibility of compileDesignerProfile.
 */
export const DESIGNER_PROFILE_JSON_SCHEMA: DesignerProfileJsonSchema = deepFreeze({
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  $id: 'bwd://schema/designer-profile',
  title: 'Beehexa Workflow Designer Profile',
  description: 'Complete structural schema for the portable inert DesignerProfile/v1 contract.',
  type: 'object',
  additionalProperties: false,
  required: [
    'schemaVersion',
    'metadata',
    'activeThemeId',
    'themes',
    'tokens',
    'shapes',
    'nodeRules',
    'connectivityRules',
    'canvas',
    'sampleWorkflows',
  ],
  properties: {
    schemaVersion: { const: DESIGNER_PROFILE_SCHEMA_VERSION },
    metadata: { $ref: '#/$defs/metadata' },
    activeThemeId: nonemptyString,
    fallbackContentKey: nonemptyString,
    themes: {
      type: 'object',
      maxProperties: DESIGNER_PROFILE_LIMITS.maxThemes,
      additionalProperties: { $ref: '#/$defs/themeDeclaration' },
    },
    tokens: { $ref: '#/$defs/jsonObject' },
    shapes: {
      type: 'object',
      maxProperties: DESIGNER_PROFILE_LIMITS.maxShapes,
      additionalProperties: { $ref: '#/$defs/shapeDeclaration' },
    },
    nodeRules: {
      type: 'array',
      maxItems: DESIGNER_PROFILE_LIMITS.maxNodeRules,
      items: { $ref: '#/$defs/nodeRule' },
    },
    connectivityRules: {
      type: 'array',
      maxItems: DESIGNER_PROFILE_LIMITS.maxConnectivityRules,
      items: { $ref: '#/$defs/connectivityRule' },
    },
    canvas: { $ref: '#/$defs/jsonObject' },
    sampleWorkflows: {
      type: 'array',
      maxItems: DESIGNER_PROFILE_LIMITS.maxSampleWorkflows,
      items: { $ref: '#/$defs/jsonObject' },
    },
  },
  $defs: {
    metadata: {
      type: 'object',
      additionalProperties: false,
      required: ['id', 'name'],
      properties: {
        id: nonemptyString,
        name: nonemptyString,
        description: nonemptyString,
      },
    },
    jsonValue: {
      anyOf: [
        { type: 'null' },
        { type: 'boolean' },
        { type: 'number' },
        { type: 'string', maxLength: DESIGNER_PROFILE_LIMITS.maxStringLength },
        { type: 'array', maxItems: DESIGNER_PROFILE_LIMITS.maxItems, items: { $ref: '#/$defs/jsonValue' } },
        { $ref: '#/$defs/jsonObject' },
      ],
    },
    jsonObject: {
      type: 'object',
      maxProperties: DESIGNER_PROFILE_LIMITS.maxItems,
      additionalProperties: { $ref: '#/$defs/jsonValue' },
    },
    themeDeclaration: {
      type: 'object',
      additionalProperties: false,
      required: ['parentId'],
      properties: {
        parentId: nonemptyString,
        tokens: {
          type: 'object',
          additionalProperties: false,
          properties: themeTokenProperties,
        },
        styles: {
          type: 'object',
          additionalProperties: false,
          properties: themeRegionProperties,
        },
      },
    },
    shapeDeclaration: {
      type: 'object',
      additionalProperties: false,
      required: ['geometry', 'sizing'],
      properties: {
        geometry: { enum: DESIGNER_SHAPE_GEOMETRY_KINDS },
        sizing: {
          oneOf: [
            {
              type: 'object',
              additionalProperties: false,
              required: ['mode', 'width', 'height'],
              properties: { mode: { const: 'fixed' }, width: dimension, height: dimension },
            },
            {
              type: 'object',
              additionalProperties: false,
              required: ['mode', 'initialWidth', 'initialHeight'],
              properties: {
                mode: { const: 'resizable' },
                initialWidth: dimension,
                initialHeight: dimension,
                minWidth: dimension,
                minHeight: dimension,
                maxWidth: dimension,
                maxHeight: dimension,
              },
            },
          ],
        },
        contentKey: nonemptyString,
      },
    },
    /**
     * ⛔ THE MATCHER IS OPEN AND NON-EMPTY, BECAUSE THAT IS WHAT THE COMPILER ACTUALLY ACCEPTS.
     *
     * `additionalProperties: false` over the seven known fields with scalar-only values made this schema
     * REJECT profiles `compileDesignerProfile` accepts and `exportDesignerProfileYaml` re-emits verbatim:
     * `validateMatcher` deliberately admits an unknown field or a non-scalar value, records it as an
     * `invalidMatcher`, and surfaces it as a WARNING at scene-compile time. A host that pre-validated an
     * exported profile against this "complete structural schema" therefore called a valid profile
     * invalid. Conversely the compiler requires AT LEAST ONE predicate, which the schema did not — so
     * `matcher: {}` passed here and then threw. Both measured directly against ajv and the compiler in
     * `designerProfileSchema.spec.ts`.
     */
    nodeMatcher: {
      type: 'object',
      minProperties: 1,
      // The known fields are documented as scalars, but a non-scalar is an `invalidMatcher` WARNING in
      // the compiler, not a rejection, and export re-emits it verbatim. Constraining them to scalars here
      // rejected profiles the compiler round-trips, so they carry the same open value as unknown fields.
      properties: Object.fromEntries(
        DESIGNER_NODE_RULE_MATCH_FIELDS.map(field => [
          field,
          {
            $ref: '#/$defs/jsonValue',
            ...vocabularyMetadata('node-rule-match-field', field),
          },
        ]),
      ),
      additionalProperties: { $ref: '#/$defs/jsonValue' },
    },
    nodeResult: {
      type: 'object',
      additionalProperties: false,
      required: ['shapeId'],
      properties: optionalStringProperties(DESIGNER_NODE_RULE_RESULT_FIELDS),
    },
    nodeRule: {
      oneOf: [
        {
          type: 'object',
          additionalProperties: false,
          required: ['id', 'enabled', 'priority', 'matcher', 'result'],
          properties: {
            id: nonemptyString,
            enabled: { type: 'boolean' },
            priority: { type: 'integer' },
            description: nonemptyString,
            matcher: { $ref: '#/$defs/nodeMatcher' },
            result: { $ref: '#/$defs/nodeResult' },
          },
        },
        {
          type: 'object',
          additionalProperties: false,
          required: ['id', 'enabled', 'priority', 'classifier'],
          properties: {
            id: nonemptyString,
            enabled: { type: 'boolean' },
            priority: { type: 'integer' },
            description: nonemptyString,
            classifier: {
              type: 'object',
              additionalProperties: false,
              required: ['language', 'expression'],
              properties: {
                language: { const: 'jsonata' },
                expression: { type: 'string', minLength: 1, maxLength: DESIGNER_PROFILE_LIMITS.maxExpressionBytes },
              },
            },
          },
        },
      ],
    },
    connectivityRule: {
      type: 'object',
      additionalProperties: false,
      required: ['id', 'enabled', 'priority', 'selector', 'appearance'],
      properties: {
        id: nonemptyString,
        enabled: { type: 'boolean' },
        priority: { type: 'integer' },
        description: nonemptyString,
        // A selector with neither endpoint is rejected by the compiler; it used to pass here.
        selector: {
          type: 'object',
          minProperties: 1,
          additionalProperties: false,
          properties: {
            sourceShapeId: nonemptyString,
            targetShapeId: nonemptyString,
          },
        },
        appearance: {
          type: 'object',
          additionalProperties: false,
          required: ['color', 'edge', 'marker', 'sourceHandle', 'targetHandle'],
          properties: {
            color: nonemptyString,
            edge: {
              type: 'object',
              additionalProperties: false,
              required: ['path', 'stroke'],
              properties: {
                path: { enum: DESIGNER_CONNECTIVITY_EDGE_PATHS },
                stroke: { enum: DESIGNER_CONNECTIVITY_STROKES },
              },
            },
            marker: {
              type: 'object',
              additionalProperties: false,
              required: ['form', 'placement'],
              properties: {
                form: { enum: DESIGNER_CONNECTIVITY_MARKER_FORMS },
                placement: { enum: DESIGNER_CONNECTIVITY_MARKER_PLACEMENTS },
              },
            },
            sourceHandle: handleSchema,
            targetHandle: handleSchema,
          },
        },
      },
    },
  },
});
