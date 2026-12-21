/**
 * Turning traced light into game outcomes. Goals are pluggable: register a new goal type to add a mode.
 */
import { getType } from './registry';
import type { TargetStatus } from './targets';
import type { TraceResult } from './tracer';
import { inPhase, type Entity, type Phase } from './types';

export interface Evaluation {
  won: boolean;
  /** Every target once; on a day/night board one that is there in both halves counts as its worse half. */
  targets: TargetStatus[];
  /** Day/night boards: the targets of each half. */
  phases?: Record<Phase, TargetStatus[]>;
}

export interface GoalDef {
  type: string;
  [key: string]: unknown;
}

export type GoalRule = (targets: TargetStatus[], goal: GoalDef) => boolean;

const goals = new Map<string, GoalRule>();
export function registerGoal(type: string, rule: GoalRule): void {
  goals.set(type, rule);
}

registerGoal('allTargets', (targets) => targets.length > 0 && targets.every((t) => t.ok));
/** Light at least `count` sinks while no sensor triggers. */
registerGoal('anyTargets', (targets, goal) => {
  if (targets.some((t) => t.kind === 'sensor' && !t.ok)) return false;
  return targets.filter((t) => t.kind === 'sink' && t.ok).length >= ((goal.count as number) ?? 1);
});

export function evaluate(entities: Entity[], result: TraceResult, goal: GoalDef = { type: 'allTargets' }): Evaluation {
  const rule = goals.get(goal.type) ?? goals.get('allTargets')!;
  if (!result.phases) {
    const targets = statuses(entities, result);
    return { won: rule(targets, goal), targets };
  }
  // The day and the night must both come right, with the same pieces.
  const phases = { day: statuses(inPhase(entities, 'day'), result.phases.day), night: statuses(inPhase(entities, 'night'), result.phases.night) };
  const night = new Map(phases.night.map((s) => [s.id, s]));
  const day = new Map(phases.day.map((s) => [s.id, s]));
  const targets = entities.flatMap((e) => {
    const a = day.get(e.id);
    const b = night.get(e.id);
    return a && b ? [worse(a, b)] : a ? [a] : b ? [b] : [];
  });
  return { won: rule(targets, goal), targets, phases };
}

function statuses(entities: Entity[], light: TraceResult): TargetStatus[] {
  return entities.flatMap((e) => getType(e.type).status?.(e, light) ?? []);
}

/** The half in which a target is further from right. */
function worse(a: TargetStatus, b: TargetStatus): TargetStatus {
  if (a.ok !== b.ok) return a.ok ? b : a;
  // A sensor's progress is its alarm level.
  return (a.kind === 'sensor' ? a.progress >= b.progress : a.progress <= b.progress) ? a : b;
}
