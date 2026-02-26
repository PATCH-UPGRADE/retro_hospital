import { describe, it, expect, beforeEach } from 'vitest';
import { SurgeManager, LWBS_PATIENCE_MINUTES, DIVERSION_CHANCE_BY_SEVERITY } from '../../src/simulation/surge/SurgeManager';

describe('SurgeManager', () => {
  let surge: SurgeManager;

  beforeEach(() => {
    surge = new SurgeManager(40); // 40-bed clinical capacity
  });

  // ── occupancy thresholds ─────────────────────────────────────────────────

  it('starts at Normal with zero patients', () => {
    surge.update(0, 0, false);
    expect(surge.surgeLevel).toBe('Normal');
    expect(surge.isDiversionActive).toBe(false);
    expect(surge.isSurgeActive).toBe(false);
  });

  it('Normal below 85% occupancy and queue < 3', () => {
    surge.update(33, 2, false); // 82.5% occupancy, queue=2
    expect(surge.surgeLevel).toBe('Normal');
  });

  it('Contingency at exactly 85% occupancy', () => {
    surge.update(34, 0, false); // 85% of 40
    expect(surge.surgeLevel).toBe('Contingency');
    expect(surge.isSurgeActive).toBe(true);
    expect(surge.isDiversionActive).toBe(false);
  });

  it('Contingency when waitingQueue >= 3', () => {
    surge.update(10, 3, false); // only 25% occupancy but long queue
    expect(surge.surgeLevel).toBe('Contingency');
  });

  it('Diversion at exactly 90% occupancy', () => {
    surge.update(36, 0, false); // 90% of 40
    expect(surge.surgeLevel).toBe('Diversion');
    expect(surge.isDiversionActive).toBe(true);
  });

  it('Diversion when waitingQueue >= 6', () => {
    surge.update(10, 6, false); // queue triggers diversion regardless of occupancy
    expect(surge.surgeLevel).toBe('Diversion');
  });

  it('occupancyPct caps at 100', () => {
    surge.update(60, 0, false); // 150% in theory
    expect(surge.occupancyPct).toBe(100);
    expect(surge.surgeLevel).toBe('Diversion');
  });

  // ── cyber-forced diversion ───────────────────────────────────────────────

  it('forces Diversion when cyberDiversionForced=true regardless of occupancy', () => {
    surge.update(5, 0, true); // only 12.5% occupancy
    expect(surge.surgeLevel).toBe('Diversion');
    expect(surge.isDiversionActive).toBe(true);
  });

  it('cyber diversion overrides Contingency threshold', () => {
    surge.update(34, 0, true); // would be Contingency but cyber forces Diversion
    expect(surge.surgeLevel).toBe('Diversion');
  });

  it('clears diversion when cyber flag removed and occupancy drops', () => {
    surge.update(36, 0, false); // Diversion from occupancy
    expect(surge.isDiversionActive).toBe(true);
    surge.update(30, 0, false); // 75% — back to Normal
    expect(surge.surgeLevel).toBe('Normal');
  });

  // ── LWBS and diversion counters ──────────────────────────────────────────

  it('starts with zero LWBS and diverted counts', () => {
    expect(surge.lwbsCount).toBe(0);
    expect(surge.divertedCount).toBe(0);
  });

  it('recordLWBS increments lwbsCount', () => {
    surge.recordLWBS();
    surge.recordLWBS();
    expect(surge.lwbsCount).toBe(2);
  });

  it('recordDiverted increments divertedCount', () => {
    surge.recordDiverted();
    expect(surge.divertedCount).toBe(1);
  });

  it('counts accumulate across multiple updates', () => {
    surge.recordLWBS();
    surge.update(20, 0, false);
    surge.recordLWBS();
    expect(surge.lwbsCount).toBe(2);
  });
});

// ── LWBS patience constants ─────────────────────────────────────────────────

describe('LWBS_PATIENCE_MINUTES', () => {
  it('minor patients wait 120 min max', () => {
    expect(LWBS_PATIENCE_MINUTES.minor).toBe(120);
  });

  it('moderate patients wait 75 min max', () => {
    expect(LWBS_PATIENCE_MINUTES.moderate).toBe(75);
  });

  it('severe patients never leave (Infinity)', () => {
    expect(LWBS_PATIENCE_MINUTES.severe).toBe(Infinity);
  });
});

// ── diversion probability constants ──────────────────────────────────────────

describe('DIVERSION_CHANCE_BY_SEVERITY', () => {
  it('severe patients are 90% blocked during diversion', () => {
    expect(DIVERSION_CHANCE_BY_SEVERITY.severe).toBe(0.90);
  });

  it('moderate patients are 70% blocked during diversion', () => {
    expect(DIVERSION_CHANCE_BY_SEVERITY.moderate).toBe(0.70);
  });

  it('minor patients are 35% blocked during diversion', () => {
    expect(DIVERSION_CHANCE_BY_SEVERITY.minor).toBe(0.35);
  });
});
