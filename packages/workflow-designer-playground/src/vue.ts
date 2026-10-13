/**
 * `@beehexa/workflow-designer-playground/vue`: the framework-free playground surface plus the Vue
 * renderer adapters only. A consumer importing this entry carries `vue` and `@vue-flow/core`, never React.
 *
 * ⛔ IT IS A RE-EXPORT, NOT A SECOND DEFINITION: the same modules `.` publishes, so the symbols are identical.
 * The cross-framework fixture runner (`runWorkflowFixture`) is published from `.` only.
 */
export * from './playgroundSurface.js';
export * from './vuePlaygroundAdapters.js';
