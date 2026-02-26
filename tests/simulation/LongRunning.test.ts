import { describe, it, expect, beforeEach } from 'vitest';
import { Scheduler } from '../../src/simulation/scheduling/Scheduler';
import { RoomManager } from '../../src/simulation/hospital/RoomManager';
import { HospitalMap } from '../../src/simulation/hospital/HospitalMap';
import { Pathfinder } from '../../src/simulation/pathfinding/Pathfinder';
import { EventBus } from '../../src/simulation/EventBus';
import { Patient, PatientState } from '../../src/simulation/entities/Patient';
import { Doctor } from '../../src/simulation/entities/Doctor';
import { Nurse } from '../../src/simulation/entities/Nurse';
import { Receptionist } from '../../src/simulation/entities/Receptionist';
import { Technician } from '../../src/simulation/entities/Technician';
import { RoomType } from '../../src/simulation/hospital/RoomType';
import { resetEntityIds } from '../../src/simulation/entities/Entity';
import { resetOrderIds } from '../../src/simulation/medical/Order';
import { COMPLAINTS, ComplaintName, pickComplaint } from '../../src/simulation/medical/MedicalData';
import { MedicalDevice } from '../../src/simulation/devices/MedicalDevice';
import { DeviceType } from '../../src/simulation/devices/DeviceType';
import { DeviceManager } from '../../src/simulation/devices/DeviceManager';

// ── Test infrastructure ─────────────────────────────────────────────────────

/** Map matching the real hospital layout style with hallways for pathfinding */
function createTestMap(): HospitalMap {
  const map = new HospitalMap(30, 18);
  map.addRoom({ id: 'reception', type: RoomType.Reception, label: 'Reception', x: 0, y: 0, width: 4, height: 2, capacity: 4 });
  map.addRoom({ id: 'waiting', type: RoomType.WaitingRoom, label: 'Waiting', x: 5, y: 0, width: 5, height: 2, capacity: 20 });
  map.addRoom({ id: 'pharmacy', type: RoomType.Pharmacy, label: 'Pharmacy', x: 11, y: 0, width: 4, height: 2, capacity: 4 });
  map.addRoom({ id: 'exam-1', type: RoomType.ExamRoom, label: 'Exam 1', x: 0, y: 3, width: 4, height: 3, capacity: 2 });
  map.addRoom({ id: 'exam-2', type: RoomType.ExamRoom, label: 'Exam 2', x: 5, y: 3, width: 4, height: 3, capacity: 2 });
  map.addRoom({ id: 'lab', type: RoomType.Lab, label: 'Lab', x: 10, y: 3, width: 6, height: 3, capacity: 6 });
  map.addRoom({ id: 'imaging', type: RoomType.Imaging, label: 'Imaging', x: 17, y: 3, width: 6, height: 3, capacity: 4 });
  // ER, OR, ICU rooms
  map.addRoom({ id: 'er-1', type: RoomType.ER, label: 'ER Bay 1', x: 0, y: 8, width: 4, height: 3, capacity: 4 });
  map.addRoom({ id: 'er-2', type: RoomType.ER, label: 'ER Bay 2', x: 5, y: 8, width: 4, height: 3, capacity: 4 });
  map.addRoom({ id: 'or-1', type: RoomType.OR, label: 'OR 1', x: 10, y: 8, width: 4, height: 3, capacity: 4 });
  map.addRoom({ id: 'icu-1', type: RoomType.ICU, label: 'ICU 1', x: 15, y: 8, width: 4, height: 3, capacity: 2 });
  map.addRoom({ id: 'icu-2', type: RoomType.ICU, label: 'ICU 2', x: 20, y: 8, width: 4, height: 3, capacity: 2 });
  // Hallway rows
  for (let x = 0; x < 30; x++) { map.setHallway(x, 2); map.setHallway(x, 7); }
  // Vertical connectors
  for (let y = 0; y < 12; y++) {
    map.setHallway(2, y);
    map.setHallway(7, y);
    map.setHallway(12, y);
    map.setHallway(17, y);
    map.setHallway(22, y);
  }
  return map;
}

interface TestHarness {
  map: HospitalMap;
  pathfinder: Pathfinder;
  eventBus: EventBus;
  roomManager: RoomManager;
  scheduler: Scheduler;
  receptionists: Receptionist[];
  nurses: Nurse[];
  doctors: Doctor[];
  techs: Technician[];
}

/** Set up a multi-staff harness closer to the real simulation */
function setup(opts?: { doctors?: number; nurses?: number; techs?: number }): TestHarness {
  resetEntityIds();
  resetOrderIds();
  const map = createTestMap();
  const pathfinder = new Pathfinder();
  pathfinder.setGrid(map.getPathfindingGrid());
  const eventBus = new EventBus();
  // Create devices
  const devices = new Map<string, MedicalDevice>();
  const labRoom = map.getRoomsByType(RoomType.Lab)[0];
  const imagingRoom = map.getRoomsByType(RoomType.Imaging)[0];
  for (let i = 1; i <= 4; i++) {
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
  // ICU pumps
  const icuRooms = map.getRoomsByType(RoomType.ICU);
  for (let i = 0; i < icuRooms.length; i++) {
    const pump = new MedicalDevice(DeviceType.InfusionPump, `ICU Pump ${i + 1}`, icuRooms[i].centerX, icuRooms[i].centerY);
    pump.roomId = icuRooms[i].id;
    devices.set(pump.id, pump);
  }
  const deviceManager = new DeviceManager(devices);
  const roomManager = new RoomManager(map, deviceManager);
  const scheduler = new Scheduler(map, pathfinder, eventBus, roomManager, undefined, deviceManager);

  const receptionists: Receptionist[] = [];
  const rec = new Receptionist('Receptionist', 2, 0);
  rec.start();
  scheduler.addReceptionist(rec);
  receptionists.push(rec);

  const nurses: Nurse[] = [];
  const numNurses = opts?.nurses ?? 2;
  for (let i = 0; i < numNurses; i++) {
    const nurse = new Nurse(`Nurse ${i}`, 2, 2, 0, 24);
    nurse.start();
    nurse.transition('Idle');
    scheduler.addNurse(nurse);
    nurses.push(nurse);
  }

  const doctors: Doctor[] = [];
  const numDoctors = opts?.doctors ?? 2;
  for (let i = 0; i < numDoctors; i++) {
    const doc = new Doctor(`Dr. ${i}`, 2, 2, 'General', 0, 24);
    doc.start();
    doc.transition('Idle');
    scheduler.addDoctor(doc);
    doctors.push(doc);
  }
  // Add specialty doctors for ER/OR pathways
  const erDoc = new Doctor('Dr. ER', 2, 7, 'Emergency', 0, 24);
  erDoc.start();
  erDoc.transition('Idle');
  scheduler.addDoctor(erDoc);
  doctors.push(erDoc);

  const surgDoc = new Doctor('Dr. Surgeon', 12, 7, 'Surgery', 0, 24);
  surgDoc.start();
  surgDoc.transition('Idle');
  scheduler.addDoctor(surgDoc);
  doctors.push(surgDoc);

  const techs: Technician[] = [];
  const numTechs = opts?.techs ?? 1;
  for (let i = 0; i < numTechs; i++) {
    const tech = new Technician(`Tech ${i}`, 12, 4, 0, 24);
    tech.start();
    tech.transition('Idle');
    scheduler.addTechnician(tech);
    techs.push(tech);
  }

  return { map, pathfinder, eventBus, roomManager, scheduler, receptionists, nurses, doctors, techs };
}

const ALL_COMPLAINTS: ComplaintName[] = [
  'Chest Pain', 'Abdominal Pain', 'Headache', 'Fracture',
  'Fever', 'Shortness of Breath', 'Laceration', 'Back Pain',
  'Dizziness', 'Allergic Reaction', 'Stroke',
];

function makePatient(complaint: ComplaintName): Patient {
  const severity = COMPLAINTS[complaint].severity;
  const p = new Patient('Patient', 2, 2, severity);
  p.complaint = complaint;
  p.start();
  return p;
}

function makeRandomPatient(): Patient {
  const complaint = ALL_COMPLAINTS[Math.floor(Math.random() * ALL_COMPLAINTS.length)];
  return makePatient(complaint);
}

/** Advance all entities and the scheduler by 1 game-minute */
async function tick(h: TestHarness, patients: Patient[], time: number): Promise<void> {
  for (const p of patients) p.update(1);
  for (const d of h.doctors) d.update(1);
  for (const n of h.nurses) n.update(1);
  for (const t of h.techs) t.update(1);
  await h.scheduler.update(1, time);
}

// ── Tests ───────────────────────────────────────────────────────────────────

describe('Long-running simulation — multiple patients over time', () => {
  it('processes 5 sequential patients to discharge within 3000 ticks', async () => {
    const h = setup();
    const patients: Patient[] = [];
    const discharged: string[] = [];

    // Use only non-ICU complaints for predictable timing
    const complaints: ComplaintName[] = ['Headache', 'Fracture', 'Laceration', 'Fever', 'Back Pain'];
    const arrivalTimes = [1, 200, 400, 600, 800];
    let nextArrival = 0;

    for (let time = 1; time <= 3000; time++) {
      // Spawn patients at scheduled times
      if (nextArrival < arrivalTimes.length && time === arrivalTimes[nextArrival]) {
        const p = makePatient(complaints[nextArrival]);
        h.scheduler.addPatient(p);
        patients.push(p);
        nextArrival++;
      }

      await tick(h, patients, time);

      // Track discharged
      for (const p of patients) {
        if (p.state === 'Discharged' && !discharged.includes(p.id)) {
          discharged.push(p.id);
        }
      }
    }

    expect(discharged.length).toBe(5);
  });

  it('processes 3 concurrent patients without any getting stuck', async () => {
    const h = setup({ doctors: 2, nurses: 2, techs: 1 });
    const patients: Patient[] = [];

    // Add 3 patients at once (non-severe so they don't need ER/OR/ICU)
    const p1 = makePatient('Headache');       // no tests
    const p2 = makePatient('Fracture');       // xray
    const p3 = makePatient('Laceration');     // no tests
    for (const p of [p1, p2, p3]) {
      h.scheduler.addPatient(p);
      patients.push(p);
    }

    // Track how long each patient stays in the same state
    const stateEnteredAt = new Map<string, number>();
    const lastStates = new Map<string, string>();

    for (let time = 1; time <= 1000; time++) {
      await tick(h, patients, time);

      for (const p of patients) {
        const prev = lastStates.get(p.id);
        if (p.state !== prev) {
          stateEnteredAt.set(p.id, time);
          lastStates.set(p.id, p.state);
        }

        // No patient should be stuck in the same non-terminal state for > 300 ticks
        // (ICU/surgery states can legitimately take longer, so exclude them)
        if (p.state !== 'Discharged' && p.state !== 'InICU' && p.state !== 'InSurgery') {
          const enteredAt = stateEnteredAt.get(p.id) ?? 0;
          const stuckDuration = time - enteredAt;
          expect(
            stuckDuration,
            `${p.id} stuck in ${p.state} for ${stuckDuration} ticks at t=${time}`,
          ).toBeLessThan(300);
        }
      }
    }

    // All patients should be discharged
    for (const p of patients) {
      expect(p.state, `${p.id} (${p.complaint}) should be Discharged`).toBe('Discharged');
    }
  });

  it('no doctor gets stuck in a non-idle state after their patient discharges', async () => {
    const h = setup({ doctors: 1, nurses: 1, techs: 1 });
    const patients: Patient[] = [];

    const p = makePatient('Headache');
    h.scheduler.addPatient(p);
    patients.push(p);

    let patientDischarged = false;
    let doctorReturnedToIdle = false;

    for (let time = 1; time <= 600; time++) {
      await tick(h, patients, time);

      if (p.state === 'Discharged') patientDischarged = true;
      if (patientDischarged && h.doctors[0].state === 'Idle') {
        doctorReturnedToIdle = true;
        break;
      }
    }

    expect(patientDischarged).toBe(true);
    expect(doctorReturnedToIdle).toBe(true);
  });

  it('exam rooms are released after patients discharge', async () => {
    const h = setup({ doctors: 1, nurses: 1, techs: 1 });
    const patients: Patient[] = [];

    const p = makePatient('Laceration'); // simple, no tests
    h.scheduler.addPatient(p);
    patients.push(p);

    let roomsOccupiedDuringExam = -1;
    let roomsOccupiedAfterDischarge = -1;

    for (let time = 1; time <= 600; time++) {
      await tick(h, patients, time);

      if (p.state === 'InExam' && roomsOccupiedDuringExam === -1) {
        roomsOccupiedDuringExam = h.roomManager.getOccupiedCount();
      }
      if (p.state === 'Discharged') {
        roomsOccupiedAfterDischarge = h.roomManager.getOccupiedCount();
        break;
      }
    }

    expect(roomsOccupiedDuringExam).toBeGreaterThan(0);
    expect(roomsOccupiedAfterDischarge).toBe(0);
  });

  it('second patient can use exam room after first patient discharges', async () => {
    const h = setup({ doctors: 1, nurses: 1, techs: 1 });
    const patients: Patient[] = [];

    const p1 = makePatient('Headache');
    h.scheduler.addPatient(p1);
    patients.push(p1);

    let p2Added = false;

    for (let time = 1; time <= 1200; time++) {
      // Add second patient after first discharges
      if (p1.state === 'Discharged' && !p2Added) {
        const p2 = makePatient('Laceration');
        h.scheduler.addPatient(p2);
        patients.push(p2);
        p2Added = true;
      }

      await tick(h, patients, time);

      // Check if both discharged
      if (patients.length === 2 && patients.every((p) => p.state === 'Discharged')) {
        break;
      }
    }

    expect(patients.length).toBe(2);
    expect(patients[0].state).toBe('Discharged');
    expect(patients[1].state).toBe('Discharged');
  });
});

describe('Long-running simulation — extended time stress test', () => {
  it('runs for 2400 game-minutes (40 hours) with periodic arrivals without hanging', async () => {
    const h = setup({ doctors: 2, nurses: 2, techs: 1 });
    // Add extra exam rooms so capacity isn't the bottleneck
    h.map.addRoom({ id: 'exam-3', type: RoomType.ExamRoom, label: 'Exam 3', x: 16, y: 3, width: 4, height: 3, capacity: 2 });
    h.map.addRoom({ id: 'exam-4', type: RoomType.ExamRoom, label: 'Exam 4', x: 21, y: 3, width: 4, height: 3, capacity: 2 });
    (h as any).roomManager = new RoomManager(h.map);
    (h.scheduler as any).roomManager = (h as any).roomManager;
    const patients: Patient[] = [];
    const discharged = new Set<string>();
    let totalAdmitted = 0;

    // Track per-patient state duration to detect stuck entities
    const stateEnteredAt = new Map<string, number>();
    const lastStates = new Map<string, string>();

    for (let time = 1; time <= 2400; time++) {
      // Add a new patient every ~120 ticks to keep things manageable with ICU stays
      if (time % 120 === 1) {
        const p = makeRandomPatient();
        h.scheduler.addPatient(p);
        patients.push(p);
        totalAdmitted++;
      }

      await tick(h, patients, time);

      // Track discharged and stuck patients
      for (const p of patients) {
        if (p.state === 'Discharged') {
          discharged.add(p.id);
          continue;
        }

        const prev = lastStates.get(p.id);
        if (p.state !== prev) {
          stateEnteredAt.set(p.id, time);
          lastStates.set(p.id, p.state);
        }
      }
    }

    expect(totalAdmitted).toBeGreaterThanOrEqual(10);
    // At least some patients should have been discharged
    expect(discharged.size).toBeGreaterThan(0);

    // Check for stuck patients — ICU stays can be 480 min, and resource-blocked
    // states (WaitingForRoom, WaitingForOR) are expected when capacity is limited
    const longWaitStates = new Set(['WaitingForRoom', 'WaitingForOR', 'InICU', 'InSurgery']);
    const stuck: string[] = [];
    for (const p of patients) {
      if (p.state !== 'Discharged') {
        const enteredAt = stateEnteredAt.get(p.id) ?? 0;
        const threshold = longWaitStates.has(p.state) ? 1000 : 600;
        if (2400 - enteredAt > threshold) {
          stuck.push(`${p.id}: stuck in ${p.state} since t=${enteredAt}`);
        }
      }
    }

    expect(stuck, `Stuck patients:\n${stuck.join('\n')}`).toHaveLength(0);
  });

  it('runs for 3600 game-minutes (60 hours) with moderate arrival rate', async () => {
    const h = setup({ doctors: 3, nurses: 3, techs: 2 });
    // Add extra exam rooms to handle throughput
    h.map.addRoom({ id: 'exam-3', type: RoomType.ExamRoom, label: 'Exam 3', x: 16, y: 3, width: 4, height: 3, capacity: 2 });
    h.map.addRoom({ id: 'exam-4', type: RoomType.ExamRoom, label: 'Exam 4', x: 21, y: 3, width: 4, height: 3, capacity: 2 });
    (h as any).roomManager = new RoomManager(h.map);
    (h.scheduler as any).roomManager = (h as any).roomManager;
    const patients: Patient[] = [];
    const discharged = new Set<string>();

    for (let time = 1; time <= 3600; time++) {
      // ~1 patient per 180 min (manageable with ICU stays)
      if (time % 180 === 1) {
        const p = makeRandomPatient();
        h.scheduler.addPatient(p);
        patients.push(p);
      }

      await tick(h, patients, time);

      for (const p of patients) {
        if (p.state === 'Discharged') {
          discharged.add(p.id);
        }
      }
    }

    const totalAdmitted = patients.length;
    // At ~1/180min over 60 hours = ~20 patients; most should discharge
    expect(totalAdmitted).toBeGreaterThanOrEqual(15);
    expect(discharged.size).toBeGreaterThan(totalAdmitted * 0.3);

    // Count patients in non-terminal states — ICU patients may still be active
    const stillActive = patients.filter((p) => p.state !== 'Discharged').length;
    expect(stillActive).toBeLessThan(totalAdmitted * 0.5);
  });

  it('queues do not grow unbounded with balanced arrival/processing', async () => {
    const h = setup({ doctors: 2, nurses: 2, techs: 1 });
    const patients: Patient[] = [];
    let maxWaiting = 0;
    let maxCheckIn = 0;
    let maxTriage = 0;
    let maxLab = 0;

    for (let time = 1; time <= 1200; time++) {
      if (time % 100 === 1) {
        const p = makeRandomPatient();
        h.scheduler.addPatient(p);
        patients.push(p);
      }

      await tick(h, patients, time);

      maxWaiting = Math.max(maxWaiting, h.scheduler.getWaitingQueueLength());
      maxCheckIn = Math.max(maxCheckIn, h.scheduler.getCheckInQueueLength());
      maxTriage = Math.max(maxTriage, h.scheduler.getTriageQueueLength());
      maxLab = Math.max(maxLab, h.scheduler.getLabQueueLength());
    }

    // With 12 patients over 600 min and 2 doctors, queues should stay bounded
    // Lab queue may be slightly higher due to device availability constraints
    expect(maxCheckIn).toBeLessThan(8);
    expect(maxTriage).toBeLessThan(8);
    expect(maxWaiting).toBeLessThan(8);
    expect(maxLab).toBeLessThan(12);
  });
});

describe('Long-running simulation — staff state integrity', () => {
  it('doctors cycle between Idle and active states correctly', async () => {
    const h = setup({ doctors: 1, nurses: 1, techs: 1 });
    const patients: Patient[] = [];
    const doctorStates: string[] = [];

    const p = makePatient('Fracture'); // has tests, so doctor will go idle and return
    h.scheduler.addPatient(p);
    patients.push(p);

    let prevDocState = h.doctors[0].state;

    for (let time = 1; time <= 800; time++) {
      await tick(h, patients, time);

      if (h.doctors[0].state !== prevDocState) {
        doctorStates.push(h.doctors[0].state);
        prevDocState = h.doctors[0].state;
      }

      if (p.state === 'Discharged') break;
    }

    expect(p.state).toBe('Discharged');
    // Doctor should have gone through multiple states
    expect(doctorStates.length).toBeGreaterThan(2);
    // Doctor should end idle after patient discharges
    expect(h.doctors[0].state).toBe('Idle');
  });

  it('technicians return to Idle after completing tests', async () => {
    const h = setup({ doctors: 1, nurses: 1, techs: 1 });
    const patients: Patient[] = [];

    const p = makePatient('Dizziness'); // requires blood_work
    h.scheduler.addPatient(p);
    patients.push(p);

    let techWasOperating = false;
    let techReturnedIdle = false;

    for (let time = 1; time <= 800; time++) {
      await tick(h, patients, time);

      if (h.techs[0].state === 'Operating') techWasOperating = true;
      if (techWasOperating && h.techs[0].state === 'Idle') {
        techReturnedIdle = true;
      }
      if (p.state === 'Discharged') break;
    }

    expect(p.state).toBe('Discharged');
    expect(techWasOperating).toBe(true);
    expect(techReturnedIdle).toBe(true);
  });

  it('nurse returns to Idle after triage and can triage another patient', async () => {
    const h = setup({ doctors: 2, nurses: 1, techs: 1 });
    const patients: Patient[] = [];

    const p1 = makePatient('Headache');
    h.scheduler.addPatient(p1);
    patients.push(p1);

    // Add second patient after first clears triage
    let p2Added = false;
    let bothTriaged = false;

    for (let time = 1; time <= 1000; time++) {
      if (!p2Added && p1.state !== 'Arriving' && p1.state !== 'WaitingForCheckIn'
          && p1.state !== 'CheckingIn' && p1.state !== 'WaitingForTriage' && p1.state !== 'InTriage') {
        const p2 = makePatient('Laceration');
        h.scheduler.addPatient(p2);
        patients.push(p2);
        p2Added = true;
      }

      await tick(h, patients, time);

      // Check if both made it past triage
      if (patients.length === 2) {
        const pastTriage = patients.every((p) => {
          const s = p.state;
          return s !== 'Arriving' && s !== 'WaitingForCheckIn' && s !== 'CheckingIn'
            && s !== 'WaitingForTriage' && s !== 'InTriage';
        });
        if (pastTriage) bothTriaged = true;
      }

      if (patients.every((p) => p.state === 'Discharged')) break;
    }

    expect(bothTriaged).toBe(true);
  });
});
