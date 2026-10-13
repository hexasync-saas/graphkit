/**
 * The canonical profile-folder member vocabulary, stated ONCE.
 *
 * ⛔ THE EXTENSION HOST AND THE BROWSER MUST AGREE BYTE FOR BYTE. `profileCommands.ts` projects the
 * open folder onto these names and republishes the WHOLE folder from them, while
 * `playgroundApp/index.ts` reads the pushed snapshot with them. They were declared independently in
 * both files: the day one side renames `samples/` the other does not stop reading — it starts
 * reading nothing, and because `session.save` publishes the candidate as the whole folder, a member
 * the two sides disagree about is a member DELETED.
 *
 * ⚠️ BUILTIN-FREE AND IMPORT-FREE on purpose. It is reachable from the browser-only playground
 * bundle, from `extension.browser.ts`'s port graph and from the Node entry alike, so it may not
 * name `vscode`, `node:*` or any package.
 */

/** The canonical profile member at the root of a profile folder. */
export const WORKFLOW_DESIGNER_PROFILE_MEMBER = 'designer.yaml';

/** The directory prefix every sample member sits under. */
export const WORKFLOW_DESIGNER_SAMPLE_PREFIX = 'samples/';

/** The extension every sample member carries. */
export const WORKFLOW_DESIGNER_SAMPLE_SUFFIX = '.yaml';
