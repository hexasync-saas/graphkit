# Migrating from @beehexa/hexasync-workflow-vanilla to @beehexa/graphkit

`@beehexa/graphkit` is the canvas that `@beehexa/hexasync-workflow-vanilla` 2612.14.7 shipped, under
general-purpose names. It draws the same thing: only names change, and the four retired built-in
tones move to the host. graphkit ships **no alias** for an old name, so apply every row below.

API function and type names (`createWorkflowCanvas`, `WorkflowCanvasGraph`, ...) and the
`data-workflow-*` attributes are unchanged in this release.

## Summary

| Kind | Rows |
| --- | --- |
| Package and stylesheet | 3 |
| CSS classes | 11 |
| Identifiers and data types | 2 |
| Data attributes | 1 |
| CSS variables | 123 |
| Design tokens read by the built-in tones | 12 |
| Tones | 5 |
| Removed exports | 10 |
| Options | 1 |
| Custom events | 0 (the canvas dispatches no custom events) |
| Canvas capability moved from the extension | 10 |
| Default look | 12 |
| **Total** | **190** |

## Package and stylesheet

| Old | New |
| --- | --- |
| `@beehexa/hexasync-workflow-vanilla` | `@beehexa/graphkit` |
| `@beehexa/hexasync-workflow-vanilla/whiteboard-geometry-worker` | `@beehexa/graphkit/whiteboard-geometry-worker` |
| `import '@beehexa/design-tokens/css'` | `import '@beehexa/graphkit/theme.css'` (it loads the design tokens) |

## CSS classes

| Old class | New class |
| --- | --- |
| `.hexasync-workflow-canvas` | `.graphkit-canvas` |
| `.hexasync-workflow-minimap` | `.graphkit-minimap` |
| `.hexasync-workflow-jump-controls` | `.graphkit-jump-controls` |
| `.hexasync-workflow-legend` | `.graphkit-legend` |
| `.workflow-minimap-node` | `.graphkit-minimap-node` |
| `.workflow-minimap-selected` | `.graphkit-minimap-selected` |
| `.workflow-minimap-dragging` | `.graphkit-minimap-dragging` |
| `.workflow-minimap-faded` | `.graphkit-minimap-faded` |
| `.workflow-minimap-group` | `.graphkit-minimap-group` |
| `.workflow-minimap-kind--<kind>` | `.graphkit-minimap-kind--<kind>` |
| `.workflow-legend-kind--<kind>` | `.graphkit-legend-kind--<kind>` |

## Identifiers and data types

| Old | New |
| --- | --- |
| `hexasync-workflow-arrow-<n>` (SVG marker `id` prefix) | `graphkit-arrow-<n>` |
| `application/x-hexasync-workflow-node` (drag-and-drop data type) | `application/x-graphkit-node+json` (exported as `WORKFLOW_NODE_MIME`) |

## Data attributes

| Old | New |
| --- | --- |
| `data-connector-role` (`dataset.connectorRole`) on card logo images and fallbacks | `data-logo-role` (`dataset.logoRole`) |

## CSS variables

Every `--wf-*` and `--workflow-*` variable is now `--graphkit-*`, with the rest of the name unchanged. `<tone>`, `<name>`, `<kind>` and `<channel>` stand for the value the canvas fills in.

| Old variable | New variable |
| --- | --- |
| `--wf-<kind>-bg` | `--graphkit-<kind>-bg` |
| `--wf-<kind>-fg` | `--graphkit-<kind>-fg` |
| `--wf-banner-bg` | `--graphkit-banner-bg` |
| `--wf-banner-border` | `--graphkit-banner-border` |
| `--wf-banner-fg` | `--graphkit-banner-fg` |
| `--wf-bg` | `--graphkit-bg` |
| `--wf-card-text-white-space` | `--graphkit-card-text-white-space` |
| `--wf-card-text-wrap` | `--graphkit-card-text-wrap` |
| `--wf-chrome-bg` | `--graphkit-chrome-bg` |
| `--wf-chrome-border` | `--graphkit-chrome-border` |
| `--wf-chrome-fg` | `--graphkit-chrome-fg` |
| `--wf-chrome-font-size` | `--graphkit-chrome-font-size` |
| `--wf-chrome-hover` | `--graphkit-chrome-hover` |
| `--wf-chrome-radius` | `--graphkit-chrome-radius` |
| `--wf-chrome-shadow` | `--graphkit-chrome-shadow` |
| `--wf-control-font-weight` | `--graphkit-control-font-weight` |
| `--wf-edge` | `--graphkit-edge` |
| `--wf-edge-active` | `--graphkit-edge-active` |
| `--wf-edge-context-width` | `--graphkit-edge-context-width` |
| `--wf-edge-execution-failed` | `--graphkit-edge-execution-failed` |
| `--wf-edge-execution-notTaken` | `--graphkit-edge-execution-notTaken` |
| `--wf-edge-execution-notTaken-dash` | `--graphkit-edge-execution-notTaken-dash` |
| `--wf-edge-execution-reached` | `--graphkit-edge-execution-reached` |
| `--wf-edge-execution-unfinished` | `--graphkit-edge-execution-unfinished` |
| `--wf-edge-execution-unfinished-dash` | `--graphkit-edge-execution-unfinished-dash` |
| `--wf-edge-execution-width` | `--graphkit-edge-execution-width` |
| `--wf-edge-failure` | `--graphkit-edge-failure` |
| `--wf-edge-failure-icon` | `--graphkit-edge-failure-icon` |
| `--wf-edge-tone-<cssTone>-dash` | `--graphkit-edge-tone-<cssTone>-dash` |
| `--wf-edge-tone-<safeTone>` | `--graphkit-edge-tone-<safeTone>` |
| `--wf-edge-tone-blue` | `--graphkit-edge-tone-blue` |
| `--wf-edge-tone-green` | `--graphkit-edge-tone-green` |
| `--wf-edge-tone-red` | `--graphkit-edge-tone-red` |
| `--wf-find-border-width` | `--graphkit-find-border-width` |
| `--wf-find-empty-padding` | `--graphkit-find-empty-padding` |
| `--wf-find-input-padding` | `--graphkit-find-input-padding` |
| `--wf-find-list-padding` | `--graphkit-find-list-padding` |
| `--wf-find-option-min-height` | `--graphkit-find-option-min-height` |
| `--wf-find-option-padding` | `--graphkit-find-option-padding` |
| `--wf-find-option-radius` | `--graphkit-find-option-radius` |
| `--wf-find-placeholder` | `--graphkit-find-placeholder` |
| `--wf-find-radius` | `--graphkit-find-radius` |
| `--wf-find-shadow` | `--graphkit-find-shadow` |
| `--wf-focus-border` | `--graphkit-focus-border` |
| `--wf-focus-outline` | `--graphkit-focus-outline` |
| `--wf-focus-outline-offset` | `--graphkit-focus-outline-offset` |
| `--wf-focus-ring` | `--graphkit-focus-ring` |
| `--wf-font-mono` | `--graphkit-font-mono` |
| `--wf-group-bg` | `--graphkit-group-bg` |
| `--wf-group-border` | `--graphkit-group-border` |
| `--wf-kbd-bg` | `--graphkit-kbd-bg` |
| `--wf-kbd-border` | `--graphkit-kbd-border` |
| `--wf-kbd-border-width` | `--graphkit-kbd-border-width` |
| `--wf-kbd-fg` | `--graphkit-kbd-fg` |
| `--wf-kbd-fill` | `--graphkit-kbd-fill` |
| `--wf-kbd-font-weight` | `--graphkit-kbd-font-weight` |
| `--wf-kbd-padding` | `--graphkit-kbd-padding` |
| `--wf-label-bg` | `--graphkit-label-bg` |
| `--wf-label-border` | `--graphkit-label-border` |
| `--wf-label-fg` | `--graphkit-label-fg` |
| `--wf-legend-kind-bg` | `--graphkit-legend-kind-bg` |
| `--wf-legend-kind-fg` | `--graphkit-legend-kind-fg` |
| `--wf-legend-muted` | `--graphkit-legend-muted` |
| `--wf-list-active` | `--graphkit-list-active` |
| `--wf-list-active-hover` | `--graphkit-list-active-hover` |
| `--wf-list-bg` | `--graphkit-list-bg` |
| `--wf-list-border` | `--graphkit-list-border` |
| `--wf-list-fg` | `--graphkit-list-fg` |
| `--wf-list-hover` | `--graphkit-list-hover` |
| `--wf-list-indicator` | `--graphkit-list-indicator` |
| `--wf-list-indicator-width` | `--graphkit-list-indicator-width` |
| `--wf-list-muted` | `--graphkit-list-muted` |
| `--wf-minimap-mask` | `--graphkit-minimap-mask` |
| `--wf-minimap-node` | `--graphkit-minimap-node` |
| `--wf-minimap-selected` | `--graphkit-minimap-selected` |
| `--wf-panel-badge-bg` | `--graphkit-panel-badge-bg` |
| `--wf-panel-badge-fg` | `--graphkit-panel-badge-fg` |
| `--wf-panel-bg` | `--graphkit-panel-bg` |
| `--wf-panel-border` | `--graphkit-panel-border` |
| `--wf-panel-fg` | `--graphkit-panel-fg` |
| `--wf-panel-head-padding` | `--graphkit-panel-head-padding` |
| `--wf-panel-hover` | `--graphkit-panel-hover` |
| `--wf-panel-muted` | `--graphkit-panel-muted` |
| `--wf-panel-radius` | `--graphkit-panel-radius` |
| `--wf-segment-fg` | `--graphkit-segment-fg` |
| `--wf-segment-gap` | `--graphkit-segment-gap` |
| `--wf-segment-item-padding` | `--graphkit-segment-item-padding` |
| `--wf-segment-on-bg` | `--graphkit-segment-on-bg` |
| `--wf-segment-on-shadow` | `--graphkit-segment-on-shadow` |
| `--wf-segment-padding` | `--graphkit-segment-padding` |
| `--wf-shortcuts-backdrop` | `--graphkit-shortcuts-backdrop` |
| `--wf-shortcuts-bg` | `--graphkit-shortcuts-bg` |
| `--wf-shortcuts-border` | `--graphkit-shortcuts-border` |
| `--wf-shortcuts-fg` | `--graphkit-shortcuts-fg` |
| `--wf-shortcuts-muted` | `--graphkit-shortcuts-muted` |
| `--wf-shortcuts-shadow` | `--graphkit-shortcuts-shadow` |
| `--wf-skeleton` | `--graphkit-skeleton` |
| `--wf-skeleton-shine` | `--graphkit-skeleton-shine` |
| `--wf-states-fg` | `--graphkit-states-fg` |
| `--wf-states-muted` | `--graphkit-states-muted` |
| `--wf-tone-<tone>-<channel>` | `--graphkit-tone-<tone>-<channel>` |
| `--wf-tone-<tone>-bg` | `--graphkit-tone-<tone>-bg` |
| `--wf-tone-<tone>-fg` | `--graphkit-tone-<tone>-fg` |
| `--wf-trace-bar-accent` | `--graphkit-trace-bar-accent` |
| `--wf-trace-bar-control-height` | `--graphkit-trace-bar-control-height` |
| `--wf-trace-bar-control-radius` | `--graphkit-trace-bar-control-radius` |
| `--wf-trace-bar-muted` | `--graphkit-trace-bar-muted` |
| `--wf-trace-bar-padding` | `--graphkit-trace-bar-padding` |
| `--wf-trace-bar-radius` | `--graphkit-trace-bar-radius` |
| `--wf-trace-bar-track` | `--graphkit-trace-bar-track` |
| `--workflow-contrast-edge` | `--graphkit-contrast-edge` |
| `--workflow-contrast-focus-width` | `--graphkit-contrast-focus-width` |
| `--workflow-contrast-label` | `--graphkit-contrast-label` |
| `--workflow-contrast-muted` | `--graphkit-contrast-muted` |
| `--workflow-contrast-node-border` | `--graphkit-contrast-node-border` |
| `--workflow-contrast-tone` | `--graphkit-contrast-tone` |
| `--workflow-internal-animated-tone-dash` | `--graphkit-internal-animated-tone-dash` |
| `--workflow-node-description` | `--graphkit-node-description` |
| `--workflow-node-execution-ink` | `--graphkit-node-execution-ink` |
| `--workflow-node-fill` | `--graphkit-node-fill` |
| `--workflow-node-stroke` | `--graphkit-node-stroke` |
| `--workflow-node-title` | `--graphkit-node-title` |
| `--workflow-resize-target` | `--graphkit-resize-target` |

## Design tokens read by the built-in tones

| Old token | New token |
| --- | --- |
| `--bh-flow-category-task-background` | `--bh-color-blue-3` (same colour: the old token is an alias of it) |
| `--bh-flow-category-task-foreground` | `--bh-color-blue-11` (same colour: the old token is an alias of it) |
| `--bh-flow-category-task-border` | `--bh-color-blue-9` (same colour: the old token is an alias of it) |
| `--bh-flow-category-dependency-background` | `--bh-color-red-3` (same colour: the old token is an alias of it) |
| `--bh-flow-category-dependency-foreground` | `--bh-color-red-11` (same colour: the old token is an alias of it) |
| `--bh-flow-category-dependency-border` | `--bh-color-red-9` (same colour: the old token is an alias of it) |
| `--bh-flow-category-transformation-background` | `--bh-color-green-3` (same colour: the old token is an alias of it) |
| `--bh-flow-category-transformation-foreground` | `--bh-color-green-11` (same colour: the old token is an alias of it) |
| `--bh-flow-category-transformation-border` | `--bh-color-green-9` (same colour: the old token is an alias of it) |
| `--bh-flow-category-pushStep-background` | `--bh-color-yellow-3` (same colour: the old token is an alias of it) |
| `--bh-flow-category-pushStep-foreground` | `--bh-color-yellow-11` (same colour: the old token is an alias of it) |
| `--bh-flow-category-pushStep-border` | `--bh-color-yellow-9` (same colour: the old token is an alias of it) |

## Tones

Built-in tones are the palette scales of `@beehexa/design-tokens` (`blue`, `red`, `green`, `yellow`) and the status tones (`success`, `warning`, `danger`, `info`). Edge built-ins stay `blue`, `red` and `green`.

| Old | New |
| --- | --- |
| `crimson` built-in tone (node cards, whiteboard) | Removed. To keep the exact output, pass it as a host tone: `cardTones: { crimson: { background: 'var(--graphkit-tone-crimson-bg, var(--bh-flow-category-validation-background))', color: 'var(--graphkit-tone-crimson-fg, var(--graphkit-contrast-tone, var(--bh-flow-category-validation-foreground)))' } }` (and the same entry in `panel.headerTones` if detail-panel headers use it) |
| `teal` built-in tone (node cards, whiteboard) | Removed. To keep the exact output, pass it as a host tone: `cardTones: { teal: { background: 'var(--graphkit-tone-teal-bg, var(--bh-flow-category-decision-background))', color: 'var(--graphkit-tone-teal-fg, var(--graphkit-contrast-tone, var(--bh-flow-category-decision-foreground)))' } }` (and the same entry in `panel.headerTones` if detail-panel headers use it) |
| `magenta` built-in tone (node cards, whiteboard) | Removed. To keep the exact output, pass it as a host tone: `cardTones: { magenta: { background: 'var(--graphkit-tone-magenta-bg, var(--bh-flow-category-loop-background))', color: 'var(--graphkit-tone-magenta-fg, var(--graphkit-contrast-tone, var(--bh-flow-category-loop-foreground)))' } }` (and the same entry in `panel.headerTones` if detail-panel headers use it) |
| `purple` built-in tone (node cards, whiteboard) | Removed. To keep the exact output, pass it as a host tone: `cardTones: { purple: { background: 'var(--graphkit-tone-purple-bg, var(--bh-flow-category-grouped-background))', color: 'var(--graphkit-tone-purple-fg, var(--graphkit-contrast-tone, var(--bh-flow-category-grouped-foreground)))' } }` (and the same entry in `panel.headerTones` if detail-panel headers use it) |
| `WHITEBOARD_TONES` = `blue, red, green, crimson, yellow, teal, magenta, purple` | `WHITEBOARD_TONES` = `blue, red, green, yellow`; a stored annotation with a retired tone is rejected as `Invalid annotation tone.` |

## Removed exports

| Old export | New |
| --- | --- |
| `createVsCodeHostBridge` | Removed from the core; the host owns it |
| `VsCodeHostBridge` | Removed from the core; the host owns it |
| `VsCodeHostBridgeOptions` | Removed from the core; the host owns it |
| `createVanillaRenderer` | Removed from the core; the host owns it |
| `VanillaRenderer` | Removed from the core; the host owns it |
| `VanillaRendererOptions` | Removed from the core; the host owns it |
| `RendererIntent` | Removed from the core; the host owns it |
| `RendererEvent` | Removed from the core; the host owns it |
| `RendererRecord` | Removed from the core; the host owns it |
| `Lifecycle` | Removed from the core; the host owns it |

## Options

| Old | New |
| --- | --- |
| `WorkflowSceneCaptureOptions.onPendingTask` (internal) | `onPendingWork` |

## Canvas capability moved from the extension

These helpers lived in the `hexasync-templates-vscode-ext` webview and now ship in graphkit under general-purpose
names. Each draws or behaves exactly as before; the host keeps every business word, tone and icon. "VX" below is that
repository.

| Old (VX source) | New graphkit export | To keep the exact output |
| --- | --- | --- |
| `layoutTaskFlow` geometry (`src/webview/taskFlowCanvas.ts`) | `layoutWorkflowHierarchy(input, options)` with `WorkflowHierarchyLayoutInput`, `WorkflowHierarchyLayoutGroup`, `WorkflowHierarchyLayoutFrame`, `WorkflowHierarchyLayoutEdge` | The host still builds the cards. Pass the top-level cards as `nodes`; each worker sub-graph as a `groups` entry whose `frames` are its phases (with their steps as `members`) and whose `members` are the frameless rules and field transformations; the sub-graph edges as `edges`; `payload.expanded` as `expanded`; `measured.headers` as `headers`. Card heights stay `max(card height, measured height)`. Large text: `cardWidth: 280, cardHeight: 80`; increased spacing: `gap: 32`. `sourceSite`/`targetSite` keep their names. Error `Task flow layout omitted node …` → `Hierarchy layout omitted node …` |
| `layoutProfileOverview`, `ProfileOverviewLayoutInput` (`src/lib/profileOverview/layout.ts`) | `layoutWorkflowStaged`, `WorkflowStagedLayoutInput`, `WorkflowStagedLayoutOptions` | Same arguments. Errors `Profile layout requires …` → `Staged layout requires …` |
| `packClusters` (private, same file) | Inside `layoutWorkflowStaged` | Also runs when a node is pinned: clusters without a pinned node are packed around the clusters with one. Stage columns are first lined up with their layout neighbours |
| `fallbackProfileOverview` (same file) | `layoutWorkflowFallbackGrid` | Same arguments |
| `withPorts` (private, `src/webview/compactFlowCanvas.ts`) | `withWorkflowPorts(nodes, edges, direction, heights, options)` | Defaults equal the old constants: `defaultHeight` 72 (`UNMEASURED_STEP_HEIGHT`), `defaultWidth` 280, `layerGap` 56 (`LAYER_GAP`) |
| `readableFit(canvas, viewport, topInset)`, `READABLE_ZOOM`, `FIT_PADDING`, `readableFitOptions` (`src/webview/profileFlowLook.ts`) | `readableWorkflowFit(canvas, viewport, { topInset })`, `READABLE_WORKFLOW_ZOOM`, `READABLE_WORKFLOW_FIT_PADDING`, `readableWorkflowFitOptions` | Same values (0.75 and 24) |
| `attachEdgeHoverCard(viewport, relationOf)`, `ProfileRelation { caption, family, ends }` (same file) | `attachWorkflowEdgeHoverCard(viewport, contentOf, { className })`, `WorkflowEdgeHoverContent { title, category, detail }` | Map `caption` → `title`, `family` → `category`, `ends` → `detail`. The card class `.profile-flow-edge-card` → `.graphkit-edge-hover-card`, styled by `theme.css`; pass `className: 'profile-flow-edge-card'` to keep the host stylesheet |
| `createDependencyFocus(viewport)` with `setGates`, `setSelected`, `dispose` (same file) | `createWorkflowEdgeReveal(viewport)` with `setEdges`, `setSelected`, `dispose` | `setGates` → `setEdges`. The stylesheet mark `data-profile-flow-dependencies` → `data-graphkit-edge-reveal-style`; rules are scoped to the viewport's own `data-graphkit-edge-reveal` mark instead of `.profile-flow-canvas` (same specificity) |
| `taskFlowNodeById`, `taskFlowEdgeEnd`, `isTaskFlowGroup` (`src/lib/taskFlow/taskFlowProjection.ts`) | `createWorkflowNestedQueries(isFrame)` → `nodeById`, `edgeEnd`, `isGroup`; `WorkflowNestedGraph`, `WorkflowNestedNode` | `createWorkflowNestedQueries(node => node.kind === 'phase')`; a `TaskFlowGraph` is a `WorkflowNestedGraph` as it is |
| `createTaskFlowA11y(root, controls, callbacks, overrides)`, `TaskFlowA11yTexts`, `TaskFlowA11yPreferences` (`src/webview/taskFlowA11y.ts`) | `createWorkflowAccessibilityPanel(root, controls, callbacks, { texts, storageKey, buttonAttributes })`, `WorkflowAccessibilityPanelTexts`, `WorkflowAccessibilityPreferences` | graphkit has no built-in text: pass `texts: { ...defaultTaskFlowA11yTexts, ...overrides }`, and to `setTexts` the full texts. `storageKey: 'hexasync.taskFlow.accessibility'` keeps saved preferences; `buttonAttributes: { 'data-task-flow-button': '' }` keeps the toolbar styling (graphkit also adds `data-graphkit-panel-button`). The system-motion note id `task-flow-system-motion-<n>` → `graphkit-system-motion-<n>` |

## Default look

graphkit now draws the beehexa.design look with no styling option. A host that passes its own hooks keeps them: each
row below is a default only. The new rules are zero-specificity `:where()` rules or `var()` fallbacks, so a host CSS
rule or `--graphkit-*` variable still wins. The "To keep the old look" column restores the previous default.

A host that restyles the canvas by overriding design tokens on an ancestor (for example a high-contrast mode that sets
`--bh-diagram-edge` and `--bh-diagram-node-border`) must now set `--graphkit-edge` and `--graphkit-node-stroke`
instead, or switch on graphkit's own high contrast (`data-bh-contrast="high"`, the `--graphkit-contrast-*` roles): the
default edge and node border no longer read those two tokens. The other `--bh-diagram-*` tokens are still read.

The PNG export stays flat: it drops the default card shadow, as it drops the selection ring, unless the node's own
`style` sets a `box-shadow`, the host passes `resolveAncestorInkBounds`, or `resolveNodeExportStyle` returns one.

| Old default | New default | To keep the old look |
| --- | --- | --- |
| Dock buttons showed text labels (`−`, `+`, `Fit`, ...) laid out inline | Each dock button shows a built-in 16 px Lucide icon in a 32 px button; the label stays the accessible name and is visually hidden | `dockIcons: { <name>: null }` for each button (a `null` entry draws no icon, so the text shows) |
| `dockIcons: {}` meant no icons | A missing entry draws the built-in icon; a factory replaces it; `null` removes it | Pass `null` for each name |
| Dock buttons had an `aria-label` only | The same text is also the `title` tooltip | No opt-out: the tooltip repeats the accessible name, and the label options change both |
| — | Icon names `pauseMotion` and `resumeMotion` (edge-animation button; `resumeMotion` while paused) | — (new names) |
| Dock, dock buttons, zoom-menu trigger and default viewer-action buttons were styled inline | Classes `graphkit-dock` (dock) and `graphkit-dock-button` (each button, the zoom trigger and the viewer actions); default-built viewer actions carry `data-workflow-viewer-default-look`. One raised surface (`--bh-color-surface`, `--bh-color-border`, `--bh-radius-card`, `--bh-elevation-shadow-raised`); hover, pressed, selected (`aria-pressed`/`aria-expanded`), focus-visible and disabled states | Style `.graphkit-dock` and `.graphkit-dock-button`, or set the `--graphkit-dock-*` variables |
| Group toggle text `−` / `+` | Chevron icon (`chevron-down` expanded, `chevron-right` collapsed), transparent icon button with hover and focus states | Style `[data-group-toggle]`; `--graphkit-group-toggle-bg`, `-fg`, `-hover`, `-radius`, `-icon-size` |
| A card with no icon had no icon tile | A card with no `icon`, no host icon renderer and no tone shows a box icon in an info tile (`--bh-color-background-info-subtle`, `--bh-color-icon-info`) | `cardLook: { icon: '' }`, or `--graphkit-card-tile-bg` / `--graphkit-card-tile-fg`, `--graphkit-card-icon-size` |
| Node border `--bh-diagram-node-border` | `--bh-color-border` | `--graphkit-node-stroke: var(--bh-diagram-node-border)` |
| Node radius `--bh-radius-100` | `--bh-radius-card` | Nothing: `--bh-radius-card` resolves to `--bh-radius-100` (0.5rem) in the design tokens, so only the token role changes |
| Plain nodes and cards had no shadow | Raised shadow at rest, overlay shadow on hover; the node carries `data-workflow-surface="card"` (not groups, shapes or annotations) | `--graphkit-node-shadow: none; --graphkit-node-shadow-hover: none` |
| Edge line and arrow `--bh-diagram-edge` (grey) | `--bh-color-border-info` (brand blue) | `--graphkit-edge: var(--bh-diagram-edge)` |
| Edge label background padding `[2, 4]`, radius 2, inherited font | Pill: padding `[8, 2]`, radius half the height (`data-edge-label-pill`), `--bh-font-label-small` | Edge `labelBgPadding: [2, 4]`, `labelBgBorderRadius: 2`; host rule `.graphkit-canvas [data-edge-label] { font: inherit }` (a custom property cannot carry the `inherit` keyword, so `--graphkit-label-font: inherit` does not work; set it to a concrete font value instead) |
