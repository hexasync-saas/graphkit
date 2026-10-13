/**
 * Browser-standard deterministic container codec shared by browser UI and VS Code hosts.
 * Envelope membership, secret scanning and issued activation previews stay in the exchange session.
 * This codec owns only canonical JSON bytes; it never imports a framework or Node builtin.
 */
import { canonicalProfileBundleJson } from './profileSampleBundles.js';
import type { ProfileSampleBundleCodec } from './profileSampleBundles.js';

type BundleEnvelope = Parameters<ProfileSampleBundleCodec['encode']>[0];

const encoder = new TextEncoder();
/** `fatal`, so malformed UTF-8 is a decode failure rather than a silent run of replacement chars. */
const decoder = new TextDecoder('utf-8', { fatal: true });


/** Canonical code-point JSON preserves exact finite numbers, including negative zero. */
export const canonicalJsonBytes = (value: unknown): Uint8Array =>
  encoder.encode(canonicalProfileBundleJson(value));

export const parseCanonicalJsonBytes = (source: Uint8Array): unknown =>
  JSON.parse(decoder.decode(source)) as unknown;

export const createWorkflowDesignerBundleCodec = (): ProfileSampleBundleCodec => Object.freeze({
  encode: (bundle: BundleEnvelope): Uint8Array => canonicalJsonBytes(bundle),
  /**
   * ⛔ THROWS on malformed bytes, and that is the contract. `prepareImport` wraps the call and maps a
   * throw to `DESIGNER_BUNDLE_MALFORMED`; a codec that answered `undefined` instead would push a
   * truncated or foreign payload one layer deeper before it was recognised.
   */
  decode: (source: Uint8Array): unknown => parseCanonicalJsonBytes(source),
});
