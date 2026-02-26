import { describe, it, expect, beforeEach } from 'vitest';
import { computeImpactScore } from '../../src/simulation/cyber/AfterActionReport';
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

  describe('normal mode (no exercise)', () => {
    it('onThreatResolved returns null', () => {
      collector.onThreatActivated('ransomware', 'Ransomware Attack', 100);
      eventBus.emit('patient:lwbs', {});

      const result = collector.onThreatResolved('ransomware', 200, 4, ['imaging'], ['pacs']);
      expect(result).toBeNull();
    });

    it('returns null when resolving unknown threat', () => {
      const result = collector.onThreatResolved('unknown', 100, 0, [], []);
      expect(result).toBeNull();
    });

    it('exerciseMode is false by default', () => {
      expect(collector.exerciseMode).toBe(false);
    });
  });

  describe('exercise mode', () => {
    it('beginExercise sets exerciseMode', () => {
      collector.beginExercise('ex1', 'Exercise 1', 0);
      expect(collector.exerciseMode).toBe(true);
    });

    it('onThreatResolved returns null in exercise mode too', () => {
      collector.beginExercise('ex1', 'Exercise 1', 0);
      collector.onThreatActivated('ransomware', 'Ransomware', 10);
      const result = collector.onThreatResolved('ransomware', 50, 4, ['imaging'], ['pacs']);
      expect(result).toBeNull();
    });

    it('finalizeExercise produces correct aggregate report', () => {
      collector.beginExercise('ex1', 'Exercise 1', 0);

      // Threat 1
      collector.onThreatActivated('ransomware', 'Ransomware', 10);
      eventBus.emit('patient:lwbs', {});
      eventBus.emit('patient:lwbs', {});
      eventBus.emit('patient:medivac', {});
      collector.onThreatResolved('ransomware', 50, 4, ['imaging'], ['pacs']);

      // Threat 2
      collector.onThreatActivated('pump_attack', 'Pump Attack', 60);
      eventBus.emit('patient:diverted', {});
      eventBus.emit('downtime:fallback_used', {});
      eventBus.emit('downtime:fallback_failed', {});
      collector.onThreatResolved('pump_attack', 80, 2, [], []);

      const summary = collector.finalizeExercise(100);
      expect(summary).not.toBeNull();
      expect(summary!.exerciseId).toBe('ex1');
      expect(summary!.exerciseName).toBe('Exercise 1');
      expect(summary!.startedAt).toBe(0);
      expect(summary!.completedAt).toBe(100);
      expect(summary!.durationMinutes).toBe(100);
      expect(summary!.lwbsDuringExercise).toBe(2);
      expect(summary!.medivacsDuringExercise).toBe(1);
      expect(summary!.divertedDuringExercise).toBe(1);
      expect(summary!.totalDevicesCompromised).toBe(6); // 4 + 2
      expect(summary!.fallbacksUsed).toBe(1);
      expect(summary!.fallbackFailures).toBe(1);
      expect(summary!.threatSummaries).toHaveLength(2);
      expect(summary!.threatSummaries[0].scenarioId).toBe('ransomware');
      expect(summary!.threatSummaries[0].durationMinutes).toBe(40);
      expect(summary!.threatSummaries[1].scenarioId).toBe('pump_attack');
      expect(summary!.impactScore).toBeGreaterThan(0);
    });

    it('finalizeExercise resets exercise mode', () => {
      collector.beginExercise('ex1', 'Exercise 1', 0);
      expect(collector.exerciseMode).toBe(true);

      collector.finalizeExercise(100);
      expect(collector.exerciseMode).toBe(false);
    });

    it('latestExerciseSummary persists after finalize', () => {
      expect(collector.latestExerciseSummary).toBeNull();

      collector.beginExercise('ex1', 'Exercise 1', 0);
      collector.finalizeExercise(100);

      expect(collector.latestExerciseSummary).not.toBeNull();
      expect(collector.latestExerciseSummary!.exerciseId).toBe('ex1');
    });

    it('finalizeExercise returns null when not in exercise mode', () => {
      const result = collector.finalizeExercise(100);
      expect(result).toBeNull();
    });

    it('events before exercise do not count in exercise totals', () => {
      // LWBS before exercise starts
      eventBus.emit('patient:lwbs', {});
      eventBus.emit('patient:lwbs', {});

      collector.beginExercise('ex1', 'Exercise 1', 50);

      // Only 1 LWBS during exercise
      eventBus.emit('patient:lwbs', {});

      collector.onThreatActivated('ransomware', 'Ransomware', 60);
      collector.onThreatResolved('ransomware', 70, 1, [], []);

      const summary = collector.finalizeExercise(100);
      expect(summary!.lwbsDuringExercise).toBe(1);
    });

    it('threat summaries include segments and EHR modules', () => {
      collector.beginExercise('ex1', 'Exercise 1', 0);
      collector.onThreatActivated('ransomware', 'Ransomware', 10);
      collector.onThreatResolved('ransomware', 50, 4, ['imaging', 'lab'], ['pacs', 'lis']);

      const summary = collector.finalizeExercise(100);
      expect(summary!.threatSummaries[0].segmentsAffected).toEqual(['imaging', 'lab']);
      expect(summary!.threatSummaries[0].ehrModulesAffected).toEqual(['pacs', 'lis']);
    });
  });
});
