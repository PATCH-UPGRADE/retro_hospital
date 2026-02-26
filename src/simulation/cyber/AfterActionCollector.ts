/**
 * Event-driven metric collector for after-action reports.
 *
 * Subscribes to patient events (LWBS, medivac, diverted) and maintains
 * running counters. When a threat activates, snapshots current counters.
 * When it resolves, computes deltas and builds a report.
 */

import { EventBus } from '../EventBus';
import { AfterActionReport, computeImpactScore } from './AfterActionReport';

interface ThreatSnapshot {
  scenarioId: string;
  scenarioName: string;
  activatedAt: number;
  lwbsAtStart: number;
  medivacAtStart: number;
  divertedAtStart: number;
  fallbacksUsedAtStart: number;
  fallbackFailuresAtStart: number;
}

export class AfterActionCollector {
  private eventBus: EventBus;

  /** Running event counters (monotonically increasing) */
  private lwbsTotal = 0;
  private medivacTotal = 0;
  private divertedTotal = 0;
  private fallbacksUsedTotal = 0;
  private fallbackFailuresTotal = 0;

  /** Per-threat snapshots taken at activation */
  private activeSnapshots: Map<string, ThreatSnapshot> = new Map();

  /** Completed reports */
  private completedReports: AfterActionReport[] = [];

  constructor(eventBus: EventBus) {
    this.eventBus = eventBus;

    // Subscribe to patient events to maintain running counters
    this.eventBus.on('patient:lwbs', () => { this.lwbsTotal++; });
    this.eventBus.on('patient:medivac', () => { this.medivacTotal++; });
    this.eventBus.on('patient:diverted', () => { this.divertedTotal++; });
    this.eventBus.on('downtime:fallback_used', () => { this.fallbacksUsedTotal++; });
    this.eventBus.on('downtime:fallback_failed', () => { this.fallbackFailuresTotal++; });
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
      fallbacksUsedAtStart: this.fallbacksUsedTotal,
      fallbackFailuresAtStart: this.fallbackFailuresTotal,
    });
  }

  /**
   * Compute deltas and build a report when a threat resolves.
   */
  onThreatResolved(
    scenarioId: string,
    resolvedAt: number,
    devicesCompromised: number,
    segmentsAffected: string[],
    ehrModulesAffected: string[],
  ): AfterActionReport | null {
    const snapshot = this.activeSnapshots.get(scenarioId);
    if (!snapshot) return null;

    this.activeSnapshots.delete(scenarioId);

    const lwbsDuringThreat = this.lwbsTotal - snapshot.lwbsAtStart;
    const medivacsDuringThreat = this.medivacTotal - snapshot.medivacAtStart;
    const divertedDuringThreat = this.divertedTotal - snapshot.divertedAtStart;
    const durationMinutes = resolvedAt - snapshot.activatedAt;
    const fallbacksUsed = this.fallbacksUsedTotal - snapshot.fallbacksUsedAtStart;
    const fallbackFailures = this.fallbackFailuresTotal - snapshot.fallbackFailuresAtStart;

    const partial = {
      lwbsDuringThreat,
      medivacsDuringThreat,
      divertedDuringThreat,
      durationMinutes,
      devicesCompromised,
    };

    const report: AfterActionReport = {
      scenarioId: snapshot.scenarioId,
      scenarioName: snapshot.scenarioName,
      activatedAt: snapshot.activatedAt,
      resolvedAt,
      durationMinutes,
      lwbsDuringThreat,
      medivacsDuringThreat,
      divertedDuringThreat,
      devicesCompromised,
      segmentsAffected,
      ehrModulesAffected,
      fallbacksUsed,
      fallbackFailures,
      impactScore: computeImpactScore(partial),
    };

    this.completedReports.push(report);
    return report;
  }

  getCompletedReports(): AfterActionReport[] {
    return [...this.completedReports];
  }

  getLatestReport(): AfterActionReport | null {
    return this.completedReports.length > 0
      ? this.completedReports[this.completedReports.length - 1]
      : null;
  }

  /** Number of completed reports (useful for polling for new reports) */
  get reportCount(): number {
    return this.completedReports.length;
  }
}
