/**
 * Serialize and deserialize the full simulation state.
 *
 * Serialize: reads all state from a running SimulationEngine → SaveFile.
 * Deserialize: creates a fresh SimulationEngine, then overwrites state from SaveFile.
 */

import { SimulationEngine } from '../SimulationEngine';
import { Patient, type Severity } from '../entities/Patient';
import { getEntityIdCounter, setEntityIdCounter } from '../entities/Entity';
import { getOrderIdCounter, setOrderIdCounter, type Order } from '../medical/Order';
import { getDevicePrefixCounters, setDevicePrefixCounters } from '../devices/MedicalDevice';
import type { DeviceState } from '../devices/MedicalDevice';
import type { ComplaintName, DiagnosisName, ESILevel } from '../medical/MedicalData';
import {
  SAVE_VERSION,
  type SaveFile,
  type SavedPatient,
  type SavedDoctor,
  type SavedNurse,
  type SavedReceptionist,
  type SavedTechnician,
  type SavedDevice,
  type SavedOrder,
  type SavedActiveThreat,
} from './SaveTypes';

// ── Serialize ───────────────────────────────────────────────────────────

export function serialize(engine: SimulationEngine): SaveFile {
  const clock = engine.clock;

  // Serialize patients
  const patients: SavedPatient[] = [];
  for (const p of engine.patients.values()) {
    patients.push({
      id: p.id,
      name: p.name,
      x: p.x,
      y: p.y,
      roomId: p.roomId,
      state: p.state,
      severity: p.severity,
      waitTime: p.waitTime,
      totalTime: p.totalTime,
      isBlocked: p.isBlocked,
      assignedDoctorId: p.assignedDoctorId,
      assignedRoomId: p.assignedRoomId,
      assignedNurseId: p.assignedNurseId,
      assignedDeviceId: p.assignedDeviceId,
      blockedTime: p.blockedTime,
      isMedivaced: p.isMedivaced,
      complaint: p.complaint,
      triagePriority: p.triagePriority,
      diagnosis: p.diagnosis,
      esiLevel: p.esiLevel,
      actionTimer: p.actionTimer,
      actionDuration: p.actionDuration,
      destinationRoomId: p.destinationRoomId,
      pendingOrders: p.pendingOrders.map(serializeOrder),
      completedOrders: p.completedOrders.map(serializeOrder),
    });
  }

  // Serialize doctors
  const doctors: SavedDoctor[] = [];
  for (const d of engine.doctors.values()) {
    doctors.push({
      id: d.id,
      state: d.state,
      x: d.x,
      y: d.y,
      roomId: d.roomId,
      currentPatientId: d.currentPatientId,
      patientIds: [...d.patientIds],
      assignedRoomId: d.assignedRoomId,
      actionTimer: d.actionTimer,
      actionDuration: d.actionDuration,
      destinationRoomId: d.destinationRoomId,
    });
  }

  // Serialize nurses
  const nurses: SavedNurse[] = [];
  for (const n of engine.nurses.values()) {
    nurses.push({
      id: n.id,
      state: n.state,
      x: n.x,
      y: n.y,
      roomId: n.roomId,
      assignedPatientId: n.assignedPatientId,
      actionTimer: n.actionTimer,
      actionDuration: n.actionDuration,
      destinationRoomId: n.destinationRoomId,
    });
  }

  // Serialize receptionists
  const receptionists: SavedReceptionist[] = [];
  for (const r of engine.receptionists.values()) {
    receptionists.push({
      id: r.id,
      state: r.state,
      x: r.x,
      y: r.y,
      roomId: r.roomId,
      assignedPatientId: r.assignedPatientId,
      actionTimer: r.actionTimer,
      actionDuration: r.actionDuration,
    });
  }

  // Serialize technicians
  const technicians: SavedTechnician[] = [];
  for (const t of engine.technicians.values()) {
    technicians.push({
      id: t.id,
      state: t.state,
      x: t.x,
      y: t.y,
      roomId: t.roomId,
      assignedDeviceId: t.assignedDeviceId,
      assignedOrderId: t.assignedOrderId,
      actionTimer: t.actionTimer,
      actionDuration: t.actionDuration,
      destinationRoomId: t.destinationRoomId,
    });
  }

  // Serialize devices
  const devices: SavedDevice[] = [];
  for (const d of engine.devices.values()) {
    devices.push({
      id: d.id,
      state: d.state,
      x: d.x,
      y: d.y,
      roomId: d.roomId,
      assignedPatientId: d.assignedPatientId,
      usageMinutes: d.usageMinutes,
      isCompromised: d.isCompromised,
      alarmsSupressed: d.alarmsSupressed,
    });
  }

  // Serialize scheduler
  const queues = engine.scheduler.getQueues();
  const orders: SavedOrder[] = [];
  for (const o of engine.scheduler.getOrders().values()) {
    orders.push(serializeOrder(o));
  }
  const dischargingSetUp = Array.from(engine.scheduler.getDischargingSetUp());
  const fallbackRetries: Record<string, number> = {};
  for (const [k, v] of engine.scheduler.getFallbackRetries()) {
    fallbackRetries[k] = v;
  }

  // Serialize cyber threats
  const activeThreats: SavedActiveThreat[] = [];
  for (const t of engine.cyberThreatManager.getActiveThreats()) {
    activeThreats.push({
      scenarioId: t.scenario.id,
      affectedDeviceIds: [...t.affectedDeviceIds],
      affectedRoomIds: Array.from(t.affectedRoomIds),
      startTime: t.startTime,
      remainingMinutes: t.remainingMinutes,
    });
  }

  // Serialize exercise runner
  const exerciseState = engine.exerciseRunner.getSerializableState();

  return {
    version: SAVE_VERSION,
    savedAt: new Date().toISOString(),
    label: `${clock.displayString}`,
    clock: {
      totalMinutes: clock.elapsed,
      speed: clock.currentSpeed,
    },
    counters: {
      entityIdCounter: getEntityIdCounter(),
      orderIdCounter: getOrderIdCounter(),
      devicePrefixCounters: getDevicePrefixCounters(),
      dischargedCount: engine.getDischargedCount(),
      arrivalAccumulator: engine.getArrivalAccumulator(),
      lastHour: engine.getLastHour(),
      medicationsDispensedWindow: engine.getMedicationsDispensedWindow(),
    },
    patients,
    doctors,
    nurses,
    receptionists,
    technicians,
    devices,
    scheduler: {
      ...queues,
      orders,
      dischargingSetUp,
      fallbackRetries,
    },
    rooms: engine.roomManager.getRoomStates(),
    cyber: { activeThreats },
    network: {
      mode: engine.network.getMode(),
      segmentStates: engine.network.getSegmentStates(),
    },
    ehr: {
      moduleStates: engine.ehr.getModuleStates(),
    },
    downtime: {
      activeFallbacks: engine.downtimeManager.getActiveFallbacks(),
      fallbacksUsed: engine.downtimeManager.fallbacksUsed,
      fallbackFailures: engine.downtimeManager.fallbackFailures,
    },
    exercise: {
      state: exerciseState.state,
      exerciseId: exerciseState.exerciseId,
      nextInjectId: exerciseState.nextInjectId,
      visitedInjectIds: exerciseState.visitedInjectIds,
      startTime: exerciseState.startTime,
      savedSpeed: exerciseState.savedSpeed as import('../time/GameClock').TimeSpeed,
      history: exerciseState.history,
    },
    surge: {
      lwbsCount: engine.surgeManager.lwbsCount,
      divertedCount: engine.surgeManager.divertedCount,
      medivacCount: engine.surgeManager.medivacCount,
      testDivertedCount: engine.surgeManager.testDivertedCount,
    },
    afterAction: engine.afterActionCollector.getCounters(),
  };
}

// ── Deserialize ─────────────────────────────────────────────────────────

export function deserialize(data: SaveFile): SimulationEngine {
  if (data.version !== SAVE_VERSION) {
    throw new Error(`Save version mismatch: expected ${SAVE_VERSION}, got ${data.version}`);
  }

  // 1. Create fresh engine (builds map, spawns default staff/devices)
  const engine = new SimulationEngine();

  // 2. Restore ID counters
  setEntityIdCounter(data.counters.entityIdCounter);
  setOrderIdCounter(data.counters.orderIdCounter);
  setDevicePrefixCounters(data.counters.devicePrefixCounters);

  // 3. Restore clock
  engine.clock.restore(data.clock.totalMinutes, data.clock.speed);

  // 4. Restore engine counters
  engine.restoreCounters({
    dischargedCount: data.counters.dischargedCount,
    arrivalAccumulator: data.counters.arrivalAccumulator,
    lastHour: data.counters.lastHour,
    medicationsDispensedWindow: data.counters.medicationsDispensedWindow,
  });

  // 5. Restore devices — match by ID, overwrite mutable fields
  for (const saved of data.devices) {
    const device = engine.devices.get(saved.id);
    if (!device) continue;
    device.forceState(saved.state as DeviceState);
    device.assignedPatientId = saved.assignedPatientId;
    device.usageMinutes = saved.usageMinutes;
    device.isCompromised = saved.isCompromised;
    device.alarmsSupressed = saved.alarmsSupressed;
  }

  // 6. Restore staff — match by ID, overwrite fields + force FSM state
  for (const saved of data.doctors) {
    const doc = engine.doctors.get(saved.id);
    if (!doc) continue;
    doc.forceState(saved.state);
    doc.x = saved.x;
    doc.y = saved.y;
    doc.roomId = saved.roomId;
    doc.currentPatientId = saved.currentPatientId;
    doc.patientIds = [...saved.patientIds];
    doc.assignedRoomId = saved.assignedRoomId;
    doc.actionTimer = saved.actionTimer;
    doc.actionDuration = saved.actionDuration;
    doc.destinationRoomId = saved.destinationRoomId;
  }

  for (const saved of data.nurses) {
    const nurse = engine.nurses.get(saved.id);
    if (!nurse) continue;
    nurse.forceState(saved.state);
    nurse.x = saved.x;
    nurse.y = saved.y;
    nurse.roomId = saved.roomId;
    nurse.assignedPatientId = saved.assignedPatientId;
    nurse.actionTimer = saved.actionTimer;
    nurse.actionDuration = saved.actionDuration;
    nurse.destinationRoomId = saved.destinationRoomId;
  }

  for (const saved of data.receptionists) {
    const rec = engine.receptionists.get(saved.id);
    if (!rec) continue;
    rec.forceState(saved.state);
    rec.x = saved.x;
    rec.y = saved.y;
    rec.roomId = saved.roomId;
    rec.assignedPatientId = saved.assignedPatientId;
    rec.actionTimer = saved.actionTimer;
    rec.actionDuration = saved.actionDuration;
  }

  for (const saved of data.technicians) {
    const tech = engine.technicians.get(saved.id);
    if (!tech) continue;
    tech.forceState(saved.state);
    tech.x = saved.x;
    tech.y = saved.y;
    tech.roomId = saved.roomId;
    tech.assignedDeviceId = saved.assignedDeviceId;
    tech.assignedOrderId = saved.assignedOrderId;
    tech.actionTimer = saved.actionTimer;
    tech.actionDuration = saved.actionDuration;
    tech.destinationRoomId = saved.destinationRoomId;
  }

  // 7. Clear default patients, reconstruct saved patients
  engine.clearPatients();
  for (const saved of data.patients) {
    const patient = new Patient(saved.name, saved.x, saved.y, saved.severity as Severity);
    // Override the auto-generated ID
    (patient as any).id = saved.id;
    patient.roomId = saved.roomId;
    patient.waitTime = saved.waitTime;
    patient.totalTime = saved.totalTime;
    patient.isBlocked = saved.isBlocked;
    patient.assignedDoctorId = saved.assignedDoctorId;
    patient.assignedRoomId = saved.assignedRoomId;
    patient.assignedNurseId = saved.assignedNurseId;
    patient.assignedDeviceId = saved.assignedDeviceId;
    patient.blockedTime = saved.blockedTime;
    patient.isMedivaced = saved.isMedivaced;
    patient.complaint = saved.complaint as ComplaintName | null;
    patient.triagePriority = saved.triagePriority;
    patient.diagnosis = saved.diagnosis as DiagnosisName | null;
    patient.esiLevel = saved.esiLevel as ESILevel;
    patient.actionTimer = saved.actionTimer;
    patient.actionDuration = saved.actionDuration;
    patient.destinationRoomId = saved.destinationRoomId;
    patient.pendingOrders = saved.pendingOrders.map(deserializeOrder);
    patient.completedOrders = saved.completedOrders.map(deserializeOrder);

    // Setup states and force to saved state (skips onEnter)
    patient.start();
    patient.forceState(saved.state);

    engine.patients.set(patient.id, patient);
    engine.registerPerson(patient, 'patient');
    engine.scheduler.registerPatient(patient);
  }

  // 8. Restore scheduler queues + orders
  const orderMap = new Map<string, Order>();
  for (const o of data.scheduler.orders) {
    orderMap.set(o.id, deserializeOrder(o));
  }
  const fallbackRetries = new Map<string, number>();
  for (const [k, v] of Object.entries(data.scheduler.fallbackRetries)) {
    fallbackRetries.set(k, v);
  }
  engine.scheduler.restoreQueues({
    checkInQueue: [...data.scheduler.checkInQueue],
    triageQueue: [...data.scheduler.triageQueue],
    waitingQueue: [...data.scheduler.waitingQueue],
    labQueue: [...data.scheduler.labQueue],
    erQueue: [...data.scheduler.erQueue],
    orQueue: [...data.scheduler.orQueue],
    icuQueue: [...data.scheduler.icuQueue],
    orders: orderMap,
    dischargingSetUp: new Set(data.scheduler.dischargingSetUp),
    fallbackRetries,
  });

  // 9. Restore room states
  engine.roomManager.restoreState(data.rooms);

  // 10. Restore cyber threats
  engine.cyberThreatManager.restoreState(data.cyber.activeThreats);

  // 11. Restore network + EHR
  engine.network.restoreState(data.network.mode, data.network.segmentStates);
  engine.ehr.restoreState(data.ehr.moduleStates);

  // 12. Restore downtime
  engine.downtimeManager.restoreState(data.downtime);

  // 13. Restore exercise
  engine.exerciseRunner.restoreState(
    data.exercise,
    engine.getAvailableExercises(),
  );

  // 14. Restore surge
  engine.surgeManager.restoreState(data.surge);

  // 15. Restore after-action
  engine.afterActionCollector.restoreState(data.afterAction);

  // 16. Post-load fixup: snap MovingTo* entities to their destination room
  fixupMovingEntities(engine);

  return engine;
}

// ── Helpers ─────────────────────────────────────────────────────────────

function serializeOrder(o: Order): SavedOrder {
  return {
    id: o.id,
    patientId: o.patientId,
    doctorId: o.doctorId,
    testType: o.testType,
    status: o.status,
    targetRoomId: o.targetRoomId,
    deviceId: o.deviceId,
    technicianId: o.technicianId,
    orderedAt: o.orderedAt,
    startedAt: o.startedAt,
    completesAt: o.completesAt,
    usedFallback: o.usedFallback,
  };
}

function deserializeOrder(o: SavedOrder): Order {
  return {
    id: o.id,
    patientId: o.patientId,
    doctorId: o.doctorId,
    testType: o.testType,
    status: o.status,
    targetRoomId: o.targetRoomId,
    deviceId: o.deviceId,
    technicianId: o.technicianId,
    orderedAt: o.orderedAt,
    startedAt: o.startedAt,
    completesAt: o.completesAt,
    usedFallback: o.usedFallback,
  };
}

/**
 * Snap entities in MovingTo* states to their destination room center.
 * Mid-path state is not saved, so they'd be stranded at their (x,y).
 */
function fixupMovingEntities(engine: SimulationEngine): void {
  const MOVING_STATES = new Set([
    'MovingToExam', 'MovingToLab', 'MovingToExamPostTest',
    'MovingToPharmacy', 'MovingToER', 'MovingToOR', 'MovingToICU',
    'Discharging', 'Arriving',
  ]);

  for (const patient of engine.patients.values()) {
    if (MOVING_STATES.has(patient.state)) {
      // If they have a destination room, teleport there
      if (patient.destinationRoomId) {
        const room = engine.map.getRoom(patient.destinationRoomId);
        if (room) {
          patient.x = room.centerX;
          patient.y = room.centerY;
          patient.roomId = patient.destinationRoomId;
          patient.destinationRoomId = null;
        }
      } else if (patient.assignedRoomId) {
        // Fallback: use assigned room
        const room = engine.map.getRoom(patient.assignedRoomId);
        if (room) {
          patient.x = room.centerX;
          patient.y = room.centerY;
          patient.roomId = patient.assignedRoomId;
        }
      }
    }
  }

  // Staff in moving states
  const STAFF_MOVING = new Set(['MovingToPatient', 'MovingToIdle', 'OnBreak', 'OffShift']);
  for (const doc of engine.doctors.values()) {
    if (STAFF_MOVING.has(doc.state) && doc.destinationRoomId) {
      const room = engine.map.getRoom(doc.destinationRoomId);
      if (room) {
        doc.x = room.centerX;
        doc.y = room.centerY;
        doc.roomId = doc.destinationRoomId;
        doc.destinationRoomId = null;
      }
    }
  }

  for (const nurse of engine.nurses.values()) {
    if (STAFF_MOVING.has(nurse.state) && nurse.destinationRoomId) {
      const room = engine.map.getRoom(nurse.destinationRoomId);
      if (room) {
        nurse.x = room.centerX;
        nurse.y = room.centerY;
        nurse.roomId = nurse.destinationRoomId;
        nurse.destinationRoomId = null;
      }
    }
  }
}
