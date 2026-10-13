export interface PackedArchiveMember {
  readonly name: string;
  readonly size: number;
  readonly sha256: string;
}

export interface PackedArtifactReport {
  readonly artifact: string;
  readonly archivePath: string;
  readonly members: readonly PackedArchiveMember[];
}

export interface PackedArtifactFixture {
  readonly root: string;
  readonly installRoot: string;
  readonly reports: ReadonlyMap<string, PackedArtifactReport>;
  packAgain(artifact: string): Promise<PackedArtifactReport>;
  readMember(artifact: string, member: string): Promise<Buffer>;
  readDocumentationApi(artifact: string): Promise<unknown>;
  importModule(artifact: string, relativeEntrypoint?: string): Promise<unknown>;
  dispose(): Promise<void>;
}

export const workflowDesignerRepositoryRoot: string;
export function writeOfflineDenialPreload(root: string): Promise<Readonly<{
  preload: string;
  attempts: string;
}>>;

export function createPackedArtifactFixture(
  artifacts: readonly string[],
): Promise<PackedArtifactFixture>;
