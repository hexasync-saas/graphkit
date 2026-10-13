# JSONata runtime boundary

Policy version: 1. Runtime: exactly `jsonata@2.2.2`, pinned in the core manifest and lockfile. Owner: workflow-designer core. The evaluator is internal; public classification uses `compile`.

## Admission

Parsing, AST admission and evaluation run exclusively in a disposable Node worker. Browser/no-Node hosts return `DESIGNER_JSONATA_RUNTIME_UNAVAILABLE`; advanced classification falls back to unknown with rule/declaration/workflow/node provenance. There is no local evaluator or browser fallback. Worker environment and inherited Node execution arguments are empty. Only detached, bounded own-JSON snapshots enter the worker; no host bindings or custom function registrations are supplied.

The exact 47-name direct-call allowlist is:

```
abs append average boolean ceil contains count decodeUrl decodeUrlComponent
distinct each encodeUrl encodeUrlComponent exists filter floor formatBase
fromMillis join keys length lookup lowercase map max merge min not number
power reduce replace reverse round sort split sqrt string substring
substringAfter substringBefore sum toMillis trim type uppercase zip
```

Numeric/predicate conversions operate on inert data. Collection functions operate on snapshot-owned JSON. URI functions transform strings, not network resources. String functions remain subject to managed-heap and output limits. Regex-capable `contains`, `replace` and `split` require forced worker deadlines; regex literals remain admitted. Higher-order builtins do not authorize bare builtin references, user lambdas, partials, transforms or indirect callable aliases. Default `sort` remains available. Only direct **one-argument** `toMillis` and `fromMillis` calls are admitted: no picture/timezone/chained overload. `pad` is denied even at benign widths because the pinned implementation has an unbounded allocation path.

Admission visits executable predicates, groups, path stages and procedure metadata, including metadata attached to variables, blocks and bindings. Function arguments follow sequential binding scope; array constructors are checked independently. Binding an allowlisted builtin name is denied, as are calls through local names. Scalar locals and parsed conditional expressions remain admitted. Focus/index variable syntax is not an additional supported authoring capability.

Denied names include dynamic `eval`, clocks/randomness, formatting/parsing families, cloning and base64 helpers, and all filesystem/network/environment/secret/bridge/external-binary/custom-allocation calls. The JSONata builtin environment itself is not removed: correctness depends on AST admission against the exact pinned parser before every evaluation. No expression-supplied code is reparsed or registered.

## Limits and lifecycle

One tier clock starts before worker creation and remains authoritative through evaluation and successful termination/reaping: T1 250ms, T2 1000ms, T3 5000ms. Deadline expiry overrides a success awaiting cleanup. Retained never-ready workers are terminated; handles arriving after teardown are also terminated. `reaped` is true only after an observed exit or a successful numeric termination result, never merely because a handle exists. A termination rejection without confirmed exit reports false.

V8 old generation is limited to 48 MiB and young generation to 16 MiB. Snapshot and serialized output each have an independent 262144-byte budget; result strings have a 16384-code-unit limit. Failed/omitted outputs retain original evaluation/rule/declaration coordinates. Tiers derive from whole-graph node/route/depth capacity, not caller-selected deadline relaxation.

These are worker-thread and V8 **managed-heap** boundaries, not OS-process isolation, an RSS/external-memory cap or a hard real-time scheduling guarantee. Physical termination has observable host overhead after the clock fires. A never-settling host termination primitive cannot be certified as a reaped worker. During qualification, one oversized single range allocation aborted the Node test host; successful incremental managed-heap termination does not erase that observation. Do not market this boundary as process-level denial-of-service containment. The accepted Node-worker architecture is unchanged.

## Disclosure rationale and review

The historical arbitrary-code-execution advisory was fixed before pinned 2.2.2; this policy does not claim that advisory affects the pin. Picture-form `toMillis` exposure (upstream issue 833) is denied. `pad` (issue 828) is denied despite upstream issue closure because pinned source still contains the allocation. Review additionally found the same allocation class in `fromMillis` picture widths; only default ISO formatting remains admitted. Disclosure/release-wide advisory closure is a separate release gate.

References: https://github.com/jsonata-js/jsonata/issues/833 ; https://github.com/jsonata-js/jsonata/issues/828 ; https://github.com/advisories/GHSA-66mm-25pp-rfff . These references are context, not claims of current upstream remediation.

Behavioral qualification uses `yarn test:designer-jsonata-boundary` in per-change PR checks. Policy/provenance compiler controls use a genuine T2-depth graph to avoid conflating admission semantics with T1 startup exhaustion; all tier deadlines have separate lifecycle/native coverage. Output fixtures use admitted data construction, never denied pad. Heap qualification grows objects incrementally and requires actual worker OOM/exit, not the parser's range guard.

### Historical boundary review — 2026-10-06

The 2026-10-06 review covered the evaluator and lifecycle slices that existed then, including repaired executable-metadata, sequential-shadowing, `fromMillis` picture-allocation, tuple-alias, and conditional-branch-scope findings. That review predates the final Story 8.2 lock and cohort identities. It is historical evidence only and does **not** approve the current release candidate.

The machine-checked [candidate review record](jsonata-runtime-approval.json) binds the current evaluator, exact allowlist, `jsonata@2.2.2` pin, complete lockfile, release-cohort semantics, and core-manifest semantics. Independent reviewer `Story82FinalSecurityReview` approved those exact identities on 2026-10-09 after stale reviewer attribution and ambiguous pagination completion were repaired; no actionable security finding survived. On 2026-10-11 independent reviewer `Story84JsonataManifestReview` renewed the core-manifest identity for its only change since, Story 8.1's pack-time `prepack` hook, which changes no runtime, dependency, export, or evaluator capability. This static source/diff approval does not claim runtime execution. `yarn security:jsonata-review` names and rejects stale evaluator, manifest, lock, cohort, allowlist, or pin identities. Release-only package version stamps are excluded from manifest and cohort semantic hashes; changing policy, dependencies, protocols, the parity corpus, or cohort membership still makes the candidate stale. The current evaluator SHA-256 is `d3f8e1e4f6ac8fa73c249c4f9bba6cafcb357ac7924fd54ec75611962c84f224`; manifest-semantic SHA-256 is `4a18bf71ffb1c013975ba30cd48234e3a38a08544a5d21ad90cbe9e710d954df`; lockfile SHA-256 is `215efb7e72f309f9f84e4358d771665cf5f621385bb0b573c7ca568c6d917368`; release-cohort-semantic SHA-256 is `123de828b36d76050058ae2a0e629a96fba101fe5c3eec178d747408f7804e89`.
