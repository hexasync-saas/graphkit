<!-- Canonical source: bwd://docs/playground; section 7 -->
## Embeddable library capabilities

The following capabilities are reachable from the `.` root export of `@beehexa/workflow-designer-playground`. They are not surfaces of the shipped extension app.

> **Library capability, not an app feature — synchronized renderer modes**
>
> **Owning artifact:** `@beehexa/workflow-designer-playground` owns `PlaygroundRendererMode` and `createPlaygroundSession`, with exactly `vue`, `react`, and `vanilla` modes, one active mount at a time, and shared state across mode transitions.
>
> **Host reachability:** A host reaches this `@beehexa/workflow-designer-playground` capability from the package's `.` export through `createPlaygroundSession`, `createVuePlaygroundRendererAdapter`, `createReactPlaygroundRendererAdapter`, and `createVanillaPlaygroundRendererAdapter`.
>
> **Release status:** This capability is present in this release in `@beehexa/workflow-designer-playground`.

> **Library capability, not an app feature — parity session and corpus**
>
> **Owning artifact:** `@beehexa/workflow-designer-playground` owns `createPlaygroundParitySession` and `comparePlaygroundParityCorpus`; a parity session mounts two or three panes over one shared snapshot and reports corpus mismatches.
>
> **Host reachability:** A host reaches this `@beehexa/workflow-designer-playground` capability from the package's `.` export through `createPlaygroundParitySession`, `comparePlaygroundParityCorpus`, `createVuePlaygroundParityRendererAdapter`, `createReactPlaygroundParityRendererAdapter`, and `createVanillaPlaygroundParityRendererAdapter`.
>
> **Release status:** This capability is present in this release in `@beehexa/workflow-designer-playground`.

> **Library capability, not an app feature — Workbench destination**
>
> **Owning artifact:** `@beehexa/workflow-designer-playground` owns the `workbench` `PlaygroundWorkspaceDestinationId` entry in `PLAYGROUND_WORKSPACE_DESTINATIONS`; the destination identity does not promise a complete editor.
>
> **Host reachability:** A host reaches this `@beehexa/workflow-designer-playground` destination from the package's `.` export through `mountPlaygroundWorkspace(...).navigate('workbench')`.
>
> **Release status:** This capability is present in this release in `@beehexa/workflow-designer-playground`.

> **Library capability, not an app feature — Workflow Composer destination**
>
> **Owning artifact:** `@beehexa/workflow-designer-playground` owns the `workflow-composer` `PlaygroundWorkspaceDestinationId` entry in `PLAYGROUND_WORKSPACE_DESTINATIONS`; the destination identity does not promise a complete editor.
>
> **Host reachability:** A host reaches this `@beehexa/workflow-designer-playground` destination from the package's `.` export through `mountPlaygroundWorkspace(...).navigate('workflow-composer')`.
>
> **Release status:** This capability is present in this release in `@beehexa/workflow-designer-playground`.

> **Library capability, not an app feature — Theme Studio destination**
>
> **Owning artifact:** `@beehexa/workflow-designer-playground` owns the `theme-studio` `PlaygroundWorkspaceDestinationId` entry in `PLAYGROUND_WORKSPACE_DESTINATIONS`; the destination identity does not promise a complete editor.
>
> **Host reachability:** A host reaches this `@beehexa/workflow-designer-playground` destination from the package's `.` export through `mountPlaygroundWorkspace(...).navigate('theme-studio')`.
>
> **Release status:** This capability is present in this release in `@beehexa/workflow-designer-playground`.

> **Library capability, not an app feature — Shape Studio destination**
>
> **Owning artifact:** `@beehexa/workflow-designer-playground` owns the `shape-studio` `PlaygroundWorkspaceDestinationId` entry in `PLAYGROUND_WORKSPACE_DESTINATIONS`; the destination identity does not promise a complete editor.
>
> **Host reachability:** A host reaches this `@beehexa/workflow-designer-playground` destination from the package's `.` export through `mountPlaygroundWorkspace(...).navigate('shape-studio')`.
>
> **Release status:** This capability is present in this release in `@beehexa/workflow-designer-playground`.

> **Library capability, not an app feature — Node Rule Studio destination**
>
> **Owning artifact:** `@beehexa/workflow-designer-playground` owns the `node-rule-studio` `PlaygroundWorkspaceDestinationId` entry in `PLAYGROUND_WORKSPACE_DESTINATIONS`; the destination identity does not promise a complete editor.
>
> **Host reachability:** A host reaches this `@beehexa/workflow-designer-playground` destination from the package's `.` export through `mountPlaygroundWorkspace(...).navigate('node-rule-studio')`.
>
> **Release status:** This capability is present in this release in `@beehexa/workflow-designer-playground`.

> **Library capability, not an app feature — Connectivity Studio destination**
>
> **Owning artifact:** `@beehexa/workflow-designer-playground` owns the `connectivity-studio` `PlaygroundWorkspaceDestinationId` entry in `PLAYGROUND_WORKSPACE_DESTINATIONS`; the destination identity does not promise a complete editor.
>
> **Host reachability:** A host reaches this `@beehexa/workflow-designer-playground` destination from the package's `.` export through `mountPlaygroundWorkspace(...).navigate('connectivity-studio')`.
>
> **Release status:** This capability is present in this release in `@beehexa/workflow-designer-playground`.

> **Library capability, not an app feature — Content Preview destination**
>
> **Owning artifact:** `@beehexa/workflow-designer-playground` owns the `content-preview` `PlaygroundWorkspaceDestinationId` entry in `PLAYGROUND_WORKSPACE_DESTINATIONS`; the destination identity does not promise a complete editor.
>
> **Host reachability:** A host reaches this `@beehexa/workflow-designer-playground` destination from the package's `.` export through `mountPlaygroundWorkspace(...).navigate('content-preview')`.
>
> **Release status:** This capability is present in this release in `@beehexa/workflow-designer-playground`.

> **Library capability, not an app feature — Import/Export destination**
>
> **Owning artifact:** `@beehexa/workflow-designer-playground` owns the `import-export` `PlaygroundWorkspaceDestinationId` entry in `PLAYGROUND_WORKSPACE_DESTINATIONS`; the destination identity does not promise a complete editor.
>
> **Host reachability:** A host reaches this `@beehexa/workflow-designer-playground` destination from the package's `.` export through `mountPlaygroundWorkspace(...).navigate('import-export')`.
>
> **Release status:** This capability is present in this release in `@beehexa/workflow-designer-playground`.

> **Library capability, not an app feature — Storage destination**
>
> **Owning artifact:** `@beehexa/workflow-designer-playground` owns the `storage` `PlaygroundWorkspaceDestinationId` entry in `PLAYGROUND_WORKSPACE_DESTINATIONS`; the destination identity does not promise a complete editor.
>
> **Host reachability:** A host reaches this `@beehexa/workflow-designer-playground` destination from the package's `.` export through `mountPlaygroundWorkspace(...).navigate('storage')`.
>
> **Release status:** This capability is present in this release in `@beehexa/workflow-designer-playground`.

> **Library capability, not an app feature — Diagnostics destination**
>
> **Owning artifact:** `@beehexa/workflow-designer-playground` owns the `diagnostics` `PlaygroundWorkspaceDestinationId` entry in `PLAYGROUND_WORKSPACE_DESTINATIONS`; the destination identity does not promise a complete editor.
>
> **Host reachability:** A host reaches this `@beehexa/workflow-designer-playground` destination from the package's `.` export through `mountPlaygroundWorkspace(...).navigate('diagnostics')`.
>
> **Release status:** This capability is present in this release in `@beehexa/workflow-designer-playground`.

> **Library capability, not an app feature — Guidelines destination**
>
> **Owning artifact:** `@beehexa/workflow-designer-playground` owns the `guidelines` `PlaygroundWorkspaceDestinationId` entry in `PLAYGROUND_WORKSPACE_DESTINATIONS`; the destination identity does not promise a complete editor.
>
> **Host reachability:** A host reaches this `@beehexa/workflow-designer-playground` destination from the package's `.` export through `mountPlaygroundWorkspace(...).navigate('guidelines')`.
>
> **Release status:** This capability is present in this release in `@beehexa/workflow-designer-playground`.
