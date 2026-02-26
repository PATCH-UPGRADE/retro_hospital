/**
 * Fallback definitions for downtime (degraded) operations.
 *
 * When primary systems are down, hospitals switch to these slower
 * manual/bedside procedures instead of blocking patients entirely.
 */

export type DowntimePathway = 'imaging' | 'lab' | 'pharmacy';

export interface FallbackConfig {
  /** Human-readable method name */
  method: string;
  /** Duration multiplier applied on top of base test duration */
  durationMult: number;
  /** Probability of failure per attempt (0.0 – 1.0) */
  failureRate: number;
  /** Max retry attempts before giving up */
  maxRetries: number;
}

export const FALLBACK_DEFINITIONS: Record<DowntimePathway, FallbackConfig> = {
  imaging: {
    method: 'bedside_ultrasound',
    durationMult: 3.0,
    failureRate: 0.15,
    maxRetries: 3,
  },
  lab: {
    method: 'point_of_care_testing',
    durationMult: 2.5,
    failureRate: 0.10,
    maxRetries: 3,
  },
  pharmacy: {
    method: 'manual_med_verification',
    durationMult: 2.0,
    failureRate: 0.05,
    maxRetries: 3,
  },
};
