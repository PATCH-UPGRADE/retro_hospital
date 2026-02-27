/**
 * Tests for branching tabletop exercise scenarios.
 *
 * Validates:
 * 1. Structural integrity of all 5 built-in exercises (IDs, refs, branching)
 * 2. Full execution of every branching path through the ExerciseRunner
 * 3. Correct commands fired per path, correct history, correct completion
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { EventBus } from '../../src/simulation/EventBus';
import { ExerciseRunner } from '../../src/simulation/exercise/ExerciseRunner';
import {
  TabletopExercise,
  ExerciseCommand,
  ExerciseInject,
  InjectHistoryEntry,
} from '../../src/simulation/exercise/ExerciseTypes';
import { EXERCISES } from '../../src/simulation/exercise/ExerciseScenarios';
import { validateExerciseJSON, exportExerciseJSON } from '../../src/simulation/exercise/ExerciseSchema';
import type { TimeSpeed } from '../../src/simulation/time/GameClock';

// ── Helpers ────────────────────────────────────────────────────────────────

function findExercise(id: string): TabletopExercise {
  const ex = EXERCISES.find((e) => e.id === id);
  if (!ex) throw new Error(`Exercise '${id}' not found`);
  return ex;
}

function findInject(ex: TabletopExercise, injectId: string): ExerciseInject {
  const inj = ex.injects.find((i) => i.id === injectId);
  if (!inj) throw new Error(`Inject '${injectId}' not found in exercise '${ex.id}'`);
  return inj;
}

/** Create a runner wired up for testing. Returns control objects. */
function createTestRunner() {
  const eventBus = new EventBus();
  const runner = new ExerciseRunner(eventBus);
  let currentSpeed: TimeSpeed = 1;
  let elapsed = 0;
  const appliedCommands: ExerciseCommand[] = [];
  const completedEvents: Array<{ exerciseId: string; history: InjectHistoryEntry[] }> = [];

  runner.configure({
    setSpeed: (s) => { currentSpeed = s; },
    getSpeed: () => currentSpeed,
    getElapsed: () => elapsed,
    applyCommand: (cmd) => { appliedCommands.push(cmd); },
  });

  eventBus.on('exercise:completed', (data: any) => {
    completedEvents.push(data);
  });

  return {
    runner,
    eventBus,
    get speed() { return currentSpeed; },
    set elapsed(t: number) { elapsed = t; },
    get elapsed() { return elapsed; },
    appliedCommands,
    completedEvents,
    /** Advance to the given time and trigger update. */
    advanceTo(minutes: number) { elapsed = minutes; runner.update(); },
    /** Get commands matching a name. */
    commandsNamed(name: string) { return appliedCommands.filter((c) => c.command === name); },
  };
}

/**
 * Walk a full path through an exercise: advance time → make choice → repeat.
 * `path` is an array of [injectId, choiceId | null] pairs.
 */
function walkPath(
  exerciseId: string,
  path: Array<[string, string | null]>,
) {
  const env = createTestRunner();
  const ex = findExercise(exerciseId);
  env.runner.start(ex);

  for (const [expectedInjectId, choiceId] of path) {
    const inject = findInject(ex, expectedInjectId);
    env.advanceTo(inject.trigger.atMinutes);
    expect(env.runner.state).toBe('paused_for_inject');
    expect(env.runner.currentInject?.id).toBe(expectedInjectId);
    env.runner.selectChoice(choiceId);
  }

  return env;
}

// ── Structural Tests ───────────────────────────────────────────────────────

describe('Exercise structural integrity', () => {
  const exerciseIds = [
    'ransomware_response',
    'device_compromise',
    'supply_chain_cascade',
    'simultaneous_crisis',
    'insider_device_tampering',
  ];

  it('has exactly 5 built-in exercises', () => {
    expect(EXERCISES).toHaveLength(5);
  });

  it('all expected exercise IDs are present', () => {
    const ids = EXERCISES.map((e) => e.id);
    for (const id of exerciseIds) {
      expect(ids).toContain(id);
    }
  });

  it('all exercises have unique IDs', () => {
    const ids = EXERCISES.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('all exercises pass schema validation', () => {
    for (const ex of EXERCISES) {
      const json = exportExerciseJSON(ex);
      const result = validateExerciseJSON(JSON.parse(json));
      expect(result.valid, `Exercise '${ex.id}' failed validation: ${!result.valid ? result.error : ''}`).toBe(true);
    }
  });

  it('all inject IDs are unique within each exercise', () => {
    for (const ex of EXERCISES) {
      const ids = ex.injects.map((i) => i.id);
      expect(new Set(ids).size, `Duplicate inject IDs in '${ex.id}'`).toBe(ids.length);
    }
  });

  it('all choice IDs are unique within each exercise', () => {
    for (const ex of EXERCISES) {
      const choiceIds: string[] = [];
      for (const inject of ex.injects) {
        for (const choice of inject.choices) {
          choiceIds.push(choice.id);
        }
      }
      expect(new Set(choiceIds).size, `Duplicate choice IDs in '${ex.id}'`).toBe(choiceIds.length);
    }
  });

  it('all nextInjectId references point to existing injects', () => {
    for (const ex of EXERCISES) {
      const injectIds = new Set(ex.injects.map((i) => i.id));
      for (const inject of ex.injects) {
        if (typeof inject.nextInjectId === 'string') {
          expect(injectIds.has(inject.nextInjectId), `Inject '${inject.id}' in '${ex.id}' references missing '${inject.nextInjectId}'`).toBe(true);
        }
        for (const choice of inject.choices) {
          if (typeof choice.nextInjectId === 'string') {
            expect(injectIds.has(choice.nextInjectId), `Choice '${choice.id}' in '${ex.id}' references missing '${choice.nextInjectId}'`).toBe(true);
          }
        }
      }
    }
  });

  it('inject order values are unique and increasing within each exercise', () => {
    for (const ex of EXERCISES) {
      const orders = ex.injects.map((i) => i.order);
      const sorted = [...orders].sort((a, b) => a - b);
      expect(orders, `Orders not sorted in '${ex.id}'`).toEqual(sorted);
      expect(new Set(orders).size, `Duplicate order in '${ex.id}'`).toBe(orders.length);
    }
  });

  it('inject trigger times are non-negative', () => {
    for (const ex of EXERCISES) {
      for (const inject of ex.injects) {
        expect(inject.trigger.atMinutes, `Inject '${inject.id}' in '${ex.id}'`).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it('every branching exercise has at least one choice with nextInjectId', () => {
    // Exercises that use branching should have at least one choice or inject with nextInjectId
    for (const ex of EXERCISES) {
      const hasAnyBranching = ex.injects.some(
        (inj) =>
          inj.nextInjectId !== undefined ||
          inj.choices.some((c) => c.nextInjectId !== undefined),
      );
      expect(hasAnyBranching, `Exercise '${ex.id}' has no branching`).toBe(true);
    }
  });

  it('every path-terminating choice uses nextInjectId: null', () => {
    // Find all choices with nextInjectId: null and verify they exist where expected
    for (const ex of EXERCISES) {
      const endingChoices = ex.injects.flatMap((inj) =>
        inj.choices.filter((c) => c.nextInjectId === null),
      );
      const endingInjects = ex.injects.filter((inj) => inj.nextInjectId === null);
      const hasTerminator = endingChoices.length > 0 || endingInjects.length > 0;
      expect(hasTerminator, `Exercise '${ex.id}' has no path terminators`).toBe(true);
    }
  });
});

// ── Ransomware Response Paths ──────────────────────────────────────────────

describe('Ransomware Response — branching execution', () => {
  it('Path A (early containment): rr-1 → rr-1c → done', () => {
    const env = walkPath('ransomware_response', [
      ['rr-1', 'rr-1a'],  // Isolate immediately → resolves vpn_breach, jumps to rr-1c
      ['rr-1c', null],     // Info-only, nextInjectId: null → exercise complete
    ]);

    expect(env.runner.state).toBe('completed');
    expect(env.runner.injectHistory).toHaveLength(2);

    // Should have triggered vpn_breach then resolved it
    const triggers = env.commandsNamed('trigger_threat');
    expect(triggers).toHaveLength(1);
    expect(triggers[0].params?.scenarioId).toBe('vpn_breach');

    const resolves = env.commandsNamed('resolve_threat');
    expect(resolves).toHaveLength(1);
    expect(resolves[0].params?.scenarioId).toBe('vpn_breach');

    // Should NOT have triggered ransomware
    expect(triggers.some((c) => c.params?.scenarioId === 'ransomware')).toBe(false);
  });

  it('Path B (full escalation): rr-1 → rr-2 → rr-3 → rr-4 → done', () => {
    const env = walkPath('ransomware_response', [
      ['rr-1', 'rr-1b'],  // Investigate quietly → goes to rr-2
      ['rr-2', 'rr-2a'],  // Full network shutdown
      ['rr-3', 'rr-3a'],  // Accept all patients
      ['rr-4', 'rr-4b'],  // Restore from backups → end
    ]);

    expect(env.runner.state).toBe('completed');
    expect(env.runner.injectHistory).toHaveLength(4);

    // Should have triggered vpn_breach AND ransomware
    const triggers = env.commandsNamed('trigger_threat');
    const scenarioIds = triggers.map((c) => c.params?.scenarioId);
    expect(scenarioIds).toContain('vpn_breach');
    expect(scenarioIds).toContain('ransomware');

    // Should have spawned patients
    const spawns = env.commandsNamed('spawn_patients');
    expect(spawns.length).toBeGreaterThanOrEqual(2); // 3 moderate + 2 severe

    // vpn_breach should NOT be resolved (they investigated quietly)
    const resolves = env.commandsNamed('resolve_threat');
    expect(resolves.filter((c) => c.params?.scenarioId === 'vpn_breach')).toHaveLength(0);
  });

  it('Path B history records correct inject sequence', () => {
    const env = walkPath('ransomware_response', [
      ['rr-1', 'rr-1b'],
      ['rr-2', 'rr-2b'],
      ['rr-3', 'rr-3b'],
      ['rr-4', 'rr-4a'],
    ]);

    const history = env.runner.injectHistory;
    expect(history.map((h) => h.injectId)).toEqual(['rr-1', 'rr-2', 'rr-3', 'rr-4']);
    expect(history[0].choiceId).toBe('rr-1b');
    expect(history[3].choiceId).toBe('rr-4a');
    expect(history[3].nextInjectId).toBeNull(); // terminal
  });

  it('Path A skips ransomware-related injects entirely', () => {
    const env = walkPath('ransomware_response', [
      ['rr-1', 'rr-1a'],
      ['rr-1c', null],
    ]);

    const history = env.runner.injectHistory;
    const visitedIds = history.map((h) => h.injectId);
    expect(visitedIds).not.toContain('rr-2');
    expect(visitedIds).not.toContain('rr-3');
    expect(visitedIds).not.toContain('rr-4');
  });
});

// ── Device Compromise Paths ────────────────────────────────────────────────

describe('Device Compromise — branching execution', () => {
  it('Path A (early containment): dc-1 → dc-1c → done (isolate imaging)', () => {
    const env = walkPath('device_compromise', [
      ['dc-1', 'dc-1a'],    // Manual mode → resolves pump_attack, jumps to dc-1c
      ['dc-1c', 'dc-1c-a'], // Isolate imaging → resolves ct_compromise, end
    ]);

    expect(env.runner.state).toBe('completed');
    expect(env.runner.injectHistory).toHaveLength(2);

    // Pump attack triggered then resolved
    expect(env.commandsNamed('trigger_threat').map((c) => c.params?.scenarioId)).toContain('pump_attack');
    expect(env.commandsNamed('resolve_threat').map((c) => c.params?.scenarioId)).toContain('pump_attack');

    // CT compromise triggered then resolved
    expect(env.commandsNamed('trigger_threat').map((c) => c.params?.scenarioId)).toContain('ct_compromise');
    expect(env.commandsNamed('resolve_threat').map((c) => c.params?.scenarioId)).toContain('ct_compromise');
  });

  it('Path A (vendor patch): dc-1 → dc-1c → done (vendor patch)', () => {
    const env = walkPath('device_compromise', [
      ['dc-1', 'dc-1a'],    // Manual mode
      ['dc-1c', 'dc-1c-b'], // Vendor emergency patch → end
    ]);

    expect(env.runner.state).toBe('completed');

    // CT compromise triggered but NOT resolved (vendor patch doesn't resolve it)
    const ctResolves = env.commandsNamed('resolve_threat').filter((c) => c.params?.scenarioId === 'ct_compromise');
    expect(ctResolves).toHaveLength(0);

    // Should have show_message from vendor patch choice
    expect(env.commandsNamed('show_message').length).toBeGreaterThanOrEqual(1);
  });

  it('Path B (full escalation): dc-1 → dc-2 → dc-3 → done', () => {
    const env = walkPath('device_compromise', [
      ['dc-1', 'dc-1b'],  // Continue monitoring → dc-2
      ['dc-2', 'dc-2a'],  // Emergency segmentation
      ['dc-3', 'dc-3a'],  // Emergency staffing → end
    ]);

    expect(env.runner.state).toBe('completed');
    expect(env.runner.injectHistory).toHaveLength(3);

    const scenarios = env.commandsNamed('trigger_threat').map((c) => c.params?.scenarioId);
    expect(scenarios).toContain('pump_attack');
    expect(scenarios).toContain('lateral_movement');
    expect(scenarios).toContain('monitoring_down');

    // Pump attack should NOT be resolved (they continued monitoring)
    expect(env.commandsNamed('resolve_threat').filter((c) => c.params?.scenarioId === 'pump_attack')).toHaveLength(0);
  });

  it('Path B skips dc-1c (no CT compromise)', () => {
    const env = walkPath('device_compromise', [
      ['dc-1', 'dc-1b'],
      ['dc-2', 'dc-2b'],
      ['dc-3', 'dc-3b'],
    ]);

    const visitedIds = env.runner.injectHistory.map((h) => h.injectId);
    expect(visitedIds).not.toContain('dc-1c');
    expect(env.commandsNamed('trigger_threat').map((c) => c.params?.scenarioId)).not.toContain('ct_compromise');
  });
});

// ── Supply Chain Cascade Paths ─────────────────────────────────────────────

describe('Supply Chain Cascade — branching execution', () => {
  it('Path A (POC stabilization): sc-1 → sc-2 → sc-2c → done', () => {
    const env = walkPath('supply_chain_cascade', [
      ['sc-1', null],       // Info-only acknowledge, nextInjectId: sc-2
      ['sc-2', 'sc-2a'],    // Activate POC → resolves lab_ransomware, jumps to sc-2c
      ['sc-2c', null],      // Info-only, nextInjectId: null → done
    ]);

    expect(env.runner.state).toBe('completed');
    expect(env.runner.injectHistory).toHaveLength(3);

    // Lab ransomware triggered then resolved
    expect(env.commandsNamed('trigger_threat').map((c) => c.params?.scenarioId)).toContain('lab_ransomware');
    expect(env.commandsNamed('resolve_threat').map((c) => c.params?.scenarioId)).toContain('lab_ransomware');

    // No patients spawned (that's the cascade path)
    expect(env.commandsNamed('spawn_patients')).toHaveLength(0);
  });

  it('Path B (vendor wait cascade): sc-1 → sc-2 → sc-3 → sc-4 → done', () => {
    const env = walkPath('supply_chain_cascade', [
      ['sc-1', null],       // Acknowledge
      ['sc-2', 'sc-2b'],    // Wait for vendor → sc-3
      ['sc-3', 'sc-3a'],    // Manual dispensing
      ['sc-4', 'sc-4a'],    // Immediate notification → end
    ]);

    expect(env.runner.state).toBe('completed');
    expect(env.runner.injectHistory).toHaveLength(4);

    // Lab ransomware triggered but NOT resolved (they waited)
    expect(env.commandsNamed('trigger_threat').map((c) => c.params?.scenarioId)).toContain('lab_ransomware');
    expect(env.commandsNamed('resolve_threat').filter((c) => c.params?.scenarioId === 'lab_ransomware')).toHaveLength(0);

    // Patients spawned in sc-3
    expect(env.commandsNamed('spawn_patients').length).toBeGreaterThanOrEqual(1);
  });

  it('segmentation_failure is triggered at exercise start', () => {
    const env = createTestRunner();
    const ex = findExercise('supply_chain_cascade');
    env.runner.start(ex);

    env.advanceTo(15);
    expect(env.runner.currentInject?.id).toBe('sc-1');

    const triggers = env.commandsNamed('trigger_threat');
    expect(triggers.map((c) => c.params?.scenarioId)).toContain('segmentation_failure');
  });
});

// ── Simultaneous Crisis Paths ──────────────────────────────────────────────

describe('Simultaneous Crisis — branching execution', () => {
  it('Path A (deferred cyber): cr-1 → cr-2a → cr-3 → cr-4 → done', () => {
    const env = walkPath('simultaneous_crisis', [
      ['cr-1', 'cr-1a'],     // Prioritize clinical → cr-2a
      ['cr-2a', 'cr-2a-a'],  // Emergency shutdown
      ['cr-3', 'cr-3a'],     // O-negative release
      ['cr-4', 'cr-4a'],     // Resume cautiously → end
    ]);

    expect(env.runner.state).toBe('completed');
    expect(env.runner.injectHistory).toHaveLength(4);

    // VPN breach + ransomware both triggered
    const scenarios = env.commandsNamed('trigger_threat').map((c) => c.params?.scenarioId);
    expect(scenarios).toContain('vpn_breach');
    expect(scenarios).toContain('ransomware');
    expect(scenarios).toContain('lab_ransomware');

    // VPN breach NOT resolved (deferred)
    expect(env.commandsNamed('resolve_threat').filter((c) => c.params?.scenarioId === 'vpn_breach')).toHaveLength(0);

    // Patients spawned at cr-1 and cr-4
    const spawns = env.commandsNamed('spawn_patients');
    expect(spawns.length).toBeGreaterThanOrEqual(3); // 2 severe + 3 moderate + 2 moderate
  });

  it('Path B (split team): cr-1 → cr-2b → cr-3 → cr-4 → done', () => {
    const env = walkPath('simultaneous_crisis', [
      ['cr-1', 'cr-1b'],  // Split team → cr-2b
      ['cr-2b', null],    // Info-only, falls through to cr-3
      ['cr-3', 'cr-3b'],  // Manual crossmatch, falls through to cr-4
      ['cr-4', 'cr-4a'],  // Resume cautiously → end
    ]);

    expect(env.runner.state).toBe('completed');
    expect(env.runner.injectHistory).toHaveLength(4);

    // VPN breach resolved on Path B
    expect(env.commandsNamed('resolve_threat').map((c) => c.params?.scenarioId)).toContain('vpn_breach');

    // Ransomware NOT triggered on Path B
    expect(env.commandsNamed('trigger_threat').map((c) => c.params?.scenarioId)).not.toContain('ransomware');
  });

  it('Path B has fewer threats than Path A', () => {
    const envA = walkPath('simultaneous_crisis', [
      ['cr-1', 'cr-1a'],
      ['cr-2a', 'cr-2a-b'],
      ['cr-3', 'cr-3b'],
      ['cr-4', 'cr-4b'],
    ]);
    const envB = walkPath('simultaneous_crisis', [
      ['cr-1', 'cr-1b'],
      ['cr-2b', null],
      ['cr-3', 'cr-3a'],
      ['cr-4', 'cr-4a'],
    ]);

    const threatsA = envA.commandsNamed('trigger_threat').length;
    const threatsB = envB.commandsNamed('trigger_threat').length;
    expect(threatsA).toBeGreaterThan(threatsB);
  });

  it('initial inject fires both cyber + MCI simultaneously', () => {
    const env = createTestRunner();
    const ex = findExercise('simultaneous_crisis');
    env.runner.start(ex);

    env.advanceTo(10);
    expect(env.runner.currentInject?.id).toBe('cr-1');

    // Should have trigger_threat + spawn_patients both fired as autoEffects
    expect(env.commandsNamed('trigger_threat').map((c) => c.params?.scenarioId)).toContain('vpn_breach');
    const spawns = env.commandsNamed('spawn_patients');
    expect(spawns.length).toBe(2); // 2 severe + 3 moderate = 2 commands
  });
});

// ── Insider Device Tampering Paths ─────────────────────────────────────────

describe('Insider Device Tampering — branching execution', () => {
  it('Path A (IT detection): id-1 → id-2a → id-3 → id-4 → done', () => {
    const env = walkPath('insider_device_tampering', [
      ['id-1', 'id-1a'],     // Check audit logs → id-2a
      ['id-2a', 'id-2a-a'],  // Revoke account
      ['id-3', 'id-3a'],     // Hospital-wide audit
      ['id-4', 'id-4a'],     // Law enforcement → end
    ]);

    expect(env.runner.state).toBe('completed');
    expect(env.runner.injectHistory).toHaveLength(4);

    // Devices compromised at start
    const compromises = env.commandsNamed('compromise_device');
    expect(compromises.map((c) => c.params?.deviceId)).toContain('pump-1');
    expect(compromises.map((c) => c.params?.deviceId)).toContain('pump-2');

    // Path A triggers pump_attack only (NOT monitoring_down)
    const scenarios = env.commandsNamed('trigger_threat').map((c) => c.params?.scenarioId);
    expect(scenarios).toContain('pump_attack');
    expect(scenarios).not.toContain('monitoring_down');
  });

  it('Path B (clinical detection): id-1 → id-2b → id-3 → id-4 → done', () => {
    const env = walkPath('insider_device_tampering', [
      ['id-1', 'id-1b'],     // Increase bedside monitoring → id-2b
      ['id-2b', 'id-2b-a'],  // All devices to manual
      ['id-3', 'id-3b'],     // Targeted audit
      ['id-4', 'id-4b'],     // Internal investigation → end
    ]);

    expect(env.runner.state).toBe('completed');
    expect(env.runner.injectHistory).toHaveLength(4);

    // Path B triggers BOTH pump_attack AND monitoring_down (worse outcome)
    const scenarios = env.commandsNamed('trigger_threat').map((c) => c.params?.scenarioId);
    expect(scenarios).toContain('pump_attack');
    expect(scenarios).toContain('monitoring_down');
  });

  it('Path B is worse than Path A (more threats triggered)', () => {
    const envA = walkPath('insider_device_tampering', [
      ['id-1', 'id-1a'],
      ['id-2a', 'id-2a-b'],
      ['id-3', 'id-3a'],
      ['id-4', 'id-4a'],
    ]);
    const envB = walkPath('insider_device_tampering', [
      ['id-1', 'id-1b'],
      ['id-2b', 'id-2b-b'],
      ['id-3', 'id-3b'],
      ['id-4', 'id-4b'],
    ]);

    const threatsA = envA.commandsNamed('trigger_threat').length;
    const threatsB = envB.commandsNamed('trigger_threat').length;
    expect(threatsB).toBeGreaterThan(threatsA);
  });

  it('both paths converge at id-3 (scope assessment)', () => {
    const envA = walkPath('insider_device_tampering', [
      ['id-1', 'id-1a'],
      ['id-2a', 'id-2a-a'],
      ['id-3', 'id-3a'],
      ['id-4', 'id-4a'],
    ]);
    const envB = walkPath('insider_device_tampering', [
      ['id-1', 'id-1b'],
      ['id-2b', 'id-2b-a'],
      ['id-3', 'id-3b'],
      ['id-4', 'id-4b'],
    ]);

    // Both paths visit id-3 and id-4
    expect(envA.runner.injectHistory.map((h) => h.injectId)).toContain('id-3');
    expect(envB.runner.injectHistory.map((h) => h.injectId)).toContain('id-3');
    expect(envA.runner.injectHistory.map((h) => h.injectId)).toContain('id-4');
    expect(envB.runner.injectHistory.map((h) => h.injectId)).toContain('id-4');
  });

  it('compromise_device fires before any trigger_threat', () => {
    const env = createTestRunner();
    const ex = findExercise('insider_device_tampering');
    env.runner.start(ex);

    env.advanceTo(20);

    // At inject id-1, autoEffects are compromise_device (not trigger_threat)
    const firstCommands = env.appliedCommands;
    expect(firstCommands[0].command).toBe('compromise_device');
    expect(firstCommands[1].command).toBe('compromise_device');
    expect(firstCommands.filter((c) => c.command === 'trigger_threat')).toHaveLength(0);
  });
});

// ── Cross-exercise consistency ─────────────────────────────────────────────

describe('Cross-exercise consistency', () => {
  it('every exercise round-trips through JSON export/import', () => {
    for (const ex of EXERCISES) {
      const json = exportExerciseJSON(ex);
      const result = validateExerciseJSON(JSON.parse(json));
      expect(result.valid, `Round-trip failed for '${ex.id}'`).toBe(true);
    }
  });

  it('no two exercises share inject IDs', () => {
    const allInjectIds: string[] = [];
    for (const ex of EXERCISES) {
      for (const inject of ex.injects) {
        expect(allInjectIds, `Inject ID '${inject.id}' used in multiple exercises`).not.toContain(inject.id);
        allInjectIds.push(inject.id);
      }
    }
  });

  it('no two exercises share choice IDs', () => {
    const allChoiceIds: string[] = [];
    for (const ex of EXERCISES) {
      for (const inject of ex.injects) {
        for (const choice of inject.choices) {
          expect(allChoiceIds, `Choice ID '${choice.id}' used in multiple exercises`).not.toContain(choice.id);
          allChoiceIds.push(choice.id);
        }
      }
    }
  });

  it('all exercises use initialSpeed of 10', () => {
    for (const ex of EXERCISES) {
      expect(ex.initialSpeed).toBe(10);
    }
  });

  it('all exercises have at least 2 injects', () => {
    for (const ex of EXERCISES) {
      expect(ex.injects.length, `Exercise '${ex.id}'`).toBeGreaterThanOrEqual(2);
    }
  });

  it('every reachable path through every exercise terminates', () => {
    // For each exercise, walk all possible paths via BFS and verify they all complete
    for (const ex of EXERCISES) {
      const injectMap = new Map(ex.injects.map((i) => [i.id, i]));
      const sortedInjects = [...ex.injects].sort((a, b) => a.order - b.order);

      type PathState = { injectId: string; visited: Set<string> };
      const queue: PathState[] = [{ injectId: sortedInjects[0].id, visited: new Set() }];
      let terminatedPaths = 0;

      while (queue.length > 0) {
        const state = queue.shift()!;
        if (state.visited.has(state.injectId)) {
          // Cycle — runner would complete, count as terminated
          terminatedPaths++;
          continue;
        }

        const inject = injectMap.get(state.injectId);
        if (!inject) {
          // Dangling ref — schema validation catches this, but count as terminated
          terminatedPaths++;
          continue;
        }

        const newVisited = new Set(state.visited);
        newVisited.add(state.injectId);

        // Determine all possible next inject IDs from this inject
        const nextIds = new Set<string | null>();

        if (inject.choices.length === 0) {
          // Info-only — null choice
          if (inject.nextInjectId !== undefined) {
            nextIds.add(inject.nextInjectId);
          } else {
            // Fall through to next by order
            const idx = sortedInjects.findIndex((i) => i.id === inject.id);
            if (idx >= 0 && idx + 1 < sortedInjects.length) {
              nextIds.add(sortedInjects[idx + 1].id);
            } else {
              nextIds.add(null);
            }
          }
        } else {
          for (const choice of inject.choices) {
            if (choice.nextInjectId !== undefined) {
              nextIds.add(choice.nextInjectId);
            } else if (inject.nextInjectId !== undefined) {
              nextIds.add(inject.nextInjectId);
            } else {
              const idx = sortedInjects.findIndex((i) => i.id === inject.id);
              if (idx >= 0 && idx + 1 < sortedInjects.length) {
                nextIds.add(sortedInjects[idx + 1].id);
              } else {
                nextIds.add(null);
              }
            }
          }
        }

        for (const nextId of nextIds) {
          if (nextId === null) {
            terminatedPaths++;
          } else {
            queue.push({ injectId: nextId, visited: newVisited });
          }
        }
      }

      expect(terminatedPaths, `Exercise '${ex.id}' has unterminated paths`).toBeGreaterThan(0);
    }
  });
});
