/**
 * `@beehexa/workflow-designer-playground/vanilla`: the framework-free playground surface plus the vanilla
 * renderer adapters only. A consumer importing this entry carries no rendering framework.
 *
 * ⛔ IT IS A RE-EXPORT, NOT A SECOND DEFINITION: the same modules `.` publishes, so the symbols are identical.
 * The cross-framework fixture runner (`runWorkflowFixture`) is published from `.` only.
 */
export * from './playgroundSurface.js';
export * from './vanillaPlaygroundAdapters.js';
