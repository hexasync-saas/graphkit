import { execFileSync } from 'node:child_process';
import { repo } from './paths';

// Build each example once: the vanilla example from the packed @beehexa/graphkit tarball, the Vue and
// React examples from the packed core and binding tarballs, and the playground pages into
// examples/playground/demo/dist.
export default function globalSetup(): void {
  execFileSync(process.execPath, ['examples/vanilla/build.mjs'], { cwd: repo, stdio: 'inherit' });
  execFileSync(process.execPath, ['examples/vue/build.mjs'], { cwd: repo, stdio: 'inherit' });
  execFileSync(process.execPath, ['examples/react/build.mjs'], { cwd: repo, stdio: 'inherit' });
  execFileSync(process.execPath, ['examples/playground/playground.mjs', '--build'], { cwd: repo, stdio: 'inherit' });
}
