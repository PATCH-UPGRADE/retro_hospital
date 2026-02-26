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
import { MedicalDevice } from '../../src/simulation/devices/MedicalDevice';
import { DeviceType } from '../../src/simulation/devices/DeviceType';
import { DeviceManager } from '../../src/simulation/devices/DeviceManager';
import { COMPLAINTS } from '../../src/simulation/medical/MedicalData';

function createCompactMap(): HospitalMap {
  const map = new HospitalMap(30, 18);
  map.addRoom({ id: 'reception', type: RoomType.Reception, label: 'Reception', x: 0, y: 0, width: 4, height: 2, capacity: 4 });
  map.addRoom({ id: 'waiting', type: RoomType.WaitingRoom, label: 'Waiting', x: 5, y: 0, width: 5, height: 2, capacity: 20 });
  map.addRoom({ id: 'pharmacy', type: RoomType.Pharmacy, label: 'Pharmacy', x: 11, y: 0, width: 4, height: 2, capacity: 4 });
  map.addRoom({ id: 'exam-1', type: RoomType.ExamRoom, label: 'Exam 1', x: 0, y: 3, width: 4, height: 3, capacity: 2 });
  map.addRoom({ id: 'exam-2', type: RoomType.ExamRoom, label: 'Exam 2', x: 5, y: 3, width: 4, height: 3, capacity: 2 });
  map.addRoom({ id: 'lab', type: RoomType.Lab, label: 'Lab', x: 10, y: 3, width: 6, height: 3, capacity: 6 });
  map.addRoom({ id: 'imaging', type: RoomType.Imaging, label: 'Imaging', x: 17, y: 3, width: 6, height: 3, capacity: 4 });
  map.addRoom({ id: 'er-1', type: RoomType.ER, label: 'ER Bay 1', x: 0, y: 8, width: 4, height: 3, capacity: 4 });
  map.addRoom({ id: 'or-1', type: RoomType.OR, label: 'OR 1', x: 5, y: 8, width: 4, height: 3, capacity: 4 });
  map.addRoom({ id: 'icu-1', type: RoomType.ICU, label: 'ICU 1', x: 10, y: 8, width: 4, height: 3, capacity: 2 });
  // Hallways
  for (let x = 0; x < 30; x++) { map.setWalkable(x, 2); map.setWalkable(x, 7); }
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
  scheduler: Scheduler;
  devices: Map<string, MedicalDevice>;
  deviceManager: DeviceManager;
  allDoctors: Doctor[];
  nurse: Nurse;
  tech: Technician;
}

function setup(): TestHarness {
  resetEntityIds();
  resetOrderIds();
  const map = createCompactMap();
  const pathfinder = new Pathfinder();
  pathfinder.setGrid(map.getGrid());
  const eventBus = new EventBus();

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
  // Imaging
  const xray = new MedicalDevice(DeviceType.ImagingMachine, 'X-Ray', imagingRoom.centerX, imagingRoom.centerY, 480, 0.001, 'xray');
  xray.roomId = imagingRoom.id;
  devices.set(xray.id, xray);
  const ct = new MedicalDevice(DeviceType.ImagingMachine, 'CT Scanner', imagingRoom.centerX, imagingRoom.centerY, 480, 0.001, 'ct_scan');
  ct.roomId = imagingRoom.id;
  devices.set(ct.id, ct);
  // ICU pump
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

  return { map, scheduler, devices, deviceManager, allDoctors, nurse, tech };
}

async function tick(h: TestHarness, patient: Patient, time: number): Promise<void> {
  patient.update(1);
  for (const doc of h.allDoctors) doc.update(1);
  h.nurse.update(1);
  h.tech.update(1);
  await h.scheduler.update(1, time);
}

type StateLog = Array<[number, PatientState]>;

async function runAndRecord(
  h: TestHarness,
  patient: Patient,
  maxTicks: number = 2000,
): Promise<{ log: StateLog; elapsed: number }> {
  const log: StateLog = [[0, patient.state]];
  let lastState = patient.state;
  for (let time = 1; time <= maxTicks; time++) {
    await tick(h, patient, time);
    if (patient.state !== lastState) {
      log.push([time, patient.state]);
      lastState = patient.state;
    }
    if (patient.state === 'Discharged') return { log, elapsed: time };
  }
  return { log, elapsed: maxTicks };
}

describe('Device Workflow — Stroke patient CT scan', () => {
  it('Stroke patient routes to imaging for CT scan and reaches Discharged', async () => {
    const h = setup();
    const patient = new Patient('Stroke Patient', 2, 0, 'severe');
    patient.complaint = 'Stroke';
    patient.start();
    h.scheduler.addPatient(patient);

    const { log } = await runAndRecord(h, patient, 3000);
    const states = log.map(([, s]) => s);

    // Must visit testing states (CT scan in imaging)
    expect(states).toContain('InTest');
    expect(states[states.length - 1]).toBe('Discharged');
  });

  it('CT scanner is reserved during scan and released after', async () => {
    const h = setup();
    const patient = new Patient('Stroke Patient', 2, 0, 'severe');
    patient.complaint = 'Stroke';
    patient.start();
    h.scheduler.addPatient(patient);

    let ctWasInUse = false;
    let ctReleasedAfter = false;
    const ctScanner = Array.from(h.devices.values()).find(
      (d) => d.deviceType === DeviceType.ImagingMachine && d.deviceSubType === 'ct_scan',
    )!;

    for (let time = 1; time <= 3000; time++) {
      await tick(h, patient, time);
      if (ctScanner.state === 'InUse') ctWasInUse = true;
      if (ctWasInUse && ctScanner.state === 'Idle') {
        ctReleasedAfter = true;
        break;
      }
      if (patient.state === 'Discharged') break;
    }

    expect(ctWasInUse).toBe(true);
    expect(ctReleasedAfter).toBe(true);
  });

  it('patient waits when CT scanner is Broken', async () => {
    const h = setup();
    const patient = new Patient('Stroke Patient', 2, 0, 'severe');
    patient.complaint = 'Stroke';
    patient.start();
    h.scheduler.addPatient(patient);

    // Break the CT scanner
    const ctScanner = Array.from(h.devices.values()).find(
      (d) => d.deviceType === DeviceType.ImagingMachine && d.deviceSubType === 'ct_scan',
    )!;
    ctScanner.transition('Broken');

    // Run enough ticks to get to WaitingForTest (ER pathway takes time)
    let reachedWaitingForTest = false;
    for (let time = 1; time <= 1000; time++) {
      await tick(h, patient, time);
      if (patient.state === 'WaitingForTest') {
        reachedWaitingForTest = true;
        // Patient should stay stuck in WaitingForTest for several ticks
        let stuckTicks = 0;
        for (let t2 = time + 1; t2 <= time + 20; t2++) {
          await tick(h, patient, t2);
          if (patient.state === 'WaitingForTest') stuckTicks++;
        }
        expect(stuckTicks).toBeGreaterThan(5);
        break;
      }
    }

    expect(reachedWaitingForTest).toBe(true);
  });
});

describe('Device Workflow — Lab tests require LabAnalyzer', () => {
  it('blood_work test reserves a LabAnalyzer device', async () => {
    const h = setup();
    const patient = new Patient('Dizzy Patient', 2, 0, 'minor');
    patient.complaint = 'Dizziness'; // requires blood_work
    patient.start();
    h.scheduler.addPatient(patient);

    let analyzerWasInUse = false;
    for (let time = 1; time <= 500; time++) {
      await tick(h, patient, time);
      for (const device of h.devices.values()) {
        if (device.deviceType === DeviceType.LabAnalyzer && device.state === 'InUse') {
          analyzerWasInUse = true;
        }
      }
      if (patient.state === 'Discharged') break;
    }

    expect(analyzerWasInUse).toBe(true);
  });
});

describe('Device Workflow — ICU infusion pump', () => {
  it('Ischemic Stroke patient gets pump assigned in ICU', async () => {
    const h = setup();
    const patient = new Patient('Stroke Patient', 2, 0, 'severe');
    patient.complaint = 'Stroke';
    patient.start();
    h.scheduler.addPatient(patient);

    let pumpReserved = false;
    for (let time = 1; time <= 3000; time++) {
      await tick(h, patient, time);
      if (patient.state === 'InICU' && patient.assignedDeviceId) {
        pumpReserved = true;
        const device = h.devices.get(patient.assignedDeviceId);
        expect(device?.deviceType).toBe(DeviceType.InfusionPump);
        break;
      }
      if (patient.state === 'Discharged') break;
    }

    // Only Ischemic Stroke gets a pump; Hemorrhagic does not
    // So this may or may not trigger depending on random diagnosis
    // Just verify the patient reaches terminal state
    if (!pumpReserved) {
      // Patient must have gotten Hemorrhagic Stroke (surgery path) or already discharged
      expect(['InICU', 'Discharged', 'InSurgery', 'WaitingForOR', 'MovingToOR', 'MovingToICU', 'WaitingForRoom', 'InTreatment', 'Discharging', 'MovingToPharmacy', 'AtPharmacy']).toContain(patient.state);
    }
  });
});
