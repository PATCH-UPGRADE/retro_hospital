/**
 * Type definitions for tabletop exercise mode.
 */

export interface ExerciseCommand {
  command: string;
  params?: Record<string, unknown>;
}

export interface InjectChoice {
  id: string;
  label: string;
  description: string;
  effects: ExerciseCommand[];
  /** If set, overrides default next inject. string = go to inject ID, null = end exercise. */
  nextInjectId?: string | null;
}

export interface ExerciseInject {
  id: string;
  order: number;
  title: string;
  narrative: string;
  trigger: { type: 'time'; atMinutes: number };
  choices: InjectChoice[];
  autoEffects: ExerciseCommand[];
  pauseOnTrigger: boolean;
  /** Default next inject after this one. string = go to inject ID, null = end exercise, undefined = next by order. */
  nextInjectId?: string | null;
}

export interface TabletopExercise {
  id: string;
  name: string;
  description: string;
  initialSpeed: number;
  injects: ExerciseInject[];
}

export type ExerciseState = 'idle' | 'running' | 'paused_for_inject' | 'completed';

export interface InjectHistoryEntry {
  injectId: string;
  triggeredAt: number;
  choiceId: string | null;
  /** The resolved next inject ID (for AAR/debugging). undefined = next by order. */
  nextInjectId?: string | null;
}
