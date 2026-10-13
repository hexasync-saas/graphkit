<!-- Canonical source: bwd://docs/designer-profile-contract; section 22 -->
## Finished configuration interchange

The standalone design UI's Import/Export destination produces TWO artifacts, travelling as two files:

| Filename | Independent version field | Contents |
| --- | --- | --- |
| `designer.yaml` | `DesignerProfile.schemaVersion`, currently 1 (`DESIGNER_PROFILE_SCHEMA_VERSION`) | Canonical visual policy: themes, tokens, shape catalogue, node/connectivity rules and inert profile data. |
| `workflow-design.json` | `WorkflowDesign.schemaVersion`, currently 1 (`WORKFLOW_DESIGN_SCHEMA_VERSION`) | Positions/sizes, waypoints/styles, nested workflow presentation, viewport and inert extensions. |

These fields are schema versions, not package/release versions. Their independent version contracts remain
separate. Choose each named Download button, then select both exact filenames together in another app
with the matching consumer-owned workflow. The Profile owner's bounded document parser reads both
(JSON is a YAML 1.2 subset); `exportDesignerProfileYaml` emits the profile, and the shared canonical JSON
codec emits the design, preserving finite values including negative zero.

The chosen two-files option avoids automatic multiple-download permission and a new container version.
The rejected containing-bundle option would either mislabel the existing profile/sample format, which
includes workflow fixtures, or introduce an unnecessary parallel container. Existing command-palette
profile-only, samples-only and complete sample-bundle operations retain their original meanings.

These configuration files do not carry framework components, host callbacks, executable content, host
registrations or the consumer's current workflow source. Supply the same WorkflowDefinition identities
and structure in the receiving app, plus its trusted components/callback registrations. Inert profile
`sampleWorkflows` records are preserved, not substituted for that workflow. Selection/focus/history
are transient session state. The two schemas do not embed or version WorkflowDefinition.

The paired import prepares through `createProfileSampleBundleExchangeSession.prepareImport`,
validates WorkflowDesign, resolves a history replacement preview without mutation, and requires explicit
activation through the existing exchange `activateImport` and one-model history replacement.
Cancellation, malformed/missing/extra files, unsupported versions, mismatched workflow paths and stale
previews preserve last-valid state. Activation is one Undo/Redo transition for both artifacts.
Each file is limited to `DESIGNER_PROFILE_LIMITS.maxYamlBytes` (2 MiB) before browser read.
Native File/Blob upload/download facilities suffice; no directory picker, VS Code or Node bridge is needed.

