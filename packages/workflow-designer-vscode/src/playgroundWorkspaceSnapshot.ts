/**
 * Story 4.2 (v2) — framing, chunking, capping and atomic reassembly of the workspace push.
 *
 * ⚠️ PURE AND BUILTIN-FREE. Not one decision in this file needs a process, a socket or a filesystem,
 * which is precisely why it is here: every row of the story's I/O matrix — a multi-megabyte member
 * chunked across frames, a partial run discarded by a fresh `seq: 0`, an oversize member excluded
 * and marked, a traversal string missing the map — is provable by calling a function.
 *
 * ⛔ `lookupMember` IS A `Map.get` AND NOTHING ELSE. No `join`, no `resolve`, no `realpath`, no
 * normalisation, no separator handling. `?path=../../etc/passwd` is a key that is not in the map, so
 * it answers `undefined` for the same reason `?path=banana` does. A guard can be dropped in a
 * refactor; an absent code path cannot.
 *
 * ⛔ THE SWAP IS ALL-OR-NOTHING. The assembler returns a snapshot only when a run completes, so a
 * parent killed mid-push leaves the child serving the LAST GOOD snapshot rather than half of a new
 * one. There is no state in which a member's bytes belong to one revision and its hash to another.
 */
import {
  MAX_FRAME_CHUNK_BYTES,
  MAX_MEMBER_BYTES,
  MAX_SNAPSHOT_BYTES,
  type WorkflowDesignerPlaygroundWorkspaceBody,
  type WorkflowDesignerPlaygroundWorkspaceMember,
  type WorkflowDesignerPlaygroundWorkspaceMeta,
  type WorkflowDesignerPlaygroundWorkspacePushFrame,
  type WorkflowDesignerPlaygroundWorkspaceSnapshot,
} from './playgroundWorkspaceChannelContracts.js';

const BASE64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/**
 * ⛔ HAND-ROLLED RATHER THAN `node:buffer`, and that is the whole reason this module can be imported
 * by a `vscode`-reachable file at all: `Buffer` is a Node builtin, and `check-web-bundle.mjs` scans
 * this file with NO exemption. `btoa`/`atob` would work on both hosts but require a latin1 round
 * trip through a string, which is a silent corruption waiting to happen on bytes above 0x7F.
 */
export const encodeBase64 = (bytes: Uint8Array): string => {
  // ⛔ PARTS, not one growing string. A megabyte member is ~350,000 `+=` operations on a rope that
  // gets flattened over and over; measured at ~6 s for 800 KiB before this, which is a user-visible
  // stall on every push. Joining fixed-size parts keeps it linear.
  const parts: string[] = [];
  let out = '';
  let index = 0;
  for (; index + 2 < bytes.length; index += 3) {
    const triple = (bytes[index]! << 16) | (bytes[index + 1]! << 8) | bytes[index + 2]!;
    out += BASE64_ALPHABET[(triple >>> 18) & 63]! + BASE64_ALPHABET[(triple >>> 12) & 63]!
      + BASE64_ALPHABET[(triple >>> 6) & 63]! + BASE64_ALPHABET[triple & 63]!;
    if (out.length >= 32_768) {
      parts.push(out);
      out = '';
    }
  }
  const remaining = bytes.length - index;
  if (remaining === 1) {
    const single = bytes[index]! << 16;
    out += `${BASE64_ALPHABET[(single >>> 18) & 63]!}${BASE64_ALPHABET[(single >>> 12) & 63]!}==`;
  } else if (remaining === 2) {
    const pair = (bytes[index]! << 16) | (bytes[index + 1]! << 8);
    out += `${BASE64_ALPHABET[(pair >>> 18) & 63]!}${BASE64_ALPHABET[(pair >>> 12) & 63]!}`
      + `${BASE64_ALPHABET[(pair >>> 6) & 63]!}=`;
  }
  parts.push(out);
  return parts.join('');
};

const BASE64_VALUES: Readonly<Record<string, number>> = Object.freeze(
  Object.fromEntries([...BASE64_ALPHABET].map((character, at) => [character, at])),
);

/** Answers `undefined` on anything that is not well-formed base64, rather than guessing. */
export const decodeBase64 = (value: string): Uint8Array | undefined => {
  let padding = 0;
  while (padding < 2 && value.endsWith('=')) {
    value = value.slice(0, -1);
    padding += 1;
  }
  if (value.length % 4 === 1) return undefined;
  const out = new Uint8Array(Math.floor((value.length * 6) / 8));
  let accumulator = 0;
  let bits = 0;
  let written = 0;
  for (const character of value) {
    const sextet = BASE64_VALUES[character];
    if (sextet === undefined) return undefined;
    accumulator = (accumulator << 6) | sextet;
    bits += 6;
    if (bits < 8) continue;
    bits -= 8;
    out[written++] = (accumulator >>> bits) & 255;
  }
  return written === out.length ? out : out.subarray(0, written);
};

/**
 * A deterministic CACHE TAG over the snapshot's canonical `path → sha256` table.
 *
 * ⛔ NOT A SECURITY PRIMITIVE and never used as one. Nothing is authenticated by it; it exists so the
 * manifest and the long-poll can say "the same table" without comparing every member, and so the
 * status surface has a stable short identity to print. The real integrity hashes are Epic 2's
 * per-member `sha256:` digests, which travel unchanged. FNV-1a in two 32-bit lanes, because this
 * file may not import `node:crypto` and `crypto.subtle` is asynchronous.
 */
export const workspaceSnapshotTag = (
  revision: number | null,
  members: readonly Readonly<{ path: string; hash: string }>[],
): string => {
  let low = 0x811c9dc5;
  let high = 0x01000193;
  const text = `${revision ?? 'null'}\u0000${[...members]
    .map(member => `${member.path}\u0000${member.hash}`)
    .sort()
    .join('\n')}`;
  for (let index = 0; index < text.length; index += 1) {
    const point = text.charCodeAt(index);
    low = Math.imul(low ^ point, 0x01000193) >>> 0;
    high = Math.imul(high ^ (point + index), 0x01000193) >>> 0;
  }
  return `snapshot:${low.toString(16).padStart(8, '0')}${high.toString(16).padStart(8, '0')}`;
};

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder('utf-8', { fatal: true });

export type WorkflowDesignerPlaygroundWorkspaceSource = Readonly<{
  files: readonly Readonly<{ path: string; bytes: Uint8Array; hash: string }>[];
}>;

/**
 * Turns one loaded workspace into an ordered run of push frames.
 *
 * ⛔ CAPPED TWICE, AND NEITHER CAP TRUNCATES. A member over `MAX_MEMBER_BYTES`, or one that would
 * carry the run past `MAX_SNAPSHOT_BYTES`, is EXCLUDED and marked `oversize: true` — it still
 * appears in the manifest, so the app can say "this member is unavailable" instead of rendering
 * half a file as if it were whole. Truncating would hand the compiler a syntactically valid prefix
 * of a YAML document, which is the one failure mode worse than an honest absence.
 */
export const encodeWorkspacePush = (
  loaded: WorkflowDesignerPlaygroundWorkspaceSource,
  meta: WorkflowDesignerPlaygroundWorkspaceMeta,
): readonly WorkflowDesignerPlaygroundWorkspacePushFrame[] => {
  const members: WorkflowDesignerPlaygroundWorkspaceBody['members'][number][] = [];
  let budget = MAX_SNAPSHOT_BYTES;
  // Canonical order, so two pushes of one workspace produce byte-identical frames and the tag above
  // is stable regardless of the order the host happened to read the directory in.
  const ordered = [...loaded.files].sort((left, right) => (left.path < right.path ? -1 : left.path > right.path ? 1 : 0));
  for (const file of ordered) {
    const size = file.bytes.byteLength;
    if (size > MAX_MEMBER_BYTES || size > budget) {
      members.push(Object.freeze({ path: file.path, hash: file.hash, bytes: size, oversize: true }));
      continue;
    }
    budget -= size;
    members.push(Object.freeze({
      path: file.path,
      hash: file.hash,
      bytes: size,
      data: encodeBase64(file.bytes),
    }));
  }
  const body = textEncoder.encode(JSON.stringify({ members }));
  // ⛔ `Math.max(1, …)`: an EMPTY workspace is still one frame. A run of zero frames can never
  // complete, so the child would hold its previous snapshot forever and the folder would appear
  // never to have been opened.
  const total = Math.max(1, Math.ceil(body.byteLength / MAX_FRAME_CHUNK_BYTES));
  const frames: WorkflowDesignerPlaygroundWorkspacePushFrame[] = [];
  for (let seq = 0; seq < total; seq += 1) {
    const slice = body.subarray(seq * MAX_FRAME_CHUNK_BYTES, (seq + 1) * MAX_FRAME_CHUNK_BYTES);
    frames.push(Object.freeze({
      type: 'workspace' as const,
      seq,
      total,
      revision: meta.revision,
      hash: meta.hash,
      watch: meta.watch,
      writable: meta.writable,
      bomHash: meta.bomHash,
      label: meta.label,
      chunk: encodeBase64(slice),
    }));
  }
  return Object.freeze(frames);
};

export type WorkflowDesignerPlaygroundWorkspaceAssembly =
  | 'partial'
  | 'discarded'
  | Readonly<{ snapshot: WorkflowDesignerPlaygroundWorkspaceSnapshot }>;

export type WorkflowDesignerPlaygroundWorkspaceAssembler = Readonly<{
  accept(frame: unknown): WorkflowDesignerPlaygroundWorkspaceAssembly;
}>;

const isPushFrame = (
  value: unknown,
): value is WorkflowDesignerPlaygroundWorkspacePushFrame => {
  if (value === null || typeof value !== 'object') return false;
  const frame = value as Partial<WorkflowDesignerPlaygroundWorkspacePushFrame>;
  return frame.type === 'workspace'
    && typeof frame.seq === 'number' && Number.isSafeInteger(frame.seq) && frame.seq >= 0
    && typeof frame.total === 'number' && Number.isSafeInteger(frame.total) && frame.total > 0
    && (frame.revision === null || (typeof frame.revision === 'number' && Number.isSafeInteger(frame.revision)))
    && typeof frame.hash === 'string'
    && (frame.watch === 'watcher' || frame.watch === 'refresh-only')
    && typeof frame.writable === 'boolean'
    && typeof frame.bomHash === 'string'
    && typeof frame.label === 'string'
    && typeof frame.chunk === 'string';
};

/**
 * Reassembles push runs, one at a time, discarding anything that does not line up.
 *
 * ⛔ A FRESH `seq: 0` DISCARDS WHATEVER WAS IN FLIGHT. The parent restarts a run whenever the folder
 * changes under it, and the alternative — trying to merge two runs — is how a member from revision
 * `N` ends up beside a member from `N+1` under one revision number.
 */
export const createWorkspaceFrameAssembler = (): WorkflowDesignerPlaygroundWorkspaceAssembler => {
  let chunks: Uint8Array[] = [];
  let expected = -1;
  let run: WorkflowDesignerPlaygroundWorkspacePushFrame | undefined;

  const reset = (): void => {
    chunks = [];
    expected = -1;
    run = undefined;
  };

  return Object.freeze({
    accept: (frame: unknown): WorkflowDesignerPlaygroundWorkspaceAssembly => {
      if (!isPushFrame(frame)) return 'discarded';
      if (frame.seq === 0) reset();
      else if (run === undefined
        || frame.seq !== expected
        || frame.total !== run.total
        || frame.hash !== run.hash
        || frame.revision !== run.revision) {
        reset();
        return 'discarded';
      }
      const bytes = decodeBase64(frame.chunk);
      if (bytes === undefined) {
        reset();
        return 'discarded';
      }
      chunks.push(bytes);
      run = frame;
      expected = frame.seq + 1;
      if (expected < frame.total) return 'partial';

      let total = 0;
      for (const chunk of chunks) total += chunk.byteLength;
      const joined = new Uint8Array(total);
      let at = 0;
      for (const chunk of chunks) {
        joined.set(chunk, at);
        at += chunk.byteLength;
      }
      let body: WorkflowDesignerPlaygroundWorkspaceBody;
      try {
        body = JSON.parse(textDecoder.decode(joined)) as WorkflowDesignerPlaygroundWorkspaceBody;
      } catch {
        reset();
        return 'discarded';
      }
      if (body === null || typeof body !== 'object' || !Array.isArray(body.members)) {
        reset();
        return 'discarded';
      }
      const members: WorkflowDesignerPlaygroundWorkspaceMember[] = [];
      const data = new Map<string, Uint8Array>();
      for (const member of body.members) {
        if (member === null || typeof member !== 'object') continue;
        if (typeof member.path !== 'string' || typeof member.hash !== 'string') continue;
        if (typeof member.bytes !== 'number' || !Number.isSafeInteger(member.bytes)) continue;
        if (member.oversize === true || typeof member.data !== 'string') {
          members.push(Object.freeze({
            path: member.path, hash: member.hash, bytes: member.bytes, oversize: true,
          }));
          continue;
        }
        const decoded = decodeBase64(member.data);
        // ⛔ The declared length is VERIFIED against the decoded length. A member whose two
        // statements of its own size disagree is a framing bug, and serving it would be serving
        // bytes nobody can account for.
        if (decoded === undefined || decoded.byteLength !== member.bytes) {
          reset();
          return 'discarded';
        }
        members.push(Object.freeze({ path: member.path, hash: member.hash, bytes: member.bytes }));
        data.set(member.path, decoded);
      }
      const completed = run;
      reset();
      return Object.freeze({
        snapshot: Object.freeze({
          meta: Object.freeze({
            revision: completed.revision,
            hash: completed.hash,
            watch: completed.watch,
            writable: completed.writable,
            bomHash: completed.bomHash,
            label: completed.label,
          }),
          members: Object.freeze(members),
          data,
        }),
      });
    },
  });
};

/**
 * The child's ONLY workspace lookup.
 *
 * ⛔ A map read. Nothing is joined, resolved, normalised or canonicalised here, and nothing may be
 * added that does: the absence of path arithmetic is what makes traversal impossible rather than
 * merely refused.
 */
export const lookupMember = (
  snapshot: WorkflowDesignerPlaygroundWorkspaceSnapshot | undefined,
  path: string,
): Uint8Array | undefined => snapshot?.data.get(path);
