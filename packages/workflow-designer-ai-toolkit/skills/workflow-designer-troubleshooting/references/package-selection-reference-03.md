<!-- Canonical source: bwd://docs/package-selection-reference; section 3 -->
## API stability and deprecation

Only documented public package entries are supported integration contracts. Their manifest stability classifications mean:

- **stable:** documented APIs/types follow the notice and migration policy below.
- **experimental:** opt-in; no compatibility or minimum deprecation-notice guarantee.
- **deprecated:** retained until its published removal date; use its stated replacement.
- **internal:** no external compatibility commitment, even when Node resolves the entry.

For a stable API, allow at least **180 calendar days** from first shipped notice before removal or an incompatible documented-contract change. Artifact-local README/API-reference and CHANGELOG notices identify the package, entry/symbol, affected version, replacement, migration steps and earliest removal date. Deprecated TypeScript APIs carry `@deprecated` in their declarations. This policy alone declares no API deprecated.

Do not silently redefine an unchanged protocol/schema, remove an API before the announced date, overwrite an existing artifact, withdraw previously granted license rights or weaken security boundaries. Urgent security fixes may disable unsafe behavior immediately with a security notice and mitigation; that exception does not authorize unrelated removals.

