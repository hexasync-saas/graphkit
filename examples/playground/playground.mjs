import { context } from 'esbuild';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = dirname(fileURLToPath(import.meta.url));
const build = await context({
  entryPoints: [join(root, 'demo/main.ts'), join(root, 'demo/culling.ts'), join(root, 'demo/custom-culling.ts'), join(root, 'demo/progressive.ts'), join(root, 'demo/frameworks.ts'), join(root, 'demo/connections.ts'), join(root, 'demo/easy-connect.ts'), join(root, 'demo/node-editor.ts'), join(root, 'demo/drop-editor.ts'), join(root, 'demo/editor-actions.ts'), join(root, 'demo/clipboard-editor.ts'), join(root, 'demo/history-demo.ts'), join(root, 'demo/whiteboard.ts'), join(root, 'demo/geometry-worker.ts'), join(root, 'demo/layout.ts'), join(root, 'demo/group-layout.ts'), join(root, 'demo/external-state.ts'), join(root, 'demo/parity.ts'), join(root, 'demo/find-parity.ts')],
  bundle: true,
  format: 'esm',
  define: { __VUE_OPTIONS_API__: 'true', __VUE_PROD_DEVTOOLS__: 'false', __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: 'false' },
  sourcemap: true,
  outdir: join(root, 'demo/dist'),
  nodePaths: process.env.NODE_PATH?.split(':').filter(Boolean),
});

try {
  if (process.argv.includes('--build')) {
    await build.rebuild();
    await build.dispose();
  } else {
    await build.watch();
    const server = await build.serve({ servedir: join(root, 'demo'), host: '127.0.0.1', port: 4173 });
    console.log(`graphkit playground: http://127.0.0.1:${server.port}`);
  }
} catch (error) {
  await build.dispose();
  throw error;
}
