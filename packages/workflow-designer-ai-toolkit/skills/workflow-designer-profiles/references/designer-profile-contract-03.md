<!-- Canonical source: bwd://docs/designer-profile-contract; section 3 -->
## Technical reference

A Designer Profile is portable data, not executable configuration. Its schema version is exposed as `DESIGNER_PROFILE_SCHEMA_VERSION`, and the JSON Schema is exported as `DESIGNER_PROFILE_JSON_SCHEMA`. The public `DesignerProfile` type describes the same container. Use `compileDesignerProfile` to validate and resolve a profile before scene compilation.

