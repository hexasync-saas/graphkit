# graphkit: Vue example

The smallest graphkit page in Vue 3: five nodes and five edges in `GraphkitCanvas`, one node drawn by
a Vue component through `createVueRenderer`, and a status line that `useGraphkit` keeps current.

`build.mjs` packs `@beehexa/graphkit` and `@beehexa/graphkit.vue` with `yarn pack`, extracts both
tarballs into `dist/packed/` and bundles `main.ts` against them, so the page renders the bytes a
consumer installs. The build fails if any module comes from the workspace copy of either package.

From the repository root, after `yarn install` and `yarn build`:

```sh
yarn workspace @beehexa/graphkit-example-vue build   # writes examples/vue/dist/
yarn workspace @beehexa/graphkit-example-vue serve   # http://127.0.0.1:4175
```
