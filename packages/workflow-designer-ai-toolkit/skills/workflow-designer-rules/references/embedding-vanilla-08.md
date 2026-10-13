<!-- Canonical source: bwd://docs/embedding-vanilla; section 8 -->
### Step editing and writeback boundary

Step-editing affordances appear only when the consumer declares the capability required by its registered edit action and supplies a successfully activated lease. An unregistered, unsupported, undeclared or revoked action has no edit button. The consumer's adapter callback owns any form, validation, source update and persistence. Writeback is always the consumer's adapter and never Designer writeback: the registry and renderer cannot infer a product schema or commit semantic changes to consumer sources. Trusted handlers run with consumer privileges; this is not a plugin sandbox. Consumer exceptions are not rewritten into registry diagnostic codes.

Playground's own Designer Profile and WorkflowDesign authoring changes its local configuration/design model; it is **not** a writeback path to another product's workflow source. The product's release does not depend on any consumer adopting it, migrating a route, removing legacy code or providing an adoption record. Release-cohort compatibility (BOM identity) and scene/visual parity remain binding and unaffected by that independence.

