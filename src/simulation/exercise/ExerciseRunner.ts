/**
 * State machine for running tabletop exercises.
 *
 * States: idle → running → paused_for_inject → running → ... → completed
 */

import { EventBus } from '../EventBus';
import type { TimeSpeed } from '../time/GameClock';
import {
  TabletopExercise,
  ExerciseInject,
  ExerciseState,
  InjectChoice,
  InjectEffect,
  InjectHistoryEntry,
} from './ExerciseTypes';

export class ExerciseRunner {
  private eventBus: EventBus;
  private _state: ExerciseState = 'idle';
  private exercise: TabletopExercise | null = null;
  private nextInjectIndex = 0;
  private startTime = 0;
  private savedSpeed: TimeSpeed = 1;
  private history: InjectHistoryEntry[] = [];
  private pendingInject: ExerciseInject | null = null;

  /** Callbacks wired by SimulationEngine */
  private setSpeedFn: (speed: TimeSpeed) => void = () => {};
  private getSpeedFn: () => TimeSpeed = () => 1;
  private getElapsedFn: () => number = () => 0;
  private applyEffectFn: (effect: InjectEffect) => void = () => {};

  constructor(eventBus: EventBus) {
    this.eventBus = eventBus;
  }

  /** Wire engine callbacks */
  configure(opts: {
    setSpeed: (speed: TimeSpeed) => void;
    getSpeed: () => TimeSpeed;
    getElapsed: () => number;
    applyEffect: (effect: InjectEffect) => void;
  }): void {
    this.setSpeedFn = opts.setSpeed;
    this.getSpeedFn = opts.getSpeed;
    this.getElapsedFn = opts.getElapsed;
    this.applyEffectFn = opts.applyEffect;
  }

  start(exercise: TabletopExercise): void {
    this.exercise = exercise;
    this._state = 'running';
    this.nextInjectIndex = 0;
    this.startTime = this.getElapsedFn();
    this.history = [];
    this.pendingInject = null;

    this.setSpeedFn(exercise.initialSpeed as TimeSpeed);
    this.eventBus.emit('exercise:started', { exerciseId: exercise.id });
  }

  /** Called each tick by SimulationEngine */
  update(): void {
    if (this._state !== 'running' || !this.exercise) return;

    const elapsed = this.getElapsedFn() - this.startTime;
    const injects = this.exercise.injects;

    if (this.nextInjectIndex >= injects.length) {
      this.complete();
      return;
    }

    const inject = injects[this.nextInjectIndex];
    if (inject.trigger.type === 'time' && elapsed >= inject.trigger.atMinutes) {
      this.triggerInject(inject);
    }
  }

  private triggerInject(inject: ExerciseInject): void {
    // Apply auto-effects immediately
    for (const effect of inject.autoEffects) {
      this.applyEffectFn(effect);
    }

    if (inject.pauseOnTrigger) {
      // Save speed and pause
      this.savedSpeed = this.getSpeedFn();
      this.setSpeedFn(0);
      this._state = 'paused_for_inject';
      this.pendingInject = inject;
    } else {
      // Info-only inject that doesn't pause but still shows
      this.pendingInject = inject;
      this._state = 'paused_for_inject';
      this.savedSpeed = this.getSpeedFn();
      this.setSpeedFn(0);
    }

    this.eventBus.emit('exercise:inject_triggered', {
      injectId: inject.id,
      title: inject.title,
      narrative: inject.narrative,
      choices: inject.choices,
    });
  }

  /**
   * User selects a choice (or null for info-only "Continue").
   */
  selectChoice(choiceId: string | null): void {
    if (this._state !== 'paused_for_inject' || !this.pendingInject) return;

    const inject = this.pendingInject;

    // Apply choice effects
    if (choiceId) {
      const choice = inject.choices.find((c) => c.id === choiceId);
      if (choice) {
        for (const effect of choice.effects) {
          this.applyEffectFn(effect);
        }
      }
    }

    // Record in history
    this.history.push({
      injectId: inject.id,
      triggeredAt: this.getElapsedFn(),
      choiceId,
    });

    this.pendingInject = null;
    this.nextInjectIndex++;

    // Check if exercise is now complete
    if (this.exercise && this.nextInjectIndex >= this.exercise.injects.length) {
      // Restore speed then complete
      this.setSpeedFn(this.savedSpeed);
      this.complete();
    } else {
      // Resume at saved speed
      this._state = 'running';
      this.setSpeedFn(this.savedSpeed);
    }
  }

  private complete(): void {
    this._state = 'completed';
    this.eventBus.emit('exercise:completed', {
      exerciseId: this.exercise?.id,
      history: [...this.history],
    });
  }

  get state(): ExerciseState { return this._state; }
  get currentExercise(): TabletopExercise | null { return this.exercise; }
  get currentInject(): ExerciseInject | null { return this.pendingInject; }
  get injectHistory(): InjectHistoryEntry[] { return [...this.history]; }

  get progress(): { current: number; total: number } {
    if (!this.exercise) return { current: 0, total: 0 };
    return { current: this.nextInjectIndex, total: this.exercise.injects.length };
  }
}
