import { gzipSync } from 'node:zlib';
import { readFile, readdir } from 'node:fs/promises';

/** Sum actual staged regular-file bytes and per-file gzip; this is not ZIP archive size. */
export const measureMcpTree = async (directory) => {
  const queue = [directory];
  let unpackedBytes = 0;
  let compressedBytes = 0;
  let fileCount = 0;
  while (queue.length !== 0) {
    const current = queue.pop();
    const entries = await readdir(current, { withFileTypes: true });
    for (const entry of entries) {
      const child = new URL(`${entry.name}${entry.isDirectory() ? '/' : ''}`, current);
      if (entry.isDirectory()) {
        queue.push(child);
        continue;
      }
      if (!entry.isFile()) throw new Error(`Unsupported staged runtime member: ${child.href}`);
      const bytes = await readFile(child);
      unpackedBytes += bytes.byteLength;
      compressedBytes += gzipSync(bytes, { level: 9 }).byteLength;
      fileCount += 1;
    }
  }
  return {
    fileCount,
    unpackedBytes,
    compressedBytes,
  };
};

