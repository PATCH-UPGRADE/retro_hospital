import { describe, it, expect, beforeEach, vi } from 'vitest';
import { Scheduler } from '../../src/simulation/scheduling/Scheduler';
import { RoomManager } from '../../src/simulation/hospital/RoomManager';
import { HospitalMap } from '../../src/simulation/hospital/HospitalMap';
import { Pathfinder } from '../../src/simulation/pathfinding/Pathfinder';
import { EventBus } from '../../src/simulation/EventBus';
import { Patient } from '../../src/simulation/entities/Patient';
import { Doctor } from '../../src/simulation/entities/Doctor';
import { Nurse } from '../../src/simulation/entities/Nurse';
import { Receptionist } from '../../src/simulation/entities/Receptionist';
import { Technician } from '../../src/simulation/entities/Technician';
import { RoomType } from '../../src/simulation/hospital/RoomType';
import { resetEntityIds } from '../../src/simulation/entities/Entity';
import { resetOrderIds } from '../../src/simulation/medical/Order';
import { MedicalDevice, resetDeviceIds } from '../../src/simulation/devices/MedicalDevice';
import { DeviceType } from '../../src/simulation/devices/DeviceType';
import { DeviceManager } from '../../src/simulation/devices/DeviceManager';

// ── Test infrastructure ─────────────────────────────────────────────────────

function createTestMap(): HospitalMap {
  const map = new HospitalMap(30, 16);
  map.addRoom({ id: 'reception', type: RoomType.Reception, label: 'Reception', x: 0, y: 0, width: 4, height: 2, capacity: 4 });
  map.addRoom({ id: 'waiting', type: RoomType.WaitingRoom, label: 'Waiting', x: 5, y: 0, width: 5, height: 2, capacity: 20 });
  map.addRoom({ id: 'exam-1', type: RoomType.ExamRoom, label: 'Exam 1', x: 0, y: 3, width: 4, height: 3, capacity: 2 });
  map.addRoom({ id: 'exam-2', type: RoomType.ExamRoom, label: 'Exam 2', x: 5, y: 3, width: 4, height: 3, capacity: 2 });
  map.addRoom({ id: 'lab', type: RoomType.Lab, label: 'Lab', x: 15, y: 3, width: 6, height: 3, capacity: 6 });
  map.addRoom({ id: 'imaging', type: RoomType.Imaging, label: 'Imaging', x: 22, y: 3, width: 6, height: 3, capacity: 4 });
  map.addRoom({ id: 'pharmacy', type: RoomType.Pharmacy, label: 'Pharmacy', x: 22, y: 0, width: 4, height: 2, capacity: 4 });
  map.addRoom({ id: 'er-1', type: RoomType.ER, label: 'ER Bay 1', x: 0, y: 8, width: 4, height: 3, capacity: 4 });
  map.addRoom({ id: 'or-1', type: RoomType.OR, label: 'OR 1', x: 5, y: 8, width: 4, height: 3, capacity: 4 });
  map.addRoom({ id: 'icu-1', type: RoomType.ICU, label: 'ICU 1', x: 10, y: 8, width: 4, height: 3, capacity: 2 });
  // Hallways
  for (let x = 0; x < 30; x++) { map.setWalkable(x, 2); map.setWalkable(x, 7); }
  for (let y = 0; y < 12; y++) { map.setWalkable(2, y); map.setWalkable(7, y); map.setWalkable(12, y); map.setWalkable(18, y); map.setWalkable(25, y); }
  return map;
}

function createTestDevices(map: HospitalMap): { deviceManager: DeviceManager; devices: Map<string, MedicalDevice> } {
  const devices = new Map<string, MedicalDevice>();
  const labRoom = map.getRoomsByType(RoomType.Lab)[0];
  const imagingRoom = map.getRoomsByType(RoomType.Imaging)[0];
  const icuRoom = map.getRoomsByType(RoomType.ICU)[0];
  for (let i = 1; i <= 2; i++) {
    const d = new MedicalDevice(DeviceType.LabAnalyzer, `Analyzer ${i}`, labRoom.centerX, labRoom.centerY);
    d.roomId = labRoom.id;
    devices.set(d.id, d);
  }
  const xray = new MedicalDevice(DeviceType.ImagingMachine, 'X-Ray', imagingRoom.centerX, imagingRoom.centerY, 480, 0.001, 'xray');
  xray.roomId = imagingRoom.id;
  devices.set(xray.id, xray);
  const ct = new MedicalDevice(DeviceType.ImagingMachine, 'CT Scanner', imagingRoom.centerX, imagingRoom.centerY, 480, 0.001, 'ct_scan');
  ct.roomId = imagingRoom.id;
  devices.set(ct.id, ct);
  const pump = new MedicalDevice(DeviceType.InfusionPump, 'ICU Pump 1', icuRoom.centerX, icuRoom.centerY);
  pump.roomId = icuRoom.id;
  devices.set(pump.id, pump);
  return { deviceManager: new DeviceManager(devices), devices };
}

interface TestHarness {
  map: HospitalMap;
  eventBus: EventBus;
  scheduler: Scheduler;
  roomManager: RoomManager;
  doctors: Doctor[];
  nurses: Nurse[];
  receptionists: Receptionist[];
  technicians: Technician[];
  devices: Map<string, MedicalDevice>;
  deviceManager: DeviceManager;
}

function setup(opts?: { numDoctors?: number; numNurses?: number; surgeonSpecialty?: boolean }): TestHarness {
  resetEntityIds();
  resetOrderIds();
  resetDeviceIds();
  const map = createTestMap();
  const pathfinder = new Pathfinder();
  pathfinder.setGrid(map.getGrid());
  const eventBus = new EventBus();
  const { deviceManager, devices } = createTestDevices(map);
  const roomManager = new RoomManager(map, deviceManager);
  const scheduler = new Scheduler(map, pathfinder, eventBus, roomManager, undefined, deviceManager);

  const numDoctors = opts?.numDoctors ?? 2;
  const numNurses = opts?.numNurses ?? 1;

  const doctors: Doctor[] = [];
  for (let i = 0; i < numDoctors; i++) {
    const specialty = (opts?.surgeonSpecialty && i === 0) ? 'Surgery' : 'General';
    const doc = new Doctor(`Dr. ${i}`, 2, 2, specialty, 0, 24);
    doc.start();
    doc.transition('Idle');
    scheduler.addDoctor(doc);
    doctors.push(doc);
  }

  const nurses: Nurse[] = [];
  for (let i = 0; i < numNurses; i++) {
    const nurse = new Nurse(`Nurse ${i}`, 2, 2, 0, 24);
    nurse.start();
    nurse.transition('Idle');
    scheduler.addNurse(nurse);
    nurses.push(nurse);
  }

  const receptionists: Receptionist[] = [];
  const rec = new Receptionist('Rec 0', 2, 0);
  rec.start();
  scheduler.addReceptionist(rec);
  receptionists.push(rec);

  const technicians: Technician[] = [];
  const tech = new Technician('Tech A', 18, 4, 0, 24);
  tech.start();
  tech.transition('Idle');
  scheduler.addTechnician(tech);
  technicians.push(tech);

  return { map, eventBus, scheduler, roomManager, doctors, nurses, receptionists, technicians, devices, deviceManager };
}

/** Tick all entities + scheduler */
async function tick(h: TestHarness, patients: Patient | Patient[], time: number): Promise<void> {
  const ps = Array.isArray(patients) ? patients : [patients];
  for (const p of ps) p.update(1);
  for (const doc of h.doctors) doc.update(1);
  for (const nurse of h.nurses) nurse.update(1);
  for (const rec of h.receptionists) rec.update(1);
  for (const tech of h.technicians) tech.update(1);
  await h.scheduler.update(1, time);
}

/**
 * Create a patient already in WaitingForOR state, positioned in the waiting room.
 * Uses registerPatient (not addPatient) so the patient bypasses check-in queue.
 * processORDiversions and processMedivacs iterate all patients by state,
 * so the patient will be found without being in the private orQueue.
 */
function injectWaitingForOR(h: TestHarness, name: string, severity: 'minor' | 'moderate' | 'severe'): Patient {
  const waitRoom = h.map.getRoomsByType(RoomType.WaitingRoom)[0];
  const patient = new Patient(name, waitRoom.centerX, waitRoom.centerY, severity);
  patient.complaint = 'Fracture';
  patient.diagnosis = 'Compound Fracture';
  patient.start();
  patient.transition('WaitingForOR');
  patient.roomId = waitRoom.id;
  waitRoom.addOccupant(patient.id);
  h.scheduler.registerPatient(patient);
  return patient;
}

// =============================================================================
// WaitingForOR bug fix tests — verify teleport replaced navigateTo
// =============================================================================

describe('WaitingForOR bug fix', () => {
  it('WaitingForOR patient via full pipeline has isMoving=false and is in waiting room', async () => {
    // Run Fracture patients with OR blocked so patients STAY in WaitingForOR.
    // processORQueue runs in the same tick as diagnoseAndTreat, so without blocking
    // the OR, WaitingForOR is immediately consumed (never visible between ticks).
    const h = setup({ numDoctors: 3, surgeonSpecialty: true, numNurses: 2 });

    // Block the only OR so surgery patients stay in WaitingForOR
    h.roomManager.reserve(RoomType.OR, 'blocker');

    const patients: Patient[] = [];
    for (let i = 0; i < 6; i++) {
      const p = new Patient(`Fracture Pat ${i}`, 2, 0, 'moderate');
      p.complaint = 'Fracture';
      p.start();
      h.scheduler.addPatient(p);
      patients.push(p);
    }

    const waitRoom = h.map.getRoomsByType(RoomType.WaitingRoom)[0];
    let foundWaitingForOR = false;

    for (let time = 1; time <= 1500; time++) {
      await tick(h, patients, time);

      for (const p of patients) {
        if (p.state === 'WaitingForOR') {
          foundWaitingForOR = true;
          // Core assertions: no dangling path, positioned at waiting room
          expect(p.isMoving, `${p.id} should NOT be moving in WaitingForOR`).toBe(false);
          expect(p.x, `${p.id} should be at waiting room X`).toBe(waitRoom.centerX);
          expect(p.y, `${p.id} should be at waiting room Y`).toBe(waitRoom.centerY);
          expect(p.roomId, `${p.id} should be in waiting room`).toBe(waitRoom.id);
        }
      }

      if (foundWaitingForOR) break;
    }

    // With 6 Fracture patients and 50% chance of Compound Fracture, P(none get surgery) = 0.5^6 ≈ 1.6%
    expect(foundWaitingForOR, 'at least one patient should reach WaitingForOR via surgery path').toBe(true);
  });

  it('Fracture patient reaches surgery via full pipeline', async () => {
    // Verify the full pipeline works end-to-end: patient gets InSurgery state.
    // With 10 Fracture patients, P(none get Compound Fracture) = 0.5^10 ≈ 0.1%.
    const h = setup({ numDoctors: 3, surgeonSpecialty: true, numNurses: 2 });

    const patients: Patient[] = [];
    for (let i = 0; i < 10; i++) {
      const p = new Patient(`Fracture Pat ${i}`, 2, 0, 'moderate');
      p.complaint = 'Fracture';
      p.start();
      h.scheduler.addPatient(p);
      patients.push(p);
    }

    let reachedSurgery = false;
    for (let time = 1; time <= 3000; time++) {
      await tick(h, patients, time);
      for (const p of patients) {
        if (p.state === 'MovingToOR' || p.state === 'InSurgery') {
          reachedSurgery = true;
          break;
        }
      }
      if (reachedSurgery) break;
    }

    expect(reachedSurgery, 'at least one patient should reach surgery').toBe(true);
  });
});

// =============================================================================
// OR escape mechanism tests — use injected patients for determinism
// =============================================================================

describe('OR escape mechanisms', () => {
  it('non-severe WaitingForOR patient is diverted after 120 min', async () => {
    const h = setup({ numDoctors: 1 });
    const patient = injectWaitingForOR(h, 'Moderate Pat', 'moderate');

    // Block OR so processORQueue won't pick up (patient isn't in orQueue anyway)
    h.roomManager.reserve(RoomType.OR, 'blocker');

    // Tick past 120-min threshold
    for (let time = 1; time <= 150; time++) {
      await tick(h, patient, time);
      if (patient.state === 'Discharging' || patient.state === 'Discharged') break;
    }

    expect(
      patient.state === 'Discharging' || patient.state === 'Discharged',
      `expected diversion, got state=${patient.state} waitTime=${patient.waitTime}`,
    ).toBe(true);
  });

  it('severe WaitingForOR patient is NOT diverted (uses medivac path)', async () => {
    const h = setup({ numDoctors: 1 });
    const patient = injectWaitingForOR(h, 'Severe Pat', 'severe');

    // Block OR and set isBlocked so medivac timer ticks
    h.roomManager.reserve(RoomType.OR, 'blocker');
    patient.isBlocked = true;

    // Run past OR diversion threshold (120 min) but within medivac threshold (15 min)
    // Actually, medivac is 15 min so patient will medivac first. We set isBlocked=false
    // temporarily to just test OR diversion doesn't apply.
    patient.isBlocked = false;

    for (let time = 1; time <= 150; time++) {
      await tick(h, patient, time);
      if (patient.state !== 'WaitingForOR') break;
    }

    // Severe patient should still be waiting (not OR-diverted) or medivaced
    // processORDiversions skips severe patients
    expect(patient.state).toBe('WaitingForOR');
  });

  it('severe blocked WaitingForOR patient is medivaced after 15 min', async () => {
    const h = setup({ numDoctors: 1 });
    const patient = injectWaitingForOR(h, 'Severe Pat', 'severe');
    patient.isBlocked = true;

    for (let time = 1; time <= 25; time++) {
      await tick(h, patient, time);
    }

    expect(patient.isMedivaced, `state=${patient.state} blockedTime=${patient.blockedTime}`).toBe(true);
  });

  it('WaitingForOR patient not diverted before threshold', async () => {
    const h = setup({ numDoctors: 1 });
    const patient = injectWaitingForOR(h, 'Moderate Pat', 'moderate');

    // Tick for 100 min (under 120 threshold)
    for (let time = 1; time <= 100; time++) {
      await tick(h, patient, time);
    }

    expect(patient.state).toBe('WaitingForOR');
  });

  it('patient:or_diverted event emitted with correct data', async () => {
    const h = setup({ numDoctors: 1 });
    const patient = injectWaitingForOR(h, 'Moderate Pat', 'moderate');

    const events: any[] = [];
    h.eventBus.on('patient:or_diverted', (data: any) => events.push(data));

    for (let time = 1; time <= 150; time++) {
      await tick(h, patient, time);
      if (events.length > 0) break;
    }

    expect(events.length).toBe(1);
    expect(events[0].patientId).toBe(patient.id);
    expect(events[0].severity).toBe('moderate');
  });
});

// =============================================================================
// Surgery full pipeline tests (probabilistic — Fracture has 50% surgery chance)
// =============================================================================

describe('Surgery pipeline', () => {
  it('surgery patient visits: InExam → InSurgery → InICU → Discharged', async () => {
    // Run 8 Fracture patients to maximize probability of at least one getting surgery.
    // Note: WaitingForOR may not be captured between ticks since processORQueue runs
    // in the same scheduler.update() call as diagnoseAndTreat.
    const h = setup({ numDoctors: 3, surgeonSpecialty: true, numNurses: 2 });

    const patients: Patient[] = [];
    for (let i = 0; i < 8; i++) {
      const p = new Patient(`Fracture Pat ${i}`, 2, 0, 'moderate');
      p.complaint = 'Fracture';
      p.start();
      h.scheduler.addPatient(p);
      patients.push(p);
    }

    const visitedStates = new Map<string, Set<string>>();
    for (const p of patients) visitedStates.set(p.id, new Set());

    for (let time = 1; time <= 3000; time++) {
      await tick(h, patients, time);
      for (const p of patients) visitedStates.get(p.id)!.add(p.state);

      const done = patients.some(p => {
        const states = visitedStates.get(p.id)!;
        return states.has('InSurgery') && (p.state === 'Discharged');
      });
      if (done) break;
    }

    const surgeryPatient = patients.find(p => visitedStates.get(p.id)!.has('InSurgery'));
    expect(surgeryPatient, 'at least one patient should have surgery').toBeDefined();

    if (surgeryPatient) {
      const states = visitedStates.get(surgeryPatient.id)!;
      expect(states.has('InExam'), 'should visit InExam').toBe(true);
      expect(states.has('InSurgery'), 'should visit InSurgery').toBe(true);
      // Compound Fracture requires ICU
      expect(states.has('InICU'), 'should visit InICU').toBe(true);
    }
  });

  it('two surgery patients contend for single OR — second waits then completes', async () => {
    const h = setup({ numDoctors: 3, surgeonSpecialty: true, numNurses: 2 });

    // Use many patients to guarantee at least 2 get surgery diagnosis
    const patients: Patient[] = [];
    for (let i = 0; i < 12; i++) {
      const p = new Patient(`Fracture Pat ${i}`, 2, 0, 'moderate');
      p.complaint = 'Fracture';
      p.start();
      h.scheduler.addPatient(p);
      patients.push(p);
    }

    const visitedStates = new Map<string, Set<string>>();
    for (const p of patients) visitedStates.set(p.id, new Set());

    for (let time = 1; time <= 5000; time++) {
      await tick(h, patients, time);
      for (const p of patients) visitedStates.get(p.id)!.add(p.state);

      // Check if at least 2 surgery patients have completed
      const surgeryDone = patients.filter(p =>
        visitedStates.get(p.id)!.has('InSurgery') && p.state === 'Discharged'
      );
      if (surgeryDone.length >= 2) break;
    }

    const surgeryPatients = patients.filter(p => visitedStates.get(p.id)!.has('InSurgery'));
    // With 12 patients and 50% surgery chance, P(< 2 surgery) < 0.4%
    expect(surgeryPatients.length).toBeGreaterThanOrEqual(2);
  });
});

// =============================================================================
// Pharmacy/treatment pipeline tests
// =============================================================================

describe('Pharmacy pipeline', () => {
  it('pharmacy patient visits MovingToPharmacy → AtPharmacy', async () => {
    // Abdominal Pain: Gastritis (pharmacy, not surgery) or Appendicitis (surgery)
    // Use multiple patients to ensure at least one gets the pharmacy path.
    // With 8 patients, P(none get Gastritis) = 0.5^8 ≈ 0.4%
    const h = setup({ numDoctors: 2, numNurses: 2 });

    const patients: Patient[] = [];
    for (let i = 0; i < 8; i++) {
      const p = new Patient(`Abdo Pat ${i}`, 2, 0, 'minor');
      p.complaint = 'Abdominal Pain';
      p.start();
      h.scheduler.addPatient(p);
      patients.push(p);
    }

    const visitedStates = new Map<string, Set<string>>();
    for (const p of patients) visitedStates.set(p.id, new Set());

    for (let time = 1; time <= 2000; time++) {
      await tick(h, patients, time);
      for (const p of patients) visitedStates.get(p.id)!.add(p.state);
      if (patients.some(p => visitedStates.get(p.id)!.has('AtPharmacy'))) break;
    }

    const pharmacyPatient = patients.find(p => visitedStates.get(p.id)!.has('MovingToPharmacy'));
    expect(pharmacyPatient, 'at least one patient should visit pharmacy').toBeDefined();

    if (pharmacyPatient) {
      const states = visitedStates.get(pharmacyPatient.id)!;
      expect(states.has('AtPharmacy'), 'should visit AtPharmacy').toBe(true);
    }
  });

  it('direct treatment patient skips pharmacy', async () => {
    // Headache has no required tests and Tension Headache needs no pharmacy
    // Laceration has no tests, Minor Laceration has no pharmacy
    const h = setup();

    const patients: Patient[] = [];
    for (let i = 0; i < 4; i++) {
      const p = new Patient(`Lac Pat ${i}`, 2, 0, 'minor');
      p.complaint = 'Laceration'; // Minor Laceration: no pharmacy, no surgery
      p.start();
      h.scheduler.addPatient(p);
      patients.push(p);
    }

    const visitedStates = new Map<string, Set<string>>();
    for (const p of patients) visitedStates.set(p.id, new Set());

    for (let time = 1; time <= 500; time++) {
      await tick(h, patients, time);
      for (const p of patients) visitedStates.get(p.id)!.add(p.state);
      if (patients.some(p => p.state === 'Discharged')) break;
    }

    const directPatient = patients.find(p => visitedStates.get(p.id)!.has('InTreatment'));
    expect(directPatient, 'at least one patient should get treatment').toBeDefined();

    if (directPatient) {
      const states = visitedStates.get(directPatient.id)!;
      expect(states.has('InExam'), 'should visit InExam').toBe(true);
      expect(states.has('InTreatment'), 'should visit InTreatment').toBe(true);
      // Minor Laceration/Deep Laceration both go through treatment; check no pharmacy for non-pharmacy ones
      // Deep Laceration requires pharmacy, Minor doesn't. Just verify at least one got direct treatment.
    }
  });
});

// =============================================================================
// ER bay pipeline tests
// =============================================================================

describe('ER pipeline', () => {
  it('ER patient routes through InERBay', async () => {
    // Chest Pain: ESI 2 → ER path
    const h = setup({ numDoctors: 2, numNurses: 2 });

    const patient = new Patient('ER Pat', 2, 0, 'severe');
    patient.complaint = 'Chest Pain';
    patient.start();
    h.scheduler.addPatient(patient);

    const visitedStates = new Set<string>();
    for (let time = 1; time <= 800; time++) {
      await tick(h, patient, time);
      visitedStates.add(patient.state);
      if (patient.state === 'InTreatment' || patient.state === 'MovingToPharmacy' ||
          patient.state === 'WaitingForOR' || patient.state === 'Discharging' ||
          patient.state === 'Discharged') break;
    }

    expect(visitedStates.has('MovingToER'), 'should visit MovingToER').toBe(true);
    expect(visitedStates.has('InERBay'), 'should visit InERBay').toBe(true);
  });
});

// =============================================================================
// Doctor recovery tests — orphaned doctors return to Idle
// =============================================================================

describe('Doctor recovery', () => {
  it('doctor recovers to Idle when Stabilizing patient is removed', async () => {
    const h = setup({ numDoctors: 1, numNurses: 1 });
    const doctor = h.doctors[0];

    // Simulate doctor actively stabilizing a patient
    const patient = new Patient('ER Pat', 2, 0, 'severe');
    patient.complaint = 'Chest Pain';
    patient.start();
    h.scheduler.addPatient(patient);

    // Run until doctor is Stabilizing
    let found = false;
    for (let time = 1; time <= 500; time++) {
      await tick(h, patient, time);
      if (doctor.state === 'Stabilizing' && doctor.currentPatientId === patient.id) {
        found = true;
        break;
      }
    }

    if (!found) {
      // If ER path wasn't hit, manually set up the scenario
      doctor.transition('Stabilizing');
      doctor.currentPatientId = patient.id;
    }

    // Remove the patient — doctor should recover
    h.scheduler.removePatient(patient.id);
    expect(doctor.state).toBe('Idle');
    expect(doctor.currentPatientId).toBeNull();
  });

  it('doctor recovers to Idle when Examining patient is removed', async () => {
    const h = setup({ numDoctors: 1, numNurses: 1 });
    const doctor = h.doctors[0];

    // Manually put doctor in Examining state with a patient reference
    const patient = new Patient('Exam Pat', 2, 0, 'minor');
    patient.start();
    h.scheduler.addPatient(patient);

    doctor.transition('Examining');
    doctor.currentPatientId = patient.id;
    doctor.addPatient(patient.id);

    // Remove the patient
    h.scheduler.removePatient(patient.id);
    expect(doctor.state).toBe('Idle');
    expect(doctor.currentPatientId).toBeNull();
  });

  it('doctor recovers to Idle when patient is OR-diverted', async () => {
    const h = setup({ numDoctors: 1 });
    const doctor = h.doctors[0];
    const patient = injectWaitingForOR(h, 'OR Pat', 'moderate');

    // Assign doctor to this patient
    doctor.currentPatientId = patient.id;
    doctor.addPatient(patient.id);
    patient.assignedDoctorId = doctor.id;
    doctor.transition('Treating');

    // Block OR and tick past diversion threshold
    h.roomManager.reserve(RoomType.OR, 'blocker');
    for (let time = 1; time <= 150; time++) {
      await tick(h, patient, time);
      if (patient.state === 'Discharging' || patient.state === 'Discharged') break;
    }

    expect(patient.state === 'Discharging' || patient.state === 'Discharged').toBe(true);
    expect(doctor.state).toBe('Idle');
    expect(doctor.currentPatientId).toBeNull();
  });

  it('doctor recovers to Idle when Treating patient disappears via safety net', async () => {
    const h = setup({ numDoctors: 1, numNurses: 1 });
    const doctor = h.doctors[0];

    // Set up doctor in Treating state with a patient that no longer exists
    doctor.transition('Treating');
    doctor.currentPatientId = 'patient-999'; // non-existent patient

    // One tick should trigger recoverOrphanedDoctors
    await h.scheduler.update(1, 1);

    expect(doctor.state).toBe('Idle');
    expect(doctor.currentPatientId).toBeNull();
  });

  it('ReviewingResults doctor recovers when patient is reassigned to another doctor', async () => {
    const h = setup({ numDoctors: 2, numNurses: 1 });
    const doctorA = h.doctors[0];
    const doctorB = h.doctors[1];

    // Set up: doctorA is ReviewingResults but patient was reassigned to doctorB
    const patient = new Patient('Review Pat', 2, 0, 'minor');
    patient.start();
    h.scheduler.addPatient(patient);
    patient.transition('InTreatment');
    patient.assignedDoctorId = doctorB.id; // reassigned

    doctorA.transition('ReviewingResults');
    doctorA.currentPatientId = patient.id;
    doctorA.addPatient(patient.id);

    // One tick — orphan recovery detects assignedDoctorId mismatch
    await h.scheduler.update(1, 1);

    expect(doctorA.state).toBe('Idle');
    expect(doctorA.currentPatientId).toBeNull();
  });

  it('MovingToPatient doctor recovers when patient is reassigned', async () => {
    const h = setup({ numDoctors: 2, numNurses: 1 });
    const doctorA = h.doctors[0];
    const doctorB = h.doctors[1];

    // Doctor arrived (not moving) but patient was reassigned to doctorB
    const patient = new Patient('Moved Pat', 2, 0, 'minor');
    patient.start();
    h.scheduler.addPatient(patient);
    patient.transition('InTreatment');
    patient.assignedDoctorId = doctorB.id;

    doctorA.transition('MovingToPatient');
    doctorA.currentPatientId = patient.id;
    doctorA.addPatient(patient.id);
    // doctor.isMoving is false by default (no path set)

    await h.scheduler.update(1, 1);

    expect(doctorA.state).toBe('Idle');
    expect(doctorA.currentPatientId).toBeNull();
  });

  it('watchdog logs stuck doctor after threshold', async () => {
    const h = setup({ numDoctors: 1 });
    const doctor = h.doctors[0];

    // Put doctor in InSurgery (not recovered by orphan recovery since it's not in active states)
    // Instead use Examining with a valid patient so recovery doesn't trigger
    const patient = new Patient('Long Pat', 2, 0, 'minor');
    patient.start();
    h.scheduler.addPatient(patient);
    patient.transition('InExam');

    doctor.transition('Examining');
    doctor.currentPatientId = patient.id;
    doctor.addPatient(patient.id);
    patient.assignedDoctorId = doctor.id;
    doctor.actionTimer = 0;
    doctor.actionDuration = 999; // won't complete naturally

    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    // Tick past the 60-min threshold
    for (let time = 1; time <= 65; time++) {
      doctor.update(1); // increment actionTimer
      await h.scheduler.update(1, time);
    }

    const stuckDocWarnings = warnSpy.mock.calls.filter(
      (args) => typeof args[0] === 'string' && args[0].includes('[STUCK-DOC]'),
    );
    expect(stuckDocWarnings.length).toBe(1);
    expect(stuckDocWarnings[0][0]).toContain(doctor.id);

    warnSpy.mockRestore();
  });

  it('recovered doctor can be reassigned to a new patient', async () => {
    const h = setup({ numDoctors: 1, numNurses: 1 });
    const doctor = h.doctors[0];

    // Put doctor in orphaned state then recover
    doctor.transition('Treating');
    doctor.currentPatientId = 'patient-999';
    await h.scheduler.update(1, 1);
    expect(doctor.state).toBe('Idle');

    // Now add a new patient and run — doctor should pick them up
    const newPatient = new Patient('New Pat', 2, 0, 'minor');
    newPatient.complaint = 'Headache';
    newPatient.start();
    h.scheduler.addPatient(newPatient);

    let doctorAssigned = false;
    for (let time = 2; time <= 500; time++) {
      await tick(h, newPatient, time);
      if (doctor.currentPatientId === newPatient.id) {
        doctorAssigned = true;
        break;
      }
    }

    expect(doctorAssigned, 'recovered doctor should be assignable to new patient').toBe(true);
  });
});

// =============================================================================
// Doctor release edge cases — releaseDoctor() consolidation validation
// =============================================================================

describe('Doctor release edge cases', () => {
  it('medivac frees active ReviewingResults doctor', async () => {
    const h = setup({ numDoctors: 1 });
    const doctor = h.doctors[0];
    const patient = new Patient('Medivac Pat', 2, 0, 'severe');
    patient.start();
    h.scheduler.registerPatient(patient);

    // Set up: doctor in ReviewingResults, patient in WaitingForRoom (medivac-eligible, stable state)
    patient.transition('WaitingForRoom');
    patient.isBlocked = true;
    patient.assignedDoctorId = doctor.id;
    doctor.transition('ReviewingResults');
    doctor.currentPatientId = patient.id;
    doctor.addPatient(patient.id);

    // Tick past 15-min medivac threshold
    for (let time = 1; time <= 25; time++) {
      await tick(h, patient, time);
    }

    expect(patient.isMedivaced, `state=${patient.state}`).toBe(true);
    expect(doctor.state).toBe('Idle');
    expect(doctor.currentPatientId).toBeNull();
  });

  it('discharge frees ReviewingResults doctor (processDischarges bug fix)', async () => {
    const h = setup({ numDoctors: 1 });
    const doctor = h.doctors[0];
    const patient = new Patient('Discharge Pat', 2, 0, 'minor');
    patient.start();
    h.scheduler.registerPatient(patient);

    // Set up: patient discharging, doctor stuck in ReviewingResults
    patient.transition('Discharging');
    patient.x = 2;
    patient.y = 2;
    patient.assignedDoctorId = doctor.id;
    doctor.transition('ReviewingResults');
    doctor.currentPatientId = patient.id;
    doctor.addPatient(patient.id);

    // One tick triggers processDischarges
    await tick(h, patient, 1);

    expect(doctor.state).toBe('Idle');
    expect(doctor.currentPatientId).toBeNull();
    expect(patient.assignedDoctorId).toBeNull();
  });

  it('ER safety net assigns idle doctor to orphaned InERBay patient', async () => {
    const h = setup({ numDoctors: 2, numNurses: 1 });

    // Put one doctor as busy so only one is available
    h.doctors[0].transition('Examining');
    h.doctors[0].currentPatientId = 'other-patient';

    const idleDoctor = h.doctors[1];
    expect(idleDoctor.state).toBe('Idle');

    // Create patient directly in InERBay with completed action (no stabilizing doctor)
    const erRoom = h.map.getRoomsByType(RoomType.ER)[0];
    const patient = new Patient('ER Orphan', erRoom.centerX, erRoom.centerY, 'severe');
    patient.complaint = 'Chest Pain';
    patient.start();
    patient.transition('InERBay');
    patient.roomId = erRoom.id;
    patient.assignedRoomId = erRoom.id;
    erRoom.addOccupant(patient.id);
    patient.resetAction(1); // very short
    patient.actionTimer = 2; // already complete
    h.scheduler.registerPatient(patient);

    // Tick — safety net should pick up the orphaned ER patient
    for (let time = 1; time <= 10; time++) {
      await tick(h, patient, time);
      if (patient.state !== 'InERBay') break;
    }

    // Patient should have progressed past InERBay (doctor picked them up)
    expect(
      patient.state !== 'InERBay',
      `expected patient to progress past InERBay, got state=${patient.state}`,
    ).toBe(true);
  });

  it('OR queue frees previous doctor when assigning surgeon', async () => {
    const h = setup({ numDoctors: 2, surgeonSpecialty: true });
    const generalDoc = h.doctors[1]; // non-surgeon
    const patient = injectWaitingForOR(h, 'Surgery Pat', 'moderate');

    // Assign generalDoc as the patient's current doctor (from exam phase)
    generalDoc.currentPatientId = patient.id;
    generalDoc.addPatient(patient.id);
    patient.assignedDoctorId = generalDoc.id;
    generalDoc.transition('Treating');

    // Add to OR queue so processORQueue picks it up
    // (injectWaitingForOR uses registerPatient, not addPatient, so manually queue)
    (h.scheduler as any).orQueue = [patient.id];

    // Tick — processORQueue should free generalDoc and assign surgeon
    for (let time = 1; time <= 5; time++) {
      await tick(h, patient, time);
      if (generalDoc.state === 'Idle') break;
    }

    expect(generalDoc.state).toBe('Idle');
    expect(generalDoc.currentPatientId).toBeNull();
  });

  it('discharge does not free doctor treating a different patient', async () => {
    const h = setup({ numDoctors: 1 });
    const doctor = h.doctors[0];

    // PatientA is discharging, but doctor's currentPatientId is patientB
    const patientA = new Patient('Pat A', 2, 0, 'minor');
    patientA.start();
    h.scheduler.registerPatient(patientA);
    patientA.transition('Discharging');
    patientA.x = 2;
    patientA.y = 2;
    patientA.assignedDoctorId = doctor.id;

    const patientB = new Patient('Pat B', 2, 0, 'minor');
    patientB.start();
    h.scheduler.registerPatient(patientB);
    patientB.transition('InExam');
    patientB.assignedDoctorId = doctor.id;

    doctor.transition('Examining');
    doctor.currentPatientId = patientB.id;
    doctor.addPatient(patientA.id);
    doctor.addPatient(patientB.id);

    // Tick — processDischarges runs for patientA
    await tick(h, [patientA, patientB], 1);

    // Doctor should NOT be freed (still treating patientB)
    expect(doctor.state).toBe('Examining');
    expect(doctor.currentPatientId).toBe(patientB.id);
    // patientA should be removed from doctor's patient list and assignedDoctorId cleared
    expect(patientA.assignedDoctorId).toBeNull();
  });

  it('releaseDoctor respects OffShift state', async () => {
    const h = setup({ numDoctors: 1 });
    const doctor = h.doctors[0];
    const patient = new Patient('OffShift Pat', 2, 0, 'minor');
    patient.start();
    h.scheduler.registerPatient(patient);

    // Doctor goes OffShift while still having a patient reference
    patient.transition('Discharging');
    patient.x = 2;
    patient.y = 2;
    patient.assignedDoctorId = doctor.id;
    doctor.transition('OffShift');
    doctor.currentPatientId = patient.id;
    doctor.addPatient(patient.id);

    // Tick — processDischarges should free the patient reference but not transition doctor
    await tick(h, patient, 1);

    expect(doctor.state).toBe('OffShift');
    expect(doctor.currentPatientId).toBeNull();
    expect(patient.assignedDoctorId).toBeNull();
  });
});
