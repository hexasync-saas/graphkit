/**
 * Story 9.9 — the framework-free connectivity rule authoring command layer. A command is one thing a designer asks of
 * the Connectivity Studio; planning turns it into exactly ONE candidate `DesignerProfile`, validated by the profile
 * contract (`compileDesignerProfile`) before anything is applied, so an invalid value is refused at the control that
 * produced it — with its reason — rather than accepted and failed at save.
 *
 * Every appearance value is one of the published closed vocabularies (`DESIGNER_CONNECTIVITY_*`) or a portable
 * `DesignerThemePaint`; nothing is restated. Rule order is semantic (it is each rule's declaration index, the third
 * key of `DESIGNER_CONNECTIVITY_RULE_PRECEDENCE`), so rules are never sorted; each rule is re-serialized canonically,
 * so a replayed command sequence yields byte-identical profiles. Matching and precedence stay the compiler's.
 */
import {
  DESIGNER_CONNECTIVITY_EDGE_PATHS,
  DESIGNER_CONNECTIVITY_HANDLE_FORMS,
  DESIGNER_CONNECTIVITY_MARKER_FORMS,
  DESIGNER_CONNECTIVITY_MARKER_PLACEMENTS,
  DESIGNER_CONNECTIVITY_STROKES,
  DESIGNER_DIAGNOSTIC_SCHEMA_VERSION,
  DesignerProfileValidationError,
  compileDesignerProfile,
  isDesignerThemePaint,
  type DesignerConnectionAppearance,
  type DesignerConnectivityRuleDeclaration,
  type DesignerDiagnostic,
  type DesignerProfile,
} from '@beehexa/workflow-designer-core';
import { PLAYGROUND_CANVAS_AUTHORING_REFUSED } from './canvasAuthoring.js';

/** One connection endpoint a rule selects by its resolved shape. */
export type PlaygroundConnectivityRuleEndpoint = 'source' | 'target';

/** The appearance values a rule sets; each is one closed vocabulary, or a portable paint for `color`. */
export type PlaygroundConnectivityRuleAppearanceField =
  | 'color'
  | 'edgePath'
  | 'edgeStroke'
  | 'markerForm'
  | 'markerPlacement'
  | 'sourceHandleForm'
  | 'targetHandleForm';

export type PlaygroundConnectivityRuleAuthoringCommand =
  /**
   * Appends an enabled priority-0 rule selecting the given shapes (`null` is any shape; at least one endpoint is
   * required). Its appearance is the compiler's fallback appearance (`orthogonal`/`solid`, `closed-triangle` at
   * `end`, `circle` handles) painted `color` — the active theme's `connection.stroke` keeps the canvas unchanged.
   */
  | Readonly<{
      readonly kind: 'createConnectivityRule';
      readonly ruleId: string;
      readonly sourceShapeId: string | null;
      readonly targetShapeId: string | null;
      readonly color: string;
    }>
  /** Moves the rule one place earlier or later, which changes its declaration index. */
  | Readonly<{ readonly kind: 'moveConnectivityRule'; readonly ruleId: string; readonly direction: 'up' | 'down' }>
  | Readonly<{ readonly kind: 'setConnectivityRuleEnabled'; readonly ruleId: string; readonly enabled: boolean }>
  | Readonly<{ readonly kind: 'setConnectivityRulePriority'; readonly ruleId: string; readonly priority: number }>
  /** `null` selects any shape at that endpoint; refused when it would leave the rule with no endpoint. */
  | Readonly<{
      readonly kind: 'setConnectivityRuleEndpoint';
      readonly ruleId: string;
      readonly endpoint: PlaygroundConnectivityRuleEndpoint;
      readonly shapeId: string | null;
    }>
  | Readonly<{
      readonly kind: 'setConnectivityRuleAppearance';
      readonly ruleId: string;
      readonly field: PlaygroundConnectivityRuleAppearanceField;
      readonly value: string;
    }>
  | Readonly<{ readonly kind: 'deleteConnectivityRule'; readonly ruleId: string }>;

/**
 * Which part of a command a refusal is about, so an editor marks the control that produced it. `rule` is the rule as
 * a whole (an undeclared rule, or a refusal the session reports after planning).
 */
export type PlaygroundConnectivityRuleAuthoringField =
  | 'rule'
  | 'ruleId'
  | 'sourceShapeId'
  | 'targetShapeId'
  | 'position'
  | 'enabled'
  | 'priority'
  | PlaygroundConnectivityRuleAppearanceField;

export type PlaygroundConnectivityRuleAuthoringPlan =
  | Readonly<{
      readonly ok: true;
      /** The complete candidate portable profile, already accepted by `compileDesignerProfile`. */
      readonly profile: DesignerProfile;
      /** `true` when the candidate equals the current profile, so applying it would record an empty entry. */
      readonly unchanged: boolean;
      readonly announcement: string;
      readonly attempt: string;
    }>
  | Readonly<{
      readonly ok: false;
      readonly attempt: string;
      readonly field: PlaygroundConnectivityRuleAuthoringField;
      readonly diagnostic: DesignerDiagnostic;
    }>;

/** The closed vocabulary each non-paint appearance field draws from. */
export const PLAYGROUND_CONNECTIVITY_RULE_APPEARANCE_VOCABULARIES: Readonly<Record<
  Exclude<PlaygroundConnectivityRuleAppearanceField, 'color'>,
  readonly string[]
>> = Object.freeze({
  edgePath: DESIGNER_CONNECTIVITY_EDGE_PATHS,
  edgeStroke: DESIGNER_CONNECTIVITY_STROKES,
  markerForm: DESIGNER_CONNECTIVITY_MARKER_FORMS,
  markerPlacement: DESIGNER_CONNECTIVITY_MARKER_PLACEMENTS,
  sourceHandleForm: DESIGNER_CONNECTIVITY_HANDLE_FORMS,
  targetHandleForm: DESIGNER_CONNECTIVITY_HANDLE_FORMS,
});

/** What a colour control accepts, stated where the value is entered and in every paint refusal. */
export const PLAYGROUND_CONNECTIVITY_PAINT_TEXT = 'A colour is a portable paint: #rgb, #rgba, #rrggbb, #rrggbbaa, '
  + 'rgb(…)/rgba(…)/hsl(…)/hsla(…), none, transparent or currentColor.';

const APPEARANCE_TEXT: Readonly<Record<PlaygroundConnectivityRuleAppearanceField, string>> = Object.freeze({
  color: 'colour',
  edgePath: 'edge path',
  edgeStroke: 'edge stroke',
  markerForm: 'marker form',
  markerPlacement: 'marker placement',
  sourceHandleForm: 'source handle form',
  targetHandleForm: 'target handle form',
});
const ENDPOINT_TEXT = 'A connectivity rule must select at least one endpoint: a source shape, a target shape or both.';
const PRIORITY_TEXT = `Priority must be a whole number from ${Number.MIN_SAFE_INTEGER} to ${Number.MAX_SAFE_INTEGER}.`;

class ConnectivityRuleAuthoringRefusal extends Error {
  public constructor(message: string, public readonly field: PlaygroundConnectivityRuleAuthoringField) {
    super(message);
  }
}

const refuse = (message: string, field: PlaygroundConnectivityRuleAuthoringField): never => {
  throw new ConnectivityRuleAuthoringRefusal(message, field);
};

const quoted = (value: string): string => `"${value}"`;

type MutableRule = {
  id: string;
  enabled: boolean;
  priority: number;
  sourceShapeId?: string;
  targetShapeId?: string;
  color: string;
  edgePath: string;
  edgeStroke: string;
  markerForm: string;
  markerPlacement: string;
  sourceHandleForm: string;
  targetHandleForm: string;
  description?: string;
};

const mutableRule = (declaration: DesignerConnectivityRuleDeclaration): MutableRule => {
  const { appearance, selector } = declaration;
  const rule: MutableRule = {
    id: declaration.id,
    enabled: declaration.enabled,
    priority: declaration.priority,
    color: appearance.color,
    edgePath: appearance.edge.path,
    edgeStroke: appearance.edge.stroke,
    markerForm: appearance.marker.form,
    markerPlacement: appearance.marker.placement,
    sourceHandleForm: appearance.sourceHandle.form,
    targetHandleForm: appearance.targetHandle.form,
  };
  if (selector.sourceShapeId !== undefined) rule.sourceShapeId = selector.sourceShapeId;
  if (selector.targetShapeId !== undefined) rule.targetShapeId = selector.targetShapeId;
  if (declaration.description !== undefined) rule.description = declaration.description;
  return rule;
};

/** Re-serializes one rule canonically, in the contract's declaration field order. */
const canonicalRule = (rule: MutableRule): DesignerConnectivityRuleDeclaration => ({
  id: rule.id,
  enabled: rule.enabled,
  priority: rule.priority,
  selector: {
    ...(rule.sourceShapeId === undefined ? {} : { sourceShapeId: rule.sourceShapeId }),
    ...(rule.targetShapeId === undefined ? {} : { targetShapeId: rule.targetShapeId }),
  },
  appearance: {
    color: rule.color,
    edge: { path: rule.edgePath, stroke: rule.edgeStroke },
    marker: { form: rule.markerForm, placement: rule.markerPlacement },
    sourceHandle: { form: rule.sourceHandleForm },
    targetHandle: { form: rule.targetHandleForm },
  } as DesignerConnectionAppearance,
  ...(rule.description === undefined ? {} : { description: rule.description }),
});

const ATTEMPTS: Readonly<Record<PlaygroundConnectivityRuleAuthoringCommand['kind'], string>> = Object.freeze({
  createConnectivityRule: 'create the connectivity rule',
  moveConnectivityRule: 'move the connectivity rule',
  setConnectivityRuleEnabled: 'enable or disable the connectivity rule',
  setConnectivityRulePriority: 'set the connectivity rule priority',
  setConnectivityRuleEndpoint: 'set the connectivity rule endpoint',
  setConnectivityRuleAppearance: 'set the connection appearance',
  deleteConnectivityRule: 'delete the connectivity rule',
});

/** The field a contract refusal is reported against, for each command; endpoint and appearance name their own. */
const contractField = (command: PlaygroundConnectivityRuleAuthoringCommand): PlaygroundConnectivityRuleAuthoringField => {
  switch (command.kind) {
    case 'createConnectivityRule': return 'ruleId';
    case 'moveConnectivityRule': return 'position';
    case 'setConnectivityRuleEnabled': return 'enabled';
    case 'setConnectivityRulePriority': return 'priority';
    case 'setConnectivityRuleEndpoint': return command.endpoint === 'target' ? 'targetShapeId' : 'sourceShapeId';
    case 'setConnectivityRuleAppearance':
      return Object.hasOwn(APPEARANCE_TEXT, command.field) ? command.field : 'rule';
    case 'deleteConnectivityRule': return 'rule';
  }
  return 'rule';
};

const planOne = (
  profile: DesignerProfile,
  command: PlaygroundConnectivityRuleAuthoringCommand,
): Readonly<{ rules: MutableRule[]; announcement: string }> => {
  const rules = (profile.connectivityRules ?? []).map(mutableRule);
  const shapeIds = Object.keys(profile.shapes ?? {}).sort();
  const indexOf = (ruleId: string): number => {
    const index = typeof ruleId === 'string' ? rules.findIndex(rule => rule.id === ruleId) : -1;
    if (index < 0) refuse(`Connectivity rule ${quoted(String(ruleId))} is not declared.`, 'rule');
    return index;
  };
  /** A selected shape must be declared; `null` is any shape. */
  const shapeOrAny = (value: unknown, field: 'sourceShapeId' | 'targetShapeId'): string | undefined => {
    if (value === null) return undefined;
    if (typeof value !== 'string' || !shapeIds.includes(value)) {
      refuse(`Shape ${quoted(String(value))} is not declared; choose any or ${shapeIds.join(', ')}.`, field);
    }
    return value as string;
  };
  const paint = (value: unknown, field: PlaygroundConnectivityRuleAuthoringField): string => {
    if (typeof value !== 'string' || !isDesignerThemePaint(value)) {
      refuse(`${quoted(String(value))} is not a colour. ${PLAYGROUND_CONNECTIVITY_PAINT_TEXT}`, field);
    }
    return value as string;
  };

  switch (command.kind) {
    case 'createConnectivityRule': {
      const ruleId = command.ruleId;
      if (typeof ruleId !== 'string' || ruleId.trim().length === 0) refuse('Enter a rule ID for the new rule.', 'ruleId');
      if (ruleId !== ruleId.trim()) refuse('A rule ID must not start or end with spaces.', 'ruleId');
      if (rules.some(rule => rule.id === ruleId)) refuse(`Rule ${quoted(ruleId)} already exists; choose another rule ID.`, 'ruleId');
      const sourceShapeId = shapeOrAny(command.sourceShapeId, 'sourceShapeId');
      const targetShapeId = shapeOrAny(command.targetShapeId, 'targetShapeId');
      if (sourceShapeId === undefined && targetShapeId === undefined) refuse(ENDPOINT_TEXT, 'sourceShapeId');
      const rule: MutableRule = {
        id: ruleId,
        enabled: true,
        priority: 0,
        color: paint(command.color, 'color'),
        edgePath: 'orthogonal',
        edgeStroke: 'solid',
        markerForm: 'closed-triangle',
        markerPlacement: 'end',
        sourceHandleForm: 'circle',
        targetHandleForm: 'circle',
      };
      if (sourceShapeId !== undefined) rule.sourceShapeId = sourceShapeId;
      if (targetShapeId !== undefined) rule.targetShapeId = targetShapeId;
      rules.push(rule);
      return {
        rules,
        announcement: `Created connectivity rule ${quoted(ruleId)} from ${sourceShapeId ?? 'any shape'} to `
          + `${targetShapeId ?? 'any shape'} at position ${rules.length} with priority 0.`,
      };
    }
    case 'moveConnectivityRule': {
      const index = indexOf(command.ruleId);
      const direction = command.direction;
      if (direction !== 'up' && direction !== 'down') refuse('A rule moves up or down.', 'position');
      const target = direction === 'up' ? index - 1 : index + 1;
      if (target < 0) refuse(`Rule ${quoted(command.ruleId)} is already first.`, 'position');
      if (target >= rules.length) refuse(`Rule ${quoted(command.ruleId)} is already last.`, 'position');
      const [moved] = rules.splice(index, 1);
      rules.splice(target, 0, moved!);
      return {
        rules,
        announcement: `Moved ${quoted(command.ruleId)} ${direction}; it is now rule ${target + 1} of ${rules.length}.`,
      };
    }
    case 'setConnectivityRuleEnabled': {
      const rule = rules[indexOf(command.ruleId)]!;
      if (typeof command.enabled !== 'boolean') refuse('Enabled must be true or false.', 'enabled');
      rule.enabled = command.enabled;
      return { rules, announcement: `${quoted(command.ruleId)} is now ${command.enabled ? 'enabled' : 'disabled'}.` };
    }
    case 'setConnectivityRulePriority': {
      const rule = rules[indexOf(command.ruleId)]!;
      if (!Number.isSafeInteger(command.priority)) refuse(PRIORITY_TEXT, 'priority');
      rule.priority = command.priority;
      return { rules, announcement: `Set the priority of ${quoted(command.ruleId)} to ${command.priority}.` };
    }
    case 'setConnectivityRuleEndpoint': {
      const rule = rules[indexOf(command.ruleId)]!;
      const endpoint = command.endpoint;
      if (endpoint !== 'source' && endpoint !== 'target') refuse('An endpoint is source or target.', 'rule');
      const field = endpoint === 'source' ? 'sourceShapeId' : 'targetShapeId';
      const shapeId = shapeOrAny(command.shapeId, field);
      const other = endpoint === 'source' ? rule.targetShapeId : rule.sourceShapeId;
      if (shapeId === undefined && other === undefined) refuse(ENDPOINT_TEXT, field);
      if (shapeId === undefined) delete rule[field];
      else rule[field] = shapeId;
      return {
        rules,
        announcement: `${quoted(command.ruleId)} now selects ${shapeId === undefined ? 'any shape' : `shape ${quoted(shapeId)}`} `
          + `at the ${endpoint}.`,
      };
    }
    case 'setConnectivityRuleAppearance': {
      const rule = rules[indexOf(command.ruleId)]!;
      const field = command.field;
      if (!Object.hasOwn(APPEARANCE_TEXT, field)) {
        refuse(`Appearance field ${quoted(String(field))} is not declared; choose `
          + `${Object.keys(APPEARANCE_TEXT).join(', ')}.`, 'rule');
      }
      if (field === 'color') {
        rule.color = paint(command.value, 'color');
      } else {
        const vocabulary = PLAYGROUND_CONNECTIVITY_RULE_APPEARANCE_VOCABULARIES[field];
        if (typeof command.value !== 'string' || !vocabulary.includes(command.value)) {
          refuse(`${quoted(String(command.value))} is not a ${APPEARANCE_TEXT[field]}; choose ${vocabulary.join(', ')}.`,
            field);
        }
        rule[field] = command.value;
      }
      return {
        rules,
        announcement: `Set the ${APPEARANCE_TEXT[field]} of ${quoted(command.ruleId)} to ${quoted(command.value)}.`,
      };
    }
    case 'deleteConnectivityRule': {
      rules.splice(indexOf(command.ruleId), 1);
      return { rules, announcement: `Deleted connectivity rule ${quoted(command.ruleId)}.` };
    }
  }
  return refuse('The connectivity rule command is not valid.', 'rule');
};

/**
 * Plans one connectivity rule command against the current portable profile. A refusal names the reason and the field
 * before anything is applied; an accepted plan is one complete candidate profile the contract has already accepted.
 */
export const planPlaygroundConnectivityRuleAuthoringEdit = (
  profile: DesignerProfile,
  command: PlaygroundConnectivityRuleAuthoringCommand,
): PlaygroundConnectivityRuleAuthoringPlan => {
  const known = Object.hasOwn(ATTEMPTS, command?.kind ?? '');
  const attempt = known ? ATTEMPTS[command.kind] : 'edit the connectivity rule';
  try {
    const planned = planOne(profile, command);
    const connectivityRules = planned.rules.map(canonicalRule);
    const candidate: DesignerProfile = { ...profile, connectivityRules };
    try {
      compileDesignerProfile(candidate);
    } catch (error) {
      throw new ConnectivityRuleAuthoringRefusal(error instanceof DesignerProfileValidationError
        ? `${error.message} (${error.code} at ${error.path})`
        : 'The profile contract refused the connectivity rule edit.', known ? contractField(command) : 'rule');
    }
    const unchanged = JSON.stringify(connectivityRules)
      === JSON.stringify((profile.connectivityRules ?? []).map(rule => canonicalRule(mutableRule(rule))));
    return Object.freeze({ ok: true, profile: candidate, unchanged, announcement: planned.announcement, attempt });
  } catch (error) {
    const refusal = error instanceof ConnectivityRuleAuthoringRefusal
      ? error
      : new ConnectivityRuleAuthoringRefusal('The connectivity rule command is not valid.', 'rule');
    return Object.freeze({
      ok: false,
      attempt,
      field: refusal.field,
      diagnostic: Object.freeze({
        schemaVersion: DESIGNER_DIAGNOSTIC_SCHEMA_VERSION,
        id: JSON.stringify([PLAYGROUND_CANVAS_AUTHORING_REFUSED, 'connectivity-rule', attempt, refusal.message]),
        code: PLAYGROUND_CANVAS_AUTHORING_REFUSED,
        severity: 'error',
        phase: 'profile',
        workflowPath: Object.freeze([]),
        sourcePath: Object.freeze(['$["connectivityRules"]']),
        safeMessage: refusal.message,
        safeDetails: Object.freeze({ command: attempt, field: refusal.field }),
      }) as DesignerDiagnostic,
    });
  }
};
