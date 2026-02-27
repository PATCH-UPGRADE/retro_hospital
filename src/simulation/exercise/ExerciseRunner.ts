/**
 * State machine for running tabletop exercises.
 *
 * States: idle → running → paused_for_inject → running → ... → completed
 *
 * Supports decision-tree branching via optional `nextInjectId` on choices and injects.
 * Resolution priority:
 *   1. choice.nextInjectId (if the selected choice defines it)
 *   2. inject.nextInjectId (if the current inject defines a default)
 *   3. Next inject by ascending order (existing linear behavior)
 *   4. No more injects → complete
 */

import { EventBus } from '../EventBus';
import type { TimeSpeed } from '../time/GameClock';
import {
  TabletopExercise,
  ExerciseInject,
  ExerciseState,
  ExerciseCommand,
  InjectHistoryEntry,
} from './ExerciseTypes';

export class ExerciseRunner {
  private eventBus: EventBus;
  private _state: ExerciseState = 'idle';
  private exercise: TabletopExercise | null = null;
  /** ID of the next inject to fire, or null if exercise should end after current inject. */
  private _nextInjectId: string | null = null;
  /** Sorted injects by order for linear fallback. */
  private sortedInjects: ExerciseInject[] = [];
  private visitedInjectIds: string[] = [];
  private startTime = 0;
  private savedSpeed: TimeSpeed = 1;
  private history: InjectHistoryEntry[] = [];
  private pendingInject: ExerciseInject | null = null;

  /** Callbacks wired by SimulationEngine */
  private setSpeedFn: (speed: TimeSpeed) => void = () => {};
  private getSpeedFn: () => TimeSpeed = () => 1;
  private getElapsedFn: () => number = () => 0;
  private applyCommandFn: (cmd: ExerciseCommand) => void = () => {};

  constructor(eventBus: EventBus) {
    this.eventBus = eventBus;
  }

  /** Wire engine callbacks */
  configure(opts: {
    setSpeed: (speed: TimeSpeed) => void;
    getSpeed: () => TimeSpeed;
    getElapsed: () => number;
    applyCommand: (cmd: ExerciseCommand) => void;
  }): void {
    this.setSpeedFn = opts.setSpeed;
    this.getSpeedFn = opts.getSpeed;
    this.getElapsedFn = opts.getElapsed;
    this.applyCommandFn = opts.applyCommand;
  }

  start(exercise: TabletopExercise): void {
    this.exercise = exercise;
    this._state = 'running';
    this.sortedInjects = [...exercise.injects].sort((a, b) => a.order - b.order);
    this._nextInjectId = this.sortedInjects.length > 0 ? this.sortedInjects[0].id : null;
    this.visitedInjectIds = [];
    this.startTime = this.getElapsedFn();
    this.history = [];
    this.pendingInject = null;

    this.setSpeedFn(exercise.initialSpeed as TimeSpeed);
    this.eventBus.emit('exercise:started', { exerciseId: exercise.id });
  }

  /** Called each tick by SimulationEngine */
  update(): void {
    if (this._state !== 'running' || !this.exercise) return;

    if (this._nextInjectId === null) {
      this.complete();
      return;
    }

    // Cycle guard
    if (this.visitedInjectIds.includes(this._nextInjectId)) {
      this.complete();
      return;
    }

    const inject = this.findInjectById(this._nextInjectId);
    if (!inject) {
      this.complete();
      return;
    }

    const elapsed = this.getElapsedFn() - this.startTime;
    if (inject.trigger.type === 'time' && elapsed >= inject.trigger.atMinutes) {
      this.triggerInject(inject);
    }
  }

  private findInjectById(id: string): ExerciseInject | undefined {
    return this.exercise?.injects.find((inj) => inj.id === id);
  }

  /**
   * Resolve the next inject ID after the current inject, given the user's choice.
   * Priority: choice.nextInjectId > inject.nextInjectId > next by order > null (complete)
   */
  private resolveNextInjectId(inject: ExerciseInject, choiceId: string | null): string | null | undefined {
    // 1. Check choice-level override
    if (choiceId) {
      const choice = inject.choices.find((c) => c.id === choiceId);
      if (choice && choice.nextInjectId !== undefined) {
        return choice.nextInjectId;
      }
    }

    // 2. Check inject-level default
    if (inject.nextInjectId !== undefined) {
      return inject.nextInjectId;
    }

    // 3. Next inject by ascending order
    const currentIdx = this.sortedInjects.findIndex((inj) => inj.id === inject.id);
    if (currentIdx >= 0 && currentIdx + 1 < this.sortedInjects.length) {
      return this.sortedInjects[currentIdx + 1].id;
    }

    // 4. No more injects
    return null;
  }

  private triggerInject(inject: ExerciseInject): void {
    this.visitedInjectIds.push(inject.id);

    // Apply auto-effects immediately
    for (const cmd of inject.autoEffects) {
      this.applyCommandFn(cmd);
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
        for (const cmd of choice.effects) {
          this.applyCommandFn(cmd);
        }
      }
    }

    // Resolve next inject
    const resolvedNext = this.resolveNextInjectId(inject, choiceId);

    // Record in history
    this.history.push({
      injectId: inject.id,
      triggeredAt: this.getElapsedFn(),
      choiceId,
      ...(resolvedNext !== undefined ? { nextInjectId: resolvedNext } : {}),
    });

    this.pendingInject = null;
    this._nextInjectId = resolvedNext ?? null;

    // Check if exercise is now complete
    if (this._nextInjectId === null) {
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
    return { current: this.visitedInjectIds.length, total: this.exercise.injects.length };
  }

  // ── Save/Load support ────────────────────────────────────────────────

  getSerializableState(): {
    state: ExerciseState;
    exerciseId: string | null;
    nextInjectId: string | null;
    visitedInjectIds: string[];
    startTime: number;
    savedSpeed: number;
    history: InjectHistoryEntry[];
  } {
    return {
      state: this._state,
      exerciseId: this.exercise?.id ?? null,
      nextInjectId: this._nextInjectId,
      visitedInjectIds: [...this.visitedInjectIds],
      startTime: this.startTime,
      savedSpeed: this.savedSpeed,
      history: [...this.history],
    };
  }

  restoreState(
    data: {
      state: ExerciseState;
      exerciseId: string | null;
      nextInjectId: string | null;
      visitedInjectIds: string[];
      startTime: number;
      savedSpeed: number;
      history: InjectHistoryEntry[];
    },
    exercises: TabletopExercise[],
  ): void {
    this._state = data.state;
    this._nextInjectId = data.nextInjectId;
    this.visitedInjectIds = data.visitedInjectIds;
    this.startTime = data.startTime;
    this.savedSpeed = data.savedSpeed as TimeSpeed;
    this.history = data.history;
    this.pendingInject = null;

    if (data.exerciseId) {
      this.exercise = exercises.find((e) => e.id === data.exerciseId) ?? null;
      if (this.exercise) {
        this.sortedInjects = [...this.exercise.injects].sort((a, b) => a.order - b.order);
      }
    }
  }
}
