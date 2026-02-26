/**
 * Tests for medivac transfer of blocked severe patients.
 *
 * When a severe patient is blocked from progressing (e.g. CT scanner down,
 * imaging disabled by cyber threat) for ≥15 game-minutes, they are medivaced
 * to another facility via the existing discharge-walk-to-exit flow.
 */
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
import { resetDeviceIds } from '../../src/simulation/devices/MedicalDevice';
import { SurgeManager } from '../../src/simulation/surge/SurgeManager';

// ── Test helpers ──────────────────────────────────────────────────────────────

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
  for (let x = 0; x < 30; x++) { map.setWalkable(x, 2); map.setWalkable(x, 7); }
  for (let y = 0; y < 16; y++) { map.setWalkable(2, y); map.setWalkable(7, y); map.setWalkable(12, y); map.setWalkable(18, y); map.setWalkable(25, y); }
  return map;
}

interface TestHarness {
  map: HospitalMap;
  scheduler: Scheduler;
  roomManager: RoomManager;
  eventBus: EventBus;
  doctors: Doctor[];
  nurses: Nurse[];
  technicians: Technician[];
  devices: Map<string, MedicalDevice>;
  deviceManager: DeviceManager;
}

function setup(): TestHarness {
  resetEntityIds();
  resetOrderIds();
  resetDeviceIds();
  const map = createTestMap();
  const pathfinder = new Pathfinder();
  pathfinder.setGrid(map.getGrid());
  const eventBus = new EventBus();

  const devices = new Map<string, MedicalDevice>();
  const labRoom = map.getRoomsByType(RoomType.Lab)[0];
  const imagingRoom = map.getRoomsByType(RoomType.Imaging)[0];
  for (let i = 1; i <= 2; i++) {
    const d = new MedicalDevice(DeviceType.LabAnalyzer, `Analyzer ${i}`, labRoom.centerX, labRoom.centerY);
    d.roomId = labRoom.id;
    devices.set(d.id, d);
  }
  const ct = new MedicalDevice(DeviceType.ImagingMachine, 'CT Scanner', imagingRoom.centerX, imagingRoom.centerY, 480, 0.001, 'ct_scan');
  ct.roomId = imagingRoom.id;
  devices.set(ct.id, ct);

  const deviceManager = new DeviceManager(devices);
  const roomManager = new RoomManager(map, deviceManager);
  const scheduler = new Scheduler(map, pathfinder, eventBus, roomManager, undefined, deviceManager);

  const doctors: Doctor[] = [];
  for (let i = 0; i < 2; i++) {
    const doc = new Doctor(`Dr. ${i}`, 2, 2, 'General', 0, 24);
    doc.start(); doc.transition('Idle');
    scheduler.addDoctor(doc); doctors.push(doc);
  }
  const nurses: Nurse[] = [];
  const nurse = new Nurse('Nurse 0', 2, 2, 0, 24);
  nurse.start(); nurse.transition('Idle');
  scheduler.addNurse(nurse); nurses.push(nurse);

  const receptionists: Receptionist[] = [];
  const rec = new Receptionist('Rec 0', 2, 0);
  rec.start(); scheduler.addReceptionist(rec); receptionists.push(rec);

  const technicians: Technician[] = [];
  const tech = new Technician('Tech A', 18, 4, 0, 24);
  tech.start(); tech.transition('Idle');
  scheduler.addTechnician(tech); technicians.push(tech);

  return { map, scheduler, roomManager, eventBus, doctors, nurses, technicians, devices, deviceManager };
}

/**
 * Create a severe patient in a specific state, registered in the scheduler's
 * patient map but NOT in any queue (so the normal pipeline doesn't move them).
 */
function createBlockedPatient(h: TestHarness, state: 'WaitingForRoom' | 'WaitingForTest'): Patient {
  const patient = new Patient('Test Patient', 2, 2, 'severe');
  patient.start();
  patient.transition(state);
  patient.isBlocked = true;
  // Register directly in scheduler's patient map, bypassing checkInQueue
  (h.scheduler as any).patients.set(patient.id, patient);
  return patient;
}

async function tick(h: TestHarness, dt: number): Promise<void> {
  await h.scheduler.update(dt, 0);
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('Medivac — blockedTime tracking', () => {
  let h: TestHarness;
  beforeEach(() => { h = setup(); });

  it('increments blockedTime while patient is blocked', async () => {
    const patient = createBlockedPatient(h, 'WaitingForRoom');
    await tick(h, 5);
    expect(patient.blockedTime).toBe(5);
    await tick(h, 3);
    expect(patient.blockedTime).toBe(8);
  });

  it('resets blockedTime when patient is unblocked', async () => {
    const patient = createBlockedPatient(h, 'WaitingForRoom');
    await tick(h, 5);
    expect(patient.blockedTime).toBe(5);

    patient.isBlocked = false;
    await tick(h, 1);
    expect(patient.blockedTime).toBe(0);
  });
});

describe('Medivac — trigger conditions', () => {
  let h: TestHarness;
  beforeEach(() => { h = setup(); });

  it('severe patient medivaced after 15 game-minutes blocked', async () => {
    const patient = createBlockedPatient(h, 'WaitingForRoom');
    await tick(h, 15);
    expect(patient.isMedivaced).toBe(true);
    expect(patient.state).toBe('Discharging');
  });

  it('non-severe blocked patient is NOT medivaced', async () => {
    const patient = new Patient('Minor Patient', 2, 2, 'minor');
    patient.start();
    patient.transition('WaitingForRoom');
    patient.isBlocked = true;
    (h.scheduler as any).patients.set(patient.id, patient);

    await tick(h, 20);
    expect(patient.isMedivaced).toBe(false);
    expect(patient.state).not.toBe('Discharging');
  });

  it('triggers at exactly 15 minutes (boundary: >=)', async () => {
    const patient = createBlockedPatient(h, 'WaitingForRoom');
    await tick(h, 15);
    expect(patient.isMedivaced).toBe(true);
  });

  it('does NOT trigger at 14.9 minutes (boundary: just under)', async () => {
    const patient = createBlockedPatient(h, 'WaitingForRoom');
    await tick(h, 14.9);
    expect(patient.isMedivaced).toBe(false);
    expect(patient.state).toBe('WaitingForRoom');
  });
});

describe('Medivac — event emission and stats', () => {
  let h: TestHarness;
  beforeEach(() => { h = setup(); });

  it('emits patient:medivac event on trigger', async () => {
    const patient = createBlockedPatient(h, 'WaitingForRoom');
    let emitted = false;
    h.eventBus.on('patient:medivac', () => { emitted = true; });

    await tick(h, 15);
    expect(emitted).toBe(true);
  });

  it('medivacCount increments via SurgeManager', () => {
    const surge = new SurgeManager(40);
    expect(surge.medivacCount).toBe(0);
    surge.recordMedivac();
    surge.recordMedivac();
    expect(surge.medivacCount).toBe(2);
  });
});

describe('Medivac — resource cleanup', () => {
  let h: TestHarness;
  beforeEach(() => { h = setup(); });

  it('releases assigned room on medivac', async () => {
    const patient = createBlockedPatient(h, 'WaitingForRoom');
    // Assign a room manually
    const examRoom = h.map.getRoomsByType(RoomType.ExamRoom)[0];
    h.roomManager.reserve(RoomType.ExamRoom, patient.id);
    patient.assignedRoomId = examRoom.id;
    examRoom.addOccupant(patient.id);

    await tick(h, 15);
    expect(patient.assignedRoomId).toBeNull();
    expect(examRoom.occupants).not.toContain(patient.id);
  });

  it('releases device from pending orders on medivac', async () => {
    const patient = createBlockedPatient(h, 'WaitingForTest');
    // Reserve a device and attach it to a pending order
    const ctDevice = Array.from(h.devices.values()).find(d => d.deviceType === DeviceType.ImagingMachine)!;
    h.deviceManager.reserve(ctDevice.id, patient.id);
    patient.pendingOrders.push({
      id: 'test-order',
      patientId: patient.id,
      doctorId: 'doctor-1',
      testType: 'ct_scan',
      status: 'PatientEnRoute',
      targetRoomId: 'imaging',
      deviceId: ctDevice.id,
      technicianId: null,
      orderedAt: 0,
      startedAt: null,
      completesAt: null,
      usedFallback: false,
    });

    await tick(h, 15);
    expect(patient.isMedivaced).toBe(true);
    // Device should be released (available again)
    const available = h.deviceManager.findAvailableInRoom(ctDevice.roomId!, DeviceType.ImagingMachine);
    expect(available).toBeTruthy();
  });

  it('frees assigned doctor on medivac', async () => {
    const patient = createBlockedPatient(h, 'WaitingForRoom');
    const doctor = h.doctors[0];
    doctor.addPatient(patient.id);
    doctor.currentPatientId = patient.id;
    patient.assignedDoctorId = doctor.id;

    await tick(h, 15);
    expect(patient.assignedDoctorId).toBeNull();
    expect(doctor.state).toBe('Idle');
  });

  it('removes patient from labQueue on medivac', async () => {
    // Disable imaging so processLabQueue keeps the patient blocked in WaitingForTest
    h.scheduler.setImagingEnabledFn(() => false);

    const patient = createBlockedPatient(h, 'WaitingForTest');
    // Give the patient a pending imaging order so processPostTestRouting skips them
    patient.pendingOrders.push({
      id: 'dummy-order',
      patientId: patient.id,
      doctorId: 'doctor-1',
      testType: 'ct_scan',
      status: 'PatientEnRoute',
      targetRoomId: 'imaging',
      deviceId: null,
      technicianId: null,
      orderedAt: 0,
      startedAt: null,
      completesAt: null,
      usedFallback: false,
    });
    // Add to labQueue (as processLabQueue expects)
    (h.scheduler as any).labQueue.push(patient.id);

    await tick(h, 15);
    expect(patient.isMedivaced).toBe(true);
    expect(h.scheduler.getLabQueueLength()).toBe(0);
  });
});
