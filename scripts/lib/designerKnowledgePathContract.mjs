/**
 * The one place the Workflow Designer knowledge-surface artifact paths are written down.
 *
 * Three scripts read them — `tools/bundle-designer-knowledge.mjs`,
 * `scripts/build-designer-knowledge-survey.mjs` and `scripts/check-designer-knowledge-contract.mjs` —
 * and a gate that compares two artifacts is worthless if each one can name its own location.
 * Mirrors `scripts/lib/knowledgeArtifactPathContract.mjs` for the template family.
 *
 * ⛔ Repository-RELATIVE, POSIX-separated, always. An absolute path in a generated artifact makes the
 * byte-compare drift gate machine-dependent, which is the same as not having one.
 */

/** The generated TS catalogue the MCP server serves as `bwd://index` + per-surface documents. */
export const DESIGNER_KNOWLEDGE_BUNDLE_PATH =
  'packages/workflow-designer-mcp/src/knowledgeBase.generated.ts';

/** The inventory artifact a contract gate owns the designer knowledge surface through. */
export const DESIGNER_KNOWLEDGE_INVENTORY_PATH =
  'packages/workflow-designer-mcp/evidence/designer-knowledge-inventory.json';

/** The built module the surface is DERIVED from — never a hand-written list beside it. */
export const DESIGNER_MCP_DIST_ENTRY = 'packages/workflow-designer-mcp/dist/index.js';

/** What to tell a human whose `dist/` is missing, so the failure is actionable rather than cryptic. */
export const DESIGNER_MCP_BUILD_COMMAND =
  'yarn workspace @beehexa/workflow-designer-mcp run build';

/** The well-known catalogue URI. Document [0], and the 7th advertised resource. */
export const DESIGNER_KNOWLEDGE_INDEX_URI = 'bwd://index';

/** `schemaVersion` of the inventory artifact. Bump when its shape changes. */
export const DESIGNER_KNOWLEDGE_INVENTORY_SCHEMA_VERSION = 2;
