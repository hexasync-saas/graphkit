# Theming and tones

Match the canvas to your brand with CSS variables, and give nodes and edges a colour meaning with named tones.

| Item | Detail |
| --- | --- |
| Use it when | You need your brand colours, dark mode, high contrast, or colour-coded nodes and edges |
| Entry point | `--graphkit-*` CSS variables on the canvas container or an ancestor |
| Tone options | `cardTones` for node cards, `edgePresentation.tones` for edges |
| Stylesheet | `@beehexa/graphkit/theme.css`, imported once |
| Bounded context | [Presentation](concepts.md#bounded-contexts) |
| FSD layer | shared |
| Related | [Rendering](rendering.md), [Controls and panels](controls-and-panels.md), [Accessibility](accessibility.md) |

You never rebuild or remount the canvas to theme it. A variable change applies at once.

## Guides

### Change the accent colour

**Before you start:** you have a `host` from the [tutorial](tutorial.md).

The accent appears on edges, the selected dock button, the trace bar, the minimap selection and the card icon tile.

1. Set `--graphkit-accent` in a rule for a class of your own.

   ```css
   /* graph-theme.css */
   .brand-graph {
     --graphkit-accent: #5b21b6;
   }
   ```

2. Import the stylesheet after the theme, and add the class to the container.

   ```ts
   // main.ts
   import '@beehexa/graphkit/theme.css';
   import './graph-theme.css';

   host.classList.add('brand-graph');
   ```

3. Optional: set one of the [accent variables](#accent) to give that part its own colour.

**Result:** edges, selection cues and card icon tiles use your accent, and the tile background is a 15 % tint of it. Every other part keeps its design token.

### Give a node a tone

**Before you start:** you have a `canvas` and a `graph` from the [tutorial](tutorial.md).

A [tone](concepts.md#glossary) is a named colour role. The canvas gives it no meaning; your app does.

1. Set `cardLook.tone` on the node.

   ```ts
   // tones.ts
   const nodes = graph.nodes.map((node) =>
     node.id === 'finish'
       ? { ...node, cardLook: { ...node.cardLook, tone: 'green' } }
       : node,
   );
   ```

2. Give the canvas the new graph.

   ```ts
   // tones.ts
   canvas.setGraph({ ...graph, nodes });
   ```

**Result:** the Finish card draws its icon badge in green. See [Built-in tones](#tones) for every name.

### Add a tone name of your own

**Before you start:** you have a `host` and a `graph` from the [tutorial](tutorial.md). A node sets `cardLook: { tone: 'brand' }`.

1. Define the tone's colours as CSS variables. The name may use letters, digits, `_` and `-`.

   ```css
   /* graph-theme.css */
   .brand-graph {
     --graphkit-tone-brand-bg: var(--bh-color-blue-3);
     --graphkit-tone-brand-fg: var(--bh-color-blue-11);
   }
   ```

2. Optional: define the tone in code instead. A `cardTones` entry wins over the CSS variables.

   ```ts
   // main.ts
   import { createWorkflowCanvas } from '@beehexa/graphkit';

   const canvas = createWorkflowCanvas(host, graph, {
     cardTones: {
       brand: {
         background: 'var(--bh-color-blue-3)',
         color: 'var(--bh-color-blue-11)',
       },
     },
   });
   ```

**Result:** cards with the `brand` tone use your colours. The same background colours subroutine bands, including group headers.

### Colour an edge by tone

**Before you start:** you have the `host` and the `graph` from the [tutorial](tutorial.md).

1. Set `tone` on the edge. `blue`, `red` and `green` are built in and each has its own line pattern.

   ```ts
   // main.ts
   const edges = graph.edges.map((edge) => ({ ...edge, tone: 'urgent' }));
   ```

2. Define the stroke and dash pattern of your tone in `edgePresentation.tones`.

   ```ts
   // main.ts
   import { createWorkflowCanvas } from '@beehexa/graphkit';

   const canvas = createWorkflowCanvas(host, { ...graph, edges }, {
     edgePresentation: {
       tones: { urgent: { stroke: '#c2410c', dash: '6 3' } },
     },
   });
   ```

3. Optional: use CSS instead of code. It applies when no `edgePresentation.tones` entry exists for the name.

   ```css
   /* graph-theme.css */
   .brand-graph {
     --graphkit-edge-tone-urgent: #c2410c;
     --graphkit-edge-tone-urgent-dash: 6 3;
   }
   ```

**Result:** the edge, its arrowhead, its legend sample and its jump swatch use the tone.

### Switch to dark mode

**Before you start:** you have a canvas from the [tutorial](tutorial.md).

1. Set `data-theme` on the page root, or on any ancestor of the canvas.

   ```ts
   // theme-switch.ts
   document.documentElement.dataset.theme = 'dark';
   ```

**Result:** the canvas follows the dark design tokens at once. Without `data-theme`, it follows the system colour scheme.

### Turn on high contrast

**Before you start:** you have a `host` from the [tutorial](tutorial.md).

1. Set `data-bh-contrast="high"` on the container, an ancestor or the canvas's shadow host.

   ```ts
   // theme-switch.ts
   host.dataset.bhContrast = 'high';
   ```

2. Remove it to return to the normal look.

   ```ts
   // theme-switch.ts
   delete host.dataset.bhContrast;
   ```

**Result:** edges, borders, labels and tone badges use the text colour, and focus rings use the wider accent width. Selection, failure and your own tone colours keep their roles.

### Restyle the control dock

**Before you start:** you have a `host` with the `brand-graph` class, as in [Change the accent colour](#change-the-accent-colour).

1. Set the dock variables you want to change.

   ```css
   /* graph-theme.css */
   .brand-graph {
     --graphkit-dock-radius: 4px;
     --graphkit-dock-shadow: none;
     --graphkit-dock-button-size: 28px;
   }
   ```

**Result:** the dock is flatter and smaller. See [Chrome and controls](#chrome-and-controls) for every dock variable.

### Restore an override from before the default look

**Before you start:** your app overrode `--bh-diagram-edge` or `--bh-diagram-node-border` on an ancestor.

1. Set the graphkit variables instead. The default edge and node border no longer read those two tokens.

   ```css
   /* graph-theme.css */
   .brand-graph {
     --graphkit-edge: var(--bh-diagram-edge);
     --graphkit-node-stroke: var(--bh-diagram-node-border);
   }
   ```

**Result:** your earlier edge and border colours return. `MIGRATION.md` in the package lists how to restore every earlier default, in its "Default look" section.

## How it works

```mermaid
flowchart LR
  Part["Canvas part, such as an edge"] --> Own{"Your --graphkit-* variable is set?"}
  Own -- "Yes" --> UseOwn["Your value is drawn"]
  Own -- "No" --> Contrast{"High contrast is on?"}
  Contrast -- "Yes" --> UseContrast["--graphkit-contrast-* role is drawn"]
  Contrast -- "No" --> Accent{"The part follows the accent and --graphkit-accent is set?"}
  Accent -- "Yes" --> UseAccent["Your accent is drawn"]
  Accent -- "No" --> UseToken["Beehexa design token --bh-* is drawn"]
```

`theme.css` loads the Beehexa design tokens. graphkit defines no colour of its own: each part reads a `--graphkit-*` variable and falls back to a token.

`theme.css` leaves every `--graphkit-*` variable unset on purpose. Setting them there would also replace the high-contrast values. Every default rule is a zero-specificity `:where()` rule or a `var()` fallback, so your CSS always wins.

A few parts read the contrast role before your variable, for example the edge colour. Selection, failure and explicit tone colours always keep their own roles.

## Reference

### Layers

| Layer | Owner | Example |
| --- | --- | --- |
| Design tokens `--bh-*` | `@beehexa/design-tokens`, loaded by `theme.css` | `--bh-color-border-info` |
| Accent `--graphkit-accent` | You, on the canvas container or an ancestor | `--graphkit-accent` |
| Component variables `--graphkit-*` | You, on the canvas container or an ancestor | `--graphkit-edge` |
| Contrast roles `--graphkit-contrast-*` | The canvas, under `data-bh-contrast="high"` | `--graphkit-contrast-edge` |

### Light and dark

| Source | Effect |
| --- | --- |
| `data-theme="dark"` or `data-theme="light"` on an ancestor | Uses that token set |
| No `data-theme` | Follows the system colour scheme |

### High contrast

| Contrast role | Value under high contrast |
| --- | --- |
| `--graphkit-contrast-edge`, `--graphkit-contrast-node-border` | The text colour |
| `--graphkit-contrast-label`, `--graphkit-contrast-muted`, `--graphkit-contrast-tone` | The text colour |
| `--graphkit-contrast-focus-width` | The Beehexa accent border width, also on built-in controls and the detail panel |

| Setting | Effect |
| --- | --- |
| `data-bh-contrast="high"` on the canvas, an ancestor in the same DOM tree, or its shadow host | Turns the contrast roles on, at runtime |
| The system forced-colours mode | Edges and markers use the system text colour; selection and focus use the system highlight colour |

### Tones

| Tone | Card badge background and text | Edge and whiteboard stroke | Edge pattern |
| --- | --- | --- | --- |
| `blue` | `--bh-color-blue-3`, `--bh-color-blue-11` | `--bh-color-blue-9` | Solid |
| `red` | `--bh-color-red-3`, `--bh-color-red-11` | `--bh-color-red-9` | Dotted (`2 4`) |
| `green` | `--bh-color-green-3`, `--bh-color-green-11` | `--bh-color-green-9` | Dash-dot (`9 3 2 3`) |
| `yellow` | `--bh-color-yellow-3`, `--bh-color-yellow-11` | `--bh-color-yellow-9`, whiteboard only | — |
| `success`, `warning`, `danger`, `info` | The matching status roles | — | — |

Any other name, such as `teal` or `brand`, is a host tone and has no built-in status. `WHITEBOARD_TONES` is `['blue', 'red', 'green', 'yellow']`.

### Card tones

| Source | Precedence |
| --- | --- |
| `cardTones: { name: { background, color } }` option | Highest; replaces a built-in tone or adds a name |
| `--graphkit-tone-<name>-bg`, `--graphkit-tone-<name>-fg` | When no `cardTones` entry exists |
| Built-in palette | Fallback |

The older semantic tone names stay supported. Detail-panel header icons read the same variables with their own `panel.headerTones` map; a `headerTones` entry wins on its own, independent of `cardTones`.

### Edge tones

| Source | Precedence |
| --- | --- |
| Edge `execution` colour, or `edgePresentation.executionColors` | Highest |
| `edgePresentation.tones: { name: { stroke, dash? } }` | Before built-in tones and CSS variables |
| `--graphkit-edge-tone-<name>`, `--graphkit-edge-tone-<name>-dash` | When no `edgePresentation.tones` entry exists |
| Built-in `blue`, `red`, `green` | Fallback |

| `edgePresentation` field | Effect |
| --- | --- |
| `tones` | Your stroke and dash per tone name |
| `executionColors` | Colours per execution state: `reached`, `unfinished`, `failed`, `notTaken` |
| `name(edge)` | Builds the accessible name of an edge |
| `reducedMotion` | `true` keeps every edge still. See [Reduced motion](accessibility.md#reduced-motion) |

A failure edge, or an edge whose execution failed, shows a danger-coloured circle-x icon beside its label.

### Accent

`--graphkit-accent` is unset by default. Each part below reads its own variable and its high-contrast role, then the accent, then its design token. The high-contrast column says whether the role is read before or after your variable.

| Part | Own variable | High-contrast role | Token when the accent is unset |
| --- | --- | --- | --- |
| Resting edge and arrowhead | `--graphkit-edge` | `--graphkit-contrast-edge`, before | `--bh-color-border-info` |
| Selected or highlighted edge | `--graphkit-edge-active` | None | `--bh-diagram-selection-ring` |
| Selection ring of a node, and the stroke of a selected edge | `--graphkit-selection-ring` | None | `--bh-diagram-selection-ring` |
| Pressed dock button icon | `--graphkit-dock-fg-selected` | `--graphkit-contrast-muted`, after | `--bh-color-text-info` |
| Trace bar checkbox | `--graphkit-trace-bar-accent` | None | `--bh-color-border-selected` |
| Selected minimap node | `--graphkit-minimap-selected` | None | `--bh-color-border-selected` |
| Card icon tile, icon | `--graphkit-card-tile-fg` | `--graphkit-contrast-tone`, before | `--bh-color-icon-info` |
| Card icon tile, background | `--graphkit-card-tile-bg` | None | `--bh-color-background-info-subtle` |

The tile background uses `color-mix(in srgb, <accent> 15%, transparent)` only when the accent is set. PNG export reads computed colours, so it captures the accent too.

### Component variables

Each table lists every variable the part reads. An unset variable keeps its design-token fallback.

#### Canvas, nodes and cards

| Variables | What they style |
| --- | --- |
| `--graphkit-bg` | Canvas background |
| `--graphkit-node-fill`, `--graphkit-node-stroke` | Node fill and border |
| `--graphkit-node-title`, `--graphkit-node-description` | Title and description text |
| `--graphkit-node-shadow`, `--graphkit-node-shadow-hover` | Card shadow at rest and on hover |
| `--graphkit-node-execution-ink` | Text of an execution state |
| `--graphkit-card-text-wrap`, `--graphkit-card-text-white-space` | How card text wraps |
| `--graphkit-card-tile-bg`, `--graphkit-card-tile-fg`, `--graphkit-card-icon-size` | Card icon tile and icon size |
| `--graphkit-tone-<name>-bg`, `--graphkit-tone-<name>-fg` | Card tone colours |
| `--graphkit-group-bg`, `--graphkit-group-border` | Group fill and border |
| `--graphkit-group-toggle-bg`, `--graphkit-group-toggle-fg`, `--graphkit-group-toggle-hover` | Group toggle colours |
| `--graphkit-group-toggle-radius`, `--graphkit-group-toggle-icon-size` | Group toggle shape and icon |
| `--graphkit-resize-target` | Size of the resize hit target |

#### Edges

| Variables | What they style |
| --- | --- |
| `--graphkit-edge`, `--graphkit-edge-active` | Line and arrowhead; selected or highlighted line |
| `--graphkit-edge-context-width` | Width of a context edge |
| `--graphkit-edge-failure`, `--graphkit-edge-failure-icon` | Failure line and its icon |
| `--graphkit-edge-tone-<name>`, `--graphkit-edge-tone-<name>-dash` | Tone stroke and dash pattern |
| `--graphkit-edge-execution-reached`, `--graphkit-edge-execution-failed` | Reached and failed execution |
| `--graphkit-edge-execution-unfinished`, `--graphkit-edge-execution-unfinished-dash` | Unfinished execution |
| `--graphkit-edge-execution-notTaken`, `--graphkit-edge-execution-notTaken-dash` | A branch not taken |
| `--graphkit-edge-execution-width` | Line width of an execution state |
| `--graphkit-label-bg`, `--graphkit-label-fg`, `--graphkit-label-border` | Edge label colours |
| `--graphkit-label-font` | Edge label font; must be a concrete font value |

#### Edge hover card

| Variables | What they style |
| --- | --- |
| `--graphkit-hover-card-bg`, `--graphkit-hover-card-fg`, `--graphkit-hover-card-muted` | Card surface, title and detail text |
| `--graphkit-hover-card-border`, `--graphkit-hover-card-shadow` | Card border and shadow |

#### Chrome and controls

| Part | Variables |
| --- | --- |
| Shared chrome colours | `--graphkit-chrome-bg`, `--graphkit-chrome-fg`, `--graphkit-chrome-border`, `--graphkit-chrome-hover` |
| Shared chrome shape and text | `--graphkit-chrome-radius`, `--graphkit-chrome-shadow`, `--graphkit-chrome-font-size` |
| Shared text | `--graphkit-control-font-weight`, `--graphkit-font-mono` |
| Dock surface | `--graphkit-dock-bg`, `--graphkit-dock-fg`, `--graphkit-dock-border`, `--graphkit-dock-shadow` |
| Dock button states | `--graphkit-dock-hover`, `--graphkit-dock-pressed`, `--graphkit-dock-selected` |
| Dock icon states | `--graphkit-dock-fg-hover`, `--graphkit-dock-fg-selected`, `--graphkit-dock-fg-disabled` |
| Dock shape | `--graphkit-dock-radius`, `--graphkit-dock-gap`, `--graphkit-dock-padding` |
| Dock buttons | `--graphkit-dock-button-size`, `--graphkit-dock-button-radius`, `--graphkit-dock-icon-size` |
| Lists and menus | `--graphkit-list-bg`, `--graphkit-list-fg`, `--graphkit-list-border`, `--graphkit-list-muted` |
| List states | `--graphkit-list-hover`, `--graphkit-list-active`, `--graphkit-list-active-hover` |
| List indicator | `--graphkit-list-indicator`, `--graphkit-list-indicator-width` |
| Focus | `--graphkit-focus-outline`, `--graphkit-focus-outline-offset`, `--graphkit-focus-ring`, `--graphkit-focus-border` |
| Legend, dialog and panel close buttons | `--graphkit-focus-outline`, `--graphkit-focus-outline-offset`, `--graphkit-focus-ring` |
| Minimap | `--graphkit-minimap-node`, `--graphkit-minimap-selected`, `--graphkit-minimap-mask` |
| Minimap, shared | `--graphkit-group-bg`, `--graphkit-group-border`, `--graphkit-chrome-bg` |
| Legend | `--graphkit-legend-kind-bg`, `--graphkit-legend-kind-fg`, `--graphkit-legend-muted`, and the shared chrome colours |
| Find box | `--graphkit-find-border-width`, `--graphkit-find-radius`, `--graphkit-find-shadow`, `--graphkit-find-placeholder` |
| Find spacing | `--graphkit-find-empty-padding`, `--graphkit-find-input-padding`, `--graphkit-find-list-padding` |
| Find options | `--graphkit-find-option-min-height`, `--graphkit-find-option-padding`, `--graphkit-find-option-radius` |

Find also reads the focus variables. It uses `:focus-within`, so its focus cue stays while focus moves between its input and close button.

#### Trace bar

| Group | Variables |
| --- | --- |
| Trace bar | `--graphkit-trace-bar-padding`, `--graphkit-trace-bar-radius`, `--graphkit-trace-bar-track`, `--graphkit-trace-bar-muted` |
| Trace bar controls | `--graphkit-trace-bar-control-radius`, `--graphkit-trace-bar-control-height`, `--graphkit-trace-bar-accent` |
| Segmented control | `--graphkit-segment-gap`, `--graphkit-segment-padding`, `--graphkit-segment-item-padding` |
| Segment colours | `--graphkit-segment-fg`, `--graphkit-segment-on-bg` (the selected direction), `--graphkit-segment-on-shadow` |
| Font | The bar uses `--bh-font-label-default`, like Find, not the host page font. `--graphkit-chrome-font-size` still sets the size |
| Shared | `--graphkit-chrome-font-size`, `--graphkit-control-font-weight`, the shared chrome colours and the focus variables |

#### Detail panel

| Group | Variables |
| --- | --- |
| Colours | `--graphkit-panel-bg`, `--graphkit-panel-fg`, `--graphkit-panel-border`, `--graphkit-panel-muted`, `--graphkit-panel-hover` |
| Badge | `--graphkit-panel-badge-bg`, `--graphkit-panel-badge-fg` |
| Shape | `--graphkit-panel-radius`, `--graphkit-panel-head-padding` |

#### Shortcuts dialog and keycaps

| Part | Variables |
| --- | --- |
| Dialog | `--graphkit-shortcuts-backdrop`, `--graphkit-shortcuts-bg`, `--graphkit-shortcuts-fg`, `--graphkit-shortcuts-muted` |
| Dialog frame | `--graphkit-shortcuts-border`, `--graphkit-shortcuts-shadow`, `--graphkit-chrome-radius`, `--graphkit-chrome-font-size` |
| Keycap colours | `--graphkit-kbd-fill`, `--graphkit-kbd-bg`, `--graphkit-kbd-fg`, `--graphkit-kbd-border` |
| Keycap shape | `--graphkit-font-mono`, `--graphkit-kbd-border-width`, `--graphkit-kbd-padding`, `--graphkit-kbd-font-weight` |

`--graphkit-kbd-fill` wins over `--graphkit-kbd-bg`. Unset keycap variables keep the inherited text look.

#### Loading and status

| Part | Variables |
| --- | --- |
| Skeleton | `--graphkit-bg`, `--graphkit-skeleton`, `--graphkit-skeleton-shine` |
| Status text | `--graphkit-states-fg`, `--graphkit-states-muted`, `--graphkit-chrome-font-size` |
| Banner | `--graphkit-banner-bg`, `--graphkit-banner-fg`, `--graphkit-banner-border` |

The skeleton shimmer stops under reduced motion. It does not change the loading delay or block input.

## Limits and errors

| Condition | Result | What to do |
| --- | --- | --- |
| You set `--graphkit-accent` in a browser without `color-mix()` | The card icon tile has no background; every other part follows the accent | Set `--graphkit-card-tile-bg` too |
| `--graphkit-label-font: inherit` | A custom property cannot carry `inherit`; the label keeps its font | Use a rule such as `.graphkit-canvas [data-edge-label] { font: inherit }` |
| A tone name with characters other than letters, digits, `_` and `-` | Ignored; the part uses neutral roles | Use a safe name |
| An unknown card tone with no `cardTones` entry and no variables | The badge uses neutral roles | Define the tone |
| A variable that a part reads before its contrast role, such as `--graphkit-node-stroke` | Your value also replaces that part's high-contrast value | Unset it under `[data-bh-contrast="high"]` |
| You override `--bh-diagram-edge` or `--bh-diagram-node-border` | The default edge and node border ignore them | Set `--graphkit-edge` and `--graphkit-node-stroke` |
| You set `--graphkit-panel-width` or `--graphkit-panel-shadow` | No effect; the panel follows the canvas responsive layout | See [Controls and panels](controls-and-panels.md#detail-panel) |
| You restyle the trace bar smaller | Minimum mouse and touch target sizes still apply | Nothing |
| A legend, dialog or panel close button has your own shadow and no `--graphkit-focus-ring` | Your shadow stays; an inline `!important` shadow keeps priority | Set `--graphkit-focus-ring` to replace it |

## Related

- [Rendering](rendering.md#default-look): every part of the default look and its override.
- [Controls and panels](controls-and-panels.md): the dock, legend and detail panel these variables style.
- [Accessibility](accessibility.md#reduced-motion): reduced motion and the accessibility settings dialog.
