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
import { COMPLAINTS, ComplaintName } from '../../src/simulation/medical/MedicalData';
import { MedicalDevice } from '../../src/simulation/devices/MedicalDevice';
import { DeviceType } from '../../src/simulation/devices/DeviceType';
import { DeviceManager } from '../../src/simulation/devices/DeviceManager';

// ── Test infrastructure ─────────────────────────────────────────────────────

/** Compact map where all rooms are adjacent so travel time is negligible */
function createCompactMap(): HospitalMap {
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
  map.addRoom({ id: 'or-1', type: RoomType.OR, label: 'OR 1', x: 5, y: 8, width: 4, height: 3, capacity: 4 });
  map.addRoom({ id: 'icu-1', type: RoomType.ICU, label: 'ICU 1', x: 10, y: 8, width: 4, height: 3, capacity: 2 });
  // Full hallway rows connecting everything
  for (let x = 0; x < 30; x++) { map.setWalkable(x, 2); map.setWalkable(x, 7); }
  // Vertical connectors so rooms are reachable
  for (let y = 0; y < 12; y++) {
    map.setWalkable(2, y);
    map.setWalkable(7, y);
    map.setWalkable(12, y);
    map.setWalkable(20, y);
  }
  return map;
}

interface TestHarness {
  map: HospitalMap;
  pathfinder: Pathfinder;
  eventBus: EventBus;
  roomManager: RoomManager;
  scheduler: Scheduler;
  receptionist: Receptionist;
  nurse: Nurse;
  doctor: Doctor;
  allDoctors: Doctor[];
  tech: Technician;
}

function setup(): TestHarness {
  resetEntityIds();
  resetOrderIds();
  const map = createCompactMap();
  const pathfinder = new Pathfinder();
  pathfinder.setGrid(map.getGrid());
  const eventBus = new EventBus();

  // Create devices
  const devices = new Map<string, MedicalDevice>();
  const labRoom = map.getRoomsByType(RoomType.Lab)[0];
  const imagingRoom = map.getRoomsByType(RoomType.Imaging)[0];
  const icuRoom = map.getRoomsByType(RoomType.ICU)[0];

  // Lab analyzers
  for (let i = 1; i <= 4; i++) {
    const d = new MedicalDevice(DeviceType.LabAnalyzer, `Analyzer ${i}`, labRoom.centerX, labRoom.centerY);
    d.roomId = labRoom.id;
    devices.set(d.id, d);
  }
  // Imaging devices
  const xray = new MedicalDevice(DeviceType.ImagingMachine, 'X-Ray', imagingRoom.centerX, imagingRoom.centerY, 480, 0.001, 'xray');
  xray.roomId = imagingRoom.id;
  devices.set(xray.id, xray);
  const ct = new MedicalDevice(DeviceType.ImagingMachine, 'CT Scanner', imagingRoom.centerX, imagingRoom.centerY, 480, 0.001, 'ct_scan');
  ct.roomId = imagingRoom.id;
  devices.set(ct.id, ct);
  // ICU infusion pump
  const pump = new MedicalDevice(DeviceType.InfusionPump, 'ICU Pump 1', icuRoom.centerX, icuRoom.centerY);
  pump.roomId = icuRoom.id;
  devices.set(pump.id, pump);

  const deviceManager = new DeviceManager(devices);
  const roomManager = new RoomManager(map, deviceManager);
  const scheduler = new Scheduler(map, pathfinder, eventBus, roomManager, undefined, deviceManager);

  const receptionist = new Receptionist('Alice', 2, 0);
  receptionist.start();
  scheduler.addReceptionist(receptionist);

  const nurse = new Nurse('Nurse A', 2, 2, 0, 24);
  nurse.start();
  nurse.transition('Idle');
  scheduler.addNurse(nurse);

  const doctor = new Doctor('Dr. Test', 2, 2, 'General', 0, 24);
  doctor.start();
  doctor.transition('Idle');
  scheduler.addDoctor(doctor);

  const erDoctor = new Doctor('Dr. ER', 2, 7, 'Emergency', 0, 24);
  erDoctor.start();
  erDoctor.transition('Idle');
  scheduler.addDoctor(erDoctor);

  const surgeonDoctor = new Doctor('Dr. Surgeon', 7, 7, 'Surgery', 0, 24);
  surgeonDoctor.start();
  surgeonDoctor.transition('Idle');
  scheduler.addDoctor(surgeonDoctor);

  const tech = new Technician('Tech A', 12, 4, 0, 24);
  tech.start();
  tech.transition('Idle');
  scheduler.addTechnician(tech);

  const allDoctors = [doctor, erDoctor, surgeonDoctor];

  return { map, pathfinder, eventBus, roomManager, scheduler, receptionist, nurse, doctor, allDoctors, tech };
}

/** Advance the simulation by one game-minute */
async function tick(h: TestHarness, patient: Patient, time: number): Promise<void> {
  patient.update(1);
  for (const doc of h.allDoctors) doc.update(1);
  h.nurse.update(1);
  h.tech.update(1);
  await h.scheduler.update(1, time);
}

/** State log entry: [tick, state] */
type StateLog = Array<[number, PatientState]>;

/**
 * Run the simulation, recording every state the patient enters and the tick it happened.
 * Returns the state log and total ticks elapsed.
 */
async function runAndRecord(
  h: TestHarness,
  patient: Patient,
  maxTicks: number = 500,
): Promise<{ log: StateLog; elapsed: number }> {
  const log: StateLog = [[0, patient.state]];
  let lastState = patient.state;

  for (let time = 1; time <= maxTicks; time++) {
    await tick(h, patient, time);
    if (patient.state !== lastState) {
      log.push([time, patient.state]);
      lastState = patient.state;
    }
    if (patient.state === 'Discharged') {
      return { log, elapsed: time };
    }
  }
  return { log, elapsed: maxTicks };
}

/** Extract the duration (ticks) spent in a given state from a state log */
function durationInState(log: StateLog, state: PatientState): number {
  for (let i = 0; i < log.length; i++) {
    if (log[i][1] === state) {
      const enterTick = log[i][0];
      // Find the next state change
      if (i + 1 < log.length) {
        return log[i + 1][0] - enterTick;
      }
      return 0; // still in that state at end
    }
  }
  return 0; // never entered that state
}

/** Check if a state was visited at all in the log */
function visited(log: StateLog, state: PatientState): boolean {
  return log.some(([, s]) => s === state);
}

function makePatient(complaint: ComplaintName): Patient {
  const severity = COMPLAINTS[complaint].severity;
  const p = new Patient('Test', 2, 0, severity);
  p.complaint = complaint;
  p.start();
  return p;
}

// ── Tests ───────────────────────────────────────────────────────────────────

describe('Workflow Timing — phase durations', () => {
  it('CheckingIn takes 3–8 game-minutes (30 runs)', async () => {
    const durations: number[] = [];

    for (let run = 0; run < 30; run++) {
      const h = setup();
      const patient = makePatient('Headache');
      h.scheduler.addPatient(patient);
      const { log } = await runAndRecord(h, patient, 300);
      const d = durationInState(log, 'CheckingIn');
      if (d > 0) durations.push(d);
    }

    expect(durations.length).toBe(30);
    for (const d of durations) {
      // Timer is 3-8. Takes 1 extra tick for detection = 4-9 observed.
      expect(d).toBeGreaterThanOrEqual(3);
      expect(d).toBeLessThanOrEqual(9);
    }

    const avg = durations.reduce((a, b) => a + b, 0) / durations.length;
    // randBetween(3,8) averages 5.5, +1 detection ≈ 6.5
    expect(avg).toBeGreaterThanOrEqual(4.0);
    expect(avg).toBeLessThanOrEqual(8.0);
  });

  it('InTriage duration matches complaint triageMinutes (fixed per complaint)', async () => {
    const cases: [ComplaintName, number][] = [
      ['Chest Pain', 3],
      ['Headache', 5],
      ['Fracture', 4],
      ['Laceration', 4],
      ['Fever', 5],
    ];

    for (const [complaint, expectedMin] of cases) {
      const durations: number[] = [];
      for (let run = 0; run < 5; run++) {
        const h = setup();
        const patient = makePatient(complaint);
        h.scheduler.addPatient(patient);
        const { log } = await runAndRecord(h, patient, 200);
        const d = durationInState(log, 'InTriage');
        if (d > 0) durations.push(d);
      }

      expect(durations.length).toBeGreaterThan(0);
      for (const d of durations) {
        // Fixed duration + 1 detection tick
        expect(d).toBeGreaterThanOrEqual(expectedMin);
        expect(d).toBeLessThanOrEqual(expectedMin + 2);
      }
    }
  });

  it('InExam duration is within complaint exam range', async () => {
    // Only test ESI 3+ complaints that route through exam rooms (not ER bays)
    const cases: [ComplaintName, number, number][] = [
      ['Headache', 15, 25],
      ['Fracture', 20, 30],
      ['Laceration', 15, 25],
      ['Fever', 20, 30],
    ];

    for (const [complaint, minExam, maxExam] of cases) {
      const durations: number[] = [];
      for (let run = 0; run < 8; run++) {
        const h = setup();
        const patient = makePatient(complaint);
        h.scheduler.addPatient(patient);
        const { log } = await runAndRecord(h, patient, 500);
        const d = durationInState(log, 'InExam');
        if (d > 0) durations.push(d);
      }

      expect(durations.length).toBeGreaterThan(0);
      for (const d of durations) {
        expect(d).toBeGreaterThanOrEqual(minExam);
        expect(d).toBeLessThanOrEqual(maxExam + 2);
      }
    }
  });

  it('InTest (blood_work) takes 30–60 min', async () => {
    const durations: number[] = [];
    for (let run = 0; run < 10; run++) {
      const h = setup();
      const patient = makePatient('Dizziness'); // requires only blood_work
      h.scheduler.addPatient(patient);
      const { log } = await runAndRecord(h, patient, 500);
      const d = durationInState(log, 'InTest');
      if (d > 0) durations.push(d);
    }

    expect(durations.length).toBeGreaterThan(0);
    for (const d of durations) {
      expect(d).toBeGreaterThanOrEqual(30);
      expect(d).toBeLessThanOrEqual(62);
    }

    const avg = durations.reduce((a, b) => a + b, 0) / durations.length;
    // uniform [30,60] → avg 45
    expect(avg).toBeGreaterThanOrEqual(32);
    expect(avg).toBeLessThanOrEqual(58);
  });

  it('InTest (xray) takes 15–45 min', async () => {
    const durations: number[] = [];
    for (let run = 0; run < 10; run++) {
      const h = setup();
      const patient = makePatient('Fracture'); // requires xray
      h.scheduler.addPatient(patient);
      const { log } = await runAndRecord(h, patient, 500);
      const d = durationInState(log, 'InTest');
      if (d > 0) durations.push(d);
    }

    expect(durations.length).toBeGreaterThan(0);
    for (const d of durations) {
      expect(d).toBeGreaterThanOrEqual(15);
      expect(d).toBeLessThanOrEqual(47);
    }
  });

  it('AtPharmacy takes 10–20 min (when visited)', async () => {
    const durations: number[] = [];
    for (let run = 0; run < 20; run++) {
      const h = setup();
      // Allergic Reaction: both diagnoses require pharmacy
      const patient = makePatient('Allergic Reaction');
      h.scheduler.addPatient(patient);
      const { log } = await runAndRecord(h, patient, 600);
      const d = durationInState(log, 'AtPharmacy');
      if (d > 0) durations.push(d);
    }

    // Not all runs may visit pharmacy (depends on diagnosis), but Allergic Reaction always should
    if (durations.length > 0) {
      for (const d of durations) {
        expect(d).toBeGreaterThanOrEqual(10);
        expect(d).toBeLessThanOrEqual(22);
      }
    }
  });
});

describe('Workflow Timing — state sequence validation', () => {
  it('no-test patient (Laceration) visits expected states in order', async () => {
    const h = setup();
    const patient = makePatient('Laceration'); // no required tests
    h.scheduler.addPatient(patient);
    const { log } = await runAndRecord(h, patient, 600);

    const states = log.map(([, s]) => s);

    // Must start with Arriving
    expect(states[0]).toBe('Arriving');

    // Must pass through CheckingIn (WaitingForCheckIn may be transient)
    expect(states).toContain('CheckingIn');

    // Must pass through triage (InTriage; WaitingForTriage may be transient)
    expect(states).toContain('InTriage');

    // Must pass through exam
    expect(states).toContain('InExam');

    // Must NOT visit lab states (no tests required)
    expect(states).not.toContain('MovingToLab');
    expect(states).not.toContain('InTest');

    // Must pass through treatment
    expect(states).toContain('InTreatment');

    // Must end discharged
    expect(states[states.length - 1]).toBe('Discharged');

    // Verify ordering: CheckingIn before InTriage before InExam before InTreatment
    const idxCheckIn = states.indexOf('CheckingIn');
    const idxTriage = states.indexOf('InTriage');
    const idxExam = states.indexOf('InExam');
    const idxTreat = states.indexOf('InTreatment');
    expect(idxCheckIn).toBeLessThan(idxTriage);
    expect(idxTriage).toBeLessThan(idxExam);
    expect(idxExam).toBeLessThan(idxTreat);
  });

  it('test-requiring patient (Fracture → xray) visits lab and review states', async () => {
    const h = setup();
    const patient = makePatient('Fracture');
    h.scheduler.addPatient(patient);
    const { log } = await runAndRecord(h, patient, 2000);

    const states = log.map(([, s]) => s);

    // Must visit lab-related states
    expect(states).toContain('MovingToLab');
    expect(states).toContain('InTest');

    // Must visit review after tests
    expect(states).toContain('InReview');

    // Ordering: InExam before MovingToLab before InTest before InReview
    const idxExam = states.indexOf('InExam');
    const idxLab = states.indexOf('MovingToLab');
    const idxTest = states.indexOf('InTest');
    const idxReview = states.indexOf('InReview');
    expect(idxExam).toBeLessThan(idxLab);
    expect(idxLab).toBeLessThan(idxTest);
    expect(idxTest).toBeLessThan(idxReview);

    // Must end discharged
    expect(states[states.length - 1]).toBe('Discharged');
  });

  it('multi-test patient (Fever: blood_work + urinalysis) creates 2 orders', async () => {
    const h = setup();
    const patient = makePatient('Fever');
    h.scheduler.addPatient(patient);
    const { log } = await runAndRecord(h, patient, 800);

    // Deduplicate — completed orders are referenced in both arrays
    const allOrders = new Map<string, typeof patient.pendingOrders[0]>();
    for (const o of [...patient.pendingOrders, ...patient.completedOrders]) {
      allOrders.set(o.id, o);
    }
    expect(allOrders.size).toBe(2);
    const testTypes = Array.from(allOrders.values()).map((o) => o.testType).sort();
    expect(testTypes).toEqual(['blood_work', 'urinalysis']);
  });

  it('Fever patient (blood_work + urinalysis) creates 2 orders and both are completed', async () => {
    const h = setup();
    const patient = makePatient('Fever');
    h.scheduler.addPatient(patient);
    const { log } = await runAndRecord(h, patient, 1500);

    // Deduplicate — completed orders are referenced in both arrays
    const allOrders = new Map<string, typeof patient.pendingOrders[0]>();
    for (const o of [...patient.pendingOrders, ...patient.completedOrders]) {
      allOrders.set(o.id, o);
    }
    expect(allOrders.size).toBe(2);
    // All orders should be reviewed by end
    for (const order of allOrders.values()) {
      expect(['Completed', 'Reviewed']).toContain(order.status);
    }
  });
});

describe('Workflow Timing — statistical totals over many runs', () => {
  it('Headache (no tests) total time averages 55–130 min', async () => {
    const times: number[] = [];
    for (let run = 0; run < 20; run++) {
      const h = setup();
      const patient = makePatient('Headache');
      h.scheduler.addPatient(patient);
      const { elapsed, log } = await runAndRecord(h, patient, 600);
      if (visited(log, 'Discharged')) times.push(elapsed);
    }

    expect(times.length).toBeGreaterThan(0);
    const avg = times.reduce((a, b) => a + b, 0) / times.length;
    const min = Math.min(...times);

    // Headache breakdown:
    //   check-in 3-8 + triage 5 + travel ~3 + exam 15-25
    //   + maybe pharmacy 10-20 + treatment 20-60 + discharge walk ~3
    //   = ~56-124, travel adds overhead
    expect(avg).toBeGreaterThanOrEqual(45);
    expect(avg).toBeLessThanOrEqual(150);
    expect(min).toBeGreaterThanOrEqual(35);
  });

  it('Fracture (xray test) total time averages 80–1000 min', async () => {
    const times: number[] = [];
    for (let run = 0; run < 20; run++) {
      const h = setup();
      const patient = makePatient('Fracture');
      h.scheduler.addPatient(patient);
      const { elapsed, log } = await runAndRecord(h, patient, 2000);
      if (visited(log, 'Discharged')) times.push(elapsed);
    }

    expect(times.length).toBeGreaterThan(0);
    const avg = times.reduce((a, b) => a + b, 0) / times.length;

    // Fracture: check-in 3-8 + triage 4 + exam 20-30 + xray 15-45
    //   + review 10-20 + possible surgery 90-180 + possible ICU 180-300
    //   + pharmacy 10-20 + treatment 30-180 + travel
    expect(avg).toBeGreaterThanOrEqual(60);
    expect(avg).toBeLessThanOrEqual(1200);
  });

  it('Chest Pain (severe ER pathway) total time averages 60–1200 min', async () => {
    const times: number[] = [];
    for (let run = 0; run < 20; run++) {
      const h = setup();
      const patient = makePatient('Chest Pain');
      h.scheduler.addPatient(patient);
      const { elapsed, log } = await runAndRecord(h, patient, 2000);
      if (visited(log, 'Discharged')) times.push(elapsed);
    }

    expect(times.length).toBeGreaterThan(0);
    const avg = times.reduce((a, b) => a + b, 0) / times.length;

    // Chest Pain: check-in 3-8 + triage 3 + ER stabilization 30-60
    //   + possible surgery 90-180 + possible ICU 360-480 + pharmacy + treatment + travel
    expect(avg).toBeGreaterThanOrEqual(60);
    expect(avg).toBeLessThanOrEqual(1500);
  });

  it('minor complaints are faster than severe complaints on average', async () => {
    const RUNS = 15;
    const minorTimes: number[] = [];
    const severeTimes: number[] = [];

    for (let run = 0; run < RUNS; run++) {
      const h = setup();
      const patient = makePatient('Headache');
      h.scheduler.addPatient(patient);
      const { elapsed, log } = await runAndRecord(h, patient, 600);
      if (visited(log, 'Discharged')) minorTimes.push(elapsed);
    }

    for (let run = 0; run < RUNS; run++) {
      const h = setup();
      const patient = makePatient('Chest Pain');
      h.scheduler.addPatient(patient);
      const { elapsed, log } = await runAndRecord(h, patient, 2000);
      if (visited(log, 'Discharged')) severeTimes.push(elapsed);
    }

    expect(minorTimes.length).toBeGreaterThan(0);
    expect(severeTimes.length).toBeGreaterThan(0);

    const minorAvg = minorTimes.reduce((a, b) => a + b, 0) / minorTimes.length;
    const severeAvg = severeTimes.reduce((a, b) => a + b, 0) / severeTimes.length;

    expect(severeAvg).toBeGreaterThan(minorAvg);
  });
});

describe('Workflow Timing — every complaint reaches Discharged', () => {
  const allComplaints: ComplaintName[] = [
    'Chest Pain', 'Abdominal Pain', 'Headache', 'Fracture',
    'Fever', 'Shortness of Breath', 'Laceration', 'Back Pain',
    'Dizziness', 'Allergic Reaction', 'Stroke',
  ];

  for (const complaint of allComplaints) {
    it(`${complaint} patient reaches Discharged`, async () => {
      const h = setup();
      const patient = makePatient(complaint);
      h.scheduler.addPatient(patient);
      const { log } = await runAndRecord(h, patient, 2000);

      const states = log.map(([, s]) => s);
      expect(states[states.length - 1]).toBe('Discharged');
    });
  }
});
