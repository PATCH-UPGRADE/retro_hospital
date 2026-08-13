import { describe, it, expect, beforeEach, vi } from 'vitest';
import { EventBus } from '../../src/simulation/EventBus';
import { AfterActionCollector } from '../../src/simulation/cyber/AfterActionCollector';
import { ExerciseRunner } from '../../src/simulation/exercise/ExerciseRunner';
import { TabletopExercise, InjectChoice, ExerciseInject } from '../../src/simulation/exercise/ExerciseTypes';

describe('AfterActionCollector with decision history', () => {
  let eventBus: EventBus;
  let collector: AfterActionCollector;
  let exerciseRunner: ExerciseRunner;

  beforeEach(() => {
    eventBus = new EventBus();
    collector = new AfterActionCollector(eventBus);
    exerciseRunner = new ExerciseRunner(eventBus);
    
    // Configure the exercise runner with dummy functions
    exerciseRunner.configure({
      setSpeed: vi.fn(),
      getSpeed: vi.fn().mockReturnValue(1),
      getElapsed: vi.fn().mockReturnValue(0),
      applyCommand: vi.fn(),
    });
  });

  it('includes decision history in exercise summary report', () => {
    // Create a test exercise with two injects and choices
    const choice1: InjectChoice = {
      id: 'choice1',
      label: 'Choose Option 1',
      description: 'Description for choice 1',
      effects: [],
    };

    const choice2: InjectChoice = {
      id: 'choice2',
      label: 'Choose Option 2',
      description: 'Description for choice 2',
      effects: [],
    };

    const inject1: ExerciseInject = {
      id: 'inject1',
      order: 1,
      title: 'Inject 1',
      narrative: 'Narrative for inject 1',
      trigger: { type: 'time', atMinutes: 0 },
      choices: [choice1, choice2],
      autoEffects: [],
      pauseOnTrigger: true,
    };

    const inject2: ExerciseInject = {
      id: 'inject2',
      order: 2,
      title: 'Inject 2',
      narrative: 'Narrative for inject 2',
      trigger: { type: 'time', atMinutes: 10 },
      choices: [choice1, choice2],
      autoEffects: [],
      pauseOnTrigger: true,
    };

    const exercise: TabletopExercise = {
      id: 'test-exercise',
      name: 'Test Exercise',
      description: 'A test exercise for decision history',
      initialSpeed: 1,
      injects: [inject1, inject2],
    };

    // Start the exercise
    collector.beginExercise('test-exercise', 'Test Exercise', 0);
    exerciseRunner.start(exercise);

    // Trigger the first inject
    vi.spyOn(exerciseRunner as any, 'getElapsedFn').mockReturnValue(0);
    exerciseRunner.update();
    
    // Select a choice for first inject
    exerciseRunner.selectChoice('choice1');
    
    // Trigger the second inject (by advancing time)
    vi.spyOn(exerciseRunner as any, 'getElapsedFn').mockReturnValue(10);
    exerciseRunner.update();
    
    // Select a choice for second inject
    exerciseRunner.selectChoice('choice2');

    // Finalize the exercise
    const summary = collector.finalizeExercise(20);
    
    expect(summary).not.toBeNull();
    expect(summary!.exerciseId).toBe('test-exercise');
    
    // Check that the decision history is included in the summary
    expect(summary!.decisionHistory).toHaveLength(2);
    
    // Check first decision
    expect(summary!.decisionHistory[0].injectId).toBe('inject1');
    expect(summary!.decisionHistory[0].choiceId).toBe('choice1');
    
    // Check second decision
    expect(summary!.decisionHistory[1].injectId).toBe('inject2');
    expect(summary!.decisionHistory[1].choiceId).toBe('choice2');
  });
});