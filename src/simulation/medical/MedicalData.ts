// ── Test Types ──────────────────────────────────────────────────────────────

import { DeviceType } from '../devices/DeviceType';

export type TestType = 'blood_work' | 'xray' | 'ct_scan' | 'urinalysis' | 'ecg';

export interface TestDefinition {
  type: TestType;
  label: string;
  /** Min duration in game-minutes */
  minMinutes: number;
  /** Max duration in game-minutes */
  maxMinutes: number;
  /** Which room type the test is performed in */
  location: 'lab' | 'imaging';
  /** Whether a device is required */
  requiresDevice: boolean;
  /** Which device category handles this test */
  deviceType?: DeviceType;
  /** Sub-type for devices with variants (e.g. 'xray' | 'ct_scan' for ImagingMachine) */
  deviceSubType?: string;
}

export const TEST_DEFINITIONS: Record<TestType, TestDefinition> = {
  blood_work:  { type: 'blood_work',  label: 'Blood Work',  minMinutes: 30, maxMinutes: 60,  location: 'lab',     requiresDevice: true, deviceType: DeviceType.LabAnalyzer },
  xray:        { type: 'xray',        label: 'X-Ray',       minMinutes: 15, maxMinutes: 45,  location: 'imaging', requiresDevice: true, deviceType: DeviceType.ImagingMachine, deviceSubType: 'xray' },
  ct_scan:     { type: 'ct_scan',     label: 'CT Scan',     minMinutes: 45, maxMinutes: 90,  location: 'imaging', requiresDevice: true, deviceType: DeviceType.ImagingMachine, deviceSubType: 'ct_scan' },
  urinalysis:  { type: 'urinalysis',  label: 'Urinalysis',  minMinutes: 60, maxMinutes: 90,  location: 'lab',     requiresDevice: true, deviceType: DeviceType.LabAnalyzer },
  ecg:         { type: 'ecg',         label: 'ECG',         minMinutes: 5,  maxMinutes: 10,  location: 'lab',     requiresDevice: true, deviceType: DeviceType.LabAnalyzer },
};

// ── Complaints ──────────────────────────────────────────────────────────────

export type ComplaintName =
  | 'Chest Pain' | 'Abdominal Pain' | 'Headache' | 'Fracture'
  | 'Fever' | 'Shortness of Breath' | 'Laceration' | 'Back Pain'
  | 'Dizziness' | 'Allergic Reaction' | 'Stroke';

export type SeverityLevel = 'minor' | 'moderate' | 'severe';

export type ESILevel = 1 | 2 | 3 | 4 | 5;

export interface ComplaintDefinition {
  name: ComplaintName;
  severity: SeverityLevel;
  esiLevel: ESILevel;
  requiredTests: TestType[];
  optionalTests: TestType[];
  examMinMinutes: number;
  examMaxMinutes: number;
  triageMinutes: number;
  possibleDiagnoses: DiagnosisName[];
}

export const COMPLAINTS: Record<ComplaintName, ComplaintDefinition> = {
  'Chest Pain': {
    name: 'Chest Pain', severity: 'severe', esiLevel: 2,
    requiredTests: ['blood_work', 'ecg'], optionalTests: ['ct_scan'],
    examMinMinutes: 30, examMaxMinutes: 45, triageMinutes: 3,
    possibleDiagnoses: ['Angina', 'Myocardial Infarction'],
  },
  'Abdominal Pain': {
    name: 'Abdominal Pain', severity: 'moderate', esiLevel: 3,
    requiredTests: ['blood_work'], optionalTests: ['ct_scan'],
    examMinMinutes: 20, examMaxMinutes: 30, triageMinutes: 5,
    possibleDiagnoses: ['Appendicitis', 'Gastritis'],
  },
  'Headache': {
    name: 'Headache', severity: 'minor', esiLevel: 4,
    requiredTests: [], optionalTests: ['ct_scan'],
    examMinMinutes: 15, examMaxMinutes: 25, triageMinutes: 5,
    possibleDiagnoses: ['Migraine', 'Tension Headache'],
  },
  'Fracture': {
    name: 'Fracture', severity: 'moderate', esiLevel: 3,
    requiredTests: ['xray'], optionalTests: [],
    examMinMinutes: 20, examMaxMinutes: 30, triageMinutes: 4,
    possibleDiagnoses: ['Simple Fracture', 'Compound Fracture'],
  },
  'Fever': {
    name: 'Fever', severity: 'moderate', esiLevel: 3,
    requiredTests: ['blood_work', 'urinalysis'], optionalTests: [],
    examMinMinutes: 20, examMaxMinutes: 30, triageMinutes: 5,
    possibleDiagnoses: ['Viral Infection', 'UTI'],
  },
  'Shortness of Breath': {
    name: 'Shortness of Breath', severity: 'severe', esiLevel: 2,
    requiredTests: ['blood_work', 'xray'], optionalTests: ['ct_scan'],
    examMinMinutes: 25, examMaxMinutes: 40, triageMinutes: 3,
    possibleDiagnoses: ['Pneumonia', 'Asthma Exacerbation', 'Pulmonary Embolism'],
  },
  'Laceration': {
    name: 'Laceration', severity: 'minor', esiLevel: 4,
    requiredTests: [], optionalTests: [],
    examMinMinutes: 15, examMaxMinutes: 25, triageMinutes: 4,
    possibleDiagnoses: ['Minor Laceration', 'Deep Laceration'],
  },
  'Back Pain': {
    name: 'Back Pain', severity: 'minor', esiLevel: 4,
    requiredTests: [], optionalTests: ['xray'],
    examMinMinutes: 15, examMaxMinutes: 25, triageMinutes: 5,
    possibleDiagnoses: ['Muscle Strain', 'Herniated Disc'],
  },
  'Dizziness': {
    name: 'Dizziness', severity: 'minor', esiLevel: 4,
    requiredTests: ['blood_work'], optionalTests: [],
    examMinMinutes: 15, examMaxMinutes: 25, triageMinutes: 5,
    possibleDiagnoses: ['Vertigo', 'Anemia'],
  },
  'Allergic Reaction': {
    name: 'Allergic Reaction', severity: 'severe', esiLevel: 2,
    requiredTests: ['blood_work'], optionalTests: [],
    examMinMinutes: 15, examMaxMinutes: 25, triageMinutes: 3,
    possibleDiagnoses: ['Mild Allergic Reaction', 'Anaphylaxis'],
  },
  'Stroke': {
    name: 'Stroke', severity: 'severe', esiLevel: 1,
    requiredTests: ['ct_scan'], optionalTests: [],
    examMinMinutes: 10, examMaxMinutes: 20, triageMinutes: 2,
    possibleDiagnoses: ['Ischemic Stroke', 'Hemorrhagic Stroke'],
  },
};

export const ALL_COMPLAINT_NAMES = Object.keys(COMPLAINTS) as ComplaintName[];

// ── Diagnoses ───────────────────────────────────────────────────────────────

export type DiagnosisName =
  | 'Angina' | 'Myocardial Infarction' | 'Appendicitis' | 'Gastritis'
  | 'Migraine' | 'Tension Headache' | 'Simple Fracture' | 'Compound Fracture'
  | 'Viral Infection' | 'UTI' | 'Pneumonia' | 'Asthma Exacerbation'
  | 'Pulmonary Embolism' | 'Minor Laceration' | 'Deep Laceration'
  | 'Muscle Strain' | 'Herniated Disc' | 'Vertigo' | 'Anemia'
  | 'Mild Allergic Reaction' | 'Anaphylaxis'
  | 'Ischemic Stroke' | 'Hemorrhagic Stroke';

export type TreatmentType = 'medication' | 'procedure' | 'observation' | 'surgery';

export interface DiagnosisDefinition {
  name: DiagnosisName;
  treatment: TreatmentType;
  treatmentMinMinutes: number;
  treatmentMaxMinutes: number;
  requiresPharmacy: boolean;
  requiresICU?: boolean;
  icuMinMinutes?: number;
  icuMaxMinutes?: number;
  requiresInfusionPump?: boolean;
}

export const DIAGNOSES: Record<DiagnosisName, DiagnosisDefinition> = {
  'Angina':                 { name: 'Angina',                 treatment: 'medication',  treatmentMinMinutes: 60,  treatmentMaxMinutes: 120, requiresPharmacy: true },
  'Myocardial Infarction':  { name: 'Myocardial Infarction',  treatment: 'surgery',     treatmentMinMinutes: 90,  treatmentMaxMinutes: 180, requiresPharmacy: true, requiresICU: true, icuMinMinutes: 360, icuMaxMinutes: 480 },
  'Appendicitis':           { name: 'Appendicitis',           treatment: 'surgery',     treatmentMinMinutes: 60,  treatmentMaxMinutes: 120, requiresPharmacy: true, requiresICU: true, icuMinMinutes: 180, icuMaxMinutes: 300 },
  'Gastritis':              { name: 'Gastritis',              treatment: 'medication',  treatmentMinMinutes: 20,  treatmentMaxMinutes: 45,  requiresPharmacy: true },
  'Migraine':               { name: 'Migraine',               treatment: 'medication',  treatmentMinMinutes: 20,  treatmentMaxMinutes: 45,  requiresPharmacy: true },
  'Tension Headache':       { name: 'Tension Headache',       treatment: 'observation', treatmentMinMinutes: 30,  treatmentMaxMinutes: 60,  requiresPharmacy: false },
  'Simple Fracture':        { name: 'Simple Fracture',        treatment: 'procedure',   treatmentMinMinutes: 30,  treatmentMaxMinutes: 60,  requiresPharmacy: true },
  'Compound Fracture':      { name: 'Compound Fracture',      treatment: 'surgery',     treatmentMinMinutes: 90,  treatmentMaxMinutes: 180, requiresPharmacy: true, requiresICU: true, icuMinMinutes: 180, icuMaxMinutes: 300 },
  'Viral Infection':        { name: 'Viral Infection',        treatment: 'medication',  treatmentMinMinutes: 20,  treatmentMaxMinutes: 40,  requiresPharmacy: true },
  'UTI':                    { name: 'UTI',                    treatment: 'medication',  treatmentMinMinutes: 15,  treatmentMaxMinutes: 30,  requiresPharmacy: true },
  'Pneumonia':              { name: 'Pneumonia',              treatment: 'medication',  treatmentMinMinutes: 60,  treatmentMaxMinutes: 120, requiresPharmacy: true, requiresICU: true, icuMinMinutes: 240, icuMaxMinutes: 360 },
  'Asthma Exacerbation':    { name: 'Asthma Exacerbation',    treatment: 'medication',  treatmentMinMinutes: 60,  treatmentMaxMinutes: 120, requiresPharmacy: true },
  'Pulmonary Embolism':     { name: 'Pulmonary Embolism',     treatment: 'surgery',     treatmentMinMinutes: 90,  treatmentMaxMinutes: 180, requiresPharmacy: true, requiresICU: true, icuMinMinutes: 240, icuMaxMinutes: 420 },
  'Minor Laceration':       { name: 'Minor Laceration',       treatment: 'procedure',   treatmentMinMinutes: 20,  treatmentMaxMinutes: 35,  requiresPharmacy: false },
  'Deep Laceration':        { name: 'Deep Laceration',        treatment: 'procedure',   treatmentMinMinutes: 30,  treatmentMaxMinutes: 60,  requiresPharmacy: true },
  'Muscle Strain':          { name: 'Muscle Strain',          treatment: 'observation', treatmentMinMinutes: 30,  treatmentMaxMinutes: 60,  requiresPharmacy: false },
  'Herniated Disc':         { name: 'Herniated Disc',         treatment: 'medication',  treatmentMinMinutes: 30,  treatmentMaxMinutes: 60,  requiresPharmacy: true },
  'Vertigo':                { name: 'Vertigo',                treatment: 'medication',  treatmentMinMinutes: 20,  treatmentMaxMinutes: 40,  requiresPharmacy: true },
  'Anemia':                 { name: 'Anemia',                 treatment: 'medication',  treatmentMinMinutes: 30,  treatmentMaxMinutes: 60,  requiresPharmacy: true },
  'Mild Allergic Reaction': { name: 'Mild Allergic Reaction', treatment: 'medication',  treatmentMinMinutes: 60,  treatmentMaxMinutes: 120, requiresPharmacy: true },
  'Anaphylaxis':            { name: 'Anaphylaxis',            treatment: 'medication',  treatmentMinMinutes: 60,  treatmentMaxMinutes: 180, requiresPharmacy: true, requiresICU: true, icuMinMinutes: 180, icuMaxMinutes: 300, requiresInfusionPump: true },
  'Ischemic Stroke':        { name: 'Ischemic Stroke',        treatment: 'medication',  treatmentMinMinutes: 60,  treatmentMaxMinutes: 120, requiresPharmacy: true, requiresICU: true, icuMinMinutes: 240, icuMaxMinutes: 480, requiresInfusionPump: true },
  'Hemorrhagic Stroke':     { name: 'Hemorrhagic Stroke',     treatment: 'surgery',     treatmentMinMinutes: 90,  treatmentMaxMinutes: 180, requiresPharmacy: false, requiresICU: true, icuMinMinutes: 360, icuMaxMinutes: 720 },
};

// ── Helpers ─────────────────────────────────────────────────────────────────

/** Random integer in [min, max] inclusive */
export function randBetween(min: number, max: number): number {
  return min + Math.floor(Math.random() * (max - min + 1));
}

/** Pick a random complaint weighted by the provided distribution */
export function pickComplaint(distribution?: Partial<Record<ComplaintName, number>>): ComplaintDefinition {
  if (distribution) {
    const entries = Object.entries(distribution) as [ComplaintName, number][];
    const total = entries.reduce((sum, [, w]) => sum + w, 0);
    let roll = Math.random() * total;
    for (const [name, weight] of entries) {
      roll -= weight;
      if (roll <= 0) return COMPLAINTS[name];
    }
  }
  // Uniform random
  const names = ALL_COMPLAINT_NAMES;
  return COMPLAINTS[names[Math.floor(Math.random() * names.length)]];
}

/** Pick a random diagnosis from a complaint */
export function pickDiagnosis(complaint: ComplaintDefinition): DiagnosisDefinition {
  const names = complaint.possibleDiagnoses;
  const name = names[Math.floor(Math.random() * names.length)];
  return DIAGNOSES[name];
}

/** Calculate triage priority: 1 (highest) to 5 (lowest) */
export function triagePriorityFromSeverity(severity: SeverityLevel): number {
  switch (severity) {
    case 'severe': return 1;
    case 'moderate': return 3;
    case 'minor': return 5;
  }
}
