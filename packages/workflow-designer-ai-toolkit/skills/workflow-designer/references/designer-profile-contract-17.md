<!-- Canonical source: bwd://docs/designer-profile-contract; section 17 -->
## Validation, YAML activation, and portable safety

Schema-closed objects reject unknown fields, validation enforces closed vocabularies and the limits above, and executable values are not portable data. Unknown or non-scalar node-rule matcher fields are the exception: they are retained as `invalidMatchers` warnings for correction rather than accepted as predicates. YAML export uses `exportDesignerProfileYaml`. Import is deliberately two-phase: call `prepareDesignerProfileYamlImport`, inspect its successful preview and diagnostics, then pass that exact unchanged preview object with the current profile in this argument order: `activateDesignerProfileImport(current, preview)`. Aliases and custom tags are forbidden; this path is not a generic YAML loader.

Do not put callbacks, DOM nodes, framework components, secrets, or machine-local paths in portable profile data. Content keys and other registration keys stay inert strings in the profile; runtime implementations remain in host registrations.

