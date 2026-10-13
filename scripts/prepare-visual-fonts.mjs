#!/usr/bin/env node
// The pinned font environment the renderer visual-parity baselines were captured against.
//
//   node scripts/prepare-visual-fonts.mjs [<directory>]   → prints FONTCONFIG_FILE=<path>
//
// `qa/designer-profile-pipeline/visual-baselines/manifest.json` records `environment.fontsSha256`, a canvas
// fingerprint of `32px Arial, sans-serif`, and the qualification refuses any runner whose fingerprint differs.
// The baselines were captured on Fedora 42 with Liberation Sans/Mono 2.1.5, URW Nimbus Roman and Noto Sans; a
// GitHub-hosted Ubuntu runner resolves the same CSS families to other faces, so the harness could never measure
// there. This provisions exactly those faces, from the exact Fedora packages (each archive pinned by SHA-256),
// behind a fontconfig file that admits nothing else and fixes the rasterization settings. Chromium honours
// `FONTCONFIG_FILE`; with it exported, the pinned Chromium renders the baseline machine's pixels.
//
// Requires `curl`, `bsdtar` (libarchive-tools) and `fc-match` (fontconfig). Nothing is installed system-wide.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFile, mkdir, mkdtemp, readdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const KOJI = 'https://kojipkgs.fedoraproject.org/packages';
export const VISUAL_FONT_PACKAGES = Object.freeze([
  { path: 'liberation-fonts/2.1.5/13.fc42/noarch/liberation-sans-fonts-2.1.5-13.fc42.noarch.rpm', sha256: 'c1bf3fcaeed365f7cfe43519fde72ad29a67cb13ba01e074fc17c2b9a8f06c12' },
  { path: 'liberation-fonts/2.1.5/13.fc42/noarch/liberation-mono-fonts-2.1.5-13.fc42.noarch.rpm', sha256: 'd0bf10ec1ba072a7109e9e3eab42dacdbed91ed3fd907a3ac55c170d5591c5d1' },
  { path: 'urw-base35-fonts/20200910/24.fc42/noarch/urw-base35-nimbus-roman-fonts-20200910-24.fc42.noarch.rpm', sha256: 'fca93748d17238821e2795c7e33c7c77835d2327c8be451cce7d5ea4272bd56a' },
  { path: 'google-noto-fonts/20250301/1.fc42/noarch/google-noto-sans-fonts-20250301-1.fc42.noarch.rpm', sha256: 'ddcfdff759b588130fd92e900380c2af1ff8ee57aac249748958c728df6c2a77' },
  { path: 'google-noto-fonts/20250301/1.fc42/noarch/google-noto-sans-mono-fonts-20250301-1.fc42.noarch.rpm', sha256: '2f4586bbd72090b7d6a1c1838ba2c13cd1e6e04dc28288a466a6814fc66217aa' },
]);
// Regular-width faces only: the baseline machine's matching never reached a condensed Noto Sans face.
const ADMITTED_FACE = /^(?:LiberationSans-[A-Za-z]+\.ttf|LiberationMono-[A-Za-z]+\.ttf|NimbusRoman-[A-Za-z]+\.otf|NotoSans-(?:Thin|ExtraLight|Light|Regular|Medium|SemiBold|Bold|ExtraBold|Black)(?:Italic)?\.ttf|NotoSans-Italic\.ttf|NotoSansMono-[A-Za-z]+\.ttf)$/u;
// CSS family → face, as the baseline machine's fontconfig resolved them (`fc-match` on Fedora 42).
const FAMILY_MAP = Object.freeze([
  ['Arial', 'Liberation Sans'], ['Helvetica', 'Liberation Sans'], ['Courier New', 'Liberation Mono'],
  ['Georgia', 'Nimbus Roman'], ['sans-serif', 'Noto Sans'], ['system-ui', 'Noto Sans'],
  ['serif', 'Nimbus Roman'], ['monospace', 'Noto Sans Mono'],
]);

const run = (command, args, options = {}) => {
  const result = spawnSync(command, args, { encoding: 'utf8', ...options });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${command} exited with ${result.status ?? 'no status'}: ${result.stderr ?? ''}`);
  return result.stdout ?? '';
};
const sha256 = async path => createHash('sha256').update(await readFile(path)).digest('hex');
const escapeXml = text => text.replace(/&/gu, '&amp;').replace(/</gu, '&lt;').replace(/>/gu, '&gt;');
const walk = async directory => (await Promise.all((await readdir(directory, { withFileTypes: true })).map(entry =>
  entry.isDirectory() ? walk(join(directory, entry.name)) : [join(directory, entry.name)]))).flat();

/** Provisions the pinned faces under `root` and returns the fontconfig file that admits only them. */
export async function provisionVisualFonts(root) {
  const archives = join(root, 'archives');
  const extracted = join(root, 'extracted');
  const fonts = join(root, 'fonts');
  for (const directory of [archives, extracted, fonts, join(root, 'cache')]) await mkdir(directory, { recursive: true });
  for (const { path, sha256: expected } of VISUAL_FONT_PACKAGES) {
    const archive = join(archives, basename(path));
    run('curl', ['--fail', '--location', '--silent', '--show-error', `${KOJI}/${path}`, '--output', archive]);
    const actual = await sha256(archive);
    if (actual !== expected) throw new Error(`Visual font package ${basename(path)} checksum differs: ${actual}.`);
    run('bsdtar', ['-xf', archive, '-C', extracted]);
  }
  const faces = (await walk(extracted)).filter(file => ADMITTED_FACE.test(basename(file)));
  for (const face of faces) await copyFile(face, join(fonts, basename(face)));
  const families = FAMILY_MAP.map(([family, face]) =>
    `  <match target="pattern"><test name="family"><string>${escapeXml(family)}</string></test>`
    + `<edit name="family" mode="prepend" binding="strong"><string>${escapeXml(face)}</string></edit></match>`);
  const config = join(root, 'fonts.conf');
  await writeFile(config, [
    '<?xml version="1.0"?>',
    '<!DOCTYPE fontconfig SYSTEM "urn:fontconfig:fonts.dtd">',
    '<fontconfig>',
    `  <dir>${escapeXml(fonts)}</dir>`,
    `  <cachedir>${escapeXml(join(root, 'cache'))}</cachedir>`,
    // Unknown families (Inter, ui-sans-serif) fall to sans-serif, as the system configuration did.
    '  <match target="pattern"><edit name="family" mode="append_last"><string>sans-serif</string></edit></match>',
    ...families,
    '  <match target="font">',
    '    <edit name="antialias" mode="assign"><bool>true</bool></edit>',
    '    <edit name="hinting" mode="assign"><bool>true</bool></edit>',
    '    <edit name="hintstyle" mode="assign"><const>hintslight</const></edit>',
    '    <edit name="rgba" mode="assign"><const>none</const></edit>',
    '    <edit name="lcdfilter" mode="assign"><const>lcddefault</const></edit>',
    '    <edit name="autohint" mode="assign"><bool>false</bool></edit>',
    '  </match>',
    '</fontconfig>',
    '',
  ].join('\n'));
  // Fail closed if the runner's fontconfig does not resolve the fingerprint family to the pinned face.
  const arial = run('fc-match', ['-f', '%{file}', 'Arial'], { env: { ...process.env, FONTCONFIG_FILE: config } });
  if (arial !== join(fonts, 'LiberationSans-Regular.ttf')) throw new Error(`Pinned fontconfig resolves Arial to ${arial || 'nothing'}.`);
  return { config, faces: faces.length };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const root = process.argv[2] ? resolve(process.argv[2]) : await mkdtemp(join(tmpdir(), 'designer-visual-fonts-'));
  const { config, faces } = await provisionVisualFonts(root);
  console.error(`${faces} pinned faces under ${root}`);
  console.log(`FONTCONFIG_FILE=${config}`);
}
