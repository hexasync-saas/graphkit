/**
 * `@beehexa/workflow-designer-playground/react`: the framework-free playground surface plus the React
 * renderer adapters only. A consumer importing this entry carries `react`, `react-dom` and `@xyflow/react`, never Vue.
 *
 * ⛔ IT IS A RE-EXPORT, NOT A SECOND DEFINITION: the same modules `.` publishes, so the symbols are identical.
 * The cross-framework fixture runner (`runWorkflowFixture`) is published from `.` only.
 */
export * from './playgroundSurface.js';
export * from './reactPlaygroundAdapters.js';
