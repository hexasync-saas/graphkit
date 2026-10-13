export type DesignerMountMode = 'vue' | 'react' | 'vanilla';

export interface InstalledDesignerManifest {
  readonly name: string;
  readonly dependencies?: Readonly<Record<string, string>>;
  readonly optionalDependencies?: Readonly<Record<string, string>>;
  readonly peerDependencies?: Readonly<Record<string, string>>;
  readonly peerDependenciesMeta?: Readonly<Record<string, { readonly optional?: boolean }>>;
}

export interface DesignerReadmeManifest extends InstalledDesignerManifest {
  readonly version?: string;
  readonly private?: boolean;
  readonly files: readonly string[];
  readonly exports: Readonly<Record<string, unknown>>;
}

export interface DesignerMountNodeObservation {
  readonly label: string;
  readonly position: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly authoredX: number;
  readonly authoredY: number;
  readonly paints: readonly string[];
}

export interface DesignerMountObservation {
  readonly width: number;
  readonly height: number;
  readonly nodes: readonly DesignerMountNodeObservation[];
}

export interface InstalledDesignerConsumerQualification {
  readonly installedVersions: Readonly<Record<string, string>>;
  readonly closure: readonly {
    readonly expected: string;
    readonly name: string;
    readonly dependencies?: Readonly<Record<string, string>>;
    readonly peers: Readonly<Record<string, string>>;
    readonly imports: readonly { readonly specifier: string; readonly resolved: string }[];
  }[];
}

export declare function qualifyReadmeSource(manifest: DesignerReadmeManifest, prose: string | undefined): string[];
export declare function qualifyReadmeArchive(name: string, files: readonly string[]): string[];
export declare function qualifyInstalledManifest(
  expected: string,
  manifest: InstalledDesignerManifest,
  installedVersions: Readonly<Record<string, string>>,
): string[];
export declare function qualifyMountGeometry(mode: DesignerMountMode, observation: DesignerMountObservation): string[];
/** Resolves and checks actual installed manifests and emitted sibling imports; throws on failures. */
export declare function qualifyInstalledConsumer(
  consumer: string,
  mode: DesignerMountMode,
): Promise<InstalledDesignerConsumerQualification>;
