import { describe, it, expect } from 'vitest';
import { validateExerciseJSON, exportExerciseJSON } from '../../src/simulation/exercise/ExerciseSchema';
import { EXERCISES } from '../../src/simulation/exercise/ExerciseScenarios';

function makeValidExercise(): Record<string, unknown> {
  return {
    id: 'test_ex',
    name: 'Test Exercise',
    description: 'A test exercise for validation',
    initialSpeed: 10,
    injects: [
      {
        id: 'inj-1',
        order: 1,
        title: 'First Event',
        narrative: 'Something happens...',
        trigger: { type: 'time', atMinutes: 30 },
        autoEffects: [{ command: 'trigger_threat', params: { scenarioId: 'ransomware' } }],
        choices: [
          {
            id: 'c1',
            label: 'Option A',
            description: 'Do this',
            effects: [{ command: 'resolve_threat', params: { scenarioId: 'ransomware' } }],
          },
          {
            id: 'c2',
            label: 'Option B',
            description: 'Do that',
            effects: [],
          },
        ],
        pauseOnTrigger: true,
      },
      {
        id: 'inj-2',
        order: 2,
        title: 'Second Event',
        narrative: 'More happens...',
        trigger: { type: 'time', atMinutes: 90 },
        autoEffects: [{ command: 'spawn_patients', params: { count: 3, severity: 'severe' } }],
        choices: [],
        pauseOnTrigger: true,
      },
    ],
  };
}

describe('ExerciseSchema', () => {
  describe('validateExerciseJSON', () => {
    it('accepts a valid exercise', () => {
      const result = validateExerciseJSON(makeValidExercise());
      expect(result.valid).toBe(true);
      if (result.valid) {
        expect(result.exercise.id).toBe('test_ex');
        expect(result.exercise.injects).toHaveLength(2);
        expect(result.exercise.injects[0].choices).toHaveLength(2);
      }
    });

    it('rejects non-object input', () => {
      expect(validateExerciseJSON('hello').valid).toBe(false);
      expect(validateExerciseJSON(null).valid).toBe(false);
      expect(validateExerciseJSON(42).valid).toBe(false);
    });

    it('rejects missing id', () => {
      const data = makeValidExercise();
      delete data.id;
      const result = validateExerciseJSON(data);
      expect(result.valid).toBe(false);
      if (!result.valid) expect(result.error).toContain('id');
    });

    it('rejects missing name', () => {
      const data = makeValidExercise();
      delete data.name;
      const result = validateExerciseJSON(data);
      expect(result.valid).toBe(false);
      if (!result.valid) expect(result.error).toContain('name');
    });

    it('rejects missing injects', () => {
      const data = makeValidExercise();
      delete data.injects;
      const result = validateExerciseJSON(data);
      expect(result.valid).toBe(false);
      if (!result.valid) expect(result.error).toContain('injects');
    });

    it('rejects empty injects array', () => {
      const data = makeValidExercise();
      data.injects = [];
      const result = validateExerciseJSON(data);
      expect(result.valid).toBe(false);
      if (!result.valid) expect(result.error).toContain('injects');
    });

    it('rejects invalid scenarioId', () => {
      const data = makeValidExercise();
      (data.injects as any[])[0].autoEffects = [{ command: 'trigger_threat', params: { scenarioId: 'nonexistent' } }];
      const result = validateExerciseJSON(data);
      expect(result.valid).toBe(false);
      if (!result.valid) expect(result.error).toContain('nonexistent');
    });

    it('rejects unknown command', () => {
      const data = makeValidExercise();
      (data.injects as any[])[0].autoEffects = [{ command: 'explode_hospital' }];
      const result = validateExerciseJSON(data);
      expect(result.valid).toBe(false);
      if (!result.valid) expect(result.error).toContain('Unknown command');
    });

    it('rejects duplicate choice IDs', () => {
      const data = makeValidExercise();
      const injects = data.injects as any[];
      // Give second inject a choice with same id as first inject's choice
      injects[1].choices = [
        { id: 'c1', label: 'Dup', description: 'Duplicate', effects: [] },
      ];
      const result = validateExerciseJSON(data);
      expect(result.valid).toBe(false);
      if (!result.valid) expect(result.error).toContain('Duplicate choice id');
    });

    it('rejects duplicate inject order values', () => {
      const data = makeValidExercise();
      (data.injects as any[])[1].order = 1; // same as first inject
      const result = validateExerciseJSON(data);
      expect(result.valid).toBe(false);
      if (!result.valid) expect(result.error).toContain('Duplicate inject order');
    });

    it('rejects missing trigger.atMinutes', () => {
      const data = makeValidExercise();
      (data.injects as any[])[0].trigger = { type: 'time' };
      const result = validateExerciseJSON(data);
      expect(result.valid).toBe(false);
      if (!result.valid) expect(result.error).toContain('atMinutes');
    });

    it('rejects missing pauseOnTrigger', () => {
      const data = makeValidExercise();
      delete (data.injects as any[])[0].pauseOnTrigger;
      const result = validateExerciseJSON(data);
      expect(result.valid).toBe(false);
      if (!result.valid) expect(result.error).toContain('pauseOnTrigger');
    });

    it('rejects negative initialSpeed', () => {
      const data = makeValidExercise();
      data.initialSpeed = -1;
      const result = validateExerciseJSON(data);
      expect(result.valid).toBe(false);
      if (!result.valid) expect(result.error).toContain('initialSpeed');
    });

    it('accepts all valid scenario IDs', () => {
      for (const scenarioId of ['ransomware', 'pump_attack', 'vpn_breach', 'lateral_movement']) {
        const data = makeValidExercise();
        (data.injects as any[])[0].autoEffects = [{ command: 'trigger_threat', params: { scenarioId } }];
        const result = validateExerciseJSON(data);
        expect(result.valid).toBe(true);
      }
    });

    it('validates spawn_patients severity values', () => {
      const data = makeValidExercise();
      (data.injects as any[])[1].autoEffects = [
        { command: 'spawn_patients', params: { count: 2, severity: 'invalid' } },
      ];
      const result = validateExerciseJSON(data);
      expect(result.valid).toBe(false);
      if (!result.valid) expect(result.error).toContain('severity');
    });

    it('accepts new device commands', () => {
      const data = makeValidExercise();
      (data.injects as any[])[0].autoEffects = [
        { command: 'disable_device', params: { deviceId: 'ct-1' } },
      ];
      const result = validateExerciseJSON(data);
      expect(result.valid).toBe(true);
    });

    it('rejects device command without deviceId', () => {
      const data = makeValidExercise();
      (data.injects as any[])[0].autoEffects = [
        { command: 'disable_device', params: {} },
      ];
      const result = validateExerciseJSON(data);
      expect(result.valid).toBe(false);
      if (!result.valid) expect(result.error).toContain('deviceId');
    });

    it('accepts set_speed command', () => {
      const data = makeValidExercise();
      (data.injects as any[])[0].autoEffects = [
        { command: 'set_speed', params: { speed: 10 } },
      ];
      const result = validateExerciseJSON(data);
      expect(result.valid).toBe(true);
    });

    it('rejects set_speed with invalid speed', () => {
      const data = makeValidExercise();
      (data.injects as any[])[0].autoEffects = [
        { command: 'set_speed', params: { speed: 5 } },
      ];
      const result = validateExerciseJSON(data);
      expect(result.valid).toBe(false);
      if (!result.valid) expect(result.error).toContain('speed');
    });

    it('accepts show_message command', () => {
      const data = makeValidExercise();
      (data.injects as any[])[0].autoEffects = [
        { command: 'show_message', params: { text: 'Hello world' } },
      ];
      const result = validateExerciseJSON(data);
      expect(result.valid).toBe(true);
    });

    it('accepts set_staff_state command', () => {
      const data = makeValidExercise();
      (data.injects as any[])[0].autoEffects = [
        { command: 'set_staff_state', params: { staffId: 'doctor-1', state: 'OffShift' } },
      ];
      const result = validateExerciseJSON(data);
      expect(result.valid).toBe(true);
    });

    it('accepts set_patient_state command', () => {
      const data = makeValidExercise();
      (data.injects as any[])[0].autoEffects = [
        { command: 'set_patient_state', params: { patientId: 'patient-1', state: 'InTriage' } },
      ];
      const result = validateExerciseJSON(data);
      expect(result.valid).toBe(true);
    });
  });

  describe('exportExerciseJSON', () => {
    it('exports valid JSON', () => {
      const ex = EXERCISES[0];
      const json = exportExerciseJSON(ex);
      const parsed = JSON.parse(json);
      expect(parsed.id).toBe(ex.id);
      expect(parsed.name).toBe(ex.name);
      expect(parsed.injects).toHaveLength(ex.injects.length);
    });

    it('exported JSON uses command format', () => {
      const ex = EXERCISES[0];
      const json = exportExerciseJSON(ex);
      const parsed = JSON.parse(json);

      // First inject's autoEffects should use command format
      const autoEffect = parsed.injects[0].autoEffects[0];
      expect(autoEffect.command).toBe('trigger_threat');
      expect(autoEffect.params.scenarioId).toBeDefined();
    });

    it('produces pretty-printed output', () => {
      const json = exportExerciseJSON(EXERCISES[0]);
      // Pretty-printed JSON has newlines and indentation
      expect(json).toContain('\n');
      expect(json).toContain('  ');
    });
  });

  describe('branching validation', () => {
    it('accepts valid nextInjectId on choice', () => {
      const data = makeValidExercise();
      const injects = data.injects as any[];
      injects[0].choices[0].nextInjectId = 'inj-2';
      expect(validateExerciseJSON(data).valid).toBe(true);
    });

    it('accepts valid nextInjectId on inject', () => {
      const data = makeValidExercise();
      (data.injects as any[])[0].nextInjectId = 'inj-2';
      expect(validateExerciseJSON(data).valid).toBe(true);
    });

    it('accepts null nextInjectId on choice', () => {
      const data = makeValidExercise();
      (data.injects as any[])[0].choices[0].nextInjectId = null;
      expect(validateExerciseJSON(data).valid).toBe(true);
    });

    it('accepts null nextInjectId on inject', () => {
      const data = makeValidExercise();
      (data.injects as any[])[0].nextInjectId = null;
      expect(validateExerciseJSON(data).valid).toBe(true);
    });

    it('rejects dangling nextInjectId on choice', () => {
      const data = makeValidExercise();
      (data.injects as any[])[0].choices[0].nextInjectId = 'nonexistent';
      const result = validateExerciseJSON(data);
      expect(result.valid).toBe(false);
      if (!result.valid) expect(result.error).toContain('nonexistent');
    });

    it('rejects dangling nextInjectId on inject', () => {
      const data = makeValidExercise();
      (data.injects as any[])[0].nextInjectId = 'nonexistent';
      const result = validateExerciseJSON(data);
      expect(result.valid).toBe(false);
      if (!result.valid) expect(result.error).toContain('nonexistent');
    });

    it('rejects wrong type for nextInjectId on choice', () => {
      const data = makeValidExercise();
      (data.injects as any[])[0].choices[0].nextInjectId = 42;
      const result = validateExerciseJSON(data);
      expect(result.valid).toBe(false);
      if (!result.valid) expect(result.error).toContain('nextInjectId');
    });

    it('rejects wrong type for nextInjectId on inject', () => {
      const data = makeValidExercise();
      (data.injects as any[])[0].nextInjectId = true;
      const result = validateExerciseJSON(data);
      expect(result.valid).toBe(false);
      if (!result.valid) expect(result.error).toContain('nextInjectId');
    });

    it('builder propagates nextInjectId on inject and choice', () => {
      const data = makeValidExercise();
      (data.injects as any[])[0].nextInjectId = 'inj-2';
      (data.injects as any[])[0].choices[0].nextInjectId = null;
      const result = validateExerciseJSON(data);
      expect(result.valid).toBe(true);
      if (result.valid) {
        expect(result.exercise.injects[0].nextInjectId).toBe('inj-2');
        expect(result.exercise.injects[0].choices[0].nextInjectId).toBeNull();
        // Second choice should not have nextInjectId
        expect(result.exercise.injects[0].choices[1].nextInjectId).toBeUndefined();
      }
    });

    it('round-trip preserves nextInjectId', () => {
      const data = makeValidExercise();
      (data.injects as any[])[0].nextInjectId = 'inj-2';
      (data.injects as any[])[0].choices[0].nextInjectId = null;

      const result = validateExerciseJSON(data);
      expect(result.valid).toBe(true);
      if (result.valid) {
        const json = exportExerciseJSON(result.exercise);
        const reimported = validateExerciseJSON(JSON.parse(json));
        expect(reimported.valid).toBe(true);
        if (reimported.valid) {
          expect(reimported.exercise.injects[0].nextInjectId).toBe('inj-2');
          expect(reimported.exercise.injects[0].choices[0].nextInjectId).toBeNull();
          expect(reimported.exercise.injects[0].choices[1].nextInjectId).toBeUndefined();
        }
      }
    });
  });

  describe('round-trip', () => {
    it('export built-in → import produces equivalent exercise', () => {
      const original = EXERCISES[0];
      const json = exportExerciseJSON(original);
      const result = validateExerciseJSON(JSON.parse(json));

      expect(result.valid).toBe(true);
      if (result.valid) {
        expect(result.exercise.id).toBe(original.id);
        expect(result.exercise.name).toBe(original.name);
        expect(result.exercise.description).toBe(original.description);
        expect(result.exercise.initialSpeed).toBe(original.initialSpeed);
        expect(result.exercise.injects).toHaveLength(original.injects.length);

        for (let i = 0; i < original.injects.length; i++) {
          const origInj = original.injects[i];
          const importedInj = result.exercise.injects[i];
          expect(importedInj.id).toBe(origInj.id);
          expect(importedInj.title).toBe(origInj.title);
          expect(importedInj.narrative).toBe(origInj.narrative);
          expect(importedInj.trigger).toEqual(origInj.trigger);
          expect(importedInj.pauseOnTrigger).toBe(origInj.pauseOnTrigger);
          expect(importedInj.choices).toHaveLength(origInj.choices.length);
        }
      }
    });

    it('round-trips both built-in exercises', () => {
      for (const ex of EXERCISES) {
        const json = exportExerciseJSON(ex);
        const result = validateExerciseJSON(JSON.parse(json));
        expect(result.valid).toBe(true);
      }
    });
  });
});
