<!-- Canonical source: bwd://docs/designer-profile-contract; section 18 -->
## Profile folder layout

This layout is the on-disk **profile-folder artifact** contract. It does not turn each admitted path into a Designer Profile domain document.

```text
profile-folder/
├── designer.yaml
├── samples/
│   └── <safe-id>.yaml
├── rules/
│   └── <recursively-safe-opaque-path>
├── themes/
│   └── <recursively-safe-opaque-path>
└── .hexasync-profile-workspace/
    ├── manifest.json
    ├── commit.json
    └── stages/
        └── stage-<stage-id>.json
```

| Path record | Ownership | Workspace folder | Portable bundle |
| --- | --- | --- | --- |
| `designer.yaml` | Canonical profile document at the folder root. | Required profile member; the owning loader or session diagnoses a missing or invalid document. | Accepted as the profile member when the selected bundle kind includes a profile. |
| `samples/<safe-id>.yaml` | Canonical sample member: one direct child whose safe identifier is non-empty, normalized, bounded, is neither exactly `.` nor exactly `..`, and contains no separator, control character, or credential-shaped value. Internal dots are valid. | Admitted; the broad workspace also permits recursively safe files below `samples/`. | Accepted only as this direct `.yaml` form, with the member identity matching the sample identity. Nested paths, unsafe or mismatched identities, and `.yml` are rejected. |
| `rules/<recursively-safe-opaque-path>` | Opaque user-content path, not a standalone rule document contract. | Admitted recursively and carried as bytes without domain parsing. | Rejected by the exchange-session member policy. |
| `themes/<recursively-safe-opaque-path>` | Opaque user-content path, not a standalone theme document contract. | Admitted recursively and carried as bytes without domain parsing. | Rejected by the exchange-session member policy. |
| `.hexasync-profile-workspace/` | Implementation-private adapter state; not profile content. | Ignored while user content is enumerated. Do not author, consume, or version this tree as profile data. | Not a bundle member. |
| `.hexasync-profile-workspace/manifest.json` | Adapter-owned authoritative-revision manifest. | Private staging state. | Not a bundle member. |
| `.hexasync-profile-workspace/commit.json` | Adapter-owned in-progress commit intent. | Private staging state. | Not a bundle member. |
| `.hexasync-profile-workspace/stages/stage-<stage-id>.json` | Adapter-owned staged workspace snapshot. | Private staging state. | Not a bundle member. |

The workspace folder contract and portable bundle projection are deliberately different. Folder adapters admit `designer.yaml` plus recursively safe members below `rules/`, `samples/`, and `themes/`; they skip the private root when collecting profile content. Generic adapters and atomic publication can preserve or rewrite opaque rule and theme bytes without understanding their domain meaning. That byte-level behavior is not a domain-aware standalone producer.

