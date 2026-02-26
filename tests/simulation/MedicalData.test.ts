import { describe, it, expect } from 'vitest';
import {
  COMPLAINTS, DIAGNOSES, TEST_DEFINITIONS, ALL_COMPLAINT_NAMES,
  pickComplaint, pickDiagnosis, triagePriorityFromSeverity, randBetween,
} from '../../src/simulation/medical/MedicalData';

describe('MedicalData', () => {
  it('has 11 complaints', () => {
    expect(ALL_COMPLAINT_NAMES.length).toBe(11);
  });

  it('all complaints reference valid test types', () => {
    for (const complaint of Object.values(COMPLAINTS)) {
      for (const test of [...complaint.requiredTests, ...complaint.optionalTests]) {
        expect(TEST_DEFINITIONS[test]).toBeDefined();
      }
    }
  });

  it('all complaints reference valid diagnoses', () => {
    for (const complaint of Object.values(COMPLAINTS)) {
      expect(complaint.possibleDiagnoses.length).toBeGreaterThan(0);
      for (const diagName of complaint.possibleDiagnoses) {
        expect(DIAGNOSES[diagName]).toBeDefined();
      }
    }
  });

  it('has 5 test types', () => {
    expect(Object.keys(TEST_DEFINITIONS).length).toBe(5);
  });

  it('test durations are valid', () => {
    for (const test of Object.values(TEST_DEFINITIONS)) {
      expect(test.minMinutes).toBeGreaterThan(0);
      expect(test.maxMinutes).toBeGreaterThanOrEqual(test.minMinutes);
    }
  });

  it('diagnosis treatment durations are valid', () => {
    for (const diag of Object.values(DIAGNOSES)) {
      expect(diag.treatmentMinMinutes).toBeGreaterThan(0);
      expect(diag.treatmentMaxMinutes).toBeGreaterThanOrEqual(diag.treatmentMinMinutes);
    }
  });

  it('pickComplaint returns a valid complaint', () => {
    const complaint = pickComplaint();
    expect(ALL_COMPLAINT_NAMES).toContain(complaint.name);
  });

  it('pickDiagnosis returns a diagnosis for the complaint', () => {
    const complaint = COMPLAINTS['Chest Pain'];
    const diag = pickDiagnosis(complaint);
    expect(complaint.possibleDiagnoses).toContain(diag.name);
  });

  it('triagePriorityFromSeverity maps correctly', () => {
    expect(triagePriorityFromSeverity('severe')).toBe(1);
    expect(triagePriorityFromSeverity('moderate')).toBe(3);
    expect(triagePriorityFromSeverity('minor')).toBe(5);
  });

  it('randBetween returns values in range', () => {
    for (let i = 0; i < 100; i++) {
      const val = randBetween(5, 10);
      expect(val).toBeGreaterThanOrEqual(5);
      expect(val).toBeLessThanOrEqual(10);
    }
  });
});
