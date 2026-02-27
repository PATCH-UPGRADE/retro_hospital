import { VLANSegmentId, NetworkSegmentState, ROOM_TO_SEGMENT } from './NetworkTypes';

export class HospitalNetwork {
  private mode: 'flat' | 'segmented';
  private segmentStates: Map<VLANSegmentId | 'all', NetworkSegmentState> = new Map();

  constructor(mode: 'flat' | 'segmented') {
    this.mode = mode;
    this.reset();
  }

  reset(): void {
    if (this.mode === 'flat') {
      this.segmentStates.set('all', 'online');
    } else {
      const segments: VLANSegmentId[] = ['admin', 'clinical', 'icu-or', 'imaging', 'lab', 'management'];
      for (const seg of segments) {
        this.segmentStates.set(seg, 'online');
      }
    }
  }

  /**
   * Set a segment state.
   * In flat mode, any segment set also updates the single 'all' key (worst-case propagation).
   * Only upgrades severity: online → degraded → offline (never reverts here; use recompute).
   */
  setSegmentState(id: VLANSegmentId | 'all', state: NetworkSegmentState): void {
    if (this.mode === 'flat') {
      const current = this.segmentStates.get('all') ?? 'online';
      if (this.severityOf(state) > this.severityOf(current)) {
        this.segmentStates.set('all', state);
      }
    } else {
      this.segmentStates.set(id, state);
    }
  }

  /** Force-set a segment state (used during recompute, overrides severity check) */
  forceSegmentState(id: VLANSegmentId | 'all', state: NetworkSegmentState): void {
    if (this.mode === 'flat') {
      this.segmentStates.set('all', state);
    } else {
      this.segmentStates.set(id, state);
    }
  }

  getSegmentState(id: VLANSegmentId | 'all'): NetworkSegmentState {
    if (this.mode === 'flat') return this.segmentStates.get('all') ?? 'online';
    return this.segmentStates.get(id) ?? 'online';
  }

  getSegmentForRoom(roomId: string): VLANSegmentId | 'all' {
    if (this.mode === 'flat') return 'all';
    return ROOM_TO_SEGMENT[roomId] ?? ('admin' as VLANSegmentId);
  }

  /** Returns all room IDs whose segment is degraded or offline */
  getAffectedRooms(): string[] {
    if (this.mode === 'flat') {
      const state = this.segmentStates.get('all') ?? 'online';
      if (state === 'online') return [];
      return Object.keys(ROOM_TO_SEGMENT);
    }
    return Object.entries(ROOM_TO_SEGMENT)
      .filter(([, seg]) => {
        const state = this.segmentStates.get(seg) ?? 'online';
        return state !== 'online';
      })
      .map(([roomId]) => roomId);
  }

  getMode(): 'flat' | 'segmented' {
    return this.mode;
  }

  /** Switch topology mode and clear all segment states back to online. */
  setMode(mode: 'flat' | 'segmented'): void {
    this.mode = mode;
    this.segmentStates.clear();
    this.reset();
  }

  // ── Save/Load support ────────────────────────────────────────────────

  getSegmentStates(): Record<string, NetworkSegmentState> {
    const result: Record<string, NetworkSegmentState> = {};
    for (const [k, v] of this.segmentStates) result[k] = v;
    return result;
  }

  restoreState(mode: 'flat' | 'segmented', states: Record<string, NetworkSegmentState>): void {
    this.mode = mode;
    this.segmentStates.clear();
    for (const [k, v] of Object.entries(states)) {
      this.segmentStates.set(k as VLANSegmentId | 'all', v);
    }
  }

  private severityOf(state: NetworkSegmentState): number {
    return state === 'offline' ? 2 : state === 'degraded' ? 1 : 0;
  }
}
