# graphkit playground

One page per canvas capability: connections, viewport culling, node editors, insertion and
reconnection, clipboard, undo and redo, shared state, find and trace, whiteboard, automatic and
group layout, and vanilla, Vue and React hosts side by side.

## Run it

From the repository root, after `yarn install` and `yarn build`:

```sh
yarn workspace @beehexa/graphkit-example-playground dev     # http://127.0.0.1:4173
```

## Test it

The specs and the Chromium runners resolve paths from the repository root.

| What | Command |
| --- | --- |
| Specs (jsdom, graphkit source) | `yarn workspace @beehexa/graphkit-example-playground test` |
| One Chromium runner | `CHROMIUM_PATH=/path/to/chrome node examples/playground/test/<name>.mjs` |
| PNG, find and connection-geometry runners under Playwright | `yarn test:e2e` |
