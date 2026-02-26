/**
 * After-Action Report — captures metrics from a cyber threat window
 * and computes an impact score (0–100).
 */

export interface AfterActionReport {
  scenarioId: string;
  scenarioName: string;
  activatedAt: number;
  resolvedAt: number;
  durationMinutes: number;

  /** Patients who left without being seen during the threat window */
  lwbsDuringThreat: number;
  /** Patients medivac'd during the threat window */
  medivacsDuringThreat: number;
  /** Patients diverted during the threat window */
  divertedDuringThreat: number;

  /** Number of devices affected by the threat */
  devicesCompromised: number;

  /** Network segments affected */
  segmentsAffected: string[];
  /** EHR modules affected */
  ehrModulesAffected: string[];

  /** Downtime fallbacks used during the threat window */
  fallbacksUsed: number;
  /** Downtime fallback failures during the threat window */
  fallbackFailures: number;

  /** Computed impact score 0–100 */
  impactScore: number;
}

/**
 * Compute impact score from report metrics.
 *
 * Scoring:
 *   LWBS:      15 pts each (cap 30)
 *   Medivacs:  20 pts each (cap 40)
 *   Diverted:   5 pts each (cap 20)
 *   Duration:   1 pt per game-day (cap 20)
 *   Devices:    3 pts each (cap 15)
 *   Total capped at 100
 */
export function computeImpactScore(report: Pick<AfterActionReport,
  'lwbsDuringThreat' | 'medivacsDuringThreat' | 'divertedDuringThreat' |
  'durationMinutes' | 'devicesCompromised'
>): number {
  const lwbs = Math.min(report.lwbsDuringThreat * 15, 30);
  const medivacs = Math.min(report.medivacsDuringThreat * 20, 40);
  const diverted = Math.min(report.divertedDuringThreat * 5, 20);
  const durationDays = report.durationMinutes / 1440;
  const duration = Math.min(Math.floor(durationDays) * 1, 20);
  const devices = Math.min(report.devicesCompromised * 3, 15);

  return Math.min(lwbs + medivacs + diverted + duration + devices, 100);
}
