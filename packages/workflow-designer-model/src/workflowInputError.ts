export interface WorkflowSourceLocation {
  readonly file: string;
  readonly line: number;
  readonly column?: number;
}

export interface WorkflowCompileOptions {
  readonly locateSource?: (
    source: object,
    property?: PropertyKey,
  ) => WorkflowSourceLocation | undefined;
}

export interface WorkflowInputErrorEntryMatcher {
  readonly kind: 'rootStep' | 'reader' | 'provider-registry';
  readonly field?: 'rootStep' | 'type' | 'displayType' | 'provider';
  readonly value?: unknown;
  readonly readerId?: string;
  readonly provider?: string;
  readonly stepKind?: string;
}

export interface WorkflowInputErrorEntryCandidate {
  readonly stepIdentity: string;
  readonly sourceStep: object;
  readonly matchers: readonly WorkflowInputErrorEntryMatcher[];
}

export interface WorkflowInputErrorContext {
  readonly workflowPath: readonly string[];
  readonly workflowIdentity?: string;
  readonly propertyPath: string;
  readonly collectionIndex?: number;
  readonly stepIdentity?: string;
  readonly reason: string;
  readonly sourceLocation?: WorkflowSourceLocation;
  readonly entryCandidates?: readonly WorkflowInputErrorEntryCandidate[];
}

export type WorkflowInputErrorCode =
  | 'WORKFLOW_INPUT_READ_FAILED'
  | 'WORKFLOW_ENTRY_CARDINALITY';

/** A structural workflow read failure with safe source context and the original cause. */
export class WorkflowInputError extends Error {
  readonly code: WorkflowInputErrorCode;
  readonly context: WorkflowInputErrorContext;
  override readonly cause: unknown;

  constructor(
    context: WorkflowInputErrorContext,
    cause: unknown,
    code: WorkflowInputErrorCode = 'WORKFLOW_INPUT_READ_FAILED',
  ) {
    super(
      code === 'WORKFLOW_ENTRY_CARDINALITY'
        ? `Workflow entry cardinality is invalid at ${context.propertyPath}.`
        : `Workflow input could not be read at ${context.propertyPath}.`,
      { cause },
    );
    this.name = 'WorkflowInputError';
    this.code = code;
    this.context = context;
    this.cause = cause;
  }
}

export interface WorkflowReadScope {
  readonly workflowPath: readonly string[];
  readonly workflowIdentity?: string;
  readonly sourcePath: string;
  readonly collectionIndex?: number;
  readonly stepIdentity?: string;
  readonly options?: WorkflowCompileOptions;
  readonly propertyPathStyle?: 'dot' | 'bracket';
}

export type OwnDataProperty =
  | Readonly<{ readonly kind: 'missing'; readonly present: false; readonly value: undefined }>
  | Readonly<{ readonly kind: 'accessor'; readonly present: false; readonly value: undefined }>
  | Readonly<{ readonly kind: 'data'; readonly present: true; readonly value: unknown }>;

export const copyWorkflowSourceLocation = (
  source: object,
  property: PropertyKey,
  options: WorkflowCompileOptions | undefined,
): WorkflowSourceLocation | undefined => {
  try {
    const location = options?.locateSource?.(source, property);
    if (location === undefined) return undefined;
    return Object.freeze({
      file: location.file,
      line: location.line,
      ...(location.column === undefined ? {} : { column: location.column }),
    });
  } catch {
    return undefined;
  }
};

const propertyPath = (
  sourcePath: string,
  property: PropertyKey,
  style: 'dot' | 'bracket' = 'dot',
): string => {
  if (
    style === 'dot'
    && typeof property === 'string'
    && /^[A-Za-z_$][\w$]*$/u.test(property)
  ) {
    return `${sourcePath}.${property}`;
  }
  if (typeof property === 'string' && /^(?:0|[1-9]\d*)$/u.test(property)) {
    return `${sourcePath}[${property}]`;
  }
  return `${sourcePath}[${JSON.stringify(String(property))}]`;
};

export const inputReadError = (
  source: object,
  property: PropertyKey,
  scope: WorkflowReadScope,
  reason: string,
  cause: unknown,
): WorkflowInputError => {
  const sourceLocation = copyWorkflowSourceLocation(source, property, scope.options);
  const context: WorkflowInputErrorContext = Object.freeze({
    workflowPath: Object.freeze([...scope.workflowPath]),
    ...(scope.workflowIdentity === undefined ? {} : { workflowIdentity: scope.workflowIdentity }),
    propertyPath: propertyPath(scope.sourcePath, property, scope.propertyPathStyle),
    ...(scope.collectionIndex === undefined ? {} : { collectionIndex: scope.collectionIndex }),
    ...(scope.stepIdentity === undefined ? {} : { stepIdentity: scope.stepIdentity }),
    reason,
    ...(sourceLocation === undefined ? {} : { sourceLocation }),
  });
  return new WorkflowInputError(context, cause);
};

/** Read only an own data property. Accessors and inherited values are intentionally absent. */
export const readOwnDataProperty = (
  source: object,
  property: PropertyKey,
  scope: WorkflowReadScope,
): OwnDataProperty => {
  let descriptor: PropertyDescriptor | undefined;
  try {
    descriptor = Reflect.getOwnPropertyDescriptor(source, property);
  } catch (cause) {
    throw inputReadError(
      source,
      property,
      scope,
      'The own-property descriptor could not be inspected.',
      cause,
    );
  }

  if (descriptor === undefined) {
    return { kind: 'missing', present: false, value: undefined };
  }
  if (!Object.prototype.hasOwnProperty.call(descriptor, 'value')) {
    return { kind: 'accessor', present: false, value: undefined };
  }
  return { kind: 'data', present: true, value: descriptor.value };
};
