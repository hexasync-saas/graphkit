import type { CanonicalProfileExampleId } from '@beehexa/workflow-designer-docs';
import type { McpPromptContract } from './index.js';

/**
 * The prompt catalog and the recipe→example direction, in ONE place.
 *
 * ⛔ The map lives here rather than in `workflow-designer-docs` because prompt names are owned by
 * this package: docs depends on nothing of ours, and inverting that to let an example name a prompt
 * would be an upward import (AD-18). So the docs package publishes examples with their schema paths,
 * diagnostics and topic links, and this map is the only thing that says which example answers which
 * question.
 *
 * ⛔ And it is a LEAF. `index.ts` re-exports it and `server.ts` and `clientRegistration.ts` both read
 * it; putting it in `index.ts` itself would make `clientRegistration.ts` import `index.ts`, which
 * already imports `clientRegistration.ts` — a module cycle whose symptom is an undefined contract at
 * Doctor time rather than an error anybody can read.
 *
 * ⚠️ `import type` only, both ways, so nothing here is a runtime edge.
 */
export type WorkflowDesignerMcpPromptRecipe = Readonly<{
  readonly exampleIds: readonly CanonicalProfileExampleId[];
  readonly topicIds: readonly string[];
}>;

const deepFreeze = <T>(value: T): T => {
  if (value === null || typeof value !== 'object' || Object.isFrozen(value)) return value;
  for (const key of Object.keys(value)) deepFreeze((value as Record<string, unknown>)[key]);
  return Object.freeze(value);
};

/**
 * Prompt name → the canonical examples and topics its message is assembled from.
 *
 * ⛔ Every one of the ten `CANONICAL_PROFILE_EXAMPLE_IDS` must appear in at least one recipe —
 * `protocolConformance.atdd.spec.ts` asserts it, so an example added without a way to ask for it
 * fails rather than ships unreachable.
 */
export const WORKFLOW_DESIGNER_MCP_PROMPT_RECIPES: Readonly<Record<string, WorkflowDesignerMcpPromptRecipe>> =
  deepFreeze({
    bwd_onboarding: { exampleIds: ['starter-profile'], topicIds: ['onboarding'] },
    bwd_recipe_connectivity: { exampleIds: ['connectivity'], topicIds: ['connectivity'] },
    bwd_recipe_content_template: { exampleIds: ['inline-content'], topicIds: ['inline-content'] },
    bwd_recipe_diagnostic_fix: { exampleIds: ['diagnostic-fix'], topicIds: ['connectivity'] },
    bwd_recipe_layout: { exampleIds: ['layout'], topicIds: ['customization'] },
    bwd_recipe_node_template: { exampleIds: ['node-template', 'node-rules'], topicIds: ['node-rules'] },
    bwd_recipe_semantic_tokens: {
      exampleIds: ['semantic-tokens', 'tokens-and-shape'],
      topicIds: ['customization'],
    },
    bwd_recipe_theme: { exampleIds: ['theme'], topicIds: ['customization'] },
  } satisfies Readonly<Record<string, WorkflowDesignerMcpPromptRecipe>>);

const contextArgument = {
  name: 'context',
  description: 'Optional client-controlled text context, limited to 1 MiB of UTF-8 text.',
  required: false,
} as const;
const exampleIdArgument = {
  name: 'exampleId',
  description: 'Optional canonical profile example id to narrow the recipe to one example.',
  required: false,
} as const;

const recipePrompt = (name: string, description: string): McpPromptContract => ({
  name,
  description,
  arguments: [contextArgument, exampleIdArgument],
});

/**
 * The eight advertised prompts, sorted by name — `protocolConformance.atdd.spec.ts` requires
 * `prompts/list` to come back sorted, and sorting the declaration is what makes that true by
 * construction rather than by a sort call nobody can see.
 */
export const workflowDesignerMcpPromptContracts: readonly McpPromptContract[] = [
  {
    name: 'bwd_onboarding',
    description: 'Generate a user message from canonical Workflow Designer onboarding guidance.',
    arguments: [contextArgument, exampleIdArgument],
  },
  recipePrompt(
    'bwd_recipe_connectivity',
    'Answer "how do I style connections between nodes" from the canonical connectivity example.',
  ),
  recipePrompt(
    'bwd_recipe_content_template',
    'Answer "how do I attach inline content to a node" from the canonical inline-content example.',
  ),
  recipePrompt(
    'bwd_recipe_diagnostic_fix',
    'Answer "how do I fix this diagnostic" from the canonical corrected-form example and its codes.',
  ),
  recipePrompt(
    'bwd_recipe_layout',
    'Answer "how do I lay the canvas out" from the canonical portable canvas-layout example.',
  ),
  recipePrompt(
    'bwd_recipe_node_template',
    'Answer "how do I define a reusable node template" from the canonical shape-plus-rule example.',
  ),
  recipePrompt(
    'bwd_recipe_semantic_tokens',
    'Answer "how do I use semantic tokens" from the canonical token and theme-token examples.',
  ),
  recipePrompt(
    'bwd_recipe_theme',
    'Answer "how do I design a theme" from the canonical safe theme-inheritance example.',
  ),
].sort((left, right) => (left.name < right.name ? -1 : left.name > right.name ? 1 : 0));
