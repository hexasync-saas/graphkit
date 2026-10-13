<!-- Canonical source: bwd://docs/playground; section 6 -->
## The shipped app boundary

The shipped app belongs to `@beehexa/workflow-designer-vscode` and is emitted as `assets/playground/app.js`. Its Workflow Designer runtime imports come only from `@beehexa/workflow-designer-core` and `@beehexa/workflow-designer-vanilla`. It creates one Vanilla renderer handle and updates that same handle after later valid workspace snapshots.

The `@beehexa/workflow-designer-vscode` app-specific emitted-closure gate bans the React, React DOM, Vue, Vue Flow, XYFlow, Babel parser, and D3 package families. The app does not import the `@beehexa/workflow-designer-playground` barrel or framework adapters.

The `@beehexa/workflow-designer-vscode` app has no renderer selector, no parity or side-by-side view, no Vue or React configuration verifier, and no eleven-destination workspace. Its sample list chooses a workspace sample, not a renderer.

