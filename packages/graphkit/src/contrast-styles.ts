/**
 * Beehexa workflow contrast roles. The host opts in with data-bh-contrast="high"
 * on the canvas, an ancestor, or the canvas's shadow host. These roles do not
 * override status, selection or caller-provided presentation values.
 */
const highContrastRoles = `
  --graphkit-contrast-edge: var(--bh-color-text);
  --graphkit-contrast-node-border: var(--bh-color-text);
  --graphkit-contrast-muted: var(--bh-color-text);
  --graphkit-contrast-tone: var(--bh-color-text);
  --graphkit-contrast-label: var(--bh-color-text);
  --graphkit-contrast-focus-width: var(--bh-border-width-accent);
`;

export const workflowContrastStyles = `
  [data-bh-contrast="high"] .graphkit-canvas,
  .graphkit-canvas[data-bh-contrast="high"] { ${highContrastRoles} }
  :host([data-bh-contrast="high"]) .graphkit-canvas { ${highContrastRoles} }
  [data-bh-contrast="high"] [data-workflow-panel-split] > [data-workflow-panel-surface],
  .graphkit-canvas[data-bh-contrast="high"] + [data-workflow-panel-surface] { --graphkit-contrast-focus-width: var(--bh-border-width-accent); }
  :host([data-bh-contrast="high"]) [data-workflow-panel-split] > [data-workflow-panel-surface] { --graphkit-contrast-focus-width: var(--bh-border-width-accent); }
`;
