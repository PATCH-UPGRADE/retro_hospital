/**
 * Event-driven metric collector for after-action reports.
 *
 * Subscribes to patient events (LWBS, medivac, diverted) and maintains
 * running counters. In exercise mode, accumulates per-threat summaries
 * and produces a single ExerciseSummaryReport at exercise completion.
 * In normal mode, threats are tracked but no reports are generated.
 */

import { EventBus } from '../EventBus';
import { AfterActionReport, ThreatSummary, ExerciseSummaryReport, computeImpactScore } from './AfterActionReport';
import type { InjectHistoryEntry } from '../exercise/ExerciseTypes';

interface ThreatSnapshot {
  scenarioId: string;
  scenarioName: string;
  activatedAt: number;
  lwbsAtStart: number;
  medivacAtStart: number;
  divertedAtStart: number;
  testDivertedAtStart: number;
  fallbacksUsedAtStart: number;
  fallbackFailuresAtStart: number;
}

interface ExerciseSnapshot {
  exerciseId: string;
  exerciseName: string;
  startedAt: number;
  lwbsAtStart: number;
  medivacAtStart: number;
  divertedAtStart: number;
  testDivertedAtStart: number;
  fallbacksUsedAtStart: number;
  fallbackFailuresAtStart: number;
}

export class AfterActionCollector {
  private eventBus: EventBus;

  /** Running event counters (monotonically increasing) */
  private lwbsTotal = 0;
  private medivacTotal = 0;
  private divertedTotal = 0;
  private testDivertedTotal = 0;
  private fallbacksUsedTotal = 0;
  private fallbackFailuresTotal = 0;

  /** Per-threat snapshots taken at activation */
  private activeSnapshots: Map<string, ThreatSnapshot> = new Map();

  /** Exercise mode state */
  private _exerciseMode = false;
  private exerciseSnapshot: ExerciseSnapshot | null = null;
  private exerciseThreatSummaries: ThreatSummary[] = [];
  private _latestExerciseSummary: ExerciseSummaryReport | null = null;
  private exerciseDecisionHistory: InjectHistoryEntry[] = [];

  constructor(eventBus: EventBus) {
    this.eventBus = eventBus;

    // Subscribe to patient events to maintain running counters
    this.eventBus.on('patient:lwbs', () => { this.lwbsTotal++; });
    this.eventBus.on('patient:medivac', () => { this.medivacTotal++; });
    this.eventBus.on('patient:diverted', () => { this.divertedTotal++; });
    this.eventBus.on('patient:test_diverted', () => { this.testDivertedTotal++; });
    this.eventBus.on('downtime:fallback_used', () => { this.fallbacksUsedTotal++; });
    this.eventBus.on('downtime:fallback_failed', () => { this.fallbackFailuresTotal++; });
    
    // Subscribe to exercise completion events
    this.eventBus.on('exercise:completed', (data: { exerciseId: string; history: InjectHistoryEntry[] }) => {
      this.setExerciseDecisionHistory(data.history);
    });
  }

  get exerciseMode(): boolean {
    return this._exerciseMode;
  }

  get latestExerciseSummary(): ExerciseSummaryReport | null {
    return this._latestExerciseSummary;
  }

  /**
   * Enter exercise mode — snapshot counters for aggregate deltas at completion.
   */
  beginExercise(exerciseId: string, exerciseName: string, startedAt: number): void {
    this._exerciseMode = true;
    this.exerciseThreatSummaries = [];
    this.exerciseDecisionHistory = [];
    this.exerciseSnapshot = {
      exerciseId,
      exerciseName,
      startedAt,
      lwbsAtStart: this.lwbsTotal,
      medivacAtStart: this.medivacTotal,
      divertedAtStart: this.divertedTotal,
      testDivertedAtStart: this.testDivertedTotal,
      fallbacksUsedAtStart: this.fallbacksUsedTotal,
      fallbackFailuresAtStart: this.fallbackFailuresTotal,
    };
  }

  /**
   * Finalize the exercise — compute aggregate deltas, build ExerciseSummaryReport.
   */
  finalizeExercise(completedAt: number): ExerciseSummaryReport | null {
    if (!this._exerciseMode || !this.exerciseSnapshot) return null;

    const snap = this.exerciseSnapshot;
    const lwbs = this.lwbsTotal - snap.lwbsAtStart;
    const medivacs = this.medivacTotal - snap.medivacAtStart;
    const diverted = this.divertedTotal - snap.divertedAtStart;
    const testDiverted = this.testDivertedTotal - snap.testDivertedAtStart;
    const durationMinutes = completedAt - snap.startedAt;
    const fallbacksUsed = this.fallbacksUsedTotal - snap.fallbacksUsedAtStart;
    const fallbackFailures = this.fallbackFailuresTotal - snap.fallbackFailuresAtStart;

    // Count unique devices across all threat summaries
    const totalDevicesCompromised = this.exerciseThreatSummaries.reduce(
      (sum, t) => sum + t.devicesCompromised, 0,
    );

    const impactScore = computeImpactScore({
      lwbsDuringThreat: lwbs,
      medivacsDuringThreat: medivacs,
      divertedDuringThreat: diverted,
      durationMinutes,
      devicesCompromised: totalDevicesCompromised,
    });

    const report: ExerciseSummaryReport = {
      exerciseId: snap.exerciseId,
      exerciseName: snap.exerciseName,
      startedAt: snap.startedAt,
      completedAt,
      durationMinutes,
      threatSummaries: [...this.exerciseThreatSummaries],
      lwbsDuringExercise: lwbs,
      medivacsDuringExercise: medivacs,
      divertedDuringExercise: diverted,
      totalDevicesCompromised,
      fallbacksUsed,
      fallbackFailures,
      decisionHistory: [...this.exerciseDecisionHistory],
      impactScore,
    };

    // Reset exercise state
    this._exerciseMode = false;
    this.exerciseSnapshot = null;
    this.exerciseThreatSummaries = [];
    this.exerciseDecisionHistory = [];
    this._latestExerciseSummary = report;

    return report;
  }

  /**
   * Snapshot current counters when a threat activates.
   */
  onThreatActivated(scenarioId: string, scenarioName: string, activatedAt: number): void {
    this.activeSnapshots.set(scenarioId, {
      scenarioId,
      scenarioName,
      activatedAt,
      lwbsAtStart: this.lwbsTotal,
      medivacAtStart: this.medivacTotal,
      divertedAtStart: this.divertedTotal,
      testDivertedAtStart: this.testDivertedTotal,
      fallbacksUsedAtStart: this.fallbacksUsedTotal,
      fallbackFailuresAtStart: this.fallbackFailuresTotal,
    });
  }

  // ── Save/Load support ────────────────────────────────────────────────

  getCounters(): {
    lwbsTotal: number;
    medivacTotal: number;
    divertedTotal: number;
    testDivertedTotal: number;
    fallbacksUsedTotal: number;
    fallbackFailuresTotal: number;
  } {
    return {
      lwbsTotal: this.lwbsTotal,
      medivacTotal: this.medivacTotal,
      divertedTotal: this.divertedTotal,
      testDivertedTotal: this.testDivertedTotal,
      fallbacksUsedTotal: this.fallbacksUsedTotal,
      fallbackFailuresTotal: this.fallbackFailuresTotal,
    };
  }

  restoreState(data: {
    lwbsTotal: number;
    medivacTotal: number;
    divertedTotal: number;
    testDivertedTotal: number;
    fallbacksUsedTotal: number;
    fallbackFailuresTotal: number;
  }): void {
    this.lwbsTotal = data.lwbsTotal;
    this.medivacTotal = data.medivacTotal;
    this.divertedTotal = data.divertedTotal;
    this.testDivertedTotal = data.testDivertedTotal;
    this.fallbacksUsedTotal = data.fallbacksUsedTotal;
    this.fallbackFailuresTotal = data.fallbackFailuresTotal;
  }

  /**
   * Record threat resolution. In exercise mode, records a ThreatSummary.
   * Returns null in both modes (no per-threat reports).
   */
  onThreatResolved(
    scenarioId: string,
    resolvedAt: number,
    devicesCompromised: number,
    segmentsAffected: string[],
    ehrModulesAffected: string[],
  ): null {
    const snapshot = this.activeSnapshots.get(scenarioId);
    if (!snapshot) return null;

    this.activeSnapshots.delete(scenarioId);

    if (this._exerciseMode) {
      this.exerciseThreatSummaries.push({
        scenarioId: snapshot.scenarioId,
        scenarioName: snapshot.scenarioName,
        activatedAt: snapshot.activatedAt,
        resolvedAt,
        durationMinutes: resolvedAt - snapshot.activatedAt,
        devicesCompromised,
        segmentsAffected,
        ehrModulesAffected,
      });
    }

    return null;
  }

  /**
   * Set the decision history for the exercise.
   * Called by SimulationEngine when an exercise is completed.
   */
  setExerciseDecisionHistory(history: InjectHistoryEntry[]): void {
    this.exerciseDecisionHistory = [...history];
  }
}