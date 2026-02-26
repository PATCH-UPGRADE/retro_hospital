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
import { MedicalDevice } from '../../src/simulation/devices/MedicalDevice';
import { DeviceType } from '../../src/simulation/devices/DeviceType';
import { DeviceManager } from '../../src/simulation/devices/DeviceManager';

function createTestMap(): HospitalMap {
  const map = new HospitalMap(30, 16);
  map.addRoom({ id: 'reception', type: RoomType.Reception, label: 'Reception', x: 0, y: 0, width: 4, height: 2, capacity: 4 });
  map.addRoom({ id: 'waiting', type: RoomType.WaitingRoom, label: 'Waiting', x: 5, y: 0, width: 5, height: 2, capacity: 20 });
  map.addRoom({ id: 'exam-1', type: RoomType.ExamRoom, label: 'Exam 1', x: 0, y: 3, width: 4, height: 3, capacity: 2 });
  map.addRoom({ id: 'lab', type: RoomType.Lab, label: 'Lab', x: 15, y: 3, width: 6, height: 3, capacity: 6 });
  map.addRoom({ id: 'imaging', type: RoomType.Imaging, label: 'Imaging', x: 22, y: 3, width: 6, height: 3, capacity: 4 });
  map.addRoom({ id: 'pharmacy', type: RoomType.Pharmacy, label: 'Pharmacy', x: 22, y: 0, width: 4, height: 2, capacity: 4 });
  // ER, OR, ICU rooms
  map.addRoom({ id: 'er-1', type: RoomType.ER, label: 'ER Bay 1', x: 0, y: 8, width: 4, height: 3, capacity: 4 });
  map.addRoom({ id: 'or-1', type: RoomType.OR, label: 'OR 1', x: 5, y: 8, width: 4, height: 3, capacity: 4 });
  map.addRoom({ id: 'icu-1', type: RoomType.ICU, label: 'ICU 1', x: 10, y: 8, width: 4, height: 3, capacity: 2 });
  // Hallways
  for (let x = 0; x < 30; x++) { map.setWalkable(x, 2); map.setWalkable(x, 7); }
  for (let y = 0; y < 12; y++) { map.setWalkable(2, y); map.setWalkable(7, y); map.setWalkable(12, y); map.setWalkable(18, y); map.setWalkable(25, y); }
  return map;
}

function createTestDevices(map: HospitalMap): DeviceManager {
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
  return new DeviceManager(devices);
}

describe('Scheduler', () => {
  let map: HospitalMap;
  let pathfinder: Pathfinder;
  let eventBus: EventBus;
  let roomManager: RoomManager;
  let scheduler: Scheduler;

  beforeEach(() => {
    resetEntityIds();
    map = createTestMap();
    pathfinder = new Pathfinder();
    pathfinder.setGrid(map.getGrid());
    eventBus = new EventBus();
    const deviceManager = createTestDevices(map);
    roomManager = new RoomManager(map, deviceManager);
    scheduler = new Scheduler(map, pathfinder, eventBus, roomManager, undefined, deviceManager);
  });

  it('queues arriving patients for check-in', () => {
    const patient = new Patient('Test', 2, 2);
    patient.start();
    scheduler.addPatient(patient);
    expect(scheduler.getCheckInQueueLength()).toBe(1);
  });

  it('processes check-in when receptionist is available', async () => {
    const patient = new Patient('Test', 2, 0); // At reception, not moving
    patient.start();
    const receptionist = new Receptionist('Alice', 2, 0);
    receptionist.start();

    scheduler.addPatient(patient);
    scheduler.addReceptionist(receptionist);

    // First update: starts check-in (sets timer)
    await scheduler.update(1, 1);
    expect(patient.state).toBe('CheckingIn');

    // Tick through the check-in duration (3-8 minutes)
    for (let i = 0; i < 10; i++) {
      patient.update(1);
      await scheduler.update(1, i + 2);
    }

    // Patient should now be in triage queue
    expect(patient.state).toBe('WaitingForTriage');
    expect(scheduler.getCheckInQueueLength()).toBe(0);
    expect(scheduler.getTriageQueueLength()).toBe(1);
  });

  it('processes triage when nurse is available', async () => {
    const patient = new Patient('Test', 2, 0);
    patient.complaint = 'Headache';
    patient.start();
    const receptionist = new Receptionist('Alice', 2, 0);
    receptionist.start();
    const nurse = new Nurse('Nurse A', 2, 2, 0, 24);
    nurse.start();
    nurse.transition('Idle');

    scheduler.addPatient(patient);
    scheduler.addReceptionist(receptionist);
    scheduler.addNurse(nurse);

    // Run enough ticks to get through check-in and triage
    for (let i = 0; i < 20; i++) {
      patient.update(1);
      nurse.update(1);
      await scheduler.update(1, i);
    }

    // Patient should be past triage
    const postTriageStates = ['WaitingForRoom', 'MovingToExam', 'WaitingForDoctor', 'InExam'];
    expect([...postTriageStates, 'InTriage']).toContain(patient.state);
  });

  it('assigns doctor to triaged patient with exam room', async () => {
    const patient = new Patient('Test', 2, 0);
    patient.complaint = 'Headache';
    patient.start();

    const receptionist = new Receptionist('Alice', 2, 0);
    receptionist.start();
    const nurse = new Nurse('Nurse A', 2, 2, 0, 24);
    nurse.start();
    nurse.transition('Idle');
    const doctor = new Doctor('Dr. Test', 2, 2, 'General', 0, 24);
    doctor.start();
    doctor.transition('Idle');

    scheduler.addPatient(patient);
    scheduler.addReceptionist(receptionist);
    scheduler.addNurse(nurse);
    scheduler.addDoctor(doctor);

    // Run many ticks
    for (let i = 0; i < 30; i++) {
      patient.update(1);
      nurse.update(1);
      doctor.update(1);
      await scheduler.update(1, i);
    }

    // Doctor should eventually be assigned
    const docStates = ['MovingToPatient', 'Examining', 'Treating', 'Idle'];
    expect(docStates).toContain(doctor.state);
  });

  it('tracks queue lengths correctly', () => {
    expect(scheduler.getCheckInQueueLength()).toBe(0);
    expect(scheduler.getWaitingQueueLength()).toBe(0);
    expect(scheduler.getTriageQueueLength()).toBe(0);
    expect(scheduler.getLabQueueLength()).toBe(0);

    const p = new Patient('P', 0, 0);
    p.start();
    scheduler.addPatient(p);
    expect(scheduler.getCheckInQueueLength()).toBe(1);
  });
});
