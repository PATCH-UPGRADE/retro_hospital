import { describe, it, expect, beforeEach } from 'vitest';
import { computeImpactScore, AfterActionReport } from '../../src/simulation/cyber/AfterActionReport';
import { AfterActionCollector } from '../../src/simulation/cyber/AfterActionCollector';
import { EventBus } from '../../src/simulation/EventBus';

describe('computeImpactScore', () => {
  it('returns correct score for known inputs', () => {
    const score = computeImpactScore({
      lwbsDuringThreat: 1,      // 15 pts
      medivacsDuringThreat: 1,  // 20 pts
      divertedDuringThreat: 2,  // 10 pts
      durationMinutes: 1440,    // 1 day = 1 pt
      devicesCompromised: 2,    // 6 pts
    });
    expect(score).toBe(52);
  });

  it('returns 0 for zero-impact event', () => {
    const score = computeImpactScore({
      lwbsDuringThreat: 0,
      medivacsDuringThreat: 0,
      divertedDuringThreat: 0,
      durationMinutes: 0,
      devicesCompromised: 0,
    });
    expect(score).toBe(0);
  });

  it('caps at 100 for max-impact event', () => {
    const score = computeImpactScore({
      lwbsDuringThreat: 10,      // cap 30
      medivacsDuringThreat: 10,  // cap 40
      divertedDuringThreat: 20,  // cap 20
      durationMinutes: 50000,    // cap 20
      devicesCompromised: 20,    // cap 15
    });
    // 30 + 40 + 20 + 20 + 15 = 125, capped at 100
    expect(score).toBe(100);
  });

  it('applies individual caps per category', () => {
    // Only LWBS: 3 * 15 = 45, but cap is 30
    const score = computeImpactScore({
      lwbsDuringThreat: 3,
      medivacsDuringThreat: 0,
      divertedDuringThreat: 0,
      durationMinutes: 0,
      devicesCompromised: 0,
    });
    expect(score).toBe(30);
  });
});

describe('AfterActionCollector', () => {
  let eventBus: EventBus;
  let collector: AfterActionCollector;

  beforeEach(() => {
    eventBus = new EventBus();
    collector = new AfterActionCollector(eventBus);
  });

  it('captures LWBS delta during threat window', () => {
    // Emit 2 LWBS before threat
    eventBus.emit('patient:lwbs', {});
    eventBus.emit('patient:lwbs', {});

    collector.onThreatActivated('ransomware', 'Ransomware Attack', 100);

    // Emit 3 LWBS during threat
    eventBus.emit('patient:lwbs', {});
    eventBus.emit('patient:lwbs', {});
    eventBus.emit('patient:lwbs', {});

    const report = collector.onThreatResolved('ransomware', 200, 4, ['imaging'], ['pacs']);
    expect(report).not.toBeNull();
    expect(report!.lwbsDuringThreat).toBe(3);
  });

  it('captures medivac and diverted deltas', () => {
    collector.onThreatActivated('pump_attack', 'Pump Attack', 50);

    eventBus.emit('patient:medivac', {});
    eventBus.emit('patient:medivac', {});
    eventBus.emit('patient:diverted', {});

    const report = collector.onThreatResolved('pump_attack', 100, 2, [], []);
    expect(report!.medivacsDuringThreat).toBe(2);
    expect(report!.divertedDuringThreat).toBe(1);
  });

  it('handles multiple overlapping threats with separate reports', () => {
    collector.onThreatActivated('ransomware', 'Ransomware', 0);
    eventBus.emit('patient:lwbs', {}); // counts for both

    collector.onThreatActivated('pump_attack', 'Pump Attack', 10);
    eventBus.emit('patient:lwbs', {}); // counts for both

    // Resolve ransomware first
    const report1 = collector.onThreatResolved('ransomware', 50, 4, [], []);
    expect(report1!.lwbsDuringThreat).toBe(2);

    // One more LWBS after ransomware resolved (only counts for pump)
    eventBus.emit('patient:lwbs', {});

    const report2 = collector.onThreatResolved('pump_attack', 60, 2, [], []);
    expect(report2!.lwbsDuringThreat).toBe(2); // 2 LWBS since pump activated (1 during overlap + 1 after ransomware resolved)

    expect(collector.getCompletedReports()).toHaveLength(2);
  });

  it('report persists after resolve', () => {
    collector.onThreatActivated('ransomware', 'Ransomware', 0);
    collector.onThreatResolved('ransomware', 100, 2, ['lab'], ['lis']);

    const reports = collector.getCompletedReports();
    expect(reports).toHaveLength(1);
    expect(reports[0].scenarioId).toBe('ransomware');
  });

  it('report includes correct device count and segments', () => {
    collector.onThreatActivated('ransomware', 'Ransomware', 0);
    const report = collector.onThreatResolved(
      'ransomware', 1440, 6,
      ['imaging', 'lab', 'icu'],
      ['pacs', 'lis', 'cpoe'],
    );
    expect(report!.devicesCompromised).toBe(6);
    expect(report!.segmentsAffected).toEqual(['imaging', 'lab', 'icu']);
    expect(report!.ehrModulesAffected).toEqual(['pacs', 'lis', 'cpoe']);
  });

  it('returns null when resolving unknown threat', () => {
    const report = collector.onThreatResolved('unknown', 100, 0, [], []);
    expect(report).toBeNull();
  });

  it('getLatestReport returns most recent report', () => {
    expect(collector.getLatestReport()).toBeNull();

    collector.onThreatActivated('a', 'A', 0);
    collector.onThreatResolved('a', 10, 1, [], []);

    collector.onThreatActivated('b', 'B', 20);
    collector.onThreatResolved('b', 30, 2, [], []);

    expect(collector.getLatestReport()!.scenarioId).toBe('b');
  });

  it('tracks downtime fallback metrics', () => {
    collector.onThreatActivated('ransomware', 'Ransomware', 0);

    eventBus.emit('downtime:fallback_used', {});
    eventBus.emit('downtime:fallback_used', {});
    eventBus.emit('downtime:fallback_failed', {});

    const report = collector.onThreatResolved('ransomware', 100, 2, [], []);
    expect(report!.fallbacksUsed).toBe(2);
    expect(report!.fallbackFailures).toBe(1);
  });
});
