import { describe, it, expect, beforeEach } from 'vitest';
import { HospitalNetwork } from '../../src/simulation/network/HospitalNetwork';
import { EHRSystem } from '../../src/simulation/network/EHRSystem';
import { ROOM_TO_SEGMENT } from '../../src/simulation/network/NetworkTypes';

// ── HospitalNetwork ─────────────────────────────────────────────────────────

describe('HospitalNetwork — segmented mode', () => {
  let net: HospitalNetwork;

  beforeEach(() => {
    net = new HospitalNetwork('segmented');
  });

  it('initialises all 6 segments as online', () => {
    for (const seg of ['admin', 'clinical', 'icu-or', 'imaging', 'lab', 'management'] as const) {
      expect(net.getSegmentState(seg)).toBe('online');
    }
  });

  it('setSegmentState updates the targeted segment', () => {
    net.setSegmentState('clinical', 'degraded');
    expect(net.getSegmentState('clinical')).toBe('degraded');
  });

  it('setSegmentState does not affect other segments', () => {
    net.setSegmentState('clinical', 'degraded');
    expect(net.getSegmentState('lab')).toBe('online');
    expect(net.getSegmentState('admin')).toBe('online');
  });

  it('setSegmentState sets state directly in segmented mode (no severity guard)', () => {
    // In segmented mode, setSegmentState is a direct write — severity guard only applies in flat mode.
    // The invariant "never revert" is enforced by the recompute flow, not this method.
    net.setSegmentState('lab', 'offline');
    net.setSegmentState('lab', 'degraded'); // allowed in segmented mode — direct overwrite
    expect(net.getSegmentState('lab')).toBe('degraded');
  });

  it('forceSegmentState overrides the severity check and can downgrade', () => {
    net.setSegmentState('lab', 'offline');
    net.forceSegmentState('lab', 'degraded');
    expect(net.getSegmentState('lab')).toBe('degraded');
  });

  it('getSegmentForRoom maps rooms to their VLAN segment', () => {
    expect(net.getSegmentForRoom('exam-1')).toBe('clinical');
    expect(net.getSegmentForRoom('lab')).toBe('lab');
    expect(net.getSegmentForRoom('imaging')).toBe('imaging');
    expect(net.getSegmentForRoom('reception')).toBe('admin');
    expect(net.getSegmentForRoom('icu-1')).toBe('icu-or');
    expect(net.getSegmentForRoom('or-1')).toBe('icu-or');
    expect(net.getSegmentForRoom('pharmacy')).toBe('admin');
  });

  it('getAffectedRooms returns only rooms in degraded/offline segments', () => {
    net.setSegmentState('lab', 'offline');
    const affected = net.getAffectedRooms();
    expect(affected).toContain('lab');
    // Clinical is still online
    expect(affected).not.toContain('exam-1');
    expect(affected).not.toContain('exam-2');
  });

  it('getAffectedRooms includes all rooms mapped to a degraded segment', () => {
    net.setSegmentState('clinical', 'degraded');
    const affected = net.getAffectedRooms();
    const clinicalRooms = Object.entries(ROOM_TO_SEGMENT)
      .filter(([, seg]) => seg === 'clinical')
      .map(([id]) => id);
    for (const roomId of clinicalRooms) {
      expect(affected).toContain(roomId);
    }
  });

  it('getAffectedRooms is empty when all segments are online', () => {
    expect(net.getAffectedRooms()).toHaveLength(0);
  });

  it('reset restores all segments to online', () => {
    net.setSegmentState('clinical', 'offline');
    net.setSegmentState('lab', 'degraded');
    net.reset();
    expect(net.getSegmentState('clinical')).toBe('online');
    expect(net.getSegmentState('lab')).toBe('online');
    expect(net.getAffectedRooms()).toHaveLength(0);
  });

  it('getMode returns segmented', () => {
    expect(net.getMode()).toBe('segmented');
  });
});

describe('HospitalNetwork — flat mode', () => {
  let net: HospitalNetwork;

  beforeEach(() => {
    net = new HospitalNetwork('flat');
  });

  it('all segment queries resolve against single "all" key', () => {
    // Every segment ID returns the state of the "all" pseudo-segment
    expect(net.getSegmentState('clinical')).toBe('online');
    expect(net.getSegmentState('lab')).toBe('online');
    expect(net.getSegmentState('admin')).toBe('online');
  });

  it('setSegmentState on any segment upgrades the global "all" state', () => {
    net.setSegmentState('clinical', 'degraded');
    expect(net.getSegmentState('all')).toBe('degraded');
    expect(net.getSegmentState('lab')).toBe('degraded'); // flat: any query returns "all"
  });

  it('worst-case propagation: second higher-severity call upgrades "all"', () => {
    net.setSegmentState('admin', 'degraded');
    net.setSegmentState('lab', 'offline');
    expect(net.getSegmentState('all')).toBe('offline');
  });

  it('"all" does not revert via setSegmentState once at offline', () => {
    net.setSegmentState('admin', 'offline');
    net.setSegmentState('lab', 'degraded'); // lower severity — should not revert
    expect(net.getSegmentState('all')).toBe('offline');
  });

  it('getSegmentForRoom always returns "all"', () => {
    expect(net.getSegmentForRoom('exam-1')).toBe('all');
    expect(net.getSegmentForRoom('lab')).toBe('all');
    expect(net.getSegmentForRoom('icu-1')).toBe('all');
  });

  it('getAffectedRooms returns every mapped room when "all" is degraded', () => {
    net.setSegmentState('clinical', 'degraded');
    const affected = net.getAffectedRooms();
    const allRooms = Object.keys(ROOM_TO_SEGMENT);
    for (const roomId of allRooms) {
      expect(affected).toContain(roomId);
    }
  });

  it('getAffectedRooms is empty when all is online', () => {
    expect(net.getAffectedRooms()).toHaveLength(0);
  });

  it('getMode returns flat', () => {
    expect(net.getMode()).toBe('flat');
  });
});

describe('HospitalNetwork — mode switching', () => {
  it('setMode clears all states back to online', () => {
    const net = new HospitalNetwork('segmented');
    net.setSegmentState('clinical', 'offline');
    net.setMode('flat');
    expect(net.getMode()).toBe('flat');
    expect(net.getSegmentState('all')).toBe('online');
  });

  it('switching back to segmented also resets states', () => {
    const net = new HospitalNetwork('flat');
    net.setSegmentState('admin', 'degraded');
    net.setMode('segmented');
    expect(net.getSegmentState('clinical')).toBe('online');
    expect(net.getAffectedRooms()).toHaveLength(0);
  });
});

// ── EHRSystem ────────────────────────────────────────────────────────────────

describe('EHRSystem', () => {
  let ehr: EHRSystem;

  beforeEach(() => {
    ehr = new EHRSystem();
  });

  it('initialises all 5 modules as online', () => {
    for (const mod of ['cpoe', 'lis', 'pacs', 'pharmacy', 'adt'] as const) {
      expect(ehr.getModuleState(mod)).toBe('online');
    }
  });

  // ── Lab multiplier ────────────────────────────────────────────────────────

  it('getLabMultiplier is 1.0 when all online', () => {
    expect(ehr.getLabMultiplier()).toBe(1.0);
  });

  it('getLabMultiplier is 2.0 when LIS is degraded', () => {
    ehr.setModuleState('lis', 'degraded');
    expect(ehr.getLabMultiplier()).toBe(2.0);
  });

  it('getLabMultiplier is 4.0 when LIS is offline', () => {
    ehr.setModuleState('lis', 'offline');
    expect(ehr.getLabMultiplier()).toBe(4.0);
  });

  it('getLabMultiplier is 1.5 when only CPOE is degraded', () => {
    ehr.setModuleState('cpoe', 'degraded');
    expect(ehr.getLabMultiplier()).toBe(1.5);
  });

  it('getLabMultiplier is 2.0 when only CPOE is offline', () => {
    ehr.setModuleState('cpoe', 'offline');
    expect(ehr.getLabMultiplier()).toBe(2.0);
  });

  it('getLabMultiplier returns max when both LIS and CPOE are degraded', () => {
    ehr.setModuleState('lis', 'degraded'); // 2.0
    ehr.setModuleState('cpoe', 'degraded'); // 1.5
    expect(ehr.getLabMultiplier()).toBe(2.0);
  });

  it('getLabMultiplier: LIS offline beats CPOE offline', () => {
    ehr.setModuleState('lis', 'offline');  // 4.0
    ehr.setModuleState('cpoe', 'offline'); // 2.0
    expect(ehr.getLabMultiplier()).toBe(4.0);
  });

  // ── Imaging enabled ───────────────────────────────────────────────────────

  it('isImagingEnabled is true when all modules online', () => {
    expect(ehr.isImagingEnabled()).toBe(true);
  });

  it('isImagingEnabled is false when PACS is degraded', () => {
    ehr.setModuleState('pacs', 'degraded');
    expect(ehr.isImagingEnabled()).toBe(false);
  });

  it('isImagingEnabled is false when PACS is offline', () => {
    ehr.setModuleState('pacs', 'offline');
    expect(ehr.isImagingEnabled()).toBe(false);
  });

  it('isImagingEnabled is false when CPOE is offline', () => {
    ehr.setModuleState('cpoe', 'offline');
    expect(ehr.isImagingEnabled()).toBe(false);
  });

  it('isImagingEnabled is true when CPOE is only degraded (not offline)', () => {
    ehr.setModuleState('cpoe', 'degraded');
    expect(ehr.isImagingEnabled()).toBe(true);
  });

  // ── Pharmacy multiplier ───────────────────────────────────────────────────

  it('getPharmacyMultiplier is 1.0 when online', () => {
    expect(ehr.getPharmacyMultiplier()).toBe(1.0);
  });

  it('getPharmacyMultiplier is 2.0 when pharmacy module is degraded', () => {
    ehr.setModuleState('pharmacy', 'degraded');
    expect(ehr.getPharmacyMultiplier()).toBe(2.0);
  });

  it('getPharmacyMultiplier is 4.0 when pharmacy module is offline', () => {
    ehr.setModuleState('pharmacy', 'offline');
    expect(ehr.getPharmacyMultiplier()).toBe(4.0);
  });

  // ── Admission multiplier ──────────────────────────────────────────────────

  it('getAdmissionMultiplier is 1.0 when all online', () => {
    expect(ehr.getAdmissionMultiplier()).toBe(1.0);
  });

  it('getAdmissionMultiplier is 2.0 when ADT is degraded', () => {
    ehr.setModuleState('adt', 'degraded');
    expect(ehr.getAdmissionMultiplier()).toBe(2.0);
  });

  it('getAdmissionMultiplier is 3.0 when ADT is offline', () => {
    ehr.setModuleState('adt', 'offline');
    expect(ehr.getAdmissionMultiplier()).toBe(3.0);
  });

  it('getAdmissionMultiplier: ADT offline (3x) beats CPOE offline (2x)', () => {
    ehr.setModuleState('adt', 'offline');
    ehr.setModuleState('cpoe', 'offline');
    expect(ehr.getAdmissionMultiplier()).toBe(3.0);
  });

  it('getAdmissionMultiplier: CPOE degraded with ADT online gives 1.5', () => {
    ehr.setModuleState('cpoe', 'degraded');
    expect(ehr.getAdmissionMultiplier()).toBe(1.5);
  });

  // ── getDegradedModules ────────────────────────────────────────────────────

  it('getDegradedModules is empty when all online', () => {
    expect(ehr.getDegradedModules()).toHaveLength(0);
  });

  it('getDegradedModules lists only non-online modules', () => {
    ehr.setModuleState('lis', 'degraded');
    ehr.setModuleState('pacs', 'offline');
    const degraded = ehr.getDegradedModules();
    expect(degraded).toHaveLength(2);
    expect(degraded.some((m) => m.name === 'lis' && m.state === 'degraded')).toBe(true);
    expect(degraded.some((m) => m.name === 'pacs' && m.state === 'offline')).toBe(true);
    // cpoe, pharmacy, adt should NOT appear
    expect(degraded.some((m) => m.name === 'cpoe')).toBe(false);
  });

  // ── reset ─────────────────────────────────────────────────────────────────

  it('reset restores all modules to online', () => {
    ehr.setModuleState('lis', 'offline');
    ehr.setModuleState('pacs', 'degraded');
    ehr.setModuleState('adt', 'offline');
    ehr.reset();
    expect(ehr.getDegradedModules()).toHaveLength(0);
    expect(ehr.getLabMultiplier()).toBe(1.0);
    expect(ehr.isImagingEnabled()).toBe(true);
    expect(ehr.getAdmissionMultiplier()).toBe(1.0);
  });
});
