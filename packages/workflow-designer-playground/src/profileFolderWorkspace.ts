import type {
  LoadedProfileFolderWorkspace,
  ProfileFolderDigest,
  ProfileFolderWorkspaceFile,
} from './profileFolderAdapters.js';

const CANONICAL_ROOT_DIRECTORIES: Readonly<Record<string, true>> = Object.freeze({
  rules: true,
  themes: true,
  samples: true,
});

const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength',
)!.get!;
const MUTATING_BYTE_METHODS: Readonly<Record<string, true>> = Object.freeze({
  copyWithin: true,
  fill: true,
  reverse: true,
  set: true,
  sort: true,
});
const IMMUTABLE_BYTE_TARGETS = new WeakMap<object, Uint8Array>();

export type ProfileFolderCandidateFailureKind = 'invalid' | 'missing' | 'read' | 'hash';

export class ProfileFolderCandidateFailure extends Error {
  readonly kind: ProfileFolderCandidateFailureKind;
  readonly path?: string;

  constructor(kind: ProfileFolderCandidateFailureKind, path?: string) {
    super(kind);
    this.name = 'ProfileFolderCandidateFailure';
    this.kind = kind;
    this.path = path;
  }
}

export const compareProfileFolderPaths = (left: string, right: string): number => {
  const leftPoints = left[Symbol.iterator]();
  const rightPoints = right[Symbol.iterator]();
  while (true) {
    const leftPoint = leftPoints.next();
    const rightPoint = rightPoints.next();
    if (leftPoint.done || rightPoint.done) {
      return leftPoint.done === rightPoint.done ? 0 : leftPoint.done ? -1 : 1;
    }
    const difference = leftPoint.value.codePointAt(0)! - rightPoint.value.codePointAt(0)!;
    if (difference !== 0) return difference;
  }
};

const isValidSegment = (segment: string): boolean => (
  segment !== ''
  && segment !== '.'
  && segment !== '..'
  && !segment.includes('\\')
  && !segment.includes('\0')
);

const isCanonicalFilePath = (path: string): boolean => {
  if (path === 'designer.yaml') return true;
  const segments = path.split('/');
  return segments.length >= 2
    && Object.hasOwn(CANONICAL_ROOT_DIRECTORIES, segments[0]!)
    && segments.every(isValidSegment);
};

const copyArrayBufferBytes = (value: unknown): Uint8Array | null => {
  try {
    const byteLength = ARRAY_BUFFER_BYTE_LENGTH.call(value) as number;
    const source = new Uint8Array(value as ArrayBuffer);
    const copy = new Uint8Array(byteLength);
    Uint8Array.prototype.set.call(copy, source);
    return copy;
  } catch {
    return null;
  }
};

const ownBytes = (value: unknown, path: string): Uint8Array => {
  try {
    const immutableTarget = value !== null && typeof value === 'object'
      ? IMMUTABLE_BYTE_TARGETS.get(value)
      : undefined;
    const source = immutableTarget ?? (
      ArrayBuffer.isView(value)
      && Object.prototype.toString.call(value) === '[object Uint8Array]'
        ? value as Uint8Array
        : undefined
    );
    if (source === undefined) throw new ProfileFolderCandidateFailure('read', path);
    const copy = new Uint8Array(source.byteLength);
    Uint8Array.prototype.set.call(copy, source);
    return copy;
  } catch (error) {
    if (error instanceof ProfileFolderCandidateFailure) throw error;
    throw new ProfileFolderCandidateFailure('read', path);
  }
};

const immutableBytes = (owned: Uint8Array): Uint8Array => {
  let immutable: Uint8Array;
  immutable = new Proxy(owned, {
    get: (target, property) => {
      if (property === 'buffer') {
        return target.buffer.slice(target.byteOffset, target.byteOffset + target.byteLength);
      }
      if (property === 'subarray') {
        return (begin?: number, end?: number): Uint8Array => immutableBytes(target.slice(begin, end));
      }
      if (typeof property === 'string' && Object.hasOwn(MUTATING_BYTE_METHODS, property)) {
        return (): never => {
          throw new TypeError('Profile folder workspace bytes are immutable.');
        };
      }
      if (property === 'constructor') return Uint8Array;
      const result = Reflect.get(target, property, target) as unknown;
      if (typeof result !== 'function') return result;
      return result.bind(new Uint8Array(target));
    },
    set: () => false,
    defineProperty: () => false,
    deleteProperty: () => false,
    setPrototypeOf: () => false,
  });
  IMMUTABLE_BYTE_TARGETS.set(immutable, owned);
  return immutable;
};

const digestHex = async (
  digest: ProfileFolderDigest | undefined,
  bytes: Uint8Array,
  path: string,
): Promise<`sha256:${string}`> => {
  if (digest === undefined) throw new ProfileFolderCandidateFailure('hash', path);
  let result: unknown;
  try {
    result = await digest('SHA-256', bytes.slice());
  } catch {
    throw new ProfileFolderCandidateFailure('hash', path);
  }
  const resultBytes = copyArrayBufferBytes(result);
  if (resultBytes === null || resultBytes.byteLength !== 32) {
    throw new ProfileFolderCandidateFailure('hash', path);
  }
  let hex = '';
  for (const byte of resultBytes) hex += byte.toString(16).padStart(2, '0');
  return `sha256:${hex}`;
};

export const defaultProfileFolderDigest = (): ProfileFolderDigest | undefined => {
  const subtle = globalThis.crypto?.subtle;
  if (subtle === undefined) return undefined;
  return async (_algorithm, bytes) => subtle.digest('SHA-256', bytes as BufferSource);
};

export const canonicalizeProfileFolderWorkspaceFiles = async (
  input: readonly Readonly<{ readonly path: string; readonly bytes: Uint8Array }>[],
  digest: ProfileFolderDigest | undefined,
  revision: number | null = null,
): Promise<LoadedProfileFolderWorkspace> => {
  const seen = new Set<string>();
  const owned: Array<Readonly<{ readonly path: string; readonly bytes: Uint8Array }>> = [];

  try {
    if (!Array.isArray(input)) throw new ProfileFolderCandidateFailure('invalid');
    for (const candidate of input) {
      if (candidate === null || typeof candidate !== 'object') {
        throw new ProfileFolderCandidateFailure('invalid');
      }
      const path: unknown = candidate.path;
      if (typeof path !== 'string' || !isCanonicalFilePath(path) || seen.has(path)) {
        throw new ProfileFolderCandidateFailure('invalid', typeof path === 'string' ? path : undefined);
      }
      seen.add(path);
      owned.push(Object.freeze({ path, bytes: ownBytes(candidate.bytes, path) }));
    }
  } catch (error) {
    if (error instanceof ProfileFolderCandidateFailure) throw error;
    throw new ProfileFolderCandidateFailure('invalid');
  }

  if (!seen.has('designer.yaml')) {
    throw new ProfileFolderCandidateFailure('missing', 'designer.yaml');
  }

  owned.sort((left, right) => compareProfileFolderPaths(left.path, right.path));
  const files: ProfileFolderWorkspaceFile[] = [];
  for (const candidate of owned) {
    const hash = await digestHex(digest, candidate.bytes, candidate.path);
    files.push(Object.freeze({
      path: candidate.path,
      bytes: immutableBytes(candidate.bytes),
      hash,
    }));
  }

  const snapshotFiles: Record<string, Readonly<{ readonly hash: `sha256:${string}` }>> = {};
  for (const file of files) snapshotFiles[file.path] = Object.freeze({ hash: file.hash });
  return Object.freeze({
    files: Object.freeze(files),
    snapshot: Object.freeze({
      revision,
      files: Object.freeze(snapshotFiles),
    }),
  });
};

export const profileFolderWorkspaceAtRevision = (
  workspace: LoadedProfileFolderWorkspace,
  revision: number | null,
): LoadedProfileFolderWorkspace => Object.freeze({
  files: workspace.files,
  snapshot: Object.freeze({
    revision,
    files: workspace.snapshot.files,
  }),
});
