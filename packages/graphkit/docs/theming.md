# Theming and tones

| Reader need | Outcome |
| --- | --- |
| Match the canvas to your brand | Set `--graphkit-*` CSS variables on the canvas or an ancestor; no option or rebuild needed |
| Give nodes and edges colour meaning | Named tones colour card badges, edges and annotations from the Beehexa palette, or from your own tone map |
| Support dark mode and high contrast | Light and dark follow the design tokens; high contrast switches to dedicated contrast roles |

```mermaid
flowchart LR
  T["@beehexa/graphkit/theme.css"] --> K["Beehexa design tokens (--bh-*)"]
  V["Your --graphkit-* variable"] -->|set| P[Canvas part]
  K -->|fallback| P
  C["data-bh-contrast=high"] --> R["--graphkit-contrast-* roles"] --> P
```

## How theming works

| Layer | Owner | Example |
| --- | --- | --- |
| Design tokens `--bh-*` | `@beehexa/design-tokens`, loaded by `theme.css` | `--bh-color-border-info` |
| Component variables `--graphkit-*` | You, on the canvas container or an ancestor | `--graphkit-edge` |
| Contrast roles `--graphkit-contrast-*` | The canvas, under high contrast | `--graphkit-contrast-edge` |

- Import `@beehexa/graphkit/theme.css` once. graphkit defines no colour of its own: each visual reads a `--graphkit-*` variable first and falls back to a design token.
- `theme.css` deliberately leaves `--graphkit-*` unset, because setting them would also replace the high-contrast values the canvas applies in forced-colours mode.
- Every default rule is a zero-specificity `:where()` rule or a `var()` fallback, so your CSS and variables always win.
- Variable changes apply at runtime and follow the host theme, without remounting.

```css
.my-graph {
  --graphkit-edge: var(--bh-color-border);
  --graphkit-node-shadow: none;
  --graphkit-node-shadow-hover: none;
  --graphkit-dock-radius: 4px;
}
```

## Light and dark

Light and dark follow the design tokens: `data-theme` on the page, or the system colour scheme.

## High contrast

- Set `data-bh-contrast="high"` on the canvas, an ancestor in the same DOM tree, or its shadow host. Changes apply at runtime and follow the active theme.
- Forced colours also switch to contrast roles.
- Every default reads the `--graphkit-contrast-*` roles first: `edge`, `label`, `muted`, `node-border`, `tone` and `focus-width`.
- Selection, failure and explicit host tone colours keep their own roles.
- Focus indicators on built-in controls use the Beehexa accent width in high contrast, including the detail panel.

## Tones

A **tone** is a named colour role. graphkit gives generic colour names no domain meaning; the host assigns it.

| Tone | Card badge background / text | Edge and whiteboard stroke |
| --- | --- | --- |
| `blue` | `--bh-color-blue-3` / `-11` | `--bh-color-blue-9` |
| `red` | `--bh-color-red-3` / `-11` | `--bh-color-red-9` |
| `green` | `--bh-color-green-3` / `-11` | `--bh-color-green-9` |
| `yellow` | `--bh-color-yellow-3` / `-11` | `--bh-color-yellow-9` (whiteboard only) |
| `success`, `warning`, `danger`, `info` | The matching status roles | |

- Any other name, such as `crimson`, `teal`, `magenta` or `purple`, is a **host tone** and conveys no built-in status.
- `WHITEBOARD_TONES` is `blue`, `red`, `green`, `yellow`.

### Card tones

| Source | Precedence |
| --- | --- |
| `cardTones: { name: { background, color } }` option | Highest; overrides a named palette or adds host names |
| `--graphkit-tone-<name>-bg`, `--graphkit-tone-<name>-fg` | For a safe tone name, when no `cardTones` entry exists |
| Beehexa palette | Fallback |

- The older semantic tone names stay supported.
- The same background variable colours subroutine bands, including group headers.
- Detail-panel header icons use both variables with their own `panel.headerTones` map; an explicit `headerTones` entry wins independently of `cardTones`.

```ts
import { createWorkflowCanvas } from '@beehexa/graphkit';

createWorkflowCanvas(document.querySelector<HTMLElement>('#graph')!, {
  nodes: [{ id: 'a', label: 'Approve', position: { x: 0, y: 0 }, cardLook: { tone: 'brand' } }],
  edges: [],
}, {
  cardTones: { brand: { background: 'var(--bh-color-blue-3)', color: 'var(--bh-color-blue-11)' } },
});
```

### Edge tones

- `blue`, `red` and `green` edges use the palette strokes (`--bh-color-<name>-9`) and distinct static line patterns by default.
- Override or add tones with `edgePresentation.tones: { name: { stroke, dash? } }`, or the `--graphkit-edge-tone-<name>` and `--graphkit-edge-tone-<name>-dash` variables.
- Toned failures and failed execution show a danger-coloured CircleX icon beside the edge label. Trace dimming and execution cues keep their own behaviour.
- The same presentation feeds markers, legend samples and jump swatches.
- `edgePresentation.executionColors` overrides execution state colours; `edgePresentation.name` builds accessible edge names.

## Component variables

Each list is the complete set the component reads. Unset variables keep their Beehexa fallback.

### Canvas, nodes and edges

| Part | Variables |
| --- | --- |
| Canvas | `--graphkit-bg` |
| Nodes | `--graphkit-node-fill`, `--graphkit-node-stroke`, `--graphkit-node-title`, `--graphkit-node-description`, `--graphkit-node-shadow`, `--graphkit-node-shadow-hover`, `--graphkit-node-execution-ink` |
| Card text | `--graphkit-card-text-wrap`, `--graphkit-card-text-white-space` |
| Card icon tile | `--graphkit-card-tile-bg`, `--graphkit-card-tile-fg`, `--graphkit-card-icon-size` |
| Card tones | `--graphkit-tone-<name>-bg`, `--graphkit-tone-<name>-fg` |
| Groups | `--graphkit-group-bg`, `--graphkit-group-border` |
| Group toggle | `--graphkit-group-toggle-bg`, `--graphkit-group-toggle-fg`, `--graphkit-group-toggle-hover`, `--graphkit-group-toggle-radius`, `--graphkit-group-toggle-icon-size` |
| Edges | `--graphkit-edge`, `--graphkit-edge-active`, `--graphkit-edge-context-width`, `--graphkit-edge-failure`, `--graphkit-edge-failure-icon` |
| Edge tones | `--graphkit-edge-tone-<name>`, `--graphkit-edge-tone-<name>-dash` |
| Edge execution | `--graphkit-edge-execution-reached`, `--graphkit-edge-execution-unfinished`, `--graphkit-edge-execution-unfinished-dash`, `--graphkit-edge-execution-notTaken`, `--graphkit-edge-execution-notTaken-dash`, `--graphkit-edge-execution-failed`, `--graphkit-edge-execution-width` |
| Edge labels | `--graphkit-label-bg`, `--graphkit-label-fg`, `--graphkit-label-border`, `--graphkit-label-font` |
| Resize | `--graphkit-resize-target` |
| Edge hover card | `--graphkit-hover-card-bg`, `--graphkit-hover-card-fg`, `--graphkit-hover-card-muted`, `--graphkit-hover-card-border`, `--graphkit-hover-card-shadow` |

`--graphkit-label-font` must be a concrete font value. A custom property cannot carry `inherit`; use a host rule such as `.graphkit-canvas [data-edge-label] { font: inherit }` instead.

### Chrome and controls

| Part | Variables |
| --- | --- |
| Shared chrome | `--graphkit-chrome-bg`, `--graphkit-chrome-fg`, `--graphkit-chrome-border`, `--graphkit-chrome-hover`, `--graphkit-chrome-radius`, `--graphkit-chrome-shadow`, `--graphkit-chrome-font-size`; `--graphkit-control-font-weight`; `--graphkit-font-mono` |
| Control dock | `--graphkit-dock-bg`, `--graphkit-dock-fg`, `--graphkit-dock-border`, `--graphkit-dock-radius`, `--graphkit-dock-shadow`, `--graphkit-dock-gap`, `--graphkit-dock-padding`, `--graphkit-dock-hover`, `--graphkit-dock-pressed`, `--graphkit-dock-selected`, `--graphkit-dock-fg-hover`, `--graphkit-dock-fg-selected`, `--graphkit-dock-fg-disabled`, `--graphkit-dock-button-size`, `--graphkit-dock-button-radius`, `--graphkit-dock-icon-size` |
| Lists and menus | `--graphkit-list-bg`, `--graphkit-list-fg`, `--graphkit-list-border`, `--graphkit-list-hover`, `--graphkit-list-muted`, `--graphkit-list-active`, `--graphkit-list-active-hover`, `--graphkit-list-indicator`, `--graphkit-list-indicator-width` |
| Focus | `--graphkit-focus-outline`, `--graphkit-focus-outline-offset`, `--graphkit-focus-ring`, `--graphkit-focus-border` |
| Minimap | `--graphkit-minimap-node`, `--graphkit-minimap-selected`, `--graphkit-minimap-mask`, plus `--graphkit-group-bg`, `--graphkit-group-border`, `--graphkit-chrome-bg` |
| Legend | `--graphkit-chrome-bg`, `--graphkit-chrome-fg`, `--graphkit-chrome-border`, `--graphkit-chrome-hover`; `--graphkit-legend-kind-bg`, `--graphkit-legend-kind-fg`, `--graphkit-legend-muted` |
| Find | `--graphkit-find-border-width`, `--graphkit-find-empty-padding`, `--graphkit-find-input-padding`, `--graphkit-find-list-padding`, `--graphkit-find-option-min-height`, `--graphkit-find-option-padding`, `--graphkit-find-option-radius`, `--graphkit-find-placeholder`, `--graphkit-find-radius`, `--graphkit-find-shadow`; focus variables |

### Trace bar

The trace bar accepts these variables:

| Group | Variables |
| --- | --- |
| Trace bar | `--graphkit-trace-bar-padding`, `--graphkit-trace-bar-radius`, `--graphkit-trace-bar-control-radius`, `--graphkit-trace-bar-control-height`, `--graphkit-trace-bar-track`, `--graphkit-trace-bar-muted`, `--graphkit-trace-bar-accent` |
| Segmented control | `--graphkit-segment-gap`, `--graphkit-segment-padding`, `--graphkit-segment-item-padding`, `--graphkit-segment-fg`, `--graphkit-segment-on-bg`, `--graphkit-segment-on-shadow` |
| Shared chrome | `--graphkit-chrome-font-size`, `--graphkit-control-font-weight`, `--graphkit-chrome-bg`, `--graphkit-chrome-fg`, `--graphkit-chrome-border`, and the focus variables |

- `--graphkit-segment-on-bg` colours the selected direction.
- Minimum mouse and touch target sizes still apply.

### Detail panel

- Colours: `--graphkit-panel-bg`, `--graphkit-panel-fg`, `--graphkit-panel-border`, `--graphkit-panel-muted`, `--graphkit-panel-hover`, `--graphkit-panel-badge-bg`, `--graphkit-panel-badge-fg`.
- Shape: `--graphkit-panel-radius`, `--graphkit-panel-head-padding`.
- Width and placement follow the canvas responsive layout, so `--graphkit-panel-width` and `--graphkit-panel-shadow` do not apply; see [Controls and panels](controls-and-panels.md#detail-panel).

### Shortcuts dialog and keycaps

| Part | Variables |
| --- | --- |
| Dialog | `--graphkit-shortcuts-backdrop`, `--graphkit-shortcuts-bg`, `--graphkit-shortcuts-fg`, `--graphkit-shortcuts-muted`, `--graphkit-shortcuts-border`, `--graphkit-shortcuts-shadow`, `--graphkit-chrome-radius`, `--graphkit-chrome-font-size` |
| Keycaps (`<kbd>`) | `--graphkit-font-mono`, `--graphkit-kbd-fill`, `--graphkit-kbd-bg`, `--graphkit-kbd-fg`, `--graphkit-kbd-border`, `--graphkit-kbd-border-width`, `--graphkit-kbd-padding`, `--graphkit-kbd-font-weight` |

- `--graphkit-kbd-fill` takes precedence over `--graphkit-kbd-bg`.
- Unset keycap variables keep the inherited text look.

### Focus on legend, dialog and panel controls

- The legend, shortcuts dialog and detail-panel close controls accept `--graphkit-focus-outline`, `--graphkit-focus-outline-offset` and `--graphkit-focus-ring`.
- Without a ring variable, existing host shadow styling stays effective; an inline `!important` shadow keeps priority.
- Find uses `:focus-within`, so its focus treatment stays visible while focus moves among its input and close control. It also accepts `--graphkit-focus-border`; Beehexa roles and the overlay shadow are the fallback.

### Loading and status

- `--graphkit-bg`, `--graphkit-skeleton`, `--graphkit-skeleton-shine`, `--graphkit-states-fg`, `--graphkit-states-muted`, `--graphkit-banner-bg`, `--graphkit-banner-fg`, `--graphkit-banner-border` and `--graphkit-chrome-font-size`.
- The skeleton shimmer stops under reduced motion. It does not change the loading delay or block input.

## Restore an earlier default

`MIGRATION.md` in the package lists every renamed variable and, in its "Default look" section, how to restore each earlier default. For example, a host that recoloured the canvas through `--bh-diagram-edge` and `--bh-diagram-node-border` now sets `--graphkit-edge` and `--graphkit-node-stroke`.
