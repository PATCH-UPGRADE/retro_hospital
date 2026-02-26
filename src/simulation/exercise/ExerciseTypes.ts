/**
 * Type definitions for tabletop exercise mode.
 */

export interface InjectEffect {
  type: 'trigger_threat' | 'resolve_threat' | 'spawn_patients' | 'custom';
  scenarioId?: string;
  patientCount?: number;
  patientSeverity?: 'minor' | 'moderate' | 'severe';
  customFn?: () => void;
}

export interface InjectChoice {
  id: string;
  label: string;
  description: string;
  effects: InjectEffect[];
}

export interface ExerciseInject {
  id: string;
  order: number;
  title: string;
  narrative: string;
  trigger: { type: 'time'; atMinutes: number };
  choices: InjectChoice[];
  autoEffects: InjectEffect[];
  pauseOnTrigger: boolean;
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
}
