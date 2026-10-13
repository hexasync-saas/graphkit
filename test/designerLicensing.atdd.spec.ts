import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { describe, expect, test } from 'vitest';
import { inspectTarArchive } from '../qa/designer-profile-pipeline/artifacts.mjs';
import { dependencyNotices, qualifyLicensing } from '../scripts/lib/artifactLicensing.mjs';
import { generatePackageLicensing } from '../scripts/generate-designer-licensing.mjs';

const run = promisify(execFile);

describe('Designer buyer licensing', () => {
  test('every actual family archive delivers licence and complete third-party notices', async () => {
    const scratch = await mkdtemp(join(tmpdir(), 'designer-licensing-atdd-'));
    const failures: string[] = [];
    try {
      for (const directory of (await readdir('packages')).filter(name => name.startsWith('workflow-designer-')).sort()) {
        const manifest = JSON.parse(await readFile(join('packages', directory, 'package.json'), 'utf8'));
        const packageRoot = join(process.cwd(), 'packages', directory);
        const expected = await generatePackageLicensing(packageRoot);
        const packed = await run('npm', ['pack', '--ignore-scripts', '--json', '--pack-destination', scratch], { cwd: join(process.cwd(), 'packages', directory) });
        const archive = join(scratch, JSON.parse(packed.stdout)[0].filename);
        const files = inspectTarArchive(await readFile(archive)).files.map(file => file.name);
        for (const asset of ['LICENSE', 'THIRD-PARTY-NOTICES']) {
          if (!files.includes(`package/${asset}`)) failures.push(`${manifest.name}: missing ${asset}`);
        }
        const extracted = join(scratch, directory);
        await mkdir(extracted, { recursive: true });
        await run('tar', ['-xzf', archive, '-C', extracted]);
        const result = await qualifyLicensing({
          artifactRoot: join(extracted, 'package'), artifact: manifest.name, expected,
          commercialText: await readFile('LICENSE-WORKFLOW-DESIGNER'),
        });
        failures.push(...result.failures);
      }
      expect(failures).toEqual([]);
    } finally { await rm(scratch, { recursive: true, force: true }); }
  }, 120000);


  test('refuses a real resolved dependency when its full licence text is absent', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'missing-resolved-license-'));
    const manifest = JSON.parse(await readFile('node_modules/yaml/package.json', 'utf8'));
    try {
      await writeFile(join(directory, 'package.json'), JSON.stringify(manifest));
      await expect(dependencyNotices(new Map([[directory, { name: manifest.name, version: manifest.version }]]))).rejects.toThrow(`${manifest.name}@${manifest.version}: missing licence text`);
    } finally { await rm(directory, { recursive: true, force: true }); }
  });
});
