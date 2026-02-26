/**
 * Regression tests for downtime fallback bugs:
 *
 * Bug 1 — Duration stacking: fallback durationMult was applied ON TOP OF the
 *   lab multiplier instead of replacing it. During ransomware (labMult=4.0,
 *   imaging fallback durationMult=3.0), this produced 12x slowdowns instead
 *   of the intended 3x. Imaging tests that normally take 45–90 min would take
 *   540–1080 min (9–18 hours).
 *
 * Bug 2 — isBlocked not cleared: when a patient was blocked (no fallback),
 *   then a fallback activated on a later tick, the fallback retry path would
 *   `continue` without clearing isBlocked. processMedivacs accumulated
 *   blockedTime each tick → premature medivac of severe patients even though
 *   the fallback was available and would eventually succeed.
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
import type { FallbackConfig } from '../../src/config/DowntimeConfig';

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
  const xray = new MedicalDevice(DeviceType.ImagingMachine, 'X-Ray', imagingRoom.centerX, imagingRoom.centerY, 480, 0.001, 'xray');
  xray.roomId = imagingRoom.id;
  devices.set(xray.id, xray);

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

  const rec = new Receptionist('Rec 0', 2, 0);
  rec.start(); scheduler.addReceptionist(rec);

  const technicians: Technician[] = [];
  const tech = new Technician('Tech A', 18, 4, 0, 24);
  tech.start(); tech.transition('Idle');
  scheduler.addTechnician(tech); technicians.push(tech);

  return { map, scheduler, roomManager, eventBus, doctors, nurses, technicians, devices, deviceManager };
}

async function tick(h: TestHarness, patients: Patient | Patient[], time: number): Promise<void> {
  const ps = Array.isArray(patients) ? patients : [patients];
  for (const p of ps) p.update(1);
  for (const d of h.doctors) d.update(1);
  for (const n of h.nurses) n.update(1);
  for (const t of h.technicians) t.update(1);
  await h.scheduler.update(1, time);
}

// ── Bug 1: Fallback duration must replace lab multiplier, not stack ──────────

describe('Fallback duration — no stacking with lab multiplier', () => {
  it('imaging fallback test completes within 3x base duration, not 12x', async () => {
    const h = setup();

    // Simulate ransomware conditions: imaging disabled + lab multiplier 4.0
    h.scheduler.setImagingEnabledFn(() => false);
    h.scheduler.setLabMultiplierFn(() => 4.0);

    // Wire imaging fallback (3.0x duration, 0% failure for determinism)
    const imagingFallback: FallbackConfig = {
      method: 'bedside_ultrasound', durationMult: 3.0, failureRate: 0, maxRetries: 3,
    };
    h.scheduler.setImagingFallbackFn(() => imagingFallback);
    h.scheduler.setFallbackCallbacks(() => {}, () => {});

    // Stroke requires ct_scan (imaging, 45–90 min base)
    const patient = new Patient('Stroke Patient', 2, 0, 'severe');
    patient.complaint = 'Stroke';
    patient.start();
    h.scheduler.addPatient(patient);

    // Run until patient enters InTest
    let startedTestAt = -1;
    for (let time = 1; time <= 500; time++) {
      await tick(h, patient, time);
      if (patient.state === 'InTest' && startedTestAt < 0) {
        startedTestAt = time;
        break; // stop so we can measure duration from here
      }
    }

    expect(startedTestAt).toBeGreaterThan(0);

    // Continue ticking until test completes or we exceed the stacked duration
    let completedAt = -1;
    // ct_scan max = 90 min. With stacking bug: 90 * 4.0 * 3.0 = 1080 ticks.
    // With fix: 90 * 3.0 = 270 ticks. Run 400 ticks — test MUST complete.
    for (let time = startedTestAt + 1; time <= startedTestAt + 400; time++) {
      await tick(h, patient, time);
      if (patient.state !== 'InTest') {
        completedAt = time;
        break;
      }
    }

    expect(completedAt).toBeGreaterThan(0);

    // Duration must be within 3.0x base range (45*3=135 to 90*3=270), not 12x (540–1080)
    const duration = completedAt - startedTestAt;
    expect(duration).toBeLessThanOrEqual(270);
    expect(duration).toBeGreaterThanOrEqual(135);
  });

  it('lab fallback test completes within 2.5x base duration, not 10x', async () => {
    const h = setup();

    // Lab multiplier 4.0 — triggers lab fallback (>= 3.0 threshold)
    h.scheduler.setLabMultiplierFn(() => 4.0);

    // Break all lab analyzer devices so device reservation fails → lab fallback activates
    for (const device of h.devices.values()) {
      if (device.deviceType === DeviceType.LabAnalyzer) {
        device.transition('Broken');
      }
    }

    // Wire lab fallback (2.5x duration, 0% failure for determinism)
    const labFallback: FallbackConfig = {
      method: 'point_of_care_testing', durationMult: 2.5, failureRate: 0, maxRetries: 3,
    };
    h.scheduler.setLabFallbackFn(() => labFallback);
    h.scheduler.setFallbackCallbacks(() => {}, () => {});

    // Dizziness requires blood_work (lab, 30–60 min base)
    const patient = new Patient('Dizzy Patient', 2, 0, 'minor');
    patient.complaint = 'Dizziness';
    patient.start();
    h.scheduler.addPatient(patient);

    let startedTestAt = -1;
    for (let time = 1; time <= 500; time++) {
      await tick(h, patient, time);
      if (patient.state === 'InTest' && startedTestAt < 0) {
        startedTestAt = time;
        break;
      }
    }

    expect(startedTestAt).toBeGreaterThan(0);

    let completedAt = -1;
    // blood_work max = 60 min. With stacking bug: 60 * 4.0 * 2.5 = 600 ticks.
    // With fix: 60 * 2.5 = 150 ticks. Run 200 ticks — test MUST complete.
    for (let time = startedTestAt + 1; time <= startedTestAt + 200; time++) {
      await tick(h, patient, time);
      if (patient.state !== 'InTest') {
        completedAt = time;
        break;
      }
    }

    expect(completedAt).toBeGreaterThan(0);

    // Duration must be within 2.5x base range (30*2.5=75 to 60*2.5=150), not 10x (300–600)
    const duration = completedAt - startedTestAt;
    expect(duration).toBeLessThanOrEqual(150);
    expect(duration).toBeGreaterThanOrEqual(75);
  });

  it('normal path (no fallback) still applies lab multiplier', async () => {
    const h = setup();

    // Lab multiplier 2.0 — NOT high enough to trigger lab fallback (< 3.0)
    h.scheduler.setLabMultiplierFn(() => 2.0);
    // No fallback wired — use default (returns null)

    const patient = new Patient('Dizzy Patient', 2, 0, 'minor');
    patient.complaint = 'Dizziness'; // blood_work, 30–60 min base
    patient.start();
    h.scheduler.addPatient(patient);

    let startedTestAt = -1;
    for (let time = 1; time <= 500; time++) {
      await tick(h, patient, time);
      if (patient.state === 'InTest' && startedTestAt < 0) {
        startedTestAt = time;
        break;
      }
    }

    expect(startedTestAt).toBeGreaterThan(0);

    let completedAt = -1;
    for (let time = startedTestAt + 1; time <= startedTestAt + 200; time++) {
      await tick(h, patient, time);
      if (patient.state !== 'InTest') {
        completedAt = time;
        break;
      }
    }

    expect(completedAt).toBeGreaterThan(0);

    // Duration should be within 2x base range: 30*2=60 to 60*2=120
    const duration = completedAt - startedTestAt;
    expect(duration).toBeGreaterThanOrEqual(60);
    expect(duration).toBeLessThanOrEqual(120);
  });
});

// ── Bug 2: isBlocked must be cleared when fallback is available ─────────────

describe('Fallback clears isBlocked — prevents spurious medivac', () => {
  it('isBlocked cleared during fallback retry ticks, preventing medivac', async () => {
    // This test exposes the bug where isBlocked stayed true during fallback
    // retry failures, allowing processMedivacs to accumulate blockedTime
    // and medivac the patient even though the fallback was available.
    const h = setup();

    let fallbackActive = false;
    h.scheduler.setImagingEnabledFn(() => false);
    // failureRate=1.0: every attempt fails until maxRetries exhausted.
    // During those retry ticks, the patient must NOT have isBlocked=true.
    h.scheduler.setImagingFallbackFn(() => fallbackActive
      ? { method: 'bedside_ultrasound', durationMult: 3.0, failureRate: 1.0, maxRetries: 3 }
      : null);
    h.scheduler.setFallbackCallbacks(() => {}, () => {});

    const patient = new Patient('Stroke Patient', 2, 0, 'severe');
    patient.complaint = 'Stroke';
    patient.start();
    h.scheduler.addPatient(patient);

    // Phase 1: Get to WaitingForTest + blocked (no fallback yet)
    for (let time = 1; time <= 500; time++) {
      await tick(h, patient, time);
      if (patient.isBlocked && patient.state === 'WaitingForTest') break;
    }
    expect(patient.isBlocked).toBe(true);

    // Phase 2: Activate fallback with 100% failure rate
    fallbackActive = true;

    // Tick once — the fallback path should clear isBlocked even though the
    // retry roll fails. Without the fix, isBlocked stays true from phase 1.
    await tick(h, patient, 501);

    // KEY ASSERTION: isBlocked must be false even though the fallback retry failed.
    // This prevents processMedivacs from accumulating blockedTime.
    expect(patient.isBlocked).toBe(false);
    expect(patient.blockedTime).toBe(0);
  });

  it('severe patient not medivaced despite 20+ ticks of fallback retries', async () => {
    const h = setup();

    h.scheduler.setImagingEnabledFn(() => false);
    // 100% failure rate, max 50 retries — patient will retry for many ticks
    h.scheduler.setImagingFallbackFn(() =>
      ({ method: 'bedside_ultrasound', durationMult: 3.0, failureRate: 1.0, maxRetries: 50 }));
    h.scheduler.setFallbackCallbacks(() => {}, () => {});

    const patient = new Patient('Stroke Patient', 2, 0, 'severe');
    patient.complaint = 'Stroke';
    patient.start();
    h.scheduler.addPatient(patient);

    let medivaced = false;
    h.eventBus.on('patient:medivac', () => { medivaced = true; });

    // Run 600 ticks — enough for patient to reach WaitingForTest and spend
    // many ticks in the fallback retry loop (well past the 15-minute medivac
    // threshold if isBlocked were true). Without the fix, the patient would
    // be medivaced around tick 15 after becoming blocked.
    for (let time = 1; time <= 600; time++) {
      await tick(h, patient, time);
    }

    expect(medivaced).toBe(false);
  });

  it('blocked patient proceeds through fallback to InTest after fallback activates', async () => {
    const h = setup();

    h.scheduler.setImagingEnabledFn(() => false);
    let fallbackActive = false;
    h.scheduler.setImagingFallbackFn(() => fallbackActive
      ? { method: 'bedside_ultrasound', durationMult: 3.0, failureRate: 0, maxRetries: 3 }
      : null);
    h.scheduler.setFallbackCallbacks(() => {}, () => {});

    const patient = new Patient('Stroke Patient', 2, 0, 'severe');
    patient.complaint = 'Stroke';
    patient.start();
    h.scheduler.addPatient(patient);

    // Get to blocked state
    for (let time = 1; time <= 500; time++) {
      await tick(h, patient, time);
      if (patient.isBlocked && patient.state === 'WaitingForTest') break;
    }
    expect(patient.isBlocked).toBe(true);

    // Activate fallback (0% failure — succeeds immediately)
    fallbackActive = true;

    // Patient should advance to InTest within a few ticks
    let reachedInTest = false;
    for (let time = 501; time <= 510; time++) {
      await tick(h, patient, time);
      if (patient.state === 'InTest') {
        reachedInTest = true;
        break;
      }
    }

    expect(reachedInTest).toBe(true);
    expect(patient.isBlocked).toBe(false);

    // Verify the order was marked as fallback
    const fallbackOrder = patient.pendingOrders.find((o) => o.usedFallback);
    expect(fallbackOrder).toBeDefined();
  });
});
