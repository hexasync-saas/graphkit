import { describe, expect, test } from 'vitest';
import * as playground from '../index.js';

type Row = Readonly<Record<string, unknown>>;
type ItemKind = 'node' | 'route';
type SemanticState = 'focused' | 'selected' | 'warning' | 'conflict';
type KeyboardCommand =
  | 'zoom-in'
  | 'zoom-out'
  | 'pan-up'
  | 'pan-right'
  | 'pan-down'
  | 'pan-left'
  | 'enter-subworkflow'
  | 'return'
  | 'select'
  | 'inspect';
type KeyboardBindingCommand = KeyboardCommand | 'focus-next' | 'focus-previous';

type ItemIdentity = Readonly<{
  kind: ItemKind;
  workflowPath: readonly string[];
  id: string;
}>;

type AccessibilityNode = Readonly<{
  identity: ItemIdentity;
  label: string;
  declarationIndex: number;
  customContent: boolean;
  subworkflowPath?: readonly string[];
}>;

type AccessibilityRoute = Readonly<{
  identity: ItemIdentity;
  label: string;
  declarationIndex: number;
  sourceNodeId: string;
  targetNodeId: string;
}>;

type AccessibilityScene = Readonly<{
  workflowPath: readonly string[];
  nodes: readonly AccessibilityNode[];
  routes: readonly AccessibilityRoute[];
}>;

type AccessibilityPreferences = Readonly<{
  reducedMotion: boolean;
  highContrast: boolean;
}>;

type SemanticStateInput = Readonly<{
  target: ItemIdentity;
  states: readonly SemanticState[];
}>;

type DiagnosticInput = Readonly<{
  id: string;
  severity: 'info' | 'warning' | 'error';
  safeMessage: string;
  target?: ItemIdentity;
}>;

type AssistiveAnnouncement = Readonly<{
  id: string;
  text: string;
  channel: 'status';
  politeness: 'polite';
  atomic: true;
  availableToAssistiveTechnology: true;
}>;

type AccessibleItemView = Readonly<{
  identity: ItemIdentity;
  states: readonly SemanticState[];
  assistiveLabel: string;
  visibleCues: readonly Readonly<{
    state: SemanticState;
    indicator: string;
    usesColorOnly: false;
  }>[];
  contentKind: 'default' | 'custom';
  shell: Readonly<{
    focusOwner: 'designer-shell';
    contrastOwner: 'designer-shell';
    focusIndicator: 'outline-and-marker';
    highContrastToken: 'CanvasText';
  }>;
}>;

type AccessiblePlaygroundView = Readonly<{
  focus: ItemIdentity;
  readingOrder: Readonly<{
    items: readonly ItemIdentity[];
    strategy: 'workflow-reading-order';
    cycleFallback: 'stable-declaration-order';
    documentation: string;
  }>;
  keyboardAlternatives: Readonly<Record<KeyboardBindingCommand, readonly string[]>>;
  items: readonly AccessibleItemView[];
  presentation: Readonly<{
    motion: Readonly<{
      reduced: boolean;
      animateTransitions: boolean;
      transitionDurationMs: number;
    }>;
    contrast: Readonly<{
      highContrast: boolean;
      tokenSource: 'profile' | 'system-colors';
      foreground: string;
      background: string;
    }>;
  }>;
  announcements: readonly AssistiveAnnouncement[];
  operationCount: Readonly<{
    used: number;
    limit: number;
    exhausted: boolean;
  }>;
}>;

type FocusTransition = Readonly<{
  identity: ItemIdentity;
  wrapped: boolean;
  position: number;
  count: number;
}>;

type KeyboardEffect =
  | Readonly<{ kind: 'viewport'; operation: 'zoom'; delta: 1 | -1 }>
  | Readonly<{ kind: 'viewport'; operation: 'pan'; x: -1 | 0 | 1; y: -1 | 0 | 1 }>
  | Readonly<{ kind: 'workflow'; operation: 'enter' | 'return'; workflowPath: readonly string[] }>
  | Readonly<{ kind: 'selection' | 'inspection'; target: ItemIdentity }>;

type KeyboardDispatchResult = Readonly<{
  handled: true;
  command: KeyboardCommand;
  binding: string;
  effect: KeyboardEffect;
  view: AccessiblePlaygroundView;
}>;

type OwnerProjection = Readonly<{
  scene: AccessibilityScene;
  focus?: ItemIdentity;
  semanticStates?: readonly SemanticStateInput[];
}>;

type OwnerBindings = Readonly<{
  select?: (target: ItemIdentity) => OwnerProjection | null;
  inspect?: (target: ItemIdentity) => void;
  enterSubworkflow?: (
    owner: Readonly<{ workflowPath: readonly string[]; nodeId: string }>,
  ) => OwnerProjection | null;
  returnToParent?: (parentWorkflowPath: readonly string[]) => OwnerProjection | null;
  applyViewport?: (effect: KeyboardEffect) => void;
}>;

type AccessiblePlaygroundNavigation = Readonly<{
  getView: () => AccessiblePlaygroundView;
  moveFocus: (command: 'next' | 'previous') => FocusTransition;
  dispatchKeyboard: (command: KeyboardCommand) => KeyboardDispatchResult;
  updateSemanticStates: (states: readonly SemanticStateInput[]) => AccessiblePlaygroundView;
  setPreferences: (preferences: AccessibilityPreferences) => AccessiblePlaygroundView;
  publishDiagnostics: (diagnostics: readonly DiagnosticInput[]) => AccessiblePlaygroundView;
}>;

type CreateAccessiblePlaygroundNavigationSession = (options: Readonly<{
  scene: AccessibilityScene;
  initialFocus: ItemIdentity;
  preferences: AccessibilityPreferences;
  owners?: OwnerBindings;
  onAnnouncement?: (announcement: AssistiveAnnouncement) => void;
}>) => AccessiblePlaygroundNavigation;

const api = playground as unknown as Row;

// Runtime lookup lets Vitest collect this RED scaffold before Story 2.10 adds the public factory.
const requireFactory = (): CreateAccessiblePlaygroundNavigationSession => {
  const candidate = api.createAccessiblePlaygroundNavigationSession;
  expect(
    candidate,
    'Missing public Story 2.10 contract: createAccessiblePlaygroundNavigationSession',
  ).toBeTypeOf('function');
  return candidate as CreateAccessiblePlaygroundNavigationSession;
};

const path = Object.freeze(['order-workflow']);
const identity = (kind: ItemKind, id: string): ItemIdentity => Object.freeze({ kind, id, workflowPath: path });

const IDS = Object.freeze({
  start: identity('node', 'start'),
  toReview: identity('route', 'start--review'),
  review: identity('node', 'review'),
  toApprove: identity('route', 'review--approve'),
  approve: identity('node', 'approve'),
  toDone: identity('route', 'approve--done'),
  done: identity('node', 'done'),
  cycle: identity('route', 'approve--review'),
});

const SCENE: AccessibilityScene = Object.freeze({
  workflowPath: path,
  nodes: Object.freeze([
    Object.freeze({ identity: IDS.start, label: 'Start', declarationIndex: 0, customContent: false }),
    Object.freeze({
      identity: IDS.review,
      label: 'Review order',
      declarationIndex: 1,
      customContent: true,
      subworkflowPath: Object.freeze(['order-workflow', 'review-flow']),
    }),
    Object.freeze({ identity: IDS.approve, label: 'Approve order', declarationIndex: 2, customContent: false }),
    Object.freeze({ identity: IDS.done, label: 'Done', declarationIndex: 3, customContent: false }),
  ]),
  routes: Object.freeze([
    Object.freeze({
      identity: IDS.toReview,
      label: 'Ready for review',
      declarationIndex: 0,
      sourceNodeId: 'start',
      targetNodeId: 'review',
    }),
    Object.freeze({
      identity: IDS.toApprove,
      label: 'Reviewed',
      declarationIndex: 1,
      sourceNodeId: 'review',
      targetNodeId: 'approve',
    }),
    Object.freeze({
      identity: IDS.toDone,
      label: 'Approved',
      declarationIndex: 2,
      sourceNodeId: 'approve',
      targetNodeId: 'done',
    }),
    Object.freeze({
      identity: IDS.cycle,
      label: 'Changes requested',
      declarationIndex: 3,
      sourceNodeId: 'approve',
      targetNodeId: 'review',
    }),
  ]),
});

const childPath = Object.freeze(['order-workflow', 'review-flow']);
const CHILD_IDS = Object.freeze({
  first: Object.freeze({ kind: 'node' as const, id: 'child-first', workflowPath: childPath }),
  second: Object.freeze({ kind: 'node' as const, id: 'child-second', workflowPath: childPath }),
});
const CHILD_SCENE: AccessibilityScene = Object.freeze({
  workflowPath: childPath,
  nodes: Object.freeze([
    Object.freeze({
      identity: CHILD_IDS.first,
      label: 'Child first',
      declarationIndex: 0,
      customContent: false,
    }),
    Object.freeze({
      identity: CHILD_IDS.second,
      label: 'Child second',
      declarationIndex: 1,
      customContent: false,
    }),
  ]),
  routes: Object.freeze([]),
});

const ownerHarness = (): Readonly<{
  owners: OwnerBindings;
  viewportEffects: KeyboardEffect[];
  inspections: ItemIdentity[];
}> => {
  let activeScene = SCENE;
  const viewportEffects: KeyboardEffect[] = [];
  const inspections: ItemIdentity[] = [];
  const owners: OwnerBindings = Object.freeze({
    applyViewport: effect => viewportEffects.push(effect),
    enterSubworkflow: () => {
      activeScene = CHILD_SCENE;
      return Object.freeze({ scene: activeScene });
    },
    returnToParent: () => {
      activeScene = SCENE;
      return Object.freeze({ scene: activeScene });
    },
    select: target => Object.freeze({
      scene: activeScene,
      focus: target,
      semanticStates: Object.freeze([
        Object.freeze({ target, states: Object.freeze(['selected'] as const) }),
      ]),
    }),
    inspect: target => inspections.push(target),
  });
  return Object.freeze({ owners, viewportEffects, inspections });
};

const EXPECTED_READING_ORDER = Object.freeze([
  IDS.start,
  IDS.toReview,
  IDS.review,
  IDS.toApprove,
  IDS.approve,
  IDS.toDone,
  IDS.done,
  IDS.cycle,
]);

const DEFAULT_PREFERENCES: AccessibilityPreferences = Object.freeze({
  reducedMotion: false,
  highContrast: false,
});

const createSession = (
  overrides: Readonly<{
    scene?: AccessibilityScene;
    initialFocus?: ItemIdentity;
    preferences?: AccessibilityPreferences;
    owners?: OwnerBindings;
    onAnnouncement?: (announcement: AssistiveAnnouncement) => void;
  }> = {},
): AccessiblePlaygroundNavigation => requireFactory()({
  scene: overrides.scene ?? SCENE,
  initialFocus: overrides.initialFocus ?? IDS.start,
  preferences: overrides.preferences ?? DEFAULT_PREFERENCES,
  ...(overrides.owners === undefined ? {} : { owners: overrides.owners }),
  ...(overrides.onAnnouncement === undefined ? {} : { onAnnouncement: overrides.onAnnouncement }),
});

const COMMANDS = Object.freeze([
  'zoom-in',
  'zoom-out',
  'pan-up',
  'pan-right',
  'pan-down',
  'pan-left',
  'enter-subworkflow',
  'return',
  'select',
  'inspect',
] as const satisfies readonly KeyboardCommand[]);

const EXPECTED_EFFECTS: Readonly<Record<KeyboardCommand, KeyboardEffect>> = Object.freeze({
  'zoom-in': Object.freeze({ kind: 'viewport', operation: 'zoom', delta: 1 }),
  'zoom-out': Object.freeze({ kind: 'viewport', operation: 'zoom', delta: -1 }),
  'pan-up': Object.freeze({ kind: 'viewport', operation: 'pan', x: 0, y: -1 }),
  'pan-right': Object.freeze({ kind: 'viewport', operation: 'pan', x: 1, y: 0 }),
  'pan-down': Object.freeze({ kind: 'viewport', operation: 'pan', x: 0, y: 1 }),
  'pan-left': Object.freeze({ kind: 'viewport', operation: 'pan', x: -1, y: 0 }),
  'enter-subworkflow': Object.freeze({
    kind: 'workflow',
    operation: 'enter',
    workflowPath: Object.freeze(['order-workflow', 'review-flow']),
  }),
  return: Object.freeze({
    kind: 'workflow',
    operation: 'return',
    workflowPath: path,
  }),
  select: Object.freeze({ kind: 'selection', target: IDS.review }),
  inspect: Object.freeze({ kind: 'inspection', target: IDS.review }),
});

const itemById = (view: AccessiblePlaygroundView, id: string): AccessibleItemView => {
  const item = view.items.find(candidate => candidate.identity.id === id);
  expect(item, 'Expected accessible item ' + id).toBeDefined();
  return item!;
};

describe('Story 2.10 — navigate the playground accessibly (ATDD RED)', () => {
  test('[P1] reaches every node and route in deterministic workflow reading order and exposes every keyboard command (2.10-API-001)', () => {
    const session = createSession({ initialFocus: IDS.start });
    const initial = session.getView();

    expect(initial.readingOrder).toEqual({
      items: EXPECTED_READING_ORDER,
      strategy: 'workflow-reading-order',
      cycleFallback: 'stable-declaration-order',
      documentation: 'When a cycle blocks topological progress, visit remaining routes and nodes by stable workflow declaration order.',
    });

    const reached = [initial.focus];
    for (let index = 1; index < EXPECTED_READING_ORDER.length; index += 1) {
      reached.push(session.moveFocus('next').identity);
    }
    expect(reached).toEqual(EXPECTED_READING_ORDER);
    expect(session.moveFocus('next')).toEqual({
      identity: IDS.start,
      wrapped: true,
      position: 1,
      count: EXPECTED_READING_ORDER.length,
    });

    const harness = ownerHarness();
    const commandSession = createSession({
      initialFocus: IDS.review,
      owners: harness.owners,
    });
    expect(commandSession.getView().keyboardAlternatives).toEqual({
      'focus-next': ['Tab'],
      'focus-previous': ['Shift+Tab'],
      'zoom-in': ['+'],
      'zoom-out': ['-'],
      'pan-up': ['Control+ArrowUp'],
      'pan-right': ['Control+ArrowRight'],
      'pan-down': ['Control+ArrowDown'],
      'pan-left': ['Control+ArrowLeft'],
      'enter-subworkflow': ['Alt+Enter'],
      return: ['Escape'],
      select: ['Space'],
      inspect: ['Enter'],
    });
    for (const command of COMMANDS) {
      const result = commandSession.dispatchKeyboard(command);
      expect(result).toEqual(expect.objectContaining({
        handled: true,
        command,
        binding: expect.any(String),
        effect: EXPECTED_EFFECTS[command],
      }));
      expect(result.binding.length).toBeGreaterThan(0);
    }
    expect(harness.viewportEffects).toHaveLength(6);
    expect(harness.inspections).toEqual([IDS.review]);
    expect(itemById(commandSession.getView(), 'review').states).toEqual([
      'focused',
      'selected',
    ]);
  });

  test('[P1] communicates focus, selection, warning, and conflict without color while custom content retains the designer shell (2.10-API-002)', () => {
    const view = createSession({ initialFocus: IDS.review }).updateSemanticStates([
      { target: IDS.review, states: ['focused', 'selected'] },
      { target: IDS.toApprove, states: ['warning'] },
      { target: IDS.approve, states: ['conflict'] },
    ]);

    const review = itemById(view, 'review');
    expect(review).toEqual(expect.objectContaining({
      states: ['focused', 'selected'],
      assistiveLabel: 'Review order, focused, selected',
      contentKind: 'custom',
      shell: {
        focusOwner: 'designer-shell',
        contrastOwner: 'designer-shell',
        focusIndicator: 'outline-and-marker',
        highContrastToken: 'CanvasText',
      },
    }));
    expect(review.visibleCues).toEqual([
      { state: 'focused', indicator: 'outline-and-focus-marker', usesColorOnly: false },
      { state: 'selected', indicator: 'selection-marker-and-label', usesColorOnly: false },
    ]);

    expect(itemById(view, 'review--approve')).toEqual(expect.objectContaining({
      states: ['warning'],
      assistiveLabel: 'Reviewed, warning',
      visibleCues: [{ state: 'warning', indicator: 'warning-icon-and-label', usesColorOnly: false }],
    }));
    expect(itemById(view, 'approve')).toEqual(expect.objectContaining({
      states: ['conflict'],
      assistiveLabel: 'Approve order, conflict',
      visibleCues: [{ state: 'conflict', indicator: 'conflict-pattern-icon-and-label', usesColorOnly: false }],
    }));
    expect(view.items.every(item => item.visibleCues.every(cue => cue.usesColorOnly === false))).toBe(true);
  });

  test('[P1] projects reduced-motion and high-contrast preferences and deduplicates assistive diagnostic announcements (2.10-API-003)', () => {
    const observed: AssistiveAnnouncement[] = [];
    const session = createSession({
      onAnnouncement: announcement => observed.push(announcement),
    });
    const preferred = session.setPreferences({
      reducedMotion: true,
      highContrast: true,
    });

    expect(preferred.presentation).toEqual({
      motion: { reduced: true, animateTransitions: false, transitionDurationMs: 0 },
      contrast: {
        highContrast: true,
        tokenSource: 'system-colors',
        foreground: 'CanvasText',
        background: 'Canvas',
      },
    });

    const warning: DiagnosticInput = Object.freeze({
      id: 'diagnostic:review-timeout',
      severity: 'warning',
      safeMessage: 'Review may time out.',
      target: IDS.review,
    });
    const conflict: DiagnosticInput = Object.freeze({
      id: 'diagnostic:approval-conflict',
      severity: 'error',
      safeMessage: 'Approval conflicts with the current revision.',
      target: IDS.approve,
    });
    const focusBeforeAnnouncements = session.getView().focus;

    session.publishDiagnostics([warning, warning, conflict]);
    const repeated = session.publishDiagnostics([warning, conflict]);

    expect(observed).toEqual([
      {
        id: warning.id,
        text: 'Warning: Review may time out. Review order.',
        channel: 'status',
        politeness: 'polite',
        atomic: true,
        availableToAssistiveTechnology: true,
      },
      {
        id: conflict.id,
        text: 'Error: Approval conflicts with the current revision. Approve order.',
        channel: 'status',
        politeness: 'polite',
        atomic: true,
        availableToAssistiveTechnology: true,
      },
    ]);
    expect(repeated.announcements).toEqual(observed);
    expect(repeated.focus).toEqual(focusBeforeAnnouncements);
  });

  test('[P1] keeps every diamond, cycle, and missing-target route in bounded source order', () => {
    const workflowPath = Object.freeze(['diamond']);
    const node = (id: string, declarationIndex: number): AccessibilityNode => Object.freeze({
      identity: Object.freeze({ kind: 'node', workflowPath, id }),
      label: id.toUpperCase(),
      declarationIndex,
      customContent: false,
    });
    const route = (
      id: string,
      declarationIndex: number,
      sourceNodeId: string,
      targetNodeId: string,
    ): AccessibilityRoute => Object.freeze({
      identity: Object.freeze({ kind: 'route', workflowPath, id }),
      label: id,
      declarationIndex,
      sourceNodeId,
      targetNodeId,
    });
    const diamond: AccessibilityScene = Object.freeze({
      workflowPath,
      nodes: Object.freeze([
        node('a', 0),
        node('b', 1),
        node('c', 2),
        node('d', 3),
        node('orphan', 4),
      ]),
      routes: Object.freeze([
        route('a-b', 0, 'a', 'b'),
        route('a-c', 1, 'a', 'c'),
        route('b-d', 2, 'b', 'd'),
        route('c-d', 3, 'c', 'd'),
        route('d-a', 4, 'd', 'a'),
        route('a-missing', 5, 'a', 'absent'),
      ]),
    });

    const view = createSession({
      scene: diamond,
      initialFocus: diamond.nodes[0]!.identity,
    }).getView();
    expect(view.readingOrder.items.map(item => `${item.kind}:${item.id}`)).toEqual([
      'node:a',
      'route:a-b',
      'node:b',
      'route:b-d',
      'node:d',
      'route:d-a',
      'route:a-c',
      'node:c',
      'route:c-d',
      'route:a-missing',
      'node:orphan',
    ]);
    expect(new Set(view.readingOrder.items.map(item => `${item.kind}:${item.id}`)).size)
      .toBe(view.readingOrder.items.length);
    expect(view.operationCount).toEqual(expect.objectContaining({
      exhausted: false,
      used: expect.any(Number),
      limit: 200_000,
    }));
  });

  test('[P1] applies owner transitions, restores parent focus, and keeps empty viewport commands operable', () => {
    const harness = ownerHarness();
    const session = createSession({
      initialFocus: IDS.review,
      owners: harness.owners,
    });
    const entered = session.dispatchKeyboard('enter-subworkflow');
    expect(entered).toEqual(expect.objectContaining({
      handled: true,
      view: expect.objectContaining({ focus: CHILD_IDS.first }),
    }));
    expect(entered.view.readingOrder.items).toEqual([CHILD_IDS.first, CHILD_IDS.second]);

    const returned = session.dispatchKeyboard('return');
    expect(returned).toEqual(expect.objectContaining({
      handled: true,
      view: expect.objectContaining({ focus: IDS.review }),
    }));
    const rootReturn = session.dispatchKeyboard('return');
    expect(rootReturn).toEqual(expect.objectContaining({
      handled: false,
      effect: null,
    }));

    const emptyPath = Object.freeze(['empty']);
    const emptyFocus = Object.freeze({ kind: 'node' as const, workflowPath: emptyPath, id: 'none' });
    const viewportEffects: KeyboardEffect[] = [];
    const empty = createSession({
      scene: Object.freeze({
        workflowPath: emptyPath,
        nodes: Object.freeze([]),
        routes: Object.freeze([]),
      }),
      initialFocus: emptyFocus,
      owners: Object.freeze({
        applyViewport: effect => viewportEffects.push(effect),
      }),
    });
    expect(empty.getView().focus).toBeNull();
    expect(empty.dispatchKeyboard('zoom-in')).toEqual(expect.objectContaining({
      handled: true,
      effect: { kind: 'viewport', operation: 'zoom', delta: 1 },
    }));
    expect(viewportEffects).toHaveLength(1);
    expect(empty.dispatchKeyboard('return')).toEqual(expect.objectContaining({
      handled: false,
      effect: null,
    }));

    const nestedEmpty = createSession({
      scene: Object.freeze({
        workflowPath: childPath,
        nodes: Object.freeze([]),
        routes: Object.freeze([]),
      }),
      initialFocus: Object.freeze({
        kind: 'node',
        workflowPath: childPath,
        id: 'none',
      }),
      owners: Object.freeze({
        returnToParent: () => Object.freeze({
          scene: SCENE,
          focus: IDS.review,
        }),
      }),
    });
    expect(nestedEmpty.getView().focus).toBeNull();
    expect(nestedEmpty.dispatchKeyboard('return')).toEqual(expect.objectContaining({
      handled: true,
      view: expect.objectContaining({ focus: IDS.review }),
    }));
  });

  test('[P1] rejects unsafe collections and ambiguous diagnostics while unioning duplicate semantic targets', () => {
    let nodesGetterInvoked = false;
    const accessorScene = Object.defineProperty({
      workflowPath: path,
      routes: Object.freeze([]),
    }, 'nodes', {
      get: () => {
        nodesGetterInvoked = true;
        return [];
      },
    }) as unknown as AccessibilityScene;
    expect(() => createSession({ scene: accessorScene })).toThrow(/own data property/);
    expect(nodesGetterInvoked).toBe(false);

    expect(() => createSession({
      scene: Object.freeze({
        ...SCENE,
        nodes: Object.freeze([
          Object.freeze({
            ...SCENE.nodes[1],
            subworkflowPath: Object.freeze(['order-workflow', 'sibling', 'too-deep']),
          }),
        ]),
        routes: Object.freeze([]),
      }),
      initialFocus: IDS.review,
    })).toThrow(/direct child/);

    expect(() => createSession({
      scene: Object.freeze({
        ...SCENE,
        breadcrumbs: Object.freeze([
          Object.freeze({
            workflowIdentity: 'wrong',
            workflowPath: path,
            label: 'Wrong',
          }),
        ]),
      }) as AccessibilityScene,
    })).toThrow(/resolved prefixes/);

    const unioned = createSession({ initialFocus: IDS.review }).updateSemanticStates([
      { target: IDS.review, states: ['selected'] },
      { target: IDS.review, states: ['warning'] },
    ]);
    expect(itemById(unioned, 'review').states).toEqual([
      'focused',
      'selected',
      'warning',
    ]);

    const session = createSession();
    expect(() => session.publishDiagnostics([
      {
        id: 'same',
        severity: 'warning',
        safeMessage: 'First safe message.',
      },
      {
        id: 'same',
        severity: 'error',
        safeMessage: 'Conflicting safe message.',
      },
    ])).toThrow(/same ID/);
    const sparseDiagnostics = new Array(1) as DiagnosticInput[];
    expect(() => session.publishDiagnostics(sparseDiagnostics)).toThrow(/dense own-data array/);
  });

  test('[P1] adapts canonical composition views into the shared accessibility owner path', () => {
    const projector = api.projectAccessiblePlaygroundCompositionView as
      | ((view: Row) => AccessibilityScene)
      | undefined;
    const createOwners = api.createPlaygroundAccessibilityOwnerBindings as
      | ((options: Row) => OwnerBindings)
      | undefined;
    expect(projector).toBeTypeOf('function');
    expect(createOwners).toBeTypeOf('function');

    const rootBreadcrumb = Object.freeze({
      workflowIdentity: 'order-workflow',
      workflowPath: path,
      label: 'Order workflow',
    });
    const childBreadcrumb = Object.freeze({
      workflowIdentity: 'review-flow',
      workflowPath: childPath,
      label: 'Review flow',
    });
    const canonicalNode = (
      id: string,
      workflowPath: readonly string[],
      name: string,
      subWorkflowId?: string,
    ): Row => Object.freeze({
      id,
      workflowPath,
      accessibleName: name,
      sourceStep: Object.freeze({
        id,
        name,
        rootStep: true,
        ...(subWorkflowId === undefined ? {} : { subWorkflowId }),
      }),
      content: Object.freeze({ delivery: null }),
    });
    const view = (
      workflowPath: readonly string[],
      breadcrumbs: readonly Row[],
      nodeValue: Row,
      selection: Row,
    ): Row => Object.freeze({
      activeWorkflowPath: workflowPath,
      breadcrumbs,
      selection,
      snapshot: Object.freeze({
        scene: Object.freeze({
          nodes: Object.freeze([nodeValue]),
          routes: Object.freeze([]),
        }),
      }),
    });
    const emptySelection = Object.freeze({
      nodes: Object.freeze([]),
      routes: Object.freeze([]),
    });
    let rootView = view(
      path,
      Object.freeze([rootBreadcrumb]),
      canonicalNode('review', path, 'Review order', 'review-flow'),
      emptySelection,
    );
    const childView = view(
      childPath,
      Object.freeze([rootBreadcrumb, childBreadcrumb]),
      canonicalNode('child-first', childPath, 'Child first'),
      emptySelection,
    );
    const compositionSession = Object.freeze({
      setSelection: (selection: Row) => {
        rootView = Object.freeze({ ...rootView, selection });
        return rootView;
      },
      enterSubworkflow: () => childView,
      leaveSubworkflow: () => rootView,
    });
    const projectedRoot = projector!(rootView);
    const owners = createOwners!(Object.freeze({ compositionSession }));
    const session = createSession({
      scene: projectedRoot,
      initialFocus: projectedRoot.nodes[0]!.identity,
      owners,
    });
    expect(session.dispatchKeyboard('enter-subworkflow').view.focus).toEqual(CHILD_IDS.first);
    expect(session.dispatchKeyboard('return').view.focus).toEqual(IDS.review);
    expect(session.dispatchKeyboard('select').view.items[0]!.states).toEqual([
      'focused',
      'selected',
    ]);
  });
});
