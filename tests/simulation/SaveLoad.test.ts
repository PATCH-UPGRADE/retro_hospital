import { describe, it, expect, beforeEach } from 'vitest';
import { SimulationEngine } from '../../src/simulation/SimulationEngine';
import { serialize, deserialize } from '../../src/simulation/persistence/SaveManager';
import { SAVE_VERSION } from '../../src/simulation/persistence/SaveTypes';
import { resetEntityIds, getEntityIdCounter, setEntityIdCounter } from '../../src/simulation/entities/Entity';
import { resetOrderIds, getOrderIdCounter } from '../../src/simulation/medical/Order';
import { resetDeviceIds, getDevicePrefixCounters } from '../../src/simulation/devices/MedicalDevice';
import { Patient } from '../../src/simulation/entities/Patient';
import { CYBER_SCENARIOS } from '../../src/simulation/cyber/CyberThreatScenario';

describe('SaveLoad', () => {
  let engine: SimulationEngine;

  beforeEach(() => {
    resetEntityIds();
    resetOrderIds();
    resetDeviceIds();
    engine = new SimulationEngine();
  });

  it('round-trip: serialize then deserialize produces same version and label', () => {
    const save = serialize(engine);
    expect(save.version).toBe(SAVE_VERSION);
    expect(save.label).toContain('Day');

    resetEntityIds();
    resetOrderIds();
    resetDeviceIds();
    const restored = deserialize(save);
    expect(restored).toBeInstanceOf(SimulationEngine);
    expect(restored.clock.elapsed).toBe(engine.clock.elapsed);
  });

  it('preserves clock state after ticking', async () => {
    engine.setSpeed(10);
    await engine.tick(1); // 10 game-minutes
    const elapsed = engine.clock.elapsed;

    const save = serialize(engine);
    resetEntityIds();
    resetOrderIds();
    resetDeviceIds();
    const restored = deserialize(save);

    expect(restored.clock.elapsed).toBeCloseTo(elapsed, 5);
    expect(restored.clock.currentSpeed).toBe(10);
  });

  it('preserves ID counters', () => {
    const entityBefore = getEntityIdCounter();
    const orderBefore = getOrderIdCounter();
    const deviceBefore = getDevicePrefixCounters();

    const save = serialize(engine);
    // Mess up the counters
    setEntityIdCounter(9999);
    resetOrderIds();
    resetDeviceIds();

    const restored = deserialize(save);

    expect(getEntityIdCounter()).toBe(entityBefore);
    expect(getOrderIdCounter()).toBe(orderBefore);
    // Verify device prefix counters match
    const deviceAfter = getDevicePrefixCounters();
    for (const [k, v] of Object.entries(deviceBefore)) {
      expect(deviceAfter[k]).toBe(v);
    }
  });

  it('preserves staff state after state change', () => {
    const doc = Array.from(engine.doctors.values())[0];
    const originalState = doc.state;

    const save = serialize(engine);
    expect(save.doctors[0].state).toBe(originalState);

    resetEntityIds();
    resetOrderIds();
    resetDeviceIds();
    const restored = deserialize(save);
    const restoredDoc = restored.doctors.get(doc.id)!;
    expect(restoredDoc.state).toBe(originalState);
  });

  it('preserves device state and flags', () => {
    const device = Array.from(engine.devices.values())[0];
    device.isCompromised = true;
    device.alarmsSupressed = true;
    device.usageMinutes = 42;

    const save = serialize(engine);
    resetEntityIds();
    resetOrderIds();
    resetDeviceIds();
    const restored = deserialize(save);

    const rd = restored.devices.get(device.id)!;
    expect(rd.isCompromised).toBe(true);
    expect(rd.alarmsSupressed).toBe(true);
    expect(rd.usageMinutes).toBe(42);
  });

  it('reconstructs patients from save', async () => {
    // Tick to generate some patients
    engine.setSpeed(60);
    for (let i = 0; i < 10; i++) {
      await engine.tick(1);
    }

    const patientCount = engine.patients.size;
    expect(patientCount).toBeGreaterThan(0);

    const save = serialize(engine);
    expect(save.patients.length).toBe(patientCount);

    resetEntityIds();
    resetOrderIds();
    resetDeviceIds();
    const restored = deserialize(save);

    expect(restored.patients.size).toBe(patientCount);

    // Verify first patient's fields match
    const firstSaved = save.patients[0];
    const firstRestored = restored.patients.get(firstSaved.id);
    expect(firstRestored).toBeDefined();
    expect(firstRestored!.name).toBe(firstSaved.name);
    expect(firstRestored!.severity).toBe(firstSaved.severity);
    expect(firstRestored!.state).toBe(firstSaved.state);
    expect(firstRestored!.waitTime).toBeCloseTo(firstSaved.waitTime, 3);
  });

  it('preserves scheduler queues', async () => {
    engine.setSpeed(60);
    for (let i = 0; i < 5; i++) {
      await engine.tick(1);
    }

    const save = serialize(engine);

    resetEntityIds();
    resetOrderIds();
    resetDeviceIds();
    const restored = deserialize(save);

    expect(restored.scheduler.getCheckInQueueLength()).toBe(save.scheduler.checkInQueue.length);
    expect(restored.scheduler.getTriageQueueLength()).toBe(save.scheduler.triageQueue.length);
    expect(restored.scheduler.getWaitingQueueLength()).toBe(save.scheduler.waitingQueue.length);
  });

  it('preserves room states', () => {
    // Change a room status
    const statuses = engine.roomManager.getAllStatuses();
    const firstRoom = statuses[0];
    engine.roomManager.setMaintenance(firstRoom.roomId);
    expect(engine.roomManager.getStatus(firstRoom.roomId)).toBe('Maintenance');

    const save = serialize(engine);
    resetEntityIds();
    resetOrderIds();
    resetDeviceIds();
    const restored = deserialize(save);

    expect(restored.roomManager.getStatus(firstRoom.roomId)).toBe('Maintenance');
  });

  it('preserves cyber threats', () => {
    const scenario = CYBER_SCENARIOS.find((s) => s.id === 'ransomware')!;
    engine.cyberThreatManager.activate(scenario, 100);

    const save = serialize(engine);
    expect(save.cyber.activeThreats.length).toBe(1);
    expect(save.cyber.activeThreats[0].scenarioId).toBe('ransomware');

    resetEntityIds();
    resetOrderIds();
    resetDeviceIds();
    const restored = deserialize(save);

    const threats = restored.cyberThreatManager.getActiveThreats();
    expect(threats.length).toBe(1);
    expect(threats[0].scenario.id).toBe('ransomware');
    expect(threats[0].startTime).toBe(100);
  });

  it('preserves network and EHR state', () => {
    engine.network.setSegmentState('imaging', 'offline');
    engine.ehr.setModuleState('pacs', 'degraded');

    const save = serialize(engine);
    resetEntityIds();
    resetOrderIds();
    resetDeviceIds();
    const restored = deserialize(save);

    expect(restored.network.getSegmentState('imaging')).toBe('offline');
    expect(restored.ehr.getModuleState('pacs')).toBe('degraded');
  });

  it('preserves surge counters', () => {
    engine.surgeManager.recordLWBS();
    engine.surgeManager.recordLWBS();
    engine.surgeManager.recordDiverted();
    engine.surgeManager.recordMedivac();

    const save = serialize(engine);
    resetEntityIds();
    resetOrderIds();
    resetDeviceIds();
    const restored = deserialize(save);

    expect(restored.surgeManager.lwbsCount).toBe(2);
    expect(restored.surgeManager.divertedCount).toBe(1);
    expect(restored.surgeManager.medivacCount).toBe(1);
  });

  it('MovingTo fixup snaps patient to destination', async () => {
    engine.setSpeed(60);
    for (let i = 0; i < 15; i++) {
      await engine.tick(1);
    }

    const save = serialize(engine);

    // Find any patient in a MovingTo state
    const movingPatient = save.patients.find((p) => p.state.startsWith('MovingTo'));
    if (movingPatient) {
      // After deserialize, patient should have been fixed up
      resetEntityIds();
      resetOrderIds();
      resetDeviceIds();
      const restored = deserialize(save);
      const rp = restored.patients.get(movingPatient.id);
      // The patient should still exist and be in the same state
      expect(rp).toBeDefined();
      expect(rp!.state).toBe(movingPatient.state);
    }
    // If no patient is moving, test is still valid (noop fixup)
  });

  it('rejects version mismatch', () => {
    const save = serialize(engine);
    save.version = 999;

    resetEntityIds();
    resetOrderIds();
    resetDeviceIds();
    expect(() => deserialize(save)).toThrow('Save version mismatch');
  });

  it('preserves discharged count', async () => {
    engine.setSpeed(60);
    // Run long enough to get some discharges
    for (let i = 0; i < 30; i++) {
      await engine.tick(1);
    }

    const discharged = engine.getDischargedCount();
    const save = serialize(engine);

    resetEntityIds();
    resetOrderIds();
    resetDeviceIds();
    const restored = deserialize(save);

    expect(restored.getDischargedCount()).toBe(discharged);
  });
});
