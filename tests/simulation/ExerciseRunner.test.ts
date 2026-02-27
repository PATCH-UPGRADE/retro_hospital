import { describe, it, expect, beforeEach } from 'vitest';
import { EventBus } from '../../src/simulation/EventBus';
import { ExerciseRunner } from '../../src/simulation/exercise/ExerciseRunner';
import { TabletopExercise, ExerciseCommand } from '../../src/simulation/exercise/ExerciseTypes';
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
        autoEffects: [{ command: 'trigger_threat', params: { scenarioId: 'ransomware' } }],
        choices: [
          { id: 'c1', label: 'Option A', description: 'Do A', effects: [{ command: 'resolve_threat', params: { scenarioId: 'ransomware' } }] },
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
  let appliedCommands: ExerciseCommand[];
  let emittedEvents: string[];

  beforeEach(() => {
    eventBus = new EventBus();
    runner = new ExerciseRunner(eventBus);
    currentSpeed = 1;
    elapsed = 0;
    appliedCommands = [];
    emittedEvents = [];

    runner.configure({
      setSpeed: (s) => { currentSpeed = s; },
      getSpeed: () => currentSpeed,
      getElapsed: () => elapsed,
      applyCommand: (cmd) => { appliedCommands.push(cmd); },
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

    // Should have applied the choice's resolve_threat command
    const resolveCommands = appliedCommands.filter((c) => c.command === 'resolve_threat');
    expect(resolveCommands).toHaveLength(1);
    expect(resolveCommands[0].params?.scenarioId).toBe('ransomware');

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
    const triggerCommands = appliedCommands.filter((c) => c.command === 'trigger_threat');
    expect(triggerCommands).toHaveLength(1);
    expect(triggerCommands[0].params?.scenarioId).toBe('ransomware');
  });

  it('trigger_threat applies with correct scenarioId', () => {
    const ex = makeExercise();
    runner.start(ex);

    elapsed = 30;
    runner.update();

    const cmd = appliedCommands.find((c) => c.command === 'trigger_threat');
    expect(cmd?.params?.scenarioId).toBe('ransomware');
  });

  it('spawn_patients command is passed to applyCommand', () => {
    const ex = makeExercise({
      injects: [{
        id: 'spawn-inject',
        order: 1,
        title: 'Mass Casualty',
        narrative: 'Patients incoming.',
        trigger: { type: 'time', atMinutes: 10 },
        autoEffects: [{ command: 'spawn_patients', params: { count: 5, severity: 'severe' } }],
        choices: [],
        pauseOnTrigger: true,
      }],
    });
    runner.start(ex);

    elapsed = 10;
    runner.update();

    const spawnCmd = appliedCommands.find((c) => c.command === 'spawn_patients');
    expect(spawnCmd).toBeDefined();
    expect(spawnCmd!.params?.count).toBe(5);
    expect(spawnCmd!.params?.severity).toBe('severe');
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

  describe('branching', () => {
    function makeBranchingExercise(): TabletopExercise {
      return {
        id: 'branch-ex',
        name: 'Branching Exercise',
        description: 'Tests decision tree branching',
        initialSpeed: 10,
        injects: [
          {
            id: 'inj-a',
            order: 1,
            title: 'Fork Point',
            narrative: 'Choose your path.',
            trigger: { type: 'time', atMinutes: 10 },
            autoEffects: [],
            choices: [
              { id: 'skip', label: 'Skip to C', description: 'Jump ahead', effects: [], nextInjectId: 'inj-c' },
              { id: 'normal', label: 'Normal', description: 'Continue normally', effects: [] },
            ],
            pauseOnTrigger: true,
            nextInjectId: 'inj-b',
          },
          {
            id: 'inj-b',
            order: 2,
            title: 'Middle',
            narrative: 'Middle inject.',
            trigger: { type: 'time', atMinutes: 20 },
            autoEffects: [],
            choices: [],
            pauseOnTrigger: true,
          },
          {
            id: 'inj-c',
            order: 3,
            title: 'End',
            narrative: 'Final inject.',
            trigger: { type: 'time', atMinutes: 30 },
            autoEffects: [],
            choices: [],
            pauseOnTrigger: true,
          },
        ],
      };
    }

    it('choice.nextInjectId skips to non-sequential inject', () => {
      const ex = makeBranchingExercise();
      runner.start(ex);

      elapsed = 10;
      runner.update();
      runner.selectChoice('skip'); // should jump to inj-c

      // Now running, next inject should be inj-c
      expect(runner.state).toBe('running');

      elapsed = 30;
      runner.update();
      expect(runner.state).toBe('paused_for_inject');
      expect(runner.currentInject?.id).toBe('inj-c');

      runner.selectChoice(null);
      expect(runner.state).toBe('completed');
    });

    it('choice.nextInjectId = null ends exercise', () => {
      const ex: TabletopExercise = {
        id: 'end-ex',
        name: 'End Exercise',
        description: 'Test null ends',
        initialSpeed: 10,
        injects: [
          {
            id: 'inj-1',
            order: 1,
            title: 'Only Inject',
            narrative: 'Choose to end.',
            trigger: { type: 'time', atMinutes: 5 },
            autoEffects: [],
            choices: [
              { id: 'end-it', label: 'End', description: 'End now', effects: [], nextInjectId: null },
            ],
            pauseOnTrigger: true,
          },
          {
            id: 'inj-2',
            order: 2,
            title: 'Should Not Reach',
            narrative: 'Unreachable.',
            trigger: { type: 'time', atMinutes: 60 },
            autoEffects: [],
            choices: [],
            pauseOnTrigger: true,
          },
        ],
      };
      runner.start(ex);

      elapsed = 5;
      runner.update();
      runner.selectChoice('end-it');

      expect(runner.state).toBe('completed');
      expect(runner.injectHistory).toHaveLength(1);
    });

    it('inject.nextInjectId used when choice has no override', () => {
      const ex = makeBranchingExercise();
      runner.start(ex);

      elapsed = 10;
      runner.update();
      runner.selectChoice('normal'); // no nextInjectId on this choice → falls through to inject default inj-b

      expect(runner.state).toBe('running');

      elapsed = 20;
      runner.update();
      expect(runner.currentInject?.id).toBe('inj-b');
    });

    it('choice.nextInjectId overrides inject.nextInjectId', () => {
      const ex = makeBranchingExercise();
      runner.start(ex);

      elapsed = 10;
      runner.update();
      // inj-a has nextInjectId: 'inj-b', but choice 'skip' has nextInjectId: 'inj-c'
      runner.selectChoice('skip');

      elapsed = 30;
      runner.update();
      expect(runner.currentInject?.id).toBe('inj-c');
    });

    it('progress reflects visited count', () => {
      const ex = makeBranchingExercise();
      runner.start(ex);

      expect(runner.progress).toEqual({ current: 0, total: 3 });

      elapsed = 10;
      runner.update();
      // After trigger, inj-a is visited
      expect(runner.progress).toEqual({ current: 1, total: 3 });

      runner.selectChoice('skip'); // skip inj-b → go to inj-c

      elapsed = 30;
      runner.update();
      // inj-c visited (inj-b skipped)
      expect(runner.progress).toEqual({ current: 2, total: 3 });

      runner.selectChoice(null);
      expect(runner.state).toBe('completed');
      expect(runner.progress).toEqual({ current: 2, total: 3 });
    });

    it('history records resolved nextInjectId', () => {
      const ex = makeBranchingExercise();
      runner.start(ex);

      elapsed = 10;
      runner.update();
      runner.selectChoice('skip');

      const history = runner.injectHistory;
      expect(history).toHaveLength(1);
      expect(history[0].nextInjectId).toBe('inj-c');
    });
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
