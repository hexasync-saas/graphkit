/*
 * The default look of the canvas chrome: the beehexa.design icon dock, the group toggle, the card surface and the
 * edge label type. Internal module: not re-exported from index.ts.
 *
 * Every rule is a zero-specificity `:where()` rule, so any host stylesheet rule wins without `!important`, and each
 * value reads a `--graphkit-*` variable before its design token, so a host can also restyle a part by setting the
 * variable on the canvas or an ancestor. High contrast (`data-bh-contrast="high"`) reaches the dock and the toggle
 * through the `--graphkit-contrast-*` roles, as it reaches the cards and edges.
 */
/** The resting edge and arrowhead ink: the brand blue of the info border role, which flips with the theme. */
export const workflowDefaultEdgeInk = 'var(--graphkit-contrast-edge, var(--graphkit-edge, var(--graphkit-accent, var(--bh-color-border-info))))';
const focusWidth = 'var(--graphkit-contrast-focus-width, var(--bh-border-width-focused))';
const iconInk = 'var(--graphkit-contrast-muted, var(--bh-color-icon))';
const visuallyHidden = 'position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; overflow: hidden; clip-path: inset(50%); white-space: nowrap; border: 0;';

export const workflowDefaultLookCss = `
  :where(.graphkit-canvas .graphkit-dock) { box-sizing: border-box; align-items: center; gap: var(--graphkit-dock-gap, var(--bh-space-025)); padding: var(--graphkit-dock-padding, var(--bh-space-050)); color: var(--graphkit-dock-fg, var(--graphkit-chrome-fg, ${iconInk})); background: var(--graphkit-dock-bg, var(--graphkit-chrome-bg, var(--bh-color-surface))); border: var(--bh-border-width-default) solid var(--graphkit-dock-border, var(--graphkit-chrome-border, var(--graphkit-contrast-node-border, var(--bh-color-border)))); border-radius: var(--graphkit-dock-radius, var(--bh-radius-100)); box-shadow: var(--graphkit-dock-shadow, var(--bh-elevation-shadow-raised)); }
  :where(.graphkit-canvas .graphkit-dock > [role="alert"]:not(:empty)) { padding: 0 var(--bh-space-075); color: var(--bh-color-text-danger); font: var(--bh-font-body-small); }
  :where(.graphkit-canvas .graphkit-dock > [role="alert"]:empty) { ${visuallyHidden} }
  :where(.graphkit-canvas .graphkit-dock-button) { position: relative; box-sizing: border-box; display: inline-flex; align-items: center; justify-content: center; gap: var(--bh-space-050); min-width: var(--graphkit-dock-button-size, var(--bh-size-control-default)); height: var(--graphkit-dock-button-size, var(--bh-size-control-default)); margin: 0; padding: 0 var(--bh-space-075); font: var(--bh-font-label-small); color: inherit; background: transparent; border: 0; border-radius: var(--graphkit-dock-button-radius, var(--bh-radius-050)); cursor: pointer; }
  :where(.graphkit-canvas .graphkit-dock-button[hidden]) { display: none; }
  :where(.graphkit-canvas .graphkit-dock-button:hover:not(:disabled)) { color: var(--graphkit-dock-fg-hover, var(--bh-color-text)); background: var(--graphkit-dock-hover, var(--graphkit-chrome-hover, var(--bh-color-background-neutral-subtle-hover))); }
  :where(.graphkit-canvas .graphkit-dock-button:active:not(:disabled)) { background: var(--graphkit-dock-pressed, var(--bh-color-background-neutral-subtle-pressed)); }
  :where(.graphkit-canvas .graphkit-dock-button:is([aria-pressed="true"], [aria-expanded="true"]):not(:disabled)) { color: var(--graphkit-dock-fg-selected, var(--graphkit-contrast-muted, var(--graphkit-accent, var(--bh-color-text-info)))); background: var(--graphkit-dock-selected, var(--bh-color-background-selected)); }
  :where(.graphkit-canvas .graphkit-dock-button:disabled) { color: var(--graphkit-dock-fg-disabled, var(--bh-color-icon-disabled)); background: transparent; cursor: not-allowed; }
  :where(.graphkit-canvas .graphkit-dock-button:focus-visible) { outline: ${focusWidth} solid var(--bh-color-border-focus); outline-offset: calc(-1 * ${focusWidth}); }
  :where(.graphkit-canvas .graphkit-dock-button:has(> [data-workflow-dock-icon]) > [data-workflow-control-label]) { ${visuallyHidden} }
  :where(.graphkit-canvas .graphkit-dock [data-workflow-zoom-menu] > .graphkit-dock-button) { min-width: calc(2 * var(--graphkit-dock-button-size, var(--bh-size-control-default))); color: var(--graphkit-dock-fg-hover, var(--bh-color-text)); font-variant-numeric: tabular-nums; }
  @media (any-pointer: coarse) { :where(.graphkit-canvas .graphkit-dock-button) { min-width: var(--graphkit-dock-button-size, var(--bh-size-target-touch)); height: var(--graphkit-dock-button-size, var(--bh-size-target-touch)); } }
  :where(.graphkit-canvas [data-group-toggle]) { box-sizing: border-box; display: inline-grid; place-items: center; margin: 0; padding: 0; color: var(--graphkit-group-toggle-fg, ${iconInk}); background: var(--graphkit-group-toggle-bg, transparent); border: 0; border-radius: var(--graphkit-group-toggle-radius, var(--bh-radius-050)); cursor: pointer; }
  :where(.graphkit-canvas [data-group-toggle]:hover) { color: var(--graphkit-dock-fg-hover, var(--bh-color-text)); background: var(--graphkit-group-toggle-hover, var(--bh-color-background-neutral-subtle-hover)); }
  :where(.graphkit-canvas [data-group-toggle]:active) { background: var(--graphkit-dock-pressed, var(--bh-color-background-neutral-subtle-pressed)); }
  :where(.graphkit-canvas [data-group-toggle]:focus-visible) { outline: ${focusWidth} solid var(--bh-color-border-focus); outline-offset: var(--bh-state-focus-offset); }
  :where(.graphkit-canvas [data-workflow-scene] > [data-node-id][data-workflow-surface="card"]) { box-shadow: var(--graphkit-node-shadow, var(--bh-elevation-shadow-raised)); }
  :where(.graphkit-canvas [data-workflow-scene] > [data-node-id][data-workflow-surface="card"]:hover) { box-shadow: var(--graphkit-node-shadow-hover, var(--bh-elevation-shadow-overlay)); }
  :where(.graphkit-canvas [data-edge-label]) { font: var(--graphkit-label-font, var(--bh-font-label-small)); }
`;
