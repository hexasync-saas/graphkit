<!-- Canonical source: bwd://docs/styles-and-content-overrides; section 2 -->
## Content resolution precedence

Core selects the first defined [content key](bwd://docs/glossary#content-key "An inert exact registry key that selects host-registered node content.") in exactly this resolution order:

1. `inline` — the node's host-owned `WorkflowDesign.nodes[*].contentKey`
2. `custom` — the matching Designer Profile node rule's `contentKey`
3. `shape` — the resolved shape's `contentKey`
4. `global` — the profile's `fallbackContentKey`

`ContentResolution.trace` always contains those four entries. Content delivery requires a resolved shape: if no shape resolves, Core retains the selected four-entry trace but produces no delivery, registry lookup, or registration diagnostic. With a resolved shape, once the first defined key is selected, a missing, adapter-incompatible, or failing exact registration produces a visible text fallback and a structured diagnostic; it never retries a lower-precedence candidate. The selected delivery supplies a renderer-neutral [`ContentContext`](bwd://docs/glossary#content-context "The renderer-neutral context delivered with selected content.").

