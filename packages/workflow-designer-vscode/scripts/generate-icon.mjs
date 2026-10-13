/**
 * Deterministic generator for the package-owned Beehexa Workflow Designer product logo.
 *
 * The dedicated extension must not reuse the root HexaSync mark, and this repository has no
 * raster tooling, so the mark is drawn here and encoded as a plain RGBA PNG. Re-running the
 * script reproduces the committed bytes exactly.
 *
 * Usage: node ./scripts/generate-icon.mjs [--check]
 */
import { createHash, } from 'node:crypto';
import { deflateSync } from 'node:zlib';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const SIZE = 128;
const BACKGROUND = [17, 24, 39, 255];
const ACCENT = [249, 115, 22, 255];
const EDGE = [148, 163, 184, 255];

const NODES = Object.freeze([
  { x: 34, y: 34, r: 13 },
  { x: 94, y: 40, r: 13 },
  { x: 40, y: 94, r: 13 },
  { x: 92, y: 96, r: 13 },
]);
const EDGES = Object.freeze([
  [0, 1],
  [0, 2],
  [2, 3],
  [1, 3],
]);

const canvas = new Uint8Array(SIZE * SIZE * 4);
const put = (x, y, rgba) => {
  if (x < 0 || y < 0 || x >= SIZE || y >= SIZE) return;
  const offset = (y * SIZE + x) * 4;
  canvas.set(rgba, offset);
};

// Rounded-square background.
const RADIUS = 24;
for (let y = 0; y < SIZE; y += 1) {
  for (let x = 0; x < SIZE; x += 1) {
    const dx = Math.max(RADIUS - x, x - (SIZE - 1 - RADIUS), 0);
    const dy = Math.max(RADIUS - y, y - (SIZE - 1 - RADIUS), 0);
    if (dx * dx + dy * dy <= RADIUS * RADIUS) put(x, y, BACKGROUND);
  }
}

// Connecting edges, drawn as thick straight segments.
for (const [from, to] of EDGES) {
  const a = NODES[from];
  const b = NODES[to];
  const steps = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y)) * 4;
  for (let step = 0; step <= steps; step += 1) {
    const t = step / steps;
    const cx = Math.round(a.x + (b.x - a.x) * t);
    const cy = Math.round(a.y + (b.y - a.y) * t);
    for (let oy = -2; oy <= 2; oy += 1) {
      for (let ox = -2; ox <= 2; ox += 1) {
        if (ox * ox + oy * oy <= 4) put(cx + ox, cy + oy, EDGE);
      }
    }
  }
}

// Workflow nodes on top of the edges.
for (const node of NODES) {
  for (let y = node.y - node.r; y <= node.y + node.r; y += 1) {
    for (let x = node.x - node.r; x <= node.x + node.r; x += 1) {
      const dx = x - node.x;
      const dy = y - node.y;
      const distance = dx * dx + dy * dy;
      if (distance <= node.r * node.r) {
        put(x, y, distance > (node.r - 4) * (node.r - 4) ? ACCENT : BACKGROUND);
      }
    }
  }
}

const chunk = (type, body) => {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(body.length, 0);
  const typed = Buffer.concat([Buffer.from(type, 'ascii'), body]);
  const crcTable = chunk.table ??= Array.from({ length: 256 }, (_unused, index) => {
    let value = index;
    for (let bit = 0; bit < 8; bit += 1) {
      value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    }
    return value >>> 0;
  });
  let crc = 0xffffffff;
  for (const byte of typed) crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  const crcBuffer = Buffer.alloc(4);
  crcBuffer.writeUInt32BE((crc ^ 0xffffffff) >>> 0, 0);
  return Buffer.concat([length, typed, crcBuffer]);
};

const raw = Buffer.alloc(SIZE * (SIZE * 4 + 1));
for (let y = 0; y < SIZE; y += 1) {
  raw[y * (SIZE * 4 + 1)] = 0;
  Buffer.from(canvas.buffer, y * SIZE * 4, SIZE * 4)
    .copy(raw, y * (SIZE * 4 + 1) + 1);
}
const header = Buffer.alloc(13);
header.writeUInt32BE(SIZE, 0);
header.writeUInt32BE(SIZE, 4);
header[8] = 8;
header[9] = 6;
const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk('IHDR', header),
  chunk('IDAT', deflateSync(raw, { level: 9 })),
  chunk('IEND', Buffer.alloc(0)),
]);

const target = new URL('../images/icon.png', import.meta.url);
if (process.argv.includes('--check')) {
  const actual = await readFile(target);
  if (!actual.equals(png)) {
    throw new Error(`${fileURLToPath(target)} is stale. Run node ./scripts/generate-icon.mjs.`);
  }
  console.log(`Workflow Designer logo verified (sha256:${createHash('sha256').update(png).digest('hex')}).`);
} else {
  await writeFile(target, png);
  console.log(`Workflow Designer logo written (sha256:${createHash('sha256').update(png).digest('hex')}).`);
}
