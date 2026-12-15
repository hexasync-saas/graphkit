# graphkit: vanilla example

The smallest graphkit page: plain TypeScript, five nodes and five edges.

`build.mjs` packs `@beehexa/graphkit` with `yarn pack`, extracts the tarball into `dist/packed/`
and bundles `main.ts` against it, so the page renders the bytes a consumer installs. The build
fails if any module comes from the workspace source.

From the repository root, after `yarn install` and `yarn build`:

```sh
yarn workspace @beehexa/graphkit-example-vanilla build   # writes examples/vanilla/dist/
yarn workspace @beehexa/graphkit-example-vanilla serve   # http://127.0.0.1:4174
```
