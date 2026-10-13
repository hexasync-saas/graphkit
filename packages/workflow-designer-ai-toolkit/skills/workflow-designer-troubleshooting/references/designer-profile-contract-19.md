<!-- Canonical source: bwd://docs/designer-profile-contract; section 19 -->
## Standalone rule and theme boundary

No domain-aware producer, parser, validator, schema, declared root shape, or IntelliSense association exists for standalone files below `rules/` or `themes/`. In particular, `rules/*.yaml` and `themes/*.yaml` are not schema-backed documents. Rules and themes represented as the `nodeRules`, `connectivityRules`, and `themes` sections inside `designer.yaml` remain part of the schema-backed Designer Profile document.

The complete IntelliSense association table has two schema documents: `designer-profile.schema.json` on `**/designer.yaml`, and `sample-workflow.schema.json` on `**/samples/*.yaml` and `**/samples/*.yml`. That broader editor glob does not make nested samples or `.yml` files canonical workspace or bundle members. The open sample-workflow schema describes a `sampleWorkflows` item and does not require an `id`, `workflow`, or `design` root field.

