/**
 * Manages degraded/fallback workflows when primary hospital systems are down.
 *
 * Auto-activates fallback pathways based on current system state:
 *   - Imaging: when imaging is disabled (PACS/CPOE offline)
 *   - Lab: when lab multiplier >= 3.0 (LIS severely degraded)
 *   - Pharmacy: when pharmacy multiplier >= 3.0 (eMAR severely degraded)
 */

import { EventBus } from '../EventBus';
import { DowntimePathway, FallbackConfig, FALLBACK_DEFINITIONS } from '../../config/DowntimeConfig';

export class DowntimeManager {
  private eventBus: EventBus;
  private activeFallbacks: Set<DowntimePathway> = new Set();

  /** Stats for after-action reporting */
  private _fallbacksUsed = 0;
  private _fallbackFailures = 0;

  constructor(eventBus: EventBus) {
    this.eventBus = eventBus;
  }

  /**
   * Check system state and auto-activate/deactivate fallbacks.
   * Called each tick by SimulationEngine.
   */
  update(imagingEnabled: boolean, labMult: number, pharmacyMult: number): void {
    // Imaging fallback
    if (!imagingEnabled) {
      if (!this.activeFallbacks.has('imaging')) {
        this.activeFallbacks.add('imaging');
        this.eventBus.emit('downtime:activated', { pathway: 'imaging' });
      }
    } else {
      if (this.activeFallbacks.has('imaging')) {
        this.activeFallbacks.delete('imaging');
        this.eventBus.emit('downtime:deactivated', { pathway: 'imaging' });
      }
    }

    // Lab fallback
    if (labMult >= 3.0) {
      if (!this.activeFallbacks.has('lab')) {
        this.activeFallbacks.add('lab');
        this.eventBus.emit('downtime:activated', { pathway: 'lab' });
      }
    } else {
      if (this.activeFallbacks.has('lab')) {
        this.activeFallbacks.delete('lab');
        this.eventBus.emit('downtime:deactivated', { pathway: 'lab' });
      }
    }

    // Pharmacy fallback
    if (pharmacyMult >= 3.0) {
      if (!this.activeFallbacks.has('pharmacy')) {
        this.activeFallbacks.add('pharmacy');
        this.eventBus.emit('downtime:activated', { pathway: 'pharmacy' });
      }
    } else {
      if (this.activeFallbacks.has('pharmacy')) {
        this.activeFallbacks.delete('pharmacy');
        this.eventBus.emit('downtime:deactivated', { pathway: 'pharmacy' });
      }
    }
  }

  isDowntimeModeActive(): boolean {
    return this.activeFallbacks.size > 0;
  }

  getFallback(pathway: DowntimePathway): FallbackConfig | null {
    if (!this.activeFallbacks.has(pathway)) return null;
    return FALLBACK_DEFINITIONS[pathway];
  }

  getActiveFallbacks(): DowntimePathway[] {
    return Array.from(this.activeFallbacks);
  }

  /** Record a fallback being used (for metrics) */
  recordFallbackUsed(): void {
    this._fallbacksUsed++;
    this.eventBus.emit('downtime:fallback_used', {});
  }

  /** Record a fallback failure (for metrics) */
  recordFallbackFailure(): void {
    this._fallbackFailures++;
    this.eventBus.emit('downtime:fallback_failed', {});
  }

  get fallbacksUsed(): number { return this._fallbacksUsed; }
  get fallbackFailures(): number { return this._fallbackFailures; }

  // ── Save/Load support ────────────────────────────────────────────────

  restoreState(data: {
    activeFallbacks: DowntimePathway[];
    fallbacksUsed: number;
    fallbackFailures: number;
  }): void {
    this.activeFallbacks.clear();
    for (const fb of data.activeFallbacks) this.activeFallbacks.add(fb);
    this._fallbacksUsed = data.fallbacksUsed;
    this._fallbackFailures = data.fallbackFailures;
  }
}
