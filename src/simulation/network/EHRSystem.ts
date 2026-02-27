import { EHRModuleName, EHRModuleState } from './NetworkTypes';

export class EHRSystem {
  private moduleStates: Map<EHRModuleName, EHRModuleState> = new Map();

  constructor() {
    this.reset();
  }

  reset(): void {
    const modules: EHRModuleName[] = ['cpoe', 'lis', 'pacs', 'pharmacy', 'adt'];
    for (const m of modules) {
      this.moduleStates.set(m, 'online');
    }
  }

  setModuleState(name: EHRModuleName, state: EHRModuleState): void {
    this.moduleStates.set(name, state);
  }

  getModuleState(name: EHRModuleName): EHRModuleState {
    return this.moduleStates.get(name) ?? 'online';
  }

  /**
   * Lab processing multiplier: max contribution from LIS and CPOE.
   * LIS degraded→×2, offline→×4
   * CPOE degraded→×1.5, offline→×2
   */
  getLabMultiplier(): number {
    const lis = this.moduleStates.get('lis') ?? 'online';
    const cpoe = this.moduleStates.get('cpoe') ?? 'online';

    const lisMult = lis === 'offline' ? 4.0 : lis === 'degraded' ? 2.0 : 1.0;
    const cpoeMult = cpoe === 'offline' ? 2.0 : cpoe === 'degraded' ? 1.5 : 1.0;

    return Math.max(lisMult, cpoeMult);
  }

  /**
   * Imaging is disabled when PACS is offline or CPOE is offline.
   * PACS degraded also disables imaging (degraded = too slow to be clinically useful).
   */
  isImagingEnabled(): boolean {
    const pacs = this.moduleStates.get('pacs') ?? 'online';
    const cpoe = this.moduleStates.get('cpoe') ?? 'online';
    if (pacs !== 'online') return false;
    if (cpoe === 'offline') return false;
    return true;
  }

  /**
   * Pharmacy dispensing multiplier from pharmacy module.
   * degraded→×2, offline→×4
   */
  getPharmacyMultiplier(): number {
    const pharm = this.moduleStates.get('pharmacy') ?? 'online';
    return pharm === 'offline' ? 4.0 : pharm === 'degraded' ? 2.0 : 1.0;
  }

  /**
   * Admission (check-in + triage) multiplier from ADT and CPOE.
   * ADT degraded→×2, offline→×3
   * CPOE degraded→×1.5, offline→×2
   */
  getAdmissionMultiplier(): number {
    const adt = this.moduleStates.get('adt') ?? 'online';
    const cpoe = this.moduleStates.get('cpoe') ?? 'online';

    const adtMult = adt === 'offline' ? 3.0 : adt === 'degraded' ? 2.0 : 1.0;
    const cpoeMult = cpoe === 'offline' ? 2.0 : cpoe === 'degraded' ? 1.5 : 1.0;

    return Math.max(adtMult, cpoeMult);
  }

  // ── Save/Load support ────────────────────────────────────────────────

  getModuleStates(): Record<string, EHRModuleState> {
    const result: Record<string, EHRModuleState> = {};
    for (const [k, v] of this.moduleStates) result[k] = v;
    return result;
  }

  restoreState(states: Record<string, EHRModuleState>): void {
    this.moduleStates.clear();
    for (const [k, v] of Object.entries(states)) {
      this.moduleStates.set(k as EHRModuleName, v);
    }
  }

  /** Returns modules that are not online, for UI display */
  getDegradedModules(): { name: EHRModuleName; state: EHRModuleState }[] {
    const result: { name: EHRModuleName; state: EHRModuleState }[] = [];
    for (const [name, state] of this.moduleStates) {
      if (state !== 'online') result.push({ name, state });
    }
    return result;
  }
}
