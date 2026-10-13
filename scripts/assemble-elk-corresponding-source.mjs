import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { hash } from './lib/artifactLicensing.mjs';
import { inspectTarArchive } from '../qa/designer-profile-pipeline/artifacts.mjs';

// Primary release evidence: https://github.com/kieler/elkjs/releases/tag/0.9.3
// Explicitly ELK 0.9.1 plus PR955; the npm gitHead equals the pinned elkjs revision.
const root = fileURLToPath(new URL('../', import.meta.url));
const revisions = {
  elkjs: 'a8304cf79fde75bc2ab1a89d28320f53f8637436',
  elk: '62d5909f96fad541bc101ad52dabaece6b7eab7e',
  elkBackport: 'cd7d2bb09bda891380b30e15cfd85f6deab678d9',
};
const inputs = [
  ['/tmp/designer-elkjs-0.9.3-upstream.tar.gz', `https://codeload.github.com/kieler/elkjs/tar.gz/${revisions.elkjs}`, 'elkjs'],
  ['/tmp/designer-elk-0.9.1-upstream.tar.gz', `https://codeload.github.com/eclipse-elk/elk/tar.gz/${revisions.elk}`, 'elk'],
  ['/tmp/designer-elk-955.patch', 'https://github.com/eclipse-elk/elk/pull/955.patch', 'patch'],
];
// Regenerate by downloading each recorded URL with curl --fail --location --output
// to its local path above, then running this script. Changed upstream bytes fail.
const recorded = JSON.parse(await readFile(join(root, 'config/elk-source-provenance.json'), 'utf8'));
const scratch = await mkdtemp(join(tmpdir(), 'elk-preferred-source-'));
try {
  const inputRecords = [];
  for (const [local, url, owner] of inputs) {
    const bytes = await readFile(local);
    const pinned = recorded.inputRecords.find(item => item.owner === owner);
    if (!pinned || pinned.url !== url || pinned.sha256 !== hash(bytes)) throw new Error(`Upstream preferred-source input changed: ${owner}`);
    inputRecords.push({ owner, url, sha256: hash(bytes), bytes: bytes.length });
    if (owner !== 'patch') {
      const target = join(scratch, owner);
      await mkdir(target);
      execFileSync('tar', ['-xzf', local, '--strip-components=1', '-C', target]);
    }
  }
  execFileSync('patch', ['--batch', '--fuzz=0', '-p1', '-i', inputs[2][0]], { cwd: join(scratch, 'elk'), stdio: 'inherit' });
  const distributedFiles = [];
  for (const file of await readdir(join(root, 'node_modules/elkjs/lib'))) {
    const installed = await readFile(join(root, 'node_modules/elkjs/lib', file));
    const upstream = await readFile(join(scratch, 'elkjs/lib', file));
    if (!installed.equals(upstream)) throw new Error(`Installed elkjs/lib/${file} differs from exact npm gitHead`);
    distributedFiles.push({ path: `lib/${file}`, sha256: hash(installed) });
  }
  const provenance = {
    version: '0.9.3', revisions, inputRecords,
    releaseEvidence: 'https://github.com/kieler/elkjs/releases/tag/0.9.3: Based on ELK 0.9.1, plus eclipse/elk PR955',
    sourceComposition: 'Full elkjs authored Java/JS/GWT/build sources at npm gitHead; ELK v0.9.1 preferred Java/Xtend/MELK source with upstream PR955 applied without fuzz. No distributor edits. Included generated lib files match installed npm files byte-for-byte and establish correspondence, not preferred-source sufficiency.',
    sourceRights: 'ELK/elkjs covered source retains EPL-2.0 and all upstream notices. Independent dependencies and included documentation retain their own notices. Commercial product terms do not restrict these rights.',
    distributedFiles,
  };
  await writeFile(join(scratch, 'SOURCE-PROVENANCE.json'), `${JSON.stringify(provenance, null, 2)}\n`);
  await mkdir(join(root, 'scripts/vendor'), { recursive: true });
  const archive = 'scripts/vendor/elkjs-0.9.3.tar.gz';
  execFileSync('tar', ['--sort=name', '--mtime=@0', '--owner=0', '--group=0', '--numeric-owner', '-czf', resolve(root, archive), '-C', scratch, 'SOURCE-PROVENANCE.json', 'elkjs', 'elk']);
  const bytes = await readFile(join(root, archive));
  const members = inspectTarArchive(bytes).files;
  if (!members.some(file => /elk\/plugins\/.*\.java$/u.test(file.name)) || !members.some(file => /\.gwt\.xml$/u.test(file.name)) || !members.some(file => file.name === 'elkjs/src/js/main-api.js')) throw new Error('Preferred source composition incomplete');
  await writeFile(join(root, 'config/elk-source-provenance.json'), `${JSON.stringify({ ...provenance, archive, sha256: hash(bytes), bytes: bytes.length, members }, null, 2)}\n`);
  console.log(JSON.stringify({ archive, sha256: hash(bytes), bytes: bytes.length, sourceMembers: members.length, revisions }));
} finally { await rm(scratch, { recursive: true, force: true }); }
