/** Select an unambiguous URL image; CSS image-set removes duplicate resolutions. */
export type VerifiedMarkerImageMime = 'image/png' | 'image/jpeg' | 'image/gif' | 'image/webp';

/** Check the declared MIME against the file signature before browser decode. */
export function hasMarkerImageSignature(doc: Document, data: string, mime: VerifiedMarkerImageMime): boolean {
  const prefix = `data:${mime};base64,`;
  if (!data.toLowerCase().startsWith(prefix)) return false;
  let bytes: string;
  try { bytes = doc.defaultView!.atob(data.slice(prefix.length, prefix.length + 24)); } catch { return false; }
  switch (mime) {
    case 'image/png': return bytes.startsWith('\x89PNG\r\n\x1a\n');
    case 'image/jpeg': return bytes.startsWith('\xff\xd8\xff');
    case 'image/gif': return bytes.startsWith('GIF87a') || bytes.startsWith('GIF89a');
    case 'image/webp': return bytes.startsWith('RIFF') && bytes.slice(8, 12) === 'WEBP';
  }
}
export function selectUnambiguousMarkerImage(value: string): { source: string; density: number | null; expectedMime?: VerifiedMarkerImageMime } | null {
  if (/^url\("(?:[^"\\]|\\.)*"\)$/i.test(value)) return { source: value, density: null };
  const body = /^image-set\(([\s\S]*)\)$/i.exec(value)?.[1];
  if (body === undefined) return null;
  const candidate = /\s*(url\("(?:[^"\\]|\\.)*"\))\s+([+]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)dppx(?:\s+type\("([a-z0-9.+-]+\/[a-z0-9.+-]+)"\))?\s*/iy;
  let index = 0; let first: string | undefined; let density: number | undefined; let expectedMime: VerifiedMarkerImageMime | undefined;
  while (index < body.length) {
    candidate.lastIndex = index; const match = candidate.exec(body); if (!match) return null;
    const current = Number(match[2]); if (!Number.isFinite(current) || current <= 0 || (density !== undefined && current !== density)) return null;
    if (first === undefined && match[3]) {
      const mime = match[3].toLowerCase();
      if (!['image/png', 'image/jpeg', 'image/gif', 'image/webp'].includes(mime)) return null;
      expectedMime = mime as VerifiedMarkerImageMime;
    }
    first ??= match[1]!; density ??= current; index = candidate.lastIndex;
    if (index === body.length) break;
    if (body[index] !== ',') return null;
    index++; if (index === body.length) return null;
  }
  return first && density !== undefined ? { source: first, density, ...(expectedMime ? { expectedMime } : {}) } : null;
}
