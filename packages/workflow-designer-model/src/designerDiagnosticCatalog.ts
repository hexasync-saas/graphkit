import {
  EDGE_READABILITY_DIAGNOSTIC_CODES,
  EDGE_ROUTING_DIAGNOSTIC_CODES,
  INITIAL_LAYOUT_DIAGNOSTIC_CODES,
} from './modelDiagnosticCodes.js';
export const DESIGNER_DIAGNOSTIC_CATALOG_VERSION = '1.8.0' as const;

export type DesignerDiagnosticTopicId =
  | 'onboarding'
  | 'playground'
  | 'import-export'
  | 'host-integration'
  | 'customization'
  | 'node-rules'
  | 'connectivity'
  | 'storage'
  | 'inline-content';

export interface DesignerDiagnosticCatalogEntry {
  readonly code: string;
  readonly topicId: DesignerDiagnosticTopicId;
}

const entry = <
  TCode extends string,
  TTopicId extends DesignerDiagnosticTopicId,
>(
  code: TCode,
  topicId: TTopicId,
): Readonly<{ readonly code: TCode; readonly topicId: TTopicId }> =>
  Object.freeze({ code, topicId });

/**
 * The downward, framework-neutral owner of workflow-designer diagnostic-to-topic links.
 * Producers retain their typed payload contracts; documentation consumers import this catalog
 * rather than maintaining a second code list.
 */
export const DESIGNER_DIAGNOSTIC_CATALOG = Object.freeze([
    entry('DESIGNER_PROFILE_INVALID_INPUT', 'customization'),
    entry('DESIGNER_PROFILE_MISSING_FIELD', 'customization'),
    entry('DESIGNER_PROFILE_UNKNOWN_FIELD', 'customization'),
    entry('DESIGNER_PROFILE_VERSION_UNSUPPORTED', 'onboarding'),
    entry('DESIGNER_GUIDELINE_TOPIC_NOT_FOUND', 'onboarding'),
    entry('DESIGNER_DOCUMENTATION_LOOKUP_NOT_FOUND', 'onboarding'),
    entry('DESIGNER_PROFILE_EXAMPLE_NOT_FOUND', 'onboarding'),
    entry('DESIGNER_MCP_CLIENT_UNSUPPORTED', 'onboarding'),
    entry('DESIGNER_MCP_CLIENT_VERSION_UNTESTED', 'onboarding'),
    entry('DESIGNER_MCP_CLIENT_CONFIG_INVALID', 'host-integration'),
    entry('DESIGNER_MCP_CLIENT_CONFIG_STALE', 'host-integration'),
    entry('DESIGNER_MCP_CLIENT_CONFIG_WRITE_FAILED', 'host-integration'),
    entry('DESIGNER_MCP_DOCTOR_EXECUTABLE_NOT_FOUND', 'host-integration'),
    entry('DESIGNER_MCP_DOCTOR_VERSION_MISMATCH', 'host-integration'),
    entry('DESIGNER_MCP_DOCTOR_PROTOCOL_NEGOTIATION_FAILED', 'host-integration'),
    entry('DESIGNER_MCP_DOCTOR_WORKSPACE_INACCESSIBLE', 'host-integration'),
    entry('DESIGNER_MCP_DOCTOR_BASELINE_CALL_FAILED', 'host-integration'),
    entry('DESIGNER_MCP_DOCTOR_UNCLEAN_SHUTDOWN', 'host-integration'),
    entry('DESIGNER_PROFILE_ACCESSOR_VALUE', 'customization'),
    entry('DESIGNER_PROFILE_NON_PLAIN_VALUE', 'customization'),
    entry('DESIGNER_PROFILE_NON_JSON_VALUE', 'customization'),
    entry('DESIGNER_PROFILE_CYCLIC_VALUE', 'customization'),
    entry('DESIGNER_PROFILE_DEPTH_LIMIT_EXCEEDED', 'customization'),
    entry('DESIGNER_PROFILE_ITEM_LIMIT_EXCEEDED', 'customization'),
    entry('DESIGNER_PROFILE_STRING_LIMIT_EXCEEDED', 'customization'),
    entry('DESIGNER_PROFILE_COLLECTION_LIMIT_EXCEEDED', 'customization'),
    entry('DESIGNER_PROFILE_REFLECTION_FAILED', 'customization'),
    entry('DESIGNER_PROFILE_SHAPE_GEOMETRY_UNSUPPORTED', 'customization'),
    entry('DESIGNER_PROFILE_SHAPE_BOUNDS_CONTRADICTORY', 'customization'),
    entry('DESIGNER_PROFILE_STYLE_PROPERTY_UNSUPPORTED', 'customization'),
    entry('DESIGNER_PROFILE_THEME_UNSUPPORTED', 'customization'),
    entry('DESIGNER_PROFILE_THEME_PARENT_MISSING', 'customization'),
    entry('DESIGNER_PROFILE_THEME_PARENT_MULTIPLE', 'customization'),
    entry('DESIGNER_PROFILE_THEME_INHERITANCE_CYCLE', 'customization'),
    entry('DESIGNER_THEME_STYLE_NOT_PROJECTED', 'customization'),
    entry('DESIGNER_PROFILE_PORTABLE_FIELD_FORBIDDEN', 'import-export'),
    entry('DESIGNER_PROFILE_YAML_MALFORMED', 'import-export'),
    entry('DESIGNER_PROFILE_YAML_ALIAS_FORBIDDEN', 'import-export'),
    entry('DESIGNER_PROFILE_YAML_TAG_FORBIDDEN', 'import-export'),
    entry('DESIGNER_PROFILE_YAML_SIZE_LIMIT_EXCEEDED', 'import-export'),
    entry('DESIGNER_PROFILE_IMPORT_PREVIEW_INVALID', 'import-export'),
    entry('DESIGNER_PROTOCOL_VERSION_UNSUPPORTED', 'host-integration'),
    entry('DESIGNER_RELEASE_COHORT_INCOMPATIBLE', 'host-integration'),
    entry('DESIGNER_HOST_REGISTRATION_INVALID', 'host-integration'),
    entry('DESIGNER_HOST_REGISTRATION_MISSING', 'host-integration'),
    entry('DESIGNER_HOST_REGISTRATION_DUPLICATE', 'host-integration'),
    entry('DESIGNER_HOST_REGISTRATION_PROTOCOL_INCOMPATIBLE', 'host-integration'),
    entry('DESIGNER_HOST_REGISTRATION_HANDSHAKE_FAILED', 'host-integration'),
    entry('DESIGNER_HOST_REGISTRATION_INACTIVE', 'host-integration'),
    entry('DESIGNER_WORKFLOW_DEPTH_LIMIT_EXCEEDED', 'node-rules'),
    entry('DESIGNER_WORKFLOW_ITEM_LIMIT_EXCEEDED', 'node-rules'),
    entry('DESIGNER_WORKFLOW_STRING_LIMIT_EXCEEDED', 'node-rules'),
    entry('DESIGNER_WORKFLOW_ROUTING_REFLECTION_FAILED', 'connectivity'),
    entry('DESIGNER_WORKFLOW_ROUTING_INHERITED_VALUE', 'connectivity'),
    entry('DESIGNER_WORKFLOW_ROUTING_ACCESSOR_VALUE', 'connectivity'),
    entry('DESIGNER_WORKFLOW_ROUTING_REPEATED_OBJECT', 'connectivity'),
    entry('DESIGNER_NODE_RULE_FIELD_UNSUPPORTED', 'node-rules'),
    entry('DESIGNER_NODE_RULE_MATCHER_INVALID', 'node-rules'),
    entry('DESIGNER_NODE_RULE_MULTI_MATCH', 'node-rules'),
    entry('DESIGNER_NODE_CLASSIFICATION_LIMIT_EXCEEDED', 'node-rules'),
    entry('DESIGNER_NODE_TRACE_TARGET_NOT_FOUND', 'node-rules'),
    entry('DESIGNER_RULE_INPUT_REFLECTION_FAILED', 'node-rules'),
    entry('DESIGNER_JSONATA_SYNTAX_INVALID', 'node-rules'),
    entry('DESIGNER_JSONATA_FUNCTION_UNSUPPORTED', 'node-rules'),
    entry('DESIGNER_JSONATA_OUTPUT_INVALID', 'node-rules'),
    entry('DESIGNER_JSONATA_OUTPUT_LIMIT_EXCEEDED', 'node-rules'),
    entry('DESIGNER_JSONATA_TIMEOUT', 'node-rules'),
    entry('DESIGNER_JSONATA_MEMORY_LIMIT_EXCEEDED', 'node-rules'),
    entry('DESIGNER_JSONATA_RUNTIME_UNAVAILABLE', 'node-rules'),
    entry('DESIGNER_JSONATA_RULE_LIMIT_EXCEEDED', 'node-rules'),
    entry('DESIGNER_JSONATA_EXPRESSION_LIMIT_EXCEEDED', 'node-rules'),
    entry('DESIGNER_JSONATA_TOTAL_SOURCE_LIMIT_EXCEEDED', 'node-rules'),
    entry('DESIGNER_CONNECTIVITY_RULE_MULTI_MATCH', 'connectivity'),
    entry('DESIGNER_CONNECTIVITY_LIMIT_EXCEEDED', 'connectivity'),
    entry('DESIGNER_CONNECTIVITY_TRACE_TARGET_NOT_FOUND', 'connectivity'),
    entry('ROUTING_READER_UNKNOWN', 'connectivity'),
    entry('ROUTING_READER_AMBIGUOUS', 'connectivity'),
    entry('ROUTING_SYNTAX_MIXED', 'connectivity'),
    entry('ROUTING_SHAPE_UNSUPPORTED', 'connectivity'),
    entry('ROUTE_TARGET_MISSING', 'connectivity'),
    entry('DESIGNER_MODEL_DIAGNOSTIC', 'connectivity'),
    ...INITIAL_LAYOUT_DIAGNOSTIC_CODES.map(code => entry(code, 'connectivity')),
    ...EDGE_ROUTING_DIAGNOSTIC_CODES.map(code => entry(code, 'connectivity')),
    ...EDGE_READABILITY_DIAGNOSTIC_CODES.map(code => entry(code, 'connectivity')),
    entry('DESIGNER_CONTENT_REGISTRATION_MISSING', 'inline-content'),
    entry('DESIGNER_CONTENT_REGISTRATION_INCOMPATIBLE', 'inline-content'),
    entry('DESIGNER_CONTENT_RENDER_FAILED', 'inline-content'),
    entry('DESIGNER_PLAYGROUND_RENDERER_MOUNT_FAILED', 'playground'),
    entry('DESIGNER_PLAYGROUND_PROFILE_COMPILE_FAILED', 'playground'),
    entry('DESIGNER_PLAYGROUND_NESTED_OWNER_AMBIGUOUS', 'playground'),
    entry('DESIGNER_PLAYGROUND_PROFILE_FOCUS_NOT_FOUND', 'playground'),
    entry('DESIGNER_PLAYGROUND_PROFILE_FOCUS_INVALID', 'playground'),
    entry('DESIGNER_PLAYGROUND_PROFILE_STUDIO_NOT_OPEN', 'playground'),
    entry('DESIGNER_PLAYGROUND_COMPOSITION_LIMIT_EXCEEDED', 'playground'),
    entry('DESIGNER_PLAYGROUND_SAMPLE_NODE_IDENTITY_DUPLICATE', 'playground'),
    entry('DESIGNER_PLAYGROUND_NESTED_OWNER_UNRESOLVED', 'playground'),
    entry('DESIGNER_PLAYGROUND_COMPOSITION_INVALID', 'playground'),
    entry('DESIGNER_PLAYGROUND_COMPOSITION_NOT_OPEN', 'playground'),
    entry('DESIGNER_PLAYGROUND_HISTORY_INPUT_INVALID', 'playground'),
    entry('DESIGNER_PLAYGROUND_HISTORY_DISPOSED', 'playground'),
    entry('DESIGNER_PLAYGROUND_PROFILE_SOURCE_UNAVAILABLE', 'playground'),
    entry('DESIGNER_PLAYGROUND_HISTORY_UNDO_UNAVAILABLE', 'playground'),
    entry('DESIGNER_PLAYGROUND_HISTORY_REDO_UNAVAILABLE', 'playground'),
    entry('DESIGNER_PLAYGROUND_REPLACEMENT_COMPILE_FAILED', 'playground'),
    entry('DESIGNER_PLAYGROUND_REPLACEMENT_PREVIEW_INVALID', 'playground'),
    entry('DESIGNER_LOCAL_WORKSPACE_INPUT_INVALID', 'storage'),
    entry('DESIGNER_LOCAL_WORKSPACE_COMMIT_FAILED', 'storage'),
    entry('DESIGNER_LOCAL_WORKSPACE_OPEN_FAILED', 'storage'),
    entry('DESIGNER_LOCAL_WORKSPACE_REVISION_CONFLICT', 'storage'),
    entry('DESIGNER_LOCAL_WORKSPACE_REVISION_EXHAUSTED', 'storage'),
    entry('DESIGNER_LOCAL_WORKSPACE_MIGRATED', 'storage'),
    entry('DESIGNER_LOCAL_WORKSPACE_RECORD_QUARANTINED', 'storage'),
    entry('DESIGNER_LOCAL_WORKSPACE_RECORD_CORRUPT', 'storage'),
    entry('DESIGNER_LOCAL_WORKSPACE_QUARANTINE_FAILED', 'storage'),
    entry('DESIGNER_LOCAL_WORKSPACE_STORE_CLOSED', 'storage'),
    entry('DESIGNER_LOCAL_WORKSPACE_MIGRATION_FAILED', 'storage'),
    entry('DESIGNER_LOCAL_WORKSPACE_INDEXEDDB_UNAVAILABLE', 'storage'),
    entry('DESIGNER_LOCAL_WORKSPACE_REQUEST_FAILED', 'storage'),
    entry('DESIGNER_LOCAL_WORKSPACE_TRANSACTION_FAILED', 'storage'),
    entry('DESIGNER_LOCAL_WORKSPACE_SESSION_DISPOSED', 'storage'),
    entry('DESIGNER_PROFILE_FOLDER_INSECURE_CONTEXT', 'storage'),
    entry('DESIGNER_PROFILE_FOLDER_UNSUPPORTED', 'storage'),
    entry('DESIGNER_PROFILE_FOLDER_PICKER_CANCELLED', 'storage'),
    entry('DESIGNER_PROFILE_FOLDER_PERMISSION_DENIED', 'storage'),
    entry('DESIGNER_PROFILE_FOLDER_MEMBER_INVALID', 'storage'),
    entry('DESIGNER_PROFILE_FOLDER_MEMBER_MISSING', 'storage'),
    entry('DESIGNER_PROFILE_FOLDER_READ_FAILED', 'storage'),
    entry('DESIGNER_PROFILE_FOLDER_HASH_FAILED', 'storage'),
    entry('DESIGNER_PROFILE_FOLDER_STAGE_FAILED', 'storage'),
    entry('DESIGNER_PROFILE_FOLDER_COMMIT_FAILED', 'storage'),
    entry('DESIGNER_PROFILE_FOLDER_RECOVERY_REQUIRED', 'storage'),
    entry('DESIGNER_PROFILE_FOLDER_RECOVERY_STALE', 'storage'),
    entry('DESIGNER_PROFILE_FOLDER_CONFIRMATION_REQUIRED', 'storage'),
    entry('DESIGNER_PROFILE_FOLDER_CONFIRMATION_INVALID', 'storage'),
    entry('DESIGNER_PROFILE_FOLDER_WRITE_PERMISSION_DENIED', 'storage'),
    entry('DESIGNER_PROFILE_FOLDER_WRITE_UNSUPPORTED', 'storage'),
    entry('DESIGNER_PROFILE_FOLDER_SNAPSHOT_STALE', 'storage'),
    entry('DESIGNER_BUNDLE_LIKELY_SECRET', 'import-export'),
    entry('DESIGNER_BUNDLE_SECRET_ACKNOWLEDGEMENT_REQUIRED', 'import-export'),
    entry('DESIGNER_BUNDLE_SECRET_ACKNOWLEDGEMENT_MISMATCH', 'import-export'),
    entry('DESIGNER_BUNDLE_SECRET_ACKNOWLEDGEMENT_STALE', 'import-export'),
    entry('DESIGNER_BUNDLE_MALFORMED', 'import-export'),
    entry('DESIGNER_BUNDLE_VERSION_UNSUPPORTED', 'import-export'),
    entry('DESIGNER_BUNDLE_MEMBER_PATH_UNSAFE', 'import-export'),
    entry('DESIGNER_BUNDLE_PROFILE_MEMBER_MISSING', 'import-export'),
    entry('DESIGNER_BUNDLE_MEMBER_DUPLICATE', 'import-export'),
    entry('DESIGNER_BUNDLE_PROFILE_INVALID', 'import-export'),
    entry('DESIGNER_BUNDLE_IMPORT_PREVIEW_INVALID', 'import-export'),
    entry('DESIGNER_BUNDLE_EXPORT_PREVIEW_INVALID', 'import-export'),
    entry('DESIGNER_BUNDLE_CODEC_FAILED', 'import-export'),
    entry('DESIGNER_BUNDLE_SAMPLE_INVALID', 'import-export'),
    entry('DESIGNER_BUNDLE_STATE_LIMIT_EXCEEDED', 'import-export'),
    entry('DESIGNER_BUNDLE_KIND_MEMBERS_INVALID', 'import-export'),
  ]);
export type DesignerDiagnosticCatalogCode =
  typeof DESIGNER_DIAGNOSTIC_CATALOG[number]['code'];

const catalogByCode: Readonly<Record<string, DesignerDiagnosticCatalogEntry>> =
  Object.freeze(Object.fromEntries(
    DESIGNER_DIAGNOSTIC_CATALOG.map(catalogEntry => [catalogEntry.code, catalogEntry]),
  ));

export const designerDiagnosticCatalogEntry = (
  code: string,
): DesignerDiagnosticCatalogEntry | undefined => catalogByCode[code];
