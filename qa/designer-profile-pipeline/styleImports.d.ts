// The browser workload's side-effect stylesheet imports, declared for every program that reaches
// `browser.ts` — including the root extension program through `import type` from `phases.ts` and
// `visualParity.ts`, which has no `vite/client` types.
declare module '@vue-flow/core/dist/style.css';
declare module '@vue-flow/core/dist/theme-default.css';
declare module '@xyflow/react/dist/style.css';
