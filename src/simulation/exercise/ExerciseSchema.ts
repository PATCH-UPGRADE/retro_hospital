/**
 * Validation and serialization utilities for tabletop exercise JSON import/export.
 *
 * Uses the CommandRegistry for effect validation — all commands are named and serializable.
 */

import { createValidationRegistry } from './CommandRegistry';
import type { TabletopExercise, ExerciseCommand } from './ExerciseTypes';

type ValidationSuccess = { valid: true; exercise: TabletopExercise };
type ValidationFailure = { valid: false; error: string };
type ValidationResult = ValidationSuccess | ValidationFailure;

const validationRegistry = createValidationRegistry();

function fail(msg: string): ValidationFailure {
  return { valid: false, error: msg };
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function validateCommand(raw: unknown, path: string): string | null {
  if (!isObject(raw)) return `${path}: must be an object`;
  if (typeof raw.command !== 'string') return `${path}.command: must be a string`;

  const err = validationRegistry.validate(
    raw.command,
    raw.params as Record<string, unknown> | undefined,
  );
  if (err) return `${path}: ${err}`;
  return null;
}

function validateChoice(choice: unknown, path: string): string | null {
  if (!isObject(choice)) return `${path}: must be an object`;
  if (typeof choice.id !== 'string' || !choice.id) return `${path}.id: required string`;
  if (typeof choice.label !== 'string' || !choice.label) return `${path}.label: required string`;
  if (typeof choice.description !== 'string') return `${path}.description: required string`;
  if (!Array.isArray(choice.effects)) return `${path}.effects: must be an array`;

  for (let i = 0; i < choice.effects.length; i++) {
    const err = validateCommand(choice.effects[i], `${path}.effects[${i}]`);
    if (err) return err;
  }

  // nextInjectId is optional — must be string or null if present
  if (choice.nextInjectId !== undefined && choice.nextInjectId !== null && typeof choice.nextInjectId !== 'string') {
    return `${path}.nextInjectId: must be a string or null`;
  }

  return null;
}

function validateInject(inject: unknown, path: string): string | null {
  if (!isObject(inject)) return `${path}: must be an object`;
  if (typeof inject.id !== 'string' || !inject.id) return `${path}.id: required string`;
  if (typeof inject.order !== 'number') return `${path}.order: required number`;
  if (typeof inject.title !== 'string' || !inject.title) return `${path}.title: required string`;
  if (typeof inject.narrative !== 'string') return `${path}.narrative: required string`;

  // Trigger
  if (!isObject(inject.trigger)) return `${path}.trigger: must be an object`;
  if (inject.trigger.type !== 'time') return `${path}.trigger.type: must be 'time'`;
  if (typeof inject.trigger.atMinutes !== 'number' || inject.trigger.atMinutes < 0) {
    return `${path}.trigger.atMinutes: must be a non-negative number`;
  }

  // autoEffects
  if (!Array.isArray(inject.autoEffects)) return `${path}.autoEffects: must be an array`;
  for (let i = 0; i < inject.autoEffects.length; i++) {
    const err = validateCommand(inject.autoEffects[i], `${path}.autoEffects[${i}]`);
    if (err) return err;
  }

  // choices
  if (!Array.isArray(inject.choices)) return `${path}.choices: must be an array`;
  for (let i = 0; i < inject.choices.length; i++) {
    const err = validateChoice(inject.choices[i], `${path}.choices[${i}]`);
    if (err) return err;
  }

  // pauseOnTrigger
  if (typeof inject.pauseOnTrigger !== 'boolean') return `${path}.pauseOnTrigger: must be a boolean`;

  // nextInjectId is optional — must be string or null if present
  if (inject.nextInjectId !== undefined && inject.nextInjectId !== null && typeof inject.nextInjectId !== 'string') {
    return `${path}.nextInjectId: must be a string or null`;
  }

  return null;
}

function buildCommand(raw: Record<string, unknown>): ExerciseCommand {
  const cmd: ExerciseCommand = { command: raw.command as string };
  if (raw.params !== undefined) cmd.params = raw.params as Record<string, unknown>;
  return cmd;
}

/**
 * Validate a parsed JSON object as a TabletopExercise.
 * Validates command names and params via the CommandRegistry.
 */
export function validateExerciseJSON(data: unknown): ValidationResult {
  if (!isObject(data)) return fail('Exercise must be a JSON object');

  if (typeof data.id !== 'string' || !data.id) return fail('id: required string');
  if (typeof data.name !== 'string' || !data.name) return fail('name: required string');
  if (typeof data.description !== 'string') return fail('description: required string');
  if (typeof data.initialSpeed !== 'number' || data.initialSpeed < 0) {
    return fail('initialSpeed: must be a non-negative number');
  }

  if (!Array.isArray(data.injects) || data.injects.length === 0) {
    return fail('injects: must be a non-empty array');
  }

  // Validate each inject
  for (let i = 0; i < data.injects.length; i++) {
    const err = validateInject(data.injects[i], `injects[${i}]`);
    if (err) return fail(err);
  }

  // Validate inject ordering (order values should be sequential)
  const orders = (data.injects as Array<Record<string, unknown>>).map((inj) => inj.order as number);
  const sorted = [...orders].sort((a, b) => a - b);
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i] === sorted[i - 1]) return fail(`Duplicate inject order value: ${sorted[i]}`);
  }

  // Validate choice IDs are unique across the entire exercise
  const choiceIds = new Set<string>();
  for (const inject of data.injects as Array<Record<string, unknown>>) {
    for (const choice of (inject.choices as Array<Record<string, unknown>>)) {
      if (choiceIds.has(choice.id as string)) {
        return fail(`Duplicate choice id: '${choice.id}'`);
      }
      choiceIds.add(choice.id as string);
    }
  }

  // Validate nextInjectId cross-references: every string nextInjectId must reference an existing inject ID
  const injectIds = new Set((data.injects as Array<Record<string, unknown>>).map((inj) => inj.id as string));
  for (const inject of data.injects as Array<Record<string, unknown>>) {
    if (typeof inject.nextInjectId === 'string' && !injectIds.has(inject.nextInjectId)) {
      return fail(`injects: nextInjectId '${inject.nextInjectId}' does not reference a valid inject id`);
    }
    for (const choice of (inject.choices as Array<Record<string, unknown>>)) {
      if (typeof choice.nextInjectId === 'string' && !injectIds.has(choice.nextInjectId)) {
        return fail(`choices: nextInjectId '${choice.nextInjectId}' does not reference a valid inject id`);
      }
    }
  }

  // Build the typed exercise (strip any extra fields)
  const exercise: TabletopExercise = {
    id: data.id as string,
    name: data.name as string,
    description: data.description as string,
    initialSpeed: data.initialSpeed as number,
    injects: (data.injects as Array<Record<string, unknown>>).map((inj) => ({
      id: inj.id as string,
      order: inj.order as number,
      title: inj.title as string,
      narrative: inj.narrative as string,
      trigger: { type: 'time' as const, atMinutes: (inj.trigger as Record<string, unknown>).atMinutes as number },
      autoEffects: (inj.autoEffects as Array<Record<string, unknown>>).map(buildCommand),
      choices: (inj.choices as Array<Record<string, unknown>>).map((ch) => ({
        id: ch.id as string,
        label: ch.label as string,
        description: ch.description as string,
        effects: (ch.effects as Array<Record<string, unknown>>).map(buildCommand),
        ...(ch.nextInjectId !== undefined ? { nextInjectId: ch.nextInjectId as string | null } : {}),
      })),
      pauseOnTrigger: inj.pauseOnTrigger as boolean,
      ...(inj.nextInjectId !== undefined ? { nextInjectId: inj.nextInjectId as string | null } : {}),
    })),
  };

  return { valid: true, exercise };
}

/**
 * Export a TabletopExercise as pretty-printed JSON.
 * Commands are inherently serializable — no stripping needed.
 */
export function exportExerciseJSON(exercise: TabletopExercise): string {
  return JSON.stringify(exercise, null, 2);
}
