# Visual Contract

> Current Graphkit contract: all current package paths resolve from `/config/feats/workflow-designer/graphkit`. Visual semantics remain binding; dated missing-implementation observations, source paths and qualification results are immutable historical baselines, not commands to reopen stories. In particular the six-region coverage prose below records 2026-10-05, not current implementation status. Templates PR18/19 are CLOSED/superseded without merge; their Designer history is included through `a1282642`. Never restore their Templates delivery path. Retained latency/host/calibration failures are historical/non-gating and never become successful evidence or automatic Story1.17 completion; Story8.4 stays retired. Follow local SPEC and the exact current sprint identity for implementation status.

## Theme model

> **Corrected 2026-10-05.** Two claims in this section were false against shipped code, and they
> were the two a consumer guideline would have quoted. They are quoted and corrected below rather
> than deleted, because an author who already read the old text needs to see which sentence moved.

Themes inherit from **exactly one parent** and cycles are invalid. The parent may be a built-in base
(`light`, `dark`) **or another custom theme**; the requirement is that inheritance is
**single-parent and acyclic** and that every chain terminates at a built-in base. (Earlier wording
elsewhere said the parent must be built-in. It need not be.)

### Correction 1 — the cascade had seven stages; it has three

> ~~"The compiler resolves built-in base, custom theme, global tokens, shape style, matched rule
> style, per-node instance style, then interaction state."~~

**Four of those seven stages did not exist, and still do not.** There is no shape-style stage, no
matched-rule-style stage and no profile-level per-node instance style in `DesignerProfile/v1`:
`profileCompiler.ts` has no such pass, and `DesignerShapeDeclaration` is
`{ geometry, sizing, contentKey? }` with no style member. What the compiler actually resolves, in
order, is:

1. **Built-in base** — `light` or `dark`, each a complete set of semantic tokens and the frozen
   empty style record.
2. **The inherited theme chain** — walked root-to-leaf, nearest ancestor last, merging `tokens` and
   merging `styles` per region.
3. **Interaction state** — selection and focus, applied by each adapter on top of everything else.

Between stages 2 and 3 each adapter also layers, in this order: the matched **connectivity
appearance** (for a route: colour, stroke, markers, handle forms) and the **per-node presentation
style** carried on the renderer node. Those are real, but they are not theme stages and they are not
authored in `themes:`.

### Correction 2 — `styles:` regions reached nothing; six of them now reach all three adapters

> ~~The `styles:` region block is part of the published theme cascade.~~

It was **published and inert**. The 21 style regions were validated at parse time, frozen and
emitted into the JSON schema at `/$defs/themeDeclaration/properties/styles`, and then dropped:
`ResolvedDesignerTheme` was `{ id, tokens }`, so nothing downstream could read them. A profile that
authored `styles:` rendered byte-identically to one that authored nothing.

Two changes closed this, and the second is the one that matters:

- `ResolvedDesignerTheme` gained a required `styles` member, flattened nearest-ancestor-last, the
  frozen empty record when the chain authored none. This carried the data as far as `scene.theme`.
- **The three adapters now read it — for six of the twenty-one regions.** (**CORRECTED 2026-10-05:** this correction's original wording implied all 21; see Correction 3 and the region disposition table below for the per-region truth.) A single shared projection in
  `packages/workflow-designer-core/src/themeStyleProjection.ts` (**CORRECTED 2026-10-05:** the package is `workflow-designer-core`, not `hexasync-workflow-core`; that is the other, pre-designer package family) turns one authored region into the inline
  style record each adapter already applies, and the vanilla, Vue and React adapters each overlay it
  on their token-derived base. Proven by
  `packages/workflow-designer-playground/src/__tests__/themeStyleRegionsReachAdapters.atdd.spec.ts` (**CORRECTED 2026-10-05:** package name, as above), which
  asserts that an authored region changes what each of the three projects, and that a theme
  authoring no region projects exactly what it projected before.

### Which mechanism to use

> **Corrected 2026-10-05 (third correction).** This section previously claimed adapter coverage for
> **seven** regions, framed the gap as a "v1" boundary, and told authors that styling a region with no
> adapter surface *"is legal and is **not** a diagnostic"*. All three statements are replaced below. The
> old text is quoted at each correction rather than deleted.

| | `tokens` | `styles` |
| --- | --- | --- |
| What it is | 44 published semantic token keys | 21 published regions × 22 published properties |
| Scope | the whole scene, by meaning (`node.background`, `connection.stroke`, `focus.outline`, …) | one named region of the canvas, node or edge chrome |
| Adapter coverage | **complete** — every adapter paints from tokens | **six regions reach a rendered element today**: `canvas`, `node`, `nodePort`, `nodeResizeHandle`, `connection`, `connectionLabel`. Eleven more are required to reach one, and four are declared non-projecting. See the region disposition table below. |
| Status | the mechanism with complete coverage | region-by-region; the disposition table is the single statement of which is which |

**Prefer `tokens`.** They are the mechanism with complete adapter coverage, they are what the built-in
light and dark baselines below are expressed in, and they are what every renderer reads first. Reach for
`styles` when you need a property tokens do not expose on a specific region — a dashed connection stroke,
a different border width on the node shell, a non-default port fill.

#### Correction 3 — the coverage claim was seven regions; it is six, and `connectionMarker` is a false positive

> ~~"**seven regions**: `canvas`, `node`, `nodePort`, `nodeResizeHandle`, `connection`,
> `connectionLabel`, `connectionMarker`"~~

**Six, not seven.** `PROJECTED_THEME_STYLE_REGIONS`
(`packages/workflow-designer-core/src/themeStyleProjection.ts:68-76`) does declare seven, and all three
adapters do call `region(theme, 'connectionMarker', …)` — vanilla `index.ts:425`, React `:1146`, Vue
`:1118`. **The result is written into a `marker` key that no adapter ever reads.** Every read site of the
projection object in all three adapters was enumerated; `themeStyles.marker` appears at none of them. The
markers that render take their paint from `route.connectionAppearance.color` instead: vanilla's `<marker>`
children in `<defs>` (`:889-932`), React's hand-drawn marker SVG (`:923-955`) and Vue's (`:917-947`).

**This is a trap for any audit and is recorded as one.** A grep for the region name finds a write site in
each adapter and reads as "wired". The write sites prove nothing. **Anyone re-verifying region coverage
must enumerate the read sites of the projection object, not the calls that build it.** The published
constant over-declares by exactly one member, and the only existing coverage test cannot catch it because
it compares key sets rather than rendered output (see the test note at the end of this section).

#### Correction 4 — there is no "v1" boundary on this gap, and authoring a non-projecting region **is** a diagnostic

> ~~"the other fourteen are validated and resolved but have no adapter surface in v1"~~ ·
> ~~"Authoring them is legal and is **not** a diagnostic; it simply has no visible effect. Do not document
> them as working styling."~~

Two separate corrections.

1. **The release boundary is withdrawn.** There is no "v1" and no post-v1 in this project (owner,
   2026-10-05): nobody can use the product yet, so everything required is required before release. FR97
   requires every admitted region either to reach the renderers through the shared projection or to be
   **declared** as carrying no projected style. "No adapter surface in v1" is not one of those two
   outcomes, and the instruction *"do not document them as working styling"* is a documentation freeze on
   a gap the plan now requires closed. The disposition table below replaces both.
2. **Authoring a region that carries no projected style emits a diagnostic.** The spec said it does not;
   Story 1.11 said it does; the story is right and this document is corrected to agree. The reason is
   FR97's own purpose: the failure this requirement exists to prevent is a region being *"accepted,
   validated and silently discarded"*, and silence is precisely the mechanism that let the whole `styles:`
   block ship inert and published for months without anyone noticing. A gate that accepts a statement it
   will not honour, and says nothing, is the defect. **It remains legal** — the profile still parses,
   still validates and still compiles, because rejecting it would break a profile authored against a
   later contract. So the diagnostic is **non-fatal, severity `warning`**, drawn from the versioned
   diagnostic catalogue, naming the region and quoting the recorded reason from the table below. "Legal"
   survives; "not a diagnostic" does not.

#### The region disposition table

**This table is the record Story 1.11 and its successors implement against. It is derived from the shipped
renderers at `hexasync-templates-vscode-ext` @ `83d6627`, branch `feats/workflow-designer`, by reading what
each adapter actually draws; no target below is invented.**

The established pattern every row follows is the one the six projecting regions already use:
`projectDesignerThemeStyleRegion(theme, region, paintTarget)` in
`packages/workflow-designer-core/src/themeStyleProjection.ts:99` returns a flat CSS record; each adapter's
private `projectThemeStyles` (vanilla `index.ts:359-423`, React `:1079-1148`, Vue `:1051-1120`) writes it
into a named key; one read site merges that key into the inline style of a named element or into a named
framework prop. A row is only "projecting" when the third step exists.

| # | Region | Disposition | Vanilla target | React target | Vue target |
|---|---|---|---|---|---|
| 1 | `canvas` | **projecting today** | `<section data-hexasync-workflow-renderer>` inline style, `setCanvasStyle` `:800-816` | `ReactFlow` `style` prop `:1684` | `VueFlow` `style` prop `:1688` |
| 2 | `canvasGrid` | **to project** — composed | the same root element's `backgroundImage` radial-gradient and `backgroundSize` `:811-812` | `:1099-1100` | `:1071-1072` |
| 3 | `minimap` | **non-projecting** — no element exists | — | — | — |
| 4 | `controls` | **non-projecting** — no element exists | — | — | — |
| 5 | `node` | **projecting today** | `<article data-hexasync-node-id>`, `setNodeStyle` `:1500` | React Flow `Node.style` `:1289` | Vue Flow node `style` `:1261` |
| 6 | `nodeLeadingIcon` | **to project** | `<span data-hexasync-content-slot="leading-icon">` `:1552-1553` | slot span `:780-783` | slot span `:673` |
| 7 | `nodeEyebrow` | **to project** | slot span `eyebrow` | same | same |
| 8 | `nodeTitle` | **to project** | slot span `title`, and the title fallback span `:1620-1623` | same | same |
| 9 | `nodeBody` | **to project** | slot span `body` | same | same |
| 10 | `nodeTrailingIcon` | **to project** | slot span `trailing-icon` | same | same |
| 11 | `nodeBadge` | **to project** | slot span `badges` | same | same |
| 12 | `nodePort` | **projecting today** | `<span data-hexasync-port-id>` `:1639-1673` | xyflow `Handle` `style` `:710` | `Handle` `style` `:700` |
| 13 | `nodeResizeHandle` | **projecting today** | `<button data-hexasync-resize-handle>` `:1759-1774` | `NodeResizer` `handleStyle` `:726-727` | resizer style `:709` |
| 14 | `connection` | **projecting today** | SVG `<path data-hexasync-route-id>` `:1227-1249` | `BaseEdge` `style` `:1056` | `BaseEdge` `style` `:1029` |
| 15 | `connectionLabel` | **projecting today** | SVG `<text data-hexasync-route-label>` `:1287` | `EdgeText` `labelStyle` `:1066` | `EdgeText` `labelStyle` `:1037` |
| 16 | `connectionMarker` | **to project** — projected into a dead key today | `<marker>` children in `<defs>` `:889-932`, `fill` and `stroke` | hand-drawn marker SVG `:923-955`, plus the `markerStart`/`markerEnd` descriptor's `color` `:1317-1322` | `:917-947`, plus `:1289-1294` |
| 17 | `selection` | **to project** — as the input to interaction state | `interactionStyle` `:468-486` and `routeInteractionStyle` `:488-501` | `:1151-1172`, `:1174+` | `:1123-1144`, `:1146-1159` |
| 18 | `focus` | **to project** — as the input to interaction state | the `focused` branch of the same helpers `:473-475` | `:1155-1158` | `:1127-1130` |
| 19 | `diagnosticError` | **to project** | `<g data-hexasync-diagnostic-marker>` and its `<line>`, `<circle>`, `<text>` `:1434-1470` | `:1633-1682` | `:1637-1684` |
| 20 | `diagnosticWarning` | **non-projecting** — no warning-kind decoration is drawn | — | — | — |
| 21 | `diagnosticConflict` | **non-projecting** — no conflict-kind decoration is drawn | — | — | — |

**Totals: 6 projecting today, 11 required to project, 4 declared non-projecting. 6 + 11 + 4 = 21.**

#### The four non-projecting declarations, with the reason each is admissible

FR97 admits "declared as carrying no projected style" as a satisfying outcome, and these four take it. Each
reason is the absence of a rendered element, measured — not a schedule.

- **`minimap` — no minimap is rendered by any adapter.** No `MiniMap` component is imported from
  `@xyflow/react` or `@vue-flow/core` in either framework adapter, and the vanilla renderer draws only
  `<section>`, `<svg>` and `<article>` elements. There is no element to carry the style. Giving the region
  a target would mean shipping a minimap, which is a product feature and not a theming change.
  **Revisit trigger:** a minimap ships in any adapter.
- **`controls` — no zoom/fit controls are rendered by any adapter.** No `Controls` component is imported;
  React renders `ReactFlow` (`:1683-1694`) with only `ViewportPortal` children and Vue renders `VueFlow`
  (`:1685-1698`) with only the `zoom-pane` slot. Same reason, same trigger.
- **`diagnosticWarning` — no warning-kind decoration is drawn.**
  `WorkflowRendererDiagnosticMarker.kind` is the single literal `'missing-target'`
  (`packages/workflow-designer-core/src/rendererScene.ts:382`), and every diagnostic marker in all three
  adapters paints from the `diagnostic.error.*` tokens regardless. There is one diagnostic decoration, it
  is an error, and `diagnosticError` (row 19) is its region. **Revisit trigger:** a second marker kind is
  added to `WorkflowRendererDiagnosticMarker`.
- **`diagnosticConflict` — no conflict-kind decoration is drawn.** Same measurement as the row above.
  **Considered and rejected:** mapping this region onto the edge-crossing treatments (vanilla
  `:1408-1430`, React `:987`/`:999`, Vue `:973`/`:984`). Rejected because a crossing is a geometric
  overlap, not a diagnosed conflict; those treatments are painted from `canvas.background` and carry no
  diagnostic identity. Binding a diagnostic region to them would make the region mean something the
  product does not mean. **Revisit trigger:** a conflict diagnostic acquires a rendered decoration.

#### The property surface, and the four regions that restrict it

Twenty-two properties are published (`packages/workflow-designer-profile/src/designerTheme.ts:94-117`).
Eighteen are mapped one-to-one by `STYLE_PROPERTY_TO_CSS`
(`themeStyleProjection.ts:23-42`); the four `shadow*` properties are **composed**, not missing — `projectShadow`
(`:81-90`) folds `shadowOffsetX`, `shadowOffsetY`, `shadowBlur` and `shadowColor` into one `boxShadow`
string, with `currentColor` as the colour default. 18 + 4 = 22, and the coverage check must count the
composed four as covered.

There are **no per-region property allow-lists today** — `projectDesignerThemeStyleRegion` loops over all
22 for every region, and the only per-call variance is `paintTarget`, which emits authored `color` as CSS
`fill` instead of `color`. Four of the newly-projecting regions require a restriction, and this is a
deliberate addition to the contract rather than an accident:

- **`canvasGrid`** honours `color` (the dot colour), `borderWidth` (the dot radius in pixels) and
  `opacity`, composed by a named helper on the `projectShadow` precedent, because the grid is a
  CSS gradient and no published property maps to `backgroundImage`. Other properties are not applied.
- **`selection`** and **`focus`** honour `borderColor` → `outlineColor`, `borderStyle` → `outlineStyle`,
  `borderWidth` → `outlineWidth` and `opacity`, composed by a named outline helper. Other properties are
  not applied, because an interaction ring is an outline and not a box: honouring `backgroundColor` on
  `selection` would repaint the whole node on select and destroy the cascade the next section states.
- **`connectionMarker`** honours `color`/`strokeColor` (as `fill` and `stroke` on the SVG marker shape),
  `strokeWidth` and `opacity`. Its paint-target divergence — `fill` on the SVG `<marker>` shape in all
  three adapters, and `color` on the framework `markerStart`/`markerEnd` descriptor in React and Vue — is
  **deliberate and recorded here**: an SVG shape takes `fill`, and the framework's marker descriptor takes
  a `color` field. It must be asserted by test, not left to a reader to rediscover.

A property authored on a region that restricts it away is covered by the same non-fatal `warning`
diagnostic as a non-projecting region, naming the property and the region.

#### Precedence for the two interaction regions

The chain in the next section ends with interaction state, which beats everything before it. `selection`
and `focus` are therefore **not** a layer beneath interaction state — they are **the authored inputs to
it**. Concretely, the interaction helpers compose their outline from the projected region first and fall
back to the `selection.outline`, `focus.outline` and `focus.ringStyle` tokens when the region authors
nothing. Authoring `selection.borderColor` changes the selection ring; interaction state still wins over
`styles.node`; and "interaction state is last" stays true. Without this rule the two regions would be
computed and then immediately overwritten, which is the same defect as `connectionMarker`'s dead key.

#### The existing coverage test is vacuously green and must be repaired, not supplemented

`packages/workflow-designer-playground/src/__tests__/themeStyleRegionsReachAdapters.atdd.spec.ts` authors
`connectionMarker: { color: '#ef4444' }` into its fixture at `:98` and never asserts it. Its three
per-adapter tests (`:122`, `:147`, `:161`) assert canvas, node, port, resizeHandle, route and label only —
and the React and Vue cases assert only canvas and two node properties. Its closing test (`:194-202`)
compares the projected-regions constant's key set against the fixture's key set and asserts `21 - 7 === 14`,
so a dead region passes a test whose own comment calls the set *"the regions the fixture proves are
wired"*. `nodePort`'s `#f59e0b` and `connection`'s `strokeDashArray` are also authored and unasserted.

The fix is a **per-region** test that changes one property of one region and asserts the rendered output of
all three adapters changes, failing when it does not. The vacuous assertions must be repaired in place, not
left standing beside a second spec. Current owner: **Story 1.15**, after Stories 1.11-1.14.
**Corrected 2026-10-06:** Story 1.11 owns the product-owned disposition/property contract and its data
validation; final rendered-output enforcement and in-place fixture repair belong to 1.15. Earlier
references to 1.11 record the unsplit historical assignment, not a current completion obligation.

### Precedence, stated once

For a node: built-in base tokens → inherited theme tokens → authored `styles.node` → the renderer
node's presentation style → interaction state (selection, focus). For a route: built-in base tokens
→ inherited theme tokens → authored `styles.connection` → the matched connectivity rule's appearance
→ interaction state. **A matched connectivity rule beats an authored theme style**, deliberately:
the rule is the more specific statement.

### The region vocabulary

The 21 regions are `canvas`, `canvasGrid`, `minimap`, `controls`, `node`, `nodeLeadingIcon`,
`nodeEyebrow`, `nodeTitle`, `nodeBody`, `nodeTrailingIcon`, `nodeBadge`, `nodePort`,
`nodeResizeHandle`, `connection`, `connectionLabel`, `connectionMarker`, `selection`, `focus`,
`diagnosticWarning`, `diagnosticError`, `diagnosticConflict`. Earlier prose in this document named
them informally ("leading icons", "ports", "edge", "arrow", "label"); those are not the authored
identifiers and never were. Each one's disposition - projecting, with its target element in each adapter, or non-projecting with its reason - is recorded in the region disposition table above, which is the single source for that question. Portable styling uses semantic tokens and a bounded property allowlist.
Trusted host CSS classes are registered by code and are renderer-specific.

## Light baseline

The reference style uses a `#f7f8fb` dotted canvas, `#d9dde7` dots, white node surfaces, `#d9dee8` one-pixel borders, restrained shadow, approximately 12px radius, muted eyebrow, strong dark title, pastel 40px icon well, low-contrast two-pixel connections, pill branch labels, and separate circular add-node affordances. Default rectangle size is approximately 260x76 with 16px horizontal padding and 12px content gaps. Cobalt denotes selection/focus; amber denotes warning/conflict.

## Dark baseline

The dark theme uses `#0b1020` canvas, `#25304a` dots, `#1b2333` node surfaces, `#334155` borders, `#e5e7eb` titles, `#94a3b8` secondary text, `#536078` default connections, and `#7795ff` selection. Icon wells preserve hue at restrained saturation. Dark mode is authored, not produced by color inversion.

## Shapes and sizing

Version 1 shapes are rectangle, square, triangle-up, triangle-right, triangle-down, triangle-left, diamond, ellipse, circle, and hexagon. A shared geometry/path contract drives all adapters. Square and circle enforce equal dimensions; polygon content uses geometry-specific safe areas.

Fixed nodes have exact width and height and expose no resize affordance. Resizable nodes may define initial, minimum, and maximum dimensions and resize only when host capabilities allow it.

## Parity

A resolved neutral scene is the appearance authority. Renderer adapters translate semantic roles to React Flow, Vue Flow, or DOM/SVG without re-resolving rules. Golden fixtures cover every built-in shape, light/dark themes, selected/focused/warning states, routes, markers, handles, labels, stacked icons, and missing-content fallback in all three renderers.
