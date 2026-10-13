import type { Buffer } from 'node:buffer';
import type { ArtifactMeasurement } from './policy.mjs';
import type { PackedConsumerQualificationReport } from './consumerQualification.mjs';

export interface ArchiveMeasurement<Member> {
  readonly sha256: `sha256:${string}`;
  readonly compressedBytes: number;
  readonly unpackedBytes: number;
  readonly files: readonly Member[];
}
export interface TarMember {
  readonly name: string;
  readonly size: number;
  readonly sha256: `sha256:${string}`;
}
export interface VsixMember {
  readonly name: string;
  readonly size: number;
  readonly compressedSize: number;
}
export function inspectTarArchive(archive: Buffer): ArchiveMeasurement<TarMember>;
export function inspectVsixArchive(archive: Buffer): ArchiveMeasurement<VsixMember>;
export interface VsixConsumer {
  readonly extensionRoot: string;
  readonly mcpEntry: string;
  readonly documentFiles: readonly string[];
  readonly requiredPaths: readonly string[];
}
export function prepareVsixConsumer(options: {
  readonly archivePath: string;
  readonly workDirectory: string;
}): Promise<VsixConsumer>;
export function collectArtifactMeasurements(options: {
  readonly root: string;
  readonly outputDirectory: string;
}): Promise<{
  readonly measurements: readonly ArtifactMeasurement[];
  readonly metadata: Readonly<Record<string, unknown>> & {
    readonly qualification: PackedConsumerQualificationReport;
  };
}>;
