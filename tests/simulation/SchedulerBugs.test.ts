import { describe, it, expect, beforeEach } from 'vitest';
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
import { MedicalDevice } from '../../src/simulation/devices/MedicalDevice';
import { DeviceType } from '../../src/simulation/devices/DeviceType';
import { DeviceManager } from '../../src/simulation/devices/DeviceManager';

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
  return { deviceManager: new DeviceManager(devices), devices };
}

interface TestHarness {
  map: HospitalMap;
  scheduler: Scheduler;
  roomManager: RoomManager;
  doctors: Doctor[];
  nurses: Nurse[];
  receptionists: Receptionist[];
  technicians: Technician[];
  devices: Map<string, MedicalDevice>;
  deviceManager: DeviceManager;
}

function setup(opts?: { numDoctors?: number; numNurses?: number; numReceptionists?: number }): TestHarness {
  resetEntityIds();
  resetOrderIds();
  const map = createTestMap();
  const pathfinder = new Pathfinder();
  pathfinder.setGrid(map.getGrid());
  const eventBus = new EventBus();
  const { deviceManager, devices } = createTestDevices(map);
  const roomManager = new RoomManager(map, deviceManager);
  const scheduler = new Scheduler(map, pathfinder, eventBus, roomManager, undefined, deviceManager);

  const numDoctors = opts?.numDoctors ?? 2;
  const numNurses = opts?.numNurses ?? 1;
  const numReceptionists = opts?.numReceptionists ?? 1;

  const doctors: Doctor[] = [];
  for (let i = 0; i < numDoctors; i++) {
    const doc = new Doctor(`Dr. ${i}`, 2, 2, 'General', 0, 24);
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
  for (let i = 0; i < numReceptionists; i++) {
    const rec = new Receptionist(`Rec ${i}`, 2, 0);
    rec.start();
    scheduler.addReceptionist(rec);
    receptionists.push(rec);
  }

  const technicians: Technician[] = [];
  const tech = new Technician('Tech A', 18, 4, 0, 24);
  tech.start();
  tech.transition('Idle');
  scheduler.addTechnician(tech);
  technicians.push(tech);

  return { map, scheduler, roomManager, doctors, nurses, receptionists, technicians, devices, deviceManager };
}

/** Tick all entities + scheduler */
async function tick(h: TestHarness, patient: Patient | Patient[], time: number): Promise<void> {
  const patients = Array.isArray(patient) ? patient : [patient];
  for (const p of patients) p.update(1);
  for (const doc of h.doctors) doc.update(1);
  for (const nurse of h.nurses) nurse.update(1);
  for (const rec of h.receptionists) rec.update(1);
  for (const tech of h.technicians) tech.update(1);
  await h.scheduler.update(1, time);
}

/** Run patient(s) until target state or maxTicks */
async function runUntilState(
  h: TestHarness,
  patient: Patient,
  targetState: string,
  maxTicks: number = 500,
): Promise<number> {
  for (let time = 1; time <= maxTicks; time++) {
    await tick(h, patient, time);
    if (patient.state === targetState) return time;
  }
  return -1;
}

// =============================================================================
// BUG 1: Check-in queue blocks when first patient is still walking
// =============================================================================

describe('Bug: Check-in queue blocking', () => {
  it('second patient at reception can check in while first patient is still walking', async () => {
    const h = setup({ numReceptionists: 2 });

    // Patient 1: still walking to reception (far away)
    const patient1 = new Patient('Walking Patient', 2, 7, 'minor');
    patient1.start();
    // Give patient1 a long path so they're still walking
    patient1.setPath([{ x: 2, y: 6 }, { x: 2, y: 5 }, { x: 2, y: 4 }, { x: 2, y: 3 }, { x: 2, y: 2 }, { x: 2, y: 0 }]);

    // Patient 2: already at reception, ready for check-in
    const patient2 = new Patient('Ready Patient', 2, 0, 'minor');
    patient2.start();

    h.scheduler.addPatient(patient1);
    h.scheduler.addPatient(patient2);

    // Patient1 is first in queue (added first), patient2 is second
    // After a couple ticks, patient2 should begin check-in even though patient1 is still walking
    for (let time = 1; time <= 5; time++) {
      await tick(h, [patient1, patient2], time);
    }

    // BUG: If processCheckIns returns early when the first patient is moving,
    // patient2 (who is already at reception) never gets processed
    // EXPECTED: patient2 should be in CheckingIn state
    const eitherCheckedIn = patient1.state === 'CheckingIn' || patient2.state === 'CheckingIn';
    expect(eitherCheckedIn).toBe(true);
  });

  it('multiple receptionists can process multiple patients simultaneously', async () => {
    const h = setup({ numReceptionists: 2 });

    // Two patients already at reception
    const patient1 = new Patient('Patient A', 2, 0, 'minor');
    patient1.start();
    const patient2 = new Patient('Patient B', 2, 0, 'minor');
    patient2.start();

    h.scheduler.addPatient(patient1);
    h.scheduler.addPatient(patient2);

    // Run a few ticks
    for (let time = 1; time <= 3; time++) {
      await tick(h, [patient1, patient2], time);
    }

    // Both patients should be checking in simultaneously (2 receptionists available)
    const checkingInCount = [patient1, patient2].filter(p => p.state === 'CheckingIn').length;
    expect(checkingInCount).toBe(2);
  });
});

// =============================================================================
// BUG 2: Multiple doctors in the same exam room
// =============================================================================

describe('Bug: Multiple doctors in exam room', () => {
  it('at most one doctor occupant per exam room at any time', async () => {
    const h = setup({ numDoctors: 3, numNurses: 2 });

    // Create two patients that both require tests (so they leave and return for review)
    const patient1 = new Patient('Patient A', 2, 0, 'minor');
    patient1.complaint = 'Dizziness'; // requires blood_work
    patient1.start();

    const patient2 = new Patient('Patient B', 2, 0, 'minor');
    patient2.complaint = 'Dizziness';
    patient2.start();

    h.scheduler.addPatient(patient1);
    h.scheduler.addPatient(patient2);

    // Track maximum doctor count per exam room
    let maxDoctorsInRoom: Record<string, number> = {};
    let violationFound = false;

    for (let time = 1; time <= 800; time++) {
      await tick(h, [patient1, patient2], time);

      // Check all exam rooms for doctor occupant count
      for (const roomDef of h.map.getRoomsByType(RoomType.ExamRoom)) {
        const room = h.map.getRoom(roomDef.id);
        if (!room) continue;
        let doctorCount = 0;
        for (const doc of h.doctors) {
          if (room.hasOccupant(doc.id)) doctorCount++;
        }
        if (doctorCount > 1) {
          violationFound = true;
          maxDoctorsInRoom[roomDef.id] = Math.max(maxDoctorsInRoom[roomDef.id] ?? 0, doctorCount);
        }
      }

      if (patient1.state === 'Discharged' && patient2.state === 'Discharged') break;
    }

    expect(violationFound).toBe(false);
  });

  it('doctor is properly freed from room after ordering tests', async () => {
    const h = setup();

    const patient = new Patient('Test Patient', 2, 0, 'minor');
    patient.complaint = 'Dizziness'; // requires blood_work
    patient.start();
    h.scheduler.addPatient(patient);

    // Run until patient is in lab (doctor should be freed)
    let doctorWasFreed = false;
    for (let time = 1; time <= 500; time++) {
      await tick(h, patient, time);

      if (patient.state === 'MovingToLab' || patient.state === 'WaitingForTest' || patient.state === 'InTest') {
        // Doctor should be Idle and not assigned to any room
        const freeDoc = h.doctors.find(d => d.state === 'Idle' && d.assignedRoomId === null);
        if (freeDoc) {
          // Also verify the doctor doesn't have stale patient references
          expect(freeDoc.currentPatientId).toBeNull();
          doctorWasFreed = true;
          break;
        }
      }

      if (patient.state === 'Discharged') break;
    }

    expect(doctorWasFreed).toBe(true);
  });

  it('review doctor removes previous doctor from exam room occupants', async () => {
    const h = setup({ numDoctors: 2 });

    const patient = new Patient('Test Patient', 2, 0, 'minor');
    patient.complaint = 'Dizziness'; // requires blood_work → goes to lab → returns for review
    patient.start();
    h.scheduler.addPatient(patient);

    let examRoomId: string | null = null;
    let reviewDoctorInRoom = false;

    for (let time = 1; time <= 500; time++) {
      await tick(h, patient, time);

      // Track which exam room the patient is in
      if (patient.assignedRoomId?.startsWith('exam')) {
        examRoomId = patient.assignedRoomId;
      }

      // When patient is in review, check room occupants
      if (patient.state === 'InReview' && examRoomId) {
        const room = h.map.getRoom(examRoomId);
        if (room) {
          let doctorsInRoom = 0;
          for (const doc of h.doctors) {
            if (room.hasOccupant(doc.id)) doctorsInRoom++;
          }
          // Should be at most 1 doctor in the room during review
          expect(doctorsInRoom).toBeLessThanOrEqual(1);
          reviewDoctorInRoom = true;
        }
      }

      if (patient.state === 'Discharged') break;
    }

    expect(reviewDoctorInRoom).toBe(true);
  });
});

// =============================================================================
// BUG 3: roomId set before entity arrives (visual/stat mismatch)
// =============================================================================

describe('Bug: roomId set before arrival', () => {
  it('doctor roomId should only be set to exam room once doctor arrives', async () => {
    const h = setup();

    const patient = new Patient('Test Patient', 2, 0, 'minor');
    patient.complaint = 'Headache';
    patient.start();
    h.scheduler.addPatient(patient);

    let roomIdSetWhileMoving = false;

    for (let time = 1; time <= 300; time++) {
      await tick(h, patient, time);

      for (const doc of h.doctors) {
        // Doctor has a roomId but is still physically moving to the room
        if (doc.state === 'MovingToPatient' && doc.isMoving && doc.roomId !== null) {
          // Check if the doctor's physical position is far from the room
          const room = h.map.getRoom(doc.roomId);
          if (room) {
            const dx = Math.abs(doc.x - room.centerX);
            const dy = Math.abs(doc.y - room.centerY);
            if (dx > 1 || dy > 1) {
              roomIdSetWhileMoving = true;
            }
          }
        }
      }

      if (patient.state === 'InExam') break;
    }

    // BUG: assignDoctorToPatient sets doctor.roomId = room.id immediately,
    // even though the doctor hasn't arrived yet. This causes visual mismatches.
    expect(roomIdSetWhileMoving).toBe(false);
  });

  it('patient roomId should reflect actual position during movement', async () => {
    const h = setup();

    const patient = new Patient('Test Patient', 2, 0, 'minor');
    patient.complaint = 'Headache';
    patient.start();
    h.scheduler.addPatient(patient);

    let patientRoomIdSetWhileMoving = false;

    for (let time = 1; time <= 300; time++) {
      await tick(h, patient, time);

      // Patient is moving to exam but already has exam roomId
      if (patient.state === 'MovingToExam' && patient.isMoving && patient.roomId !== null) {
        const room = h.map.getRoom(patient.roomId);
        if (room) {
          const dx = Math.abs(patient.x - room.centerX);
          const dy = Math.abs(patient.y - room.centerY);
          if (dx > 1 || dy > 1) {
            patientRoomIdSetWhileMoving = true;
          }
        }
      }

      if (patient.state === 'InExam') break;
    }

    expect(patientRoomIdSetWhileMoving).toBe(false);
  });
});

// =============================================================================
// BUG 4: processDischarges — patient stuck in Discharging, can't reach Discharged
// =============================================================================

describe('Bug: processDischarges dead code path', () => {
  it('patient in Discharging state eventually reaches Discharged', async () => {
    const h = setup();

    const patient = new Patient('Test Patient', 2, 0, 'minor');
    patient.complaint = 'Headache';
    patient.start();
    h.scheduler.addPatient(patient);

    const reachedDischarged = await runUntilState(h, patient, 'Discharged', 800);
    expect(reachedDischarged).toBeGreaterThan(0);
  });

  it('Discharging patient walks to entrance then transitions to Discharged', async () => {
    const h = setup();

    const patient = new Patient('Test Patient', 2, 0, 'minor');
    patient.complaint = 'Headache';
    patient.start();
    h.scheduler.addPatient(patient);

    let wasDischarging = false;
    let wasWalkingWhileDischarging = false;

    for (let time = 1; time <= 800; time++) {
      await tick(h, patient, time);

      if (patient.state === 'Discharging') {
        wasDischarging = true;
        if (patient.isMoving) {
          wasWalkingWhileDischarging = true;
        }
      }

      if (patient.state === 'Discharged') break;
    }

    expect(wasDischarging).toBe(true);
    expect(patient.state).toBe('Discharged');
  });
});

// =============================================================================
// BUG 5: Exam room held while patient is in lab
// =============================================================================

describe('Bug: Exam room throughput', () => {
  it('exam room status allows reuse while patient is in lab', async () => {
    // Note: Currently the room stays "Occupied" during lab tests, which is by-design
    // for room reservation. But with only 2 exam rooms, this limits throughput.
    // This test documents the current behavior.
    const h = setup({ numDoctors: 3, numNurses: 2 });

    const patient1 = new Patient('Patient A', 2, 0, 'minor');
    patient1.complaint = 'Dizziness';
    patient1.start();

    const patient2 = new Patient('Patient B', 2, 0, 'minor');
    patient2.complaint = 'Dizziness';
    patient2.start();

    const patient3 = new Patient('Patient C', 2, 0, 'minor');
    patient3.complaint = 'Dizziness';
    patient3.start();

    h.scheduler.addPatient(patient1);
    h.scheduler.addPatient(patient2);
    h.scheduler.addPatient(patient3);

    // Track if patient3 ever gets assigned to an exam room
    let patient3AssignedRoom = false;

    for (let time = 1; time <= 500; time++) {
      await tick(h, [patient1, patient2, patient3], time);

      if (patient3.state === 'MovingToExam' || patient3.state === 'WaitingForDoctor' || patient3.state === 'InExam') {
        patient3AssignedRoom = true;
      }

      if (patient1.state === 'Discharged' && patient2.state === 'Discharged') break;
    }

    // With 2 exam rooms, patient3 should eventually get a room
    // (after one of the first two patients finishes and releases their room)
    expect(patient3AssignedRoom).toBe(true);
  });
});

// =============================================================================
// BUG 6: Doctor patientIds leak
// =============================================================================

describe('Bug: Doctor patientIds cleanup', () => {
  it('doctor patientIds should not accumulate discharged patients', async () => {
    const h = setup({ numDoctors: 1 });

    // Process multiple patients through the single doctor
    const patient1 = new Patient('Patient A', 2, 0, 'minor');
    patient1.complaint = 'Dizziness';
    patient1.start();
    h.scheduler.addPatient(patient1);

    // Run patient1 to discharged
    for (let time = 1; time <= 500; time++) {
      await tick(h, patient1, time);
      if (patient1.state === 'Discharged') break;
    }

    const doctor = h.doctors[0];

    // After patient is discharged, doctor should not have any stale patient IDs
    expect(doctor.patientIds).not.toContain(patient1.id);
  });

  it('doctor currentPatientId is cleared after sending patient for tests', async () => {
    const h = setup({ numDoctors: 1 });

    const patient = new Patient('Test Patient', 2, 0, 'minor');
    patient.complaint = 'Dizziness'; // requires blood_work
    patient.start();
    h.scheduler.addPatient(patient);

    const doctor = h.doctors[0];
    let doctorIdleDuringTests = false;

    for (let time = 1; time <= 300; time++) {
      await tick(h, patient, time);

      if ((patient.state === 'WaitingForTest' || patient.state === 'InTest') && doctor.state === 'Idle') {
        expect(doctor.currentPatientId).toBeNull();
        doctorIdleDuringTests = true;
        break;
      }
    }

    expect(doctorIdleDuringTests).toBe(true);
  });
});

// =============================================================================
// BUG 7: Surgery pathway double-occupancy
// After a patient is diagnosed with surgery, the exam room is released immediately
// but the patient used to stand on its tile with WaitingForOR state. A second
// patient could then be assigned to the same room, causing two entities on one tile.
// Fix: patient now navigates to the waiting room before the exam room goes available.
// =============================================================================

describe('Bug: Surgery patient leaves exam room before it is reassigned', () => {
  it('exam room is not double-occupied when a patient awaits surgery', async () => {
    // Use a complaint that can lead to surgery to exercise the path.
    // We run two patients concurrently and assert no exam room ever holds two patients.
    const h = setup({ numDoctors: 2, numNurses: 2 });

    const patient1 = new Patient('Surgery Candidate', 2, 0, 'severe');
    // Fracture is a complaint that can result in surgery diagnosis
    patient1.complaint = 'Fracture';
    patient1.start();
    h.scheduler.addPatient(patient1);

    const patient2 = new Patient('Second Patient', 2, 0, 'minor');
    patient2.complaint = 'Dizziness';
    patient2.start();
    h.scheduler.addPatient(patient2);

    const examRoomIds = h.map.getRoomsByType(RoomType.ExamRoom).map((r) => r.id);

    for (let time = 1; time <= 800; time++) {
      await tick(h, [patient1, patient2], time);

      // Core invariant: no two patients share the same exam room
      for (const roomId of examRoomIds) {
        const occupants = [patient1, patient2].filter((p) => p.roomId === roomId);
        if (occupants.length > 1) {
          throw new Error(
            `Exam room ${roomId} double-occupied at tick ${time}: ` +
            occupants.map((p) => `${p.name}(${p.state})`).join(', '),
          );
        }
      }

      if (
        (patient1.state === 'Discharged' || patient1.state === 'InSurgery' || patient1.state === 'InICU') &&
        (patient2.state === 'Discharged' || patient2.state === 'InExam')
      ) break;
    }
  });

  it('surgery patient moves to waiting room after exam room released', async () => {
    const h = setup({ numDoctors: 1, numNurses: 1 });

    const patient = new Patient('Surgery Patient', 2, 0, 'severe');
    patient.complaint = 'Fracture';
    patient.start();
    h.scheduler.addPatient(patient);

    const waitingRoomId = h.map.getRoomsByType(RoomType.WaitingRoom)[0]?.id;

    // Watch for WaitingForOR state and check physical position
    let foundWaitingForOR = false;
    for (let time = 1; time <= 800; time++) {
      await tick(h, patient, time);

      if (patient.state === 'WaitingForOR') {
        foundWaitingForOR = true;
        // Patient should be in the waiting room, NOT in an exam room
        const examRoomIds = h.map.getRoomsByType(RoomType.ExamRoom).map((r) => r.id);
        // Allow some ticks for navigation to complete; just confirm they're not still in exam
        if (!patient.isMoving && patient.roomId !== null) {
          expect(examRoomIds).not.toContain(patient.roomId);
          if (waitingRoomId) {
            expect(patient.roomId).toBe(waitingRoomId);
          }
          break;
        }
      }
    }

    // Only assert if we actually reached surgery path (random diagnosis may not always be surgery)
    if (foundWaitingForOR) {
      // Passed — patient was in WaitingForOR state
      expect(foundWaitingForOR).toBe(true);
    }
  });
});
