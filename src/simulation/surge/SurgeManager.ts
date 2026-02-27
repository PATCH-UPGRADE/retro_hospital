/**
 * Tracks hospital surge status and patient diversion/LWBS metrics.
 *
 * Surge levels and thresholds (research-backed):
 *
 *   Normal      < 85% occupancy AND waitingQueue < 3
 *
 *   Contingency ≥ 85% occupancy OR waitingQueue ≥ 3
 *     → Hallway beds activated, elective procedures cancelled
 *     → Source: PMC9526134 — at 85% occupancy, median boarding time jumps to 6.58h
 *               SAEM FCP Toolkit — FCP activates when <10% ED beds open
 *
 *   Diversion   ≥ 90% occupancy OR waitingQueue ≥ 6 OR ransomware EHR outage
 *     → Ambulances redirected; severe patients 90% blocked, moderate 70%, minor 35%
 *     → Source: PMC3789914 — simulation diversion trigger at 100% ED + waiting > 50%
 *               PMC10167570 — Scripps ransomware: EMS diversion hours +74% same day
 *               HIPAA Journal — Ascension/CommonSpirit: diversion declared day of attack
 *
 * LWBS (Left Without Being Seen) patience (door-to-provider > 60 min drives LWBS):
 *   minor:    120 game-min  (2 hrs — can go to urgent care)
 *   moderate:  75 game-min  (more urgent but will leave if untreated)
 *   severe:   Infinity      (critically ill patients do not self-discharge)
 *   Source: StatPearls NBK603736, PMC2967682
 */

export type SurgeLevel = 'Normal' | 'Contingency' | 'Diversion';

/** Minutes a patient in a pre-care waiting state will endure before leaving (LWBS) */
export const LWBS_PATIENCE_MINUTES: Record<string, number> = {
  minor: 120,
  moderate: 75,
  severe: Infinity,
};

/**
 * Diversion probability by severity when diversion is active.
 * Severe/ambulance patients are almost entirely blocked (90%).
 * Walk-in minors are partially blocked (35%) — they have nowhere else to go.
 * Source: modelled from Scripps data — attacked hospital lost ~30-50% of normal volume.
 */
export const DIVERSION_CHANCE_BY_SEVERITY: Record<string, number> = {
  severe: 0.90,
  moderate: 0.70,
  minor: 0.35,
};

export class SurgeManager {
  /**
   * Total clinical beds = exam(8) + er(16) + or(8) + icu(8) = 40.
   * Waiting room and pharmacy are not counted — they are not "beds".
   */
  readonly clinicalCapacity: number;

  private _occupancyPct: number = 0;
  private _surgeLevel: SurgeLevel = 'Normal';
  private _lwbsCount: number = 0;
  private _divertedCount: number = 0;
  private _medivacCount: number = 0;
  private _testDivertedCount: number = 0;

  constructor(clinicalCapacity: number) {
    this.clinicalCapacity = clinicalCapacity;
  }

  /**
   * Recompute surge level each tick.
   * @param activePatientCount  Total patients currently in the simulation
   * @param waitingQueueLength  Patients waiting for a bed post-triage (no room assigned)
   * @param cyberDiversionForced  True when a ransomware/EHR-down threat is active
   */
  update(
    activePatientCount: number,
    waitingQueueLength: number,
    cyberDiversionForced: boolean,
  ): void {
    this._occupancyPct = Math.min(100, (activePatientCount / this.clinicalCapacity) * 100);

    if (cyberDiversionForced || this._occupancyPct >= 90 || waitingQueueLength >= 6) {
      this._surgeLevel = 'Diversion';
    } else if (this._occupancyPct >= 85 || waitingQueueLength >= 3) {
      this._surgeLevel = 'Contingency';
    } else {
      this._surgeLevel = 'Normal';
    }
  }

  get surgeLevel(): SurgeLevel { return this._surgeLevel; }
  get occupancyPct(): number { return this._occupancyPct; }
  get isDiversionActive(): boolean { return this._surgeLevel === 'Diversion'; }
  get isSurgeActive(): boolean { return this._surgeLevel !== 'Normal'; }
  get lwbsCount(): number { return this._lwbsCount; }
  get divertedCount(): number { return this._divertedCount; }
  get medivacCount(): number { return this._medivacCount; }
  get testDivertedCount(): number { return this._testDivertedCount; }

  recordLWBS(): void { this._lwbsCount++; }
  recordDiverted(): void { this._divertedCount++; }
  recordMedivac(): void { this._medivacCount++; }
  recordTestDiverted(): void { this._testDivertedCount++; }

  // ── Save/Load support ────────────────────────────────────────────────

  restoreState(data: {
    lwbsCount: number;
    divertedCount: number;
    medivacCount: number;
    testDivertedCount: number;
  }): void {
    this._lwbsCount = data.lwbsCount;
    this._divertedCount = data.divertedCount;
    this._medivacCount = data.medivacCount;
    this._testDivertedCount = data.testDivertedCount;
  }
}
