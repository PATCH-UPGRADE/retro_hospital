import { describe, it, expect, beforeEach } from 'vitest';
import { EventBus } from '../../src/simulation/EventBus';
import { ExerciseRunner } from '../../src/simulation/exercise/ExerciseRunner';
import { TabletopExercise, InjectEffect } from '../../src/simulation/exercise/ExerciseTypes';
import { EXERCISES } from '../../src/simulation/exercise/ExerciseScenarios';
import type { TimeSpeed } from '../../src/simulation/time/GameClock';

function makeExercise(overrides?: Partial<TabletopExercise>): TabletopExercise {
  return {
    id: 'test-exercise',
    name: 'Test Exercise',
    description: 'A test exercise',
    initialSpeed: 10,
    injects: [
      {
        id: 'inject-1',
        order: 1,
        title: 'First Inject',
        narrative: 'Something happens.',
        trigger: { type: 'time', atMinutes: 30 },
        autoEffects: [{ type: 'trigger_threat', scenarioId: 'ransomware' }],
        choices: [
          { id: 'c1', label: 'Option A', description: 'Do A', effects: [{ type: 'resolve_threat', scenarioId: 'ransomware' }] },
          { id: 'c2', label: 'Option B', description: 'Do B', effects: [] },
        ],
        pauseOnTrigger: true,
      },
      {
        id: 'inject-2',
        order: 2,
        title: 'Second Inject',
        narrative: 'More happens.',
        trigger: { type: 'time', atMinutes: 90 },
        autoEffects: [],
        choices: [],
        pauseOnTrigger: true,
      },
    ],
    ...overrides,
  };
}

describe('ExerciseRunner', () => {
  let eventBus: EventBus;
  let runner: ExerciseRunner;
  let currentSpeed: TimeSpeed;
  let elapsed: number;
  let appliedEffects: InjectEffect[];
  let emittedEvents: string[];

  beforeEach(() => {
    eventBus = new EventBus();
    runner = new ExerciseRunner(eventBus);
    currentSpeed = 1;
    elapsed = 0;
    appliedEffects = [];
    emittedEvents = [];

    runner.configure({
      setSpeed: (s) => { currentSpeed = s; },
      getSpeed: () => currentSpeed,
      getElapsed: () => elapsed,
      applyEffect: (e) => { appliedEffects.push(e); },
    });

    eventBus.on('exercise:started', () => emittedEvents.push('started'));
    eventBus.on('exercise:inject_triggered', () => emittedEvents.push('inject_triggered'));
    eventBus.on('exercise:completed', () => emittedEvents.push('completed'));
  });

  it('start sets state to running and emits event', () => {
    const ex = makeExercise();
    runner.start(ex);

    expect(runner.state).toBe('running');
    expect(emittedEvents).toContain('started');
    expect(currentSpeed).toBe(10); // initialSpeed
  });

  it('time-based inject triggers at correct elapsed time', () => {
    const ex = makeExercise();
    runner.start(ex);

    // Not yet at 30 minutes
    elapsed = 20;
    runner.update();
    expect(runner.state).toBe('running');

    // At 30 minutes
    elapsed = 30;
    runner.update();
    expect(runner.state).toBe('paused_for_inject');
    expect(emittedEvents).toContain('inject_triggered');
  });

  it('inject pauses sim (speed = 0)', () => {
    const ex = makeExercise();
    runner.start(ex);
    currentSpeed = 10;

    elapsed = 30;
    runner.update();

    expect(currentSpeed).toBe(0);
    expect(runner.state).toBe('paused_for_inject');
  });

  it('choice applies effects and resumes at previous speed', () => {
    const ex = makeExercise();
    runner.start(ex);
    currentSpeed = 10;

    elapsed = 30;
    runner.update();
    expect(currentSpeed).toBe(0); // paused

    // Select choice that resolves threat
    runner.selectChoice('c1');

    // Should have applied the choice's resolve_threat effect
    const resolveEffects = appliedEffects.filter((e) => e.type === 'resolve_threat');
    expect(resolveEffects).toHaveLength(1);
    expect(resolveEffects[0].scenarioId).toBe('ransomware');

    // Speed restored
    expect(currentSpeed).toBe(10);
    expect(runner.state).toBe('running');
  });

  it('info-only inject waits for Continue (null choice)', () => {
    const ex = makeExercise();
    runner.start(ex);

    // Trigger first inject and complete it
    elapsed = 30;
    runner.update();
    runner.selectChoice('c1');

    // Trigger second inject (info-only, no choices)
    elapsed = 90;
    runner.update();
    expect(runner.state).toBe('paused_for_inject');

    const inject = runner.currentInject;
    expect(inject?.choices).toHaveLength(0);

    // Continue with null
    runner.selectChoice(null);
    expect(runner.state).toBe('completed'); // last inject
  });

  it('auto-effects apply on trigger regardless of choice', () => {
    const ex = makeExercise();
    runner.start(ex);

    elapsed = 30;
    runner.update();

    // Auto-effect should have been applied immediately on trigger
    const triggerEffects = appliedEffects.filter((e) => e.type === 'trigger_threat');
    expect(triggerEffects).toHaveLength(1);
    expect(triggerEffects[0].scenarioId).toBe('ransomware');
  });

  it('trigger_threat applies with correct scenarioId', () => {
    const ex = makeExercise();
    runner.start(ex);

    elapsed = 30;
    runner.update();

    const effect = appliedEffects.find((e) => e.type === 'trigger_threat');
    expect(effect?.scenarioId).toBe('ransomware');
  });

  it('spawn_patients effect is passed to applyEffect', () => {
    const ex = makeExercise({
      injects: [{
        id: 'spawn-inject',
        order: 1,
        title: 'Mass Casualty',
        narrative: 'Patients incoming.',
        trigger: { type: 'time', atMinutes: 10 },
        autoEffects: [{ type: 'spawn_patients', patientCount: 5, patientSeverity: 'severe' }],
        choices: [],
        pauseOnTrigger: true,
      }],
    });
    runner.start(ex);

    elapsed = 10;
    runner.update();

    const spawnEffect = appliedEffects.find((e) => e.type === 'spawn_patients');
    expect(spawnEffect).toBeDefined();
    expect(spawnEffect!.patientCount).toBe(5);
    expect(spawnEffect!.patientSeverity).toBe('severe');
  });

  it('exercise completes when all injects consumed', () => {
    const ex = makeExercise();
    runner.start(ex);

    // First inject
    elapsed = 30;
    runner.update();
    runner.selectChoice('c1');

    // Second inject
    elapsed = 90;
    runner.update();
    runner.selectChoice(null);

    expect(runner.state).toBe('completed');
  });

  it('exercise:completed fires with history', () => {
    let completedData: any = null;
    eventBus.on('exercise:completed', (data: any) => { completedData = data; });

    const ex = makeExercise();
    runner.start(ex);

    elapsed = 30;
    runner.update();
    runner.selectChoice('c1');

    elapsed = 90;
    runner.update();
    runner.selectChoice(null);

    expect(completedData).toBeDefined();
    expect(completedData.exerciseId).toBe('test-exercise');
    expect(completedData.history).toHaveLength(2);
    expect(completedData.history[0].choiceId).toBe('c1');
    expect(completedData.history[1].choiceId).toBeNull();
  });

  it('speed restored after choice', () => {
    const ex = makeExercise();
    runner.start(ex);
    // Initial speed set to 10
    expect(currentSpeed).toBe(10);

    elapsed = 30;
    runner.update();
    expect(currentSpeed).toBe(0); // paused for inject

    runner.selectChoice('c2');
    expect(currentSpeed).toBe(10); // restored
  });

  it('pre-built exercises are valid structures', () => {
    for (const ex of EXERCISES) {
      expect(ex.id).toBeTruthy();
      expect(ex.name).toBeTruthy();
      expect(ex.injects.length).toBeGreaterThan(0);
      for (const inject of ex.injects) {
        expect(inject.trigger.type).toBe('time');
        expect(inject.trigger.atMinutes).toBeGreaterThan(0);
      }
    }
  });
});
