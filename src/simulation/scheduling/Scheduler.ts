import { Person } from '../entities/Person';
import { Patient } from '../entities/Patient';
import { Doctor } from '../entities/Doctor';
import { Nurse } from '../entities/Nurse';
import { Receptionist } from '../entities/Receptionist';
import { Technician } from '../entities/Technician';
import { HospitalMap } from '../hospital/HospitalMap';
import { RoomManager } from '../hospital/RoomManager';
import { RoomType } from '../hospital/RoomType';
import { Pathfinder } from '../pathfinding/Pathfinder';
import { EventBus } from '../EventBus';
import { PathPoint } from '../pathfinding/Pathfinder';
import { Order, createOrder } from '../medical/Order';
import { DeviceManager } from '../devices/DeviceManager';
import { DeviceType } from '../devices/DeviceType';
import type { FallbackConfig } from '../../config/DowntimeConfig';
import {
  COMPLAINTS, DIAGNOSES, TEST_DEFINITIONS,
  pickDiagnosis, randBetween, triagePriorityFromSeverity,
} from '../medical/MedicalData';

export class Scheduler {
  private patients: Map<string, Patient> = new Map();
  private doctors: Map<string, Doctor> = new Map();
  private nurses: Map<string, Nurse> = new Map();
  private receptionists: Map<string, Receptionist> = new Map();
  private technicians: Map<string, Technician> = new Map();
  private map: HospitalMap;
  private pathfinder: Pathfinder;
  private eventBus: EventBus;
  readonly roomManager: RoomManager;
  private entranceTile: PathPoint;

  /** All active orders */
  private orders: Map<string, Order> = new Map();

  // ── Queues ──────────────────────────────────────────────────────────────
  private checkInQueue: string[] = [];
  private triageQueue: string[] = [];
  private waitingQueue: string[] = [];
  private labQueue: string[] = []; // patient IDs waiting for lab/imaging
  private erQueue: string[] = [];
  private orQueue: string[] = [];
  private icuQueue: string[] = [];

  private deviceManager: DeviceManager | null;
  /** Tracks patients whose discharge path has already been set up */
  private dischargingSetUp: Set<string> = new Set();
  /** Returns current pharmacy delay multiplier (1.0 = normal, >1 = slower due to cyber) */
  private getPharmacyMultiplier: () => number = () => 1.0;
  /** Returns current lab processing multiplier (1.0 = normal, >1 = slower) */
  private getLabMultiplierFn: () => number = () => 1.0;
  /** Returns whether imaging orders are enabled (false = block imaging tests) */
  private getImagingEnabledFn: () => boolean = () => true;
  /** Returns current admission (check-in + triage) multiplier */
  private getAdmissionMultiplierFn: () => number = () => 1.0;
  /** Returns imaging fallback config if downtime active, null otherwise */
  private getImagingFallbackFn: () => FallbackConfig | null = () => null;
  /** Returns lab fallback config if downtime active, null otherwise */
  private getLabFallbackFn: () => FallbackConfig | null = () => null;
  /** Returns pharmacy fallback config if downtime active, null otherwise */
  private getPharmacyFallbackFn: () => FallbackConfig | null = () => null;
  /** Called when a downtime fallback is used */
  private onFallbackUsed: () => void = () => {};
  /** Called when a downtime fallback fails */
  private onFallbackFailed: () => void = () => {};
  /** Per-patient retry count for fallback failures */
  private fallbackRetries: Map<string, number> = new Map();
  /** Patients already flagged by the stuck-patient watchdog (log once, not every tick) */
  private stuckWarned: Set<string> = new Set();
  /** Doctors already flagged by the stuck-doctor watchdog (log once, not every tick) */
  private stuckDoctorWarned: Set<string> = new Set();
  /** Game-minutes threshold before a patient is considered stuck (24 hours) */
  private static readonly STUCK_THRESHOLD = 1440;
  /** Game-minutes threshold before a doctor is considered stuck (1 hour) */
  private static readonly DOCTOR_STUCK_THRESHOLD = 60;

  constructor(map: HospitalMap, pathfinder: Pathfinder, eventBus: EventBus, roomManager: RoomManager, entranceTile?: PathPoint, deviceManager?: DeviceManager) {
    this.map = map;
    this.pathfinder = pathfinder;
    this.eventBus = eventBus;
    this.roomManager = roomManager;
    this.entranceTile = entranceTile ?? { x: 2, y: 2 };
    this.deviceManager = deviceManager ?? null;
  }

  setDeviceManager(dm: DeviceManager): void {
    this.deviceManager = dm;
  }

  setCyberMultiplierFn(fn: () => number): void {
    this.getPharmacyMultiplier = fn;
  }

  setLabMultiplierFn(fn: () => number): void {
    this.getLabMultiplierFn = fn;
  }

  setImagingEnabledFn(fn: () => boolean): void {
    this.getImagingEnabledFn = fn;
  }

  setAdmissionMultiplierFn(fn: () => number): void {
    this.getAdmissionMultiplierFn = fn;
  }

  setImagingFallbackFn(fn: () => FallbackConfig | null): void {
    this.getImagingFallbackFn = fn;
  }

  setLabFallbackFn(fn: () => FallbackConfig | null): void {
    this.getLabFallbackFn = fn;
  }

  setPharmacyFallbackFn(fn: () => FallbackConfig | null): void {
    this.getPharmacyFallbackFn = fn;
  }

  setFallbackCallbacks(onUsed: () => void, onFailed: () => void): void {
    this.onFallbackUsed = onUsed;
    this.onFallbackFailed = onFailed;
  }

  // ── Entity registration ─────────────────────────────────────────────────

  addPatient(patient: Patient): void {
    this.patients.set(patient.id, patient);
    this.checkInQueue.push(patient.id);
  }

  /** Register a patient without queuing for check-in (for tests / mid-workflow injection). */
  registerPatient(patient: Patient): void {
    this.patients.set(patient.id, patient);
  }

  addDoctor(doctor: Doctor): void { this.doctors.set(doctor.id, doctor); }
  addNurse(nurse: Nurse): void { this.nurses.set(nurse.id, nurse); }
  addReceptionist(receptionist: Receptionist): void { this.receptionists.set(receptionist.id, receptionist); }
  addTechnician(technician: Technician): void { this.technicians.set(technician.id, technician); }

  removePatient(id: string): void {
    this.patients.delete(id);
    this.stuckWarned.delete(id);
    this.checkInQueue = this.checkInQueue.filter((pid) => pid !== id);
    this.triageQueue = this.triageQueue.filter((pid) => pid !== id);
    this.waitingQueue = this.waitingQueue.filter((pid) => pid !== id);
    this.labQueue = this.labQueue.filter((pid) => pid !== id);
    this.erQueue = this.erQueue.filter((pid) => pid !== id);
    this.orQueue = this.orQueue.filter((pid) => pid !== id);
    this.icuQueue = this.icuQueue.filter((pid) => pid !== id);
    // Clean up orders
    for (const [orderId, order] of this.orders) {
      if (order.patientId === id) this.orders.delete(orderId);
    }
    // Clean up doctor references — recover doctors actively treating this patient
    for (const doctor of this.doctors.values()) {
      if (doctor.currentPatientId === id) {
        this.releaseDoctor(doctor, id);
      } else {
        doctor.removePatient(id);
      }
    }
  }

  // ── Main update pipeline ──────────────────────────────────────────────

  async update(dt: number, currentTime: number): Promise<void> {
    this.processCheckIns(dt);
    await this.processTriageQueue(dt);
    await this.processERQueue();
    await this.assignRoomsAndDoctors();
    this.processExams(dt);
    await this.processOrderCreation(currentTime);
    await this.processOrderRouting();
    this.processLabQueue(dt, currentTime);
    this.processTestCompletion(currentTime);
    await this.processPostTestRouting();
    await this.processResultReview(dt);
    await this.processORQueue();
    await this.processPharmacy(dt);
    this.processTreatments(dt);
    await this.processICUAdmissions();
    this.processICURounds(dt);
    await this.processDischarges();
    this.processLWBS();
    this.processMedivacs(dt);
    this.processTestDiversions();
    this.processORDiversions();
    this.watchdogStuckPatients();
    this.recoverOrphanedDoctors();
    this.watchdogStuckDoctors();
    this.roomManager.update(dt);
  }

  // ── LWBS (Left Without Being Seen) ────────────────────────────────────────

  /**
   * Patience thresholds (game-minutes) before a waiting patient gives up and leaves.
   *
   * Research: door-to-provider time >60 min significantly increases LWBS rate.
   * Sources: StatPearls NBK603736, PMC2967682.
   *   minor:    120 min (2 hrs — can redirect to urgent care)
   *   moderate:  75 min (more urgent but will leave if untreated)
   *   severe:  Infinity (critically ill patients do not self-discharge)
   */
  private static readonly LWBS_PATIENCE: Record<string, number> = {
    minor: 120,
    moderate: 75,
    severe: Infinity,
  };

  /** Pre-care waiting states where LWBS is possible (patient has not yet been placed in a room) */
  private static readonly LWBS_STATES = new Set([
    'WaitingForCheckIn',
    'WaitingForTriage',
    'WaitingForRoom',
  ]);

  /** Game-minutes a blocked severe patient waits before medivac transfer */
  private static readonly MEDIVAC_THRESHOLD = 15;
  /** States where a blocked severe patient can be medivaced */
  private static readonly MEDIVAC_STATES = new Set(['WaitingForRoom', 'WaitingForTest', 'WaitingForOR']);

  /** Game-minutes a non-severe patient waits before diversion to another facility */
  private static readonly TEST_DIVERSION_THRESHOLD = 60;
  /** States where test diversion applies — covers the full diagnostic pipeline bottleneck */
  private static readonly TEST_DIVERSION_STATES = new Set(['WaitingForTest', 'WaitingForResults']);

  /** Game-minutes a non-severe patient waits for OR before diversion to another facility */
  private static readonly OR_DIVERSION_THRESHOLD = 120;

  private processLWBS(): void {
    for (const patient of this.patients.values()) {
      if (!Scheduler.LWBS_STATES.has(patient.state)) continue;
      const patience = Scheduler.LWBS_PATIENCE[patient.severity] ?? 120;
      if (patient.waitTime < patience) continue;

      // Patient gives up — transition to Discharged so tick() cleanup removes them
      patient.transition('Discharged');
      this.eventBus.emit('patient:lwbs', { patientId: patient.id, severity: patient.severity });
    }
  }

  // ── Medivac (blocked severe patients transferred out) ───────────────────

  /**
   * Track blockedTime for all patients, and medivac severe patients who have
   * been blocked for too long (≥15 game-minutes). Mirrors real-world transfer
   * protocols where critical patients are moved when a hospital can't provide
   * required care (e.g. CT scanner down, imaging disabled by cyber threat).
   */
  private processMedivacs(dt: number): void {
    // Track blockedTime for ALL patients
    for (const patient of this.patients.values()) {
      if (patient.isBlocked) {
        patient.blockedTime += dt;
      } else {
        patient.blockedTime = 0;
      }
    }

    for (const patient of this.patients.values()) {
      if (patient.severity !== 'severe') continue;
      if (!patient.isBlocked) continue;
      if (!Scheduler.MEDIVAC_STATES.has(patient.state)) continue;
      if (patient.blockedTime < Scheduler.MEDIVAC_THRESHOLD) continue;

      patient.isMedivaced = true;
      patient.isBlocked = false;

      // Release room
      this.releasePatientRoom(patient);

      // Free doctor (only yank to Idle if still actively working on THIS patient)
      if (patient.assignedDoctorId) {
        const doctor = this.doctors.get(patient.assignedDoctorId);
        if (doctor) {
          if (doctor.currentPatientId === patient.id) {
            this.releaseDoctor(doctor, patient.id, patient);
          } else {
            doctor.removePatient(patient.id);
            patient.assignedDoctorId = null;
          }
        } else {
          patient.assignedDoctorId = null;
        }
      }

      // Release devices from pending orders + free technicians
      for (const order of patient.pendingOrders) {
        if (order.deviceId && this.deviceManager) {
          this.deviceManager.release(order.deviceId);
        }
        if (order.technicianId) {
          const tech = this.technicians.get(order.technicianId);
          if (tech) {
            tech.assignedOrderId = null;
            tech.transition('Idle');
          }
        }
      }

      // Release therapeutic device (e.g. infusion pump)
      if (patient.assignedDeviceId && this.deviceManager) {
        this.deviceManager.release(patient.assignedDeviceId);
        patient.assignedDeviceId = null;
      }

      // Free nurse
      if (patient.assignedNurseId) {
        const nurse = this.nurses.get(patient.assignedNurseId);
        if (nurse) {
          nurse.assignedPatientId = null;
          if (nurse.state !== 'Idle' && nurse.state !== 'OffShift') {
            nurse.transition('Idle');
          }
        }
        patient.assignedNurseId = null;
      }

      // Remove from all queues
      this.labQueue = this.labQueue.filter((id) => id !== patient.id);
      this.waitingQueue = this.waitingQueue.filter((id) => id !== patient.id);
      this.erQueue = this.erQueue.filter((id) => id !== patient.id);
      this.orQueue = this.orQueue.filter((id) => id !== patient.id);

      // Remove from waiting room occupancy
      const waitingRoom = this.map.getRoomsByType(RoomType.WaitingRoom)[0];
      waitingRoom?.removeOccupant(patient.id);

      // Transition to Discharging — reuses existing discharge-walk-to-exit flow
      patient.transition('Discharging');
      this.eventBus.emit('patient:medivac', { patientId: patient.id, severity: patient.severity });
    }
  }

  // ── Test Diversion (non-severe patients waiting too long for diagnostics) ──

  /**
   * After 30 game-minutes of cumulative waiting in the diagnostic pipeline
   * (WaitingForTest or WaitingForResults), non-severe patients are diverted
   * to another facility. This prevents exam room gridlock after cyber events
   * resolve — both the serial lab queue and the doctor review backlog can
   * trap patients for hours.
   *
   * Severe patients are excluded (they use the medivac path instead).
   */
  private processTestDiversions(): void {
    for (const patient of this.patients.values()) {
      if (!Scheduler.TEST_DIVERSION_STATES.has(patient.state)) continue;
      if (patient.severity === 'severe') continue;
      if (patient.waitTime < Scheduler.TEST_DIVERSION_THRESHOLD) continue;

      // Release room
      this.releasePatientRoom(patient);

      // Free doctor (only yank to Idle if still actively working on THIS patient)
      if (patient.assignedDoctorId) {
        const doctor = this.doctors.get(patient.assignedDoctorId);
        if (doctor) {
          if (doctor.currentPatientId === patient.id) {
            this.releaseDoctor(doctor, patient.id, patient);
          } else {
            doctor.removePatient(patient.id);
            patient.assignedDoctorId = null;
          }
        } else {
          patient.assignedDoctorId = null;
        }
      }

      // Release devices from pending orders + free technicians
      for (const order of patient.pendingOrders) {
        if (order.deviceId && this.deviceManager) {
          this.deviceManager.release(order.deviceId);
        }
        if (order.technicianId) {
          const tech = this.technicians.get(order.technicianId);
          if (tech) {
            tech.assignedOrderId = null;
            tech.transition('Idle');
          }
        }
      }

      // Release therapeutic device (e.g. infusion pump)
      if (patient.assignedDeviceId && this.deviceManager) {
        this.deviceManager.release(patient.assignedDeviceId);
        patient.assignedDeviceId = null;
      }

      // Free nurse
      if (patient.assignedNurseId) {
        const nurse = this.nurses.get(patient.assignedNurseId);
        if (nurse) {
          nurse.assignedPatientId = null;
          if (nurse.state !== 'Idle' && nurse.state !== 'OffShift') {
            nurse.transition('Idle');
          }
        }
        patient.assignedNurseId = null;
      }

      // Remove from all queues
      this.labQueue = this.labQueue.filter((id) => id !== patient.id);
      this.waitingQueue = this.waitingQueue.filter((id) => id !== patient.id);
      this.erQueue = this.erQueue.filter((id) => id !== patient.id);
      this.orQueue = this.orQueue.filter((id) => id !== patient.id);

      // Remove from waiting room occupancy
      const waitingRoom = this.map.getRoomsByType(RoomType.WaitingRoom)[0];
      waitingRoom?.removeOccupant(patient.id);

      // Transition to Discharging — reuses existing discharge-walk-to-exit flow
      patient.transition('Discharging');
      this.eventBus.emit('patient:test_diverted', { patientId: patient.id, severity: patient.severity });
    }
  }

  // ── OR Diversion (non-severe patients waiting too long for surgery) ──────

  /**
   * After 120 game-minutes (2 hours) in WaitingForOR, non-severe patients
   * are diverted to another facility. OR waits are naturally longer than lab
   * waits, so the threshold is higher than TEST_DIVERSION_THRESHOLD.
   * Severe patients use the medivac path instead.
   */
  private processORDiversions(): void {
    for (const patient of this.patients.values()) {
      if (patient.state !== 'WaitingForOR') continue;
      if (patient.severity === 'severe') continue;
      if (patient.waitTime < Scheduler.OR_DIVERSION_THRESHOLD) continue;

      // Release room (waiting room occupancy)
      const waitingRoom = this.map.getRoomsByType(RoomType.WaitingRoom)[0];
      waitingRoom?.removeOccupant(patient.id);
      patient.roomId = null;

      // Remove from OR queue
      this.orQueue = this.orQueue.filter((id) => id !== patient.id);

      // Free any assigned doctor before diverting
      if (patient.assignedDoctorId) {
        const doctor = this.doctors.get(patient.assignedDoctorId);
        if (doctor) {
          if (doctor.currentPatientId === patient.id) {
            this.releaseDoctor(doctor, patient.id, patient);
          } else {
            doctor.removePatient(patient.id);
            patient.assignedDoctorId = null;
          }
        } else {
          patient.assignedDoctorId = null;
        }
      }

      patient.isBlocked = false;
      patient.transition('Discharging');
      this.eventBus.emit('patient:or_diverted', { patientId: patient.id, severity: patient.severity });
    }
  }

  // ── Watchdog: detect patients stuck beyond 8 game-hours ─────────────────

  private watchdogStuckPatients(): void {
    for (const patient of this.patients.values()) {
      if (patient.state === 'Discharging' || patient.state === 'Discharged') continue;
      if (patient.totalTime < Scheduler.STUCK_THRESHOLD) continue;
      if (this.stuckWarned.has(patient.id)) continue;

      this.stuckWarned.add(patient.id);
      const hours = (patient.totalTime / 60).toFixed(1);
      const doctor = patient.assignedDoctorId ? this.doctors.get(patient.assignedDoctorId) : null;
      const doctorInfo = doctor
        ? `${doctor.id}(state=${doctor.state}, currentPt=${doctor.currentPatientId ?? 'none'})`
        : (patient.assignedDoctorId ?? 'none');
      console.warn(
        `[STUCK] ${patient.id} "${patient.name}" — ${hours}h in hospital, ` +
        `state=${patient.state}, severity=${patient.severity}, ` +
        `room=${patient.roomId ?? 'none'}, assignedRoom=${patient.assignedRoomId ?? 'none'}, ` +
        `doctor=${doctorInfo}, nurse=${patient.assignedNurseId ?? 'none'}, ` +
        `orders=${patient.pendingOrders.length} (${patient.pendingOrders.map(o => `${o.testType}:${o.status}`).join(', ')}), ` +
        `isBlocked=${patient.isBlocked}, isMoving=${patient.isMoving}, ` +
        `actionTimer=${patient.actionTimer.toFixed(1)}/${patient.actionDuration.toFixed(1)}`,
      );
    }
  }

  // ── Orphaned doctor recovery ────────────────────────────────────────────

  /** Active-care states where a doctor should have a living patient */
  private static readonly DOCTOR_ACTIVE_STATES = new Set([
    'MovingToPatient', 'Examining', 'ReviewingResults', 'Treating', 'Stabilizing',
  ]);

  /**
   * Safety net: recover doctors stuck in active-care states whose patient has
   * disappeared, been discharged, or been reassigned to another doctor.
   * Runs once per tick after all processing steps.
   */
  private recoverOrphanedDoctors(): void {
    for (const doctor of this.doctors.values()) {
      if (!Scheduler.DOCTOR_ACTIVE_STATES.has(doctor.state)) continue;

      // MovingToPatient: only recover once movement is complete (otherwise path is still running)
      if (doctor.state === 'MovingToPatient' && doctor.isMoving) continue;

      const patient = doctor.currentPatientId ? this.patients.get(doctor.currentPatientId) : null;

      if (patient) {
        // Patient gone to discharge → orphaned
        if (patient.state === 'Discharged' || patient.state === 'Discharging') {
          // Fall through to recovery
        }
        // Patient still assigned to this doctor → not orphaned
        else if (patient.assignedDoctorId === doctor.id) {
          continue;
        }
        // Patient reassigned to a different doctor (or unassigned) → orphaned
      }
      // else: patient doesn't exist → orphaned

      // Doctor is orphaned — recover
      this.releaseDoctor(doctor, doctor.currentPatientId ?? '');
      this.stuckDoctorWarned.delete(doctor.id);
    }
  }

  // ── Watchdog: detect doctors stuck beyond 60 game-minutes ──────────────

  private watchdogStuckDoctors(): void {
    for (const doctor of this.doctors.values()) {
      // Skip non-active states, surgery (legitimately long), and movement states
      // (actionTimer doesn't increment during MOVE — stale value from prior state)
      if (doctor.state === 'Idle' || doctor.state === 'OnBreak' ||
          doctor.state === 'OffShift' || doctor.state === 'MovingToIdle' ||
          doctor.state === 'InSurgery' || doctor.state === 'MovingToPatient') continue;
      if (doctor.actionTimer < Scheduler.DOCTOR_STUCK_THRESHOLD) continue;
      if (this.stuckDoctorWarned.has(doctor.id)) continue;

      this.stuckDoctorWarned.add(doctor.id);
      const patient = doctor.currentPatientId ? this.patients.get(doctor.currentPatientId) : null;
      console.warn(
        `[STUCK-DOC] ${doctor.id} "${doctor.name}" — ${doctor.actionTimer.toFixed(0)}min in ${doctor.state}, ` +
        `patient=${doctor.currentPatientId ?? 'none'} (exists=${!!patient}, state=${patient?.state ?? 'N/A'})`,
      );
    }
  }

  // ── Step 1: Check-ins ───────────────────────────────────────────────────

  private processCheckIns(dt: number): void {
    // Process patients currently being checked in
    for (const receptionist of this.receptionists.values()) {
      if (receptionist.state === 'CheckingIn' && receptionist.assignedPatientId) {
        const patient = this.patients.get(receptionist.assignedPatientId);
        if (patient && patient.state === 'CheckingIn' && patient.isActionComplete()) {
          // Check-in complete — move to triage queue
          patient.transition('WaitingForTriage');
          this.triageQueue.push(patient.id);
          receptionist.assignedPatientId = null;
          receptionist.transition('Idle');
          this.eventBus.emit('patient:checkedIn', { patientId: patient.id });
        }
        continue; // This receptionist is busy
      }
    }

    // Start new check-ins
    const idleReceptionist = Array.from(this.receptionists.values()).find((r) => r.isAvailable);
    if (!idleReceptionist || this.checkInQueue.length === 0) return;

    const patientId = this.checkInQueue[0];
    const patient = this.patients.get(patientId);
    if (!patient) { this.checkInQueue.shift(); return; }

    // Wait for patient to arrive at reception
    if (patient.isMoving) return;

    // Transition to WaitingForCheckIn if still Arriving
    if (patient.state === 'Arriving') {
      patient.transition('WaitingForCheckIn');
    }

    // Start check-in (admission multiplier slows check-in during ADT/CPOE outages)
    this.checkInQueue.shift();
    const checkInDuration = randBetween(3, 8) * this.getAdmissionMultiplierFn();
    patient.resetAction(checkInDuration);
    patient.transition('CheckingIn');
    idleReceptionist.transition('CheckingIn');
    idleReceptionist.assignedPatientId = patientId;
  }

  // ── Step 2: Triage queue ────────────────────────────────────────────────

  private async processTriageQueue(dt: number): Promise<void> {
    // Process nurses currently triaging
    for (const nurse of this.nurses.values()) {
      if (nurse.state === 'Triaging' && nurse.assignedPatientId) {
        const patient = this.patients.get(nurse.assignedPatientId);
        if (patient && patient.state === 'InTriage' && patient.isActionComplete()) {
          // Triage complete — set ESI level and route accordingly
          const complaint = patient.complaint ? COMPLAINTS[patient.complaint] : null;
          patient.triagePriority = complaint
            ? triagePriorityFromSeverity(complaint.severity)
            : triagePriorityFromSeverity(patient.severity);

          // Set ESI level from complaint data
          if (complaint) {
            patient.esiLevel = complaint.esiLevel;
          }

          // Route based on ESI level: ESI 1-2 → ER, ESI 3-5 → exam room
          if (patient.esiLevel <= 2) {
            this.erQueue.push(patient.id);
            patient.transition('WaitingForRoom');
          } else {
            patient.transition('WaitingForRoom');
            this.waitingQueue.push(patient.id);

            // Teleport ESI 3-5 patients to waiting room (ER patients skip waiting room).
            // WAIT states don't process movement, so we teleport instead of navigateTo.
            const waitRoom = this.map.getRoomsByType(RoomType.WaitingRoom)[0];
            if (waitRoom) {
              patient.x = waitRoom.centerX;
              patient.y = waitRoom.centerY;
              patient.roomId = waitRoom.id;
              waitRoom.addOccupant(patient.id);
            }
            // Sort waiting queue by priority (lower = higher priority)
            this.waitingQueue.sort((a, b) => {
              const pa = this.patients.get(a);
              const pb = this.patients.get(b);
              return (pa?.triagePriority ?? 5) - (pb?.triagePriority ?? 5);
            });
          }
          nurse.assignedPatientId = null;
          nurse.leaveRoom();
          nurse.transition('Idle');
        }
        continue;
      }
    }

    // Handle nurses arriving at patient to begin triage
    for (const nurse of this.nurses.values()) {
      if (nurse.state === 'MovingToPatient' && !nurse.isMoving && nurse.assignedPatientId) {
        const patient = this.patients.get(nurse.assignedPatientId);
        if (patient && patient.state === 'WaitingForTriage') {
          const complaint = patient.complaint ? COMPLAINTS[patient.complaint] : null;
          const triageDuration = (complaint ? complaint.triageMinutes : randBetween(3, 8)) * this.getAdmissionMultiplierFn();
          patient.resetAction(triageDuration);
          patient.transition('InTriage');
          nurse.resetAction(triageDuration);
          nurse.transition('Triaging');
          // Set nurse roomId to patient's location
          nurse.roomId = patient.roomId;
        }
      }
    }

    // Start new triages — assign idle nurse and send them to the patient
    if (this.triageQueue.length === 0) return;
    const idleNurse = Array.from(this.nurses.values()).find((n) => n.isAvailable);
    if (!idleNurse) return;

    const patientId = this.triageQueue.shift()!;
    const patient = this.patients.get(patientId);
    if (!patient) return;

    idleNurse.assignedPatientId = patientId;

    // Navigate nurse to patient's current location (typically reception)
    const receptionRoom = this.map.getRoomsByType(RoomType.Reception)[0];
    const target = receptionRoom
      ? { x: receptionRoom.centerX, y: receptionRoom.centerY }
      : { x: patient.x, y: patient.y };

    idleNurse.transition('MovingToPatient');
    await this.navigateTo(idleNurse, { centerX: target.x, centerY: target.y });

    // If nurse is already at the patient (same location), start triage immediately
    if (!idleNurse.isMoving) {
      const complaint = patient.complaint ? COMPLAINTS[patient.complaint] : null;
      const triageDuration = (complaint ? complaint.triageMinutes : randBetween(3, 8)) * this.getAdmissionMultiplierFn();
      patient.resetAction(triageDuration);
      patient.transition('InTriage');
      idleNurse.resetAction(triageDuration);
      idleNurse.transition('Triaging');
      idleNurse.roomId = patient.roomId;
    }
  }

  // ── Step 2b: ER queue — route ESI 1-2 to ER bays ─────────────────────

  private async processERQueue(): Promise<void> {
    // Process patients already in ER bays
    for (const doctor of this.doctors.values()) {
      if (doctor.state === 'Stabilizing' && doctor.currentPatientId) {
        const patient = this.patients.get(doctor.currentPatientId);
        if (patient && patient.state === 'InERBay' && patient.isActionComplete()) {
          // Check if ER patient needs diagnostic tests before diagnosis (e.g., Stroke → CT scan)
          const complaint = patient.complaint ? COMPLAINTS[patient.complaint] : null;
          const requiredTests = complaint?.requiredTests ?? [];
          if (requiredTests.length > 0 && patient.pendingOrders.length === 0) {
            // Create orders and route to testing
            const currentTime = doctor.actionTimer; // approximate
            for (const testType of requiredTests) {
              const order = createOrder(patient.id, doctor.id, testType, 0);
              const testDef = TEST_DEFINITIONS[testType];
              const targetRoomType = testDef.location === 'imaging' ? RoomType.Imaging : RoomType.Lab;
              const targetRooms = this.map.getRoomsByType(targetRoomType);
              if (targetRooms.length > 0) {
                order.targetRoomId = targetRooms[0].id;
              } else {
                const labRooms = this.map.getRoomsByType(RoomType.Lab);
                if (labRooms.length > 0) order.targetRoomId = labRooms[0].id;
              }
              order.status = 'PatientEnRoute';
              this.orders.set(order.id, order);
              patient.pendingOrders.push(order);
            }
            // Release ER bay
            if (patient.assignedRoomId) {
              const erRoom = this.map.getRoom(patient.assignedRoomId);
              erRoom?.removeOccupant(doctor.id);
            }
            this.releasePatientRoom(patient);
            // Free doctor
            this.releaseDoctor(doctor, patient.id, patient);
            // Route patient to first order's target room
            const firstOrder = patient.pendingOrders[0];
            const targetRoom = firstOrder.targetRoomId ? this.map.getRoom(firstOrder.targetRoomId) : null;
            if (targetRoom) {
              patient.transition('MovingToLab');
              await this.navigateTo(patient, targetRoom);
              this.labQueue.push(patient.id);
            }
          } else {
            // Stabilization complete — diagnose and treat (same as post-exam)
            await this.diagnoseAndTreat(patient, doctor);
          }
        }
      }
    }

    // Process patients arriving at ER bay
    for (const patient of this.patients.values()) {
      if (patient.state === 'MovingToER' && !patient.isMoving) {
        patient.transition('InERBay');
        // Find the doctor assigned to this patient
        if (patient.assignedDoctorId) {
          const doctor = this.doctors.get(patient.assignedDoctorId);
          if (doctor && doctor.state === 'MovingToPatient' && !doctor.isMoving) {
            const stabilizeDuration = randBetween(30, 60);
            patient.resetAction(stabilizeDuration);
            doctor.resetAction(stabilizeDuration);
            doctor.transition('Stabilizing');
          }
        }
      }
    }

    // Handle doctors arriving at ER bay while patient is already there
    for (const doctor of this.doctors.values()) {
      if (doctor.state === 'MovingToPatient' && !doctor.isMoving && doctor.currentPatientId) {
        const patient = this.patients.get(doctor.currentPatientId);
        if (patient && patient.state === 'InERBay') {
          const stabilizeDuration = randBetween(30, 60);
          patient.resetAction(stabilizeDuration);
          doctor.resetAction(stabilizeDuration);
          doctor.transition('Stabilizing');
        }
      }
    }

    // Safety net: detect orphaned InERBay patients whose doctor was yanked away.
    // If a patient has completed their action but no doctor is Stabilizing them,
    // find any idle doctor to continue their care.
    for (const patient of this.patients.values()) {
      if (patient.state !== 'InERBay' || !patient.isActionComplete()) continue;
      // Check if any doctor is currently Stabilizing this patient
      const hasStabilizingDoctor = Array.from(this.doctors.values()).some(
        (d) => d.state === 'Stabilizing' && d.currentPatientId === patient.id,
      );
      if (hasStabilizingDoctor) continue;

      // Orphaned — find an idle doctor to process the completed stabilization
      let doctor = Array.from(this.doctors.values()).find(
        (d) => d.isAvailable && d.specialty === 'Emergency',
      );
      if (!doctor) {
        doctor = Array.from(this.doctors.values()).find((d) => d.isAvailable);
      }
      if (!doctor) continue;

      // Assign the doctor and process the completed stabilization
      doctor.currentPatientId = patient.id;
      doctor.addPatient(patient.id);
      patient.assignedDoctorId = doctor.id;
      if (patient.assignedRoomId) {
        doctor.assignedRoomId = patient.assignedRoomId;
      }

      // Check if ER patient needs diagnostic tests (same logic as normal completion)
      const complaint = patient.complaint ? COMPLAINTS[patient.complaint] : null;
      const requiredTests = complaint?.requiredTests ?? [];
      if (requiredTests.length > 0 && patient.pendingOrders.length === 0) {
        for (const testType of requiredTests) {
          const order = createOrder(patient.id, doctor.id, testType, 0);
          const testDef = TEST_DEFINITIONS[testType];
          const targetRoomType = testDef.location === 'imaging' ? RoomType.Imaging : RoomType.Lab;
          const targetRooms = this.map.getRoomsByType(targetRoomType);
          if (targetRooms.length > 0) {
            order.targetRoomId = targetRooms[0].id;
          } else {
            const labRooms = this.map.getRoomsByType(RoomType.Lab);
            if (labRooms.length > 0) order.targetRoomId = labRooms[0].id;
          }
          order.status = 'PatientEnRoute';
          this.orders.set(order.id, order);
          patient.pendingOrders.push(order);
        }
        if (patient.assignedRoomId) {
          const erRoom = this.map.getRoom(patient.assignedRoomId);
          erRoom?.removeOccupant(doctor.id);
        }
        this.releasePatientRoom(patient);
        this.releaseDoctor(doctor, patient.id, patient);
        const firstOrder = patient.pendingOrders[0];
        const targetRoom = firstOrder.targetRoomId ? this.map.getRoom(firstOrder.targetRoomId) : null;
        if (targetRoom) {
          patient.transition('MovingToLab');
          await this.navigateTo(patient, targetRoom);
          this.labQueue.push(patient.id);
        }
      } else {
        await this.diagnoseAndTreat(patient, doctor);
      }
    }

    // Assign new patients from ER queue to ER bays
    const toRemove: string[] = [];
    for (const patientId of this.erQueue) {
      const patient = this.patients.get(patientId);
      if (!patient || patient.state !== 'WaitingForRoom') continue;
      if (patient.isMoving) continue;

      const erBay = this.roomManager.reserve(RoomType.ER, patientId);
      if (!erBay) break; // No ER bay available

      // Find Emergency doctor first, then fall back to any available
      let doctor = Array.from(this.doctors.values()).find(
        (d) => d.isAvailable && d.specialty === 'Emergency',
      );
      if (!doctor) {
        doctor = Array.from(this.doctors.values()).find((d) => d.isAvailable);
      }
      if (!doctor) {
        // Release ER bay reservation — no doctor available
        this.roomManager.release(erBay.id);
        break;
      }

      toRemove.push(patientId);

      // Remove from waiting room
      const waitingRoom = this.map.getRoomsByType(RoomType.WaitingRoom)[0];
      waitingRoom?.removeOccupant(patientId);

      // Assign doctor
      this.assignDoctorToPatient(doctor, patient, erBay);
      doctor.transition('MovingToPatient');

      // Path both to ER bay
      patient.transition('MovingToER');
      await this.navigateTo(patient, erBay);
      await this.navigateTo(doctor, erBay);

      erBay.addOccupant(patientId);
      erBay.addOccupant(doctor.id);
      this.roomManager.occupy(erBay.id);

      this.eventBus.emit('patient:assigned', { patientId, doctorId: doctor.id, roomId: erBay.id });
    }

    this.erQueue = this.erQueue.filter((id) => !toRemove.includes(id));
  }

  // ── Step 3: Assign rooms + doctors ──────────────────────────────────────

  private async assignRoomsAndDoctors(): Promise<void> {
    if (this.waitingQueue.length === 0) return;

    const availableDoctor = Array.from(this.doctors.values()).find((d) => d.isAvailable);
    if (!availableDoctor) return;

    const room = this.roomManager.reserve(RoomType.ExamRoom, this.waitingQueue[0]);
    if (!room) {
      // No exam room available — flag the front of the queue as blocked (overloaded)
      const headPatient = this.patients.get(this.waitingQueue[0]);
      if (headPatient) headPatient.isBlocked = true;
      return;
    }

    const patientId = this.waitingQueue.shift()!;
    const patient = this.patients.get(patientId);
    if (!patient) return;

    // Remove patient from waiting room occupancy
    const waitingRoom = this.map.getRoomsByType(RoomType.WaitingRoom)[0];
    waitingRoom?.removeOccupant(patientId);

    // Assign doctor
    this.assignDoctorToPatient(availableDoctor, patient, room);
    availableDoctor.transition('MovingToPatient');

    // Path both to exam room
    patient.isBlocked = false;
    patient.transition('MovingToExam');
    await this.navigateTo(patient, room);
    await this.navigateTo(availableDoctor, room);

    room.addOccupant(patientId);
    room.addOccupant(availableDoctor.id);
    this.roomManager.occupy(room.id);

    this.eventBus.emit('patient:assigned', { patientId, doctorId: availableDoctor.id, roomId: room.id });
  }

  // ── Step 4: Process exams ───────────────────────────────────────────────

  private processExams(dt: number): void {
    for (const doctor of this.doctors.values()) {
      if (doctor.state !== 'MovingToPatient' && doctor.state !== 'Examining') continue;

      // Doctor arrived — start exam
      if (doctor.state === 'MovingToPatient' && !doctor.isMoving) {
        const patient = doctor.currentPatientId ? this.patients.get(doctor.currentPatientId) : null;
        if (!patient) continue;

        // Wait for patient to arrive too
        if (patient.state === 'MovingToExam' && patient.isMoving) continue;

        if (patient.state === 'MovingToExam' || patient.state === 'WaitingForDoctor') {
          const complaint = patient.complaint ? COMPLAINTS[patient.complaint] : null;
          const examDuration = complaint
            ? randBetween(complaint.examMinMinutes, complaint.examMaxMinutes)
            : randBetween(8, 15);
          patient.resetAction(examDuration);
          patient.transition('InExam');
          doctor.resetAction(examDuration);
          doctor.transition('Examining');
        }
      }
    }
  }

  // ── Step 5: Create orders when exam completes ───────────────────────────

  private async processOrderCreation(currentTime: number): Promise<void> {
    for (const doctor of this.doctors.values()) {
      if (doctor.state !== 'Examining') continue;
      if (!doctor.isActionComplete()) continue;

      const patient = doctor.currentPatientId ? this.patients.get(doctor.currentPatientId) : null;
      if (!patient) continue;

      const complaint = patient.complaint ? COMPLAINTS[patient.complaint] : null;
      const requiredTests = complaint?.requiredTests ?? [];

      if (requiredTests.length > 0) {
        // Create orders for required tests
        for (const testType of requiredTests) {
          const order = createOrder(patient.id, doctor.id, testType, currentTime);
          // Route based on test location
          const testDef = TEST_DEFINITIONS[testType];
          const targetRoomType = testDef.location === 'imaging' ? RoomType.Imaging : RoomType.Lab;
          const targetRooms = this.map.getRoomsByType(targetRoomType);
          // Fallback to Lab if Imaging room doesn't exist
          if (targetRooms.length > 0) {
            order.targetRoomId = targetRooms[0].id;
          } else {
            const labRooms = this.map.getRoomsByType(RoomType.Lab);
            if (labRooms.length > 0) order.targetRoomId = labRooms[0].id;
          }
          this.orders.set(order.id, order);
          patient.pendingOrders.push(order);
        }
        // Doctor goes idle to see other patients while tests run
        this.releaseDoctor(doctor, patient.id);
      } else {
        // No tests needed — go straight to diagnosis + treatment
        await this.diagnoseAndTreat(patient, doctor);
      }
    }
  }

  // ── Step 6: Route patients to lab/imaging ───────────────────────────────

  private async processOrderRouting(): Promise<void> {
    for (const patient of this.patients.values()) {
      if (patient.state !== 'InExam') continue;
      if (patient.pendingOrders.length === 0) continue;
      // Check if all orders are just 'Ordered' status (not yet routed)
      const unrouted = patient.pendingOrders.filter((o) => o.status === 'Ordered');
      if (unrouted.length === 0) continue;

      // Mark orders as en route
      for (const order of unrouted) {
        order.status = 'PatientEnRoute';
      }

      // Release the exam room temporarily
      const examRoom = patient.assignedRoomId ? this.map.getRoom(patient.assignedRoomId) : null;
      examRoom?.removeOccupant(patient.id);

      // Route to the first order's target room
      const firstOrder = unrouted[0];
      const targetRoom = firstOrder.targetRoomId ? this.map.getRoom(firstOrder.targetRoomId) : null;
      if (targetRoom) {
        patient.transition('MovingToLab');
        await this.navigateTo(patient, targetRoom);
        this.labQueue.push(patient.id);
      } else {
        // Fallback: try lab room
        const labRooms = this.map.getRoomsByType(RoomType.Lab);
        if (labRooms.length > 0) {
          patient.transition('MovingToLab');
          await this.navigateTo(patient, labRooms[0]);
          this.labQueue.push(patient.id);
        }
      }
    }
  }

  // ── Step 7: Lab queue — assign technicians + devices ────────────────────

  private processLabQueue(dt: number, currentTime: number): void {
    // Check patients who arrived at lab
    const readyPatients: string[] = [];
    for (const patientId of this.labQueue) {
      const patient = this.patients.get(patientId);
      if (!patient) continue;
      if (patient.state === 'MovingToLab' && !patient.isMoving) {
        patient.transition('WaitingForTest');
      }
      if (patient.state === 'WaitingForTest') {
        readyPatients.push(patientId);
      }
    }

    // Assign technicians to waiting patients
    for (const patientId of readyPatients) {
      const patient = this.patients.get(patientId);
      if (!patient) continue;

      // Find next unstarted order for this patient
      const nextOrder = patient.pendingOrders.find((o) => o.status === 'PatientEnRoute');
      if (!nextOrder) continue;

      const testDef = TEST_DEFINITIONS[nextOrder.testType];

      // Check if imaging is disabled and whether we have a fallback
      let usingImagingFallback = false;
      let usingLabFallback = false;
      if (testDef.location === 'imaging' && !this.getImagingEnabledFn()) {
        const fallback = this.getImagingFallbackFn();
        if (fallback) {
          // Fallback available — clear any prior blocked state so medivac timer resets
          patient.isBlocked = false;
          // Roll failure rate — if failed, increment retries and skip this tick
          const retries = this.fallbackRetries.get(patientId) ?? 0;
          if (retries < fallback.maxRetries && Math.random() < fallback.failureRate) {
            this.fallbackRetries.set(patientId, retries + 1);
            this.onFallbackFailed();
            continue;
          }
          usingImagingFallback = true;
          // Clear retries on success
          this.fallbackRetries.delete(patientId);
        } else {
          patient.isBlocked = true;
          continue;
        }
      }

      // Device reservation (if device manager available and test requires a device)
      // Skip device reservation when using imaging fallback (bedside ultrasound is portable)
      let reservedDeviceId: string | null = null;
      if (!usingImagingFallback && this.deviceManager && testDef.deviceType) {
        const targetRoomId = nextOrder.targetRoomId;
        const device = targetRoomId
          ? this.deviceManager.findAvailableInRoom(targetRoomId, testDef.deviceType, testDef.deviceSubType)
          : this.deviceManager.findAvailable(testDef.deviceType, testDef.deviceSubType);
        if (!device) {
          // Check lab fallback for lab-location tests when device unavailable
          if (testDef.location === 'lab') {
            const labFallback = this.getLabFallbackFn();
            if (labFallback) {
              // Fallback available — clear any prior blocked state so medivac timer resets
              patient.isBlocked = false;
              const retries = this.fallbackRetries.get(patientId) ?? 0;
              if (retries < labFallback.maxRetries && Math.random() < labFallback.failureRate) {
                this.fallbackRetries.set(patientId, retries + 1);
                this.onFallbackFailed();
                continue;
              }
              usingLabFallback = true;
              this.fallbackRetries.delete(patientId);
            } else {
              patient.isBlocked = true;
              continue;
            }
          } else {
            patient.isBlocked = true;
            continue; // No device available — patient waits
          }
        } else {
          reservedDeviceId = device.id;
        }
      }

      // Find available technician
      const tech = Array.from(this.technicians.values()).find((t) => t.isAvailable);
      if (!tech) {
        // Release device if we reserved one
        if (reservedDeviceId && this.deviceManager) {
          // Don't release — we never actually reserved it yet
        }
        break; // No technician available
      }

      // Reserve the device now that we have both device and tech
      if (reservedDeviceId && this.deviceManager) {
        this.deviceManager.reserve(reservedDeviceId, patientId);
        nextOrder.deviceId = reservedDeviceId;
      }

      // Compute test duration.
      // Fallback multiplier REPLACES the lab multiplier (the fallback already
      // accounts for system degradation — stacking would produce 9-12x slowdowns).
      const baseDuration = randBetween(testDef.minMinutes, testDef.maxMinutes);
      let duration: number;

      if (usingImagingFallback) {
        const fb = this.getImagingFallbackFn()!;
        duration = baseDuration * fb.durationMult;
        nextOrder.usedFallback = true;
        this.onFallbackUsed();
      } else if (usingLabFallback) {
        const fb = this.getLabFallbackFn()!;
        duration = baseDuration * fb.durationMult;
        nextOrder.usedFallback = true;
        this.onFallbackUsed();
      } else {
        // Normal path: lab multiplier slows processing during LIS/CPOE outages
        duration = baseDuration * this.getLabMultiplierFn();
      }

      nextOrder.status = 'InProgress';
      nextOrder.technicianId = tech.id;
      nextOrder.startedAt = currentTime;
      nextOrder.completesAt = currentTime + duration;

      patient.isBlocked = false;
      patient.resetAction(duration);
      patient.transition('InTest');

      tech.assignedOrderId = nextOrder.id;
      tech.resetAction(duration);
      tech.transition('Operating');

      // Remove from lab queue (will be re-added if more tests needed)
      this.labQueue = this.labQueue.filter((id) => id !== patientId);
    }
  }

  // ── Step 8: Detect completed tests ──────────────────────────────────────

  private processTestCompletion(currentTime: number): void {
    for (const patient of this.patients.values()) {
      if (patient.state !== 'InTest') continue;
      if (!patient.isActionComplete()) continue;

      // Find the in-progress order
      const activeOrder = patient.pendingOrders.find((o) => o.status === 'InProgress');
      if (!activeOrder) continue;

      activeOrder.status = 'Completed';
      patient.completedOrders.push(activeOrder);

      // Release the device
      if (activeOrder.deviceId && this.deviceManager) {
        this.deviceManager.release(activeOrder.deviceId);
      }

      // Free the technician
      if (activeOrder.technicianId) {
        const tech = this.technicians.get(activeOrder.technicianId);
        if (tech) {
          tech.assignedOrderId = null;
          tech.transition('Idle');
        }
      }

      // Check if there are more tests to run
      const moreTests = patient.pendingOrders.some((o) => o.status === 'PatientEnRoute');
      if (moreTests) {
        // Go back to waiting for the next test
        patient.transition('WaitingForTest');
        this.labQueue.push(patient.id);
      }
      // If no more tests, patient will be routed back in step 9
    }
  }

  // ── Step 9: Route patients back to exam room post-test ──────────────────

  private async processPostTestRouting(): Promise<void> {
    for (const patient of this.patients.values()) {
      // Patient finished current test but may have more at a different location
      if (patient.state !== 'InTest' && patient.state !== 'WaitingForTest') continue;

      const hasInProgress = patient.pendingOrders.some((o) => o.status === 'InProgress');
      if (hasInProgress) continue;

      // Check for remaining unstarted orders at a different location
      // Only re-route if the patient has at least one completed order (just finished a test)
      // Otherwise they're still waiting for their first test (device unavailable)
      const hasCompleted = patient.pendingOrders.some(
        (o) => o.status === 'Completed' || o.status === 'Reviewed',
      );
      const remainingOrders = patient.pendingOrders.filter((o) => o.status === 'PatientEnRoute');
      if (remainingOrders.length > 0 && hasCompleted) {
        // Route to the next order's target room if it's different from current
        const nextOrder = remainingOrders[0];
        const nextRoom = nextOrder.targetRoomId ? this.map.getRoom(nextOrder.targetRoomId) : null;
        if (nextRoom) {
          patient.transition('MovingToLab');
          await this.navigateTo(patient, nextRoom);
          this.labQueue.push(patient.id);
        } else {
          // Stay in queue for next test at current location
          patient.transition('WaitingForTest');
          this.labQueue.push(patient.id);
        }
        continue;
      }

      // If there are still unstarted orders, patient is waiting for device — skip
      if (remainingOrders.length > 0) continue;

      // All tests done — route back to exam room or waiting room for review
      if (patient.assignedRoomId) {
        const examRoom = this.map.getRoom(patient.assignedRoomId);
        if (examRoom) {
          patient.transition('MovingToExamPostTest');
          await this.navigateTo(patient, examRoom);
          examRoom.addOccupant(patient.id);
        }
      } else {
        // ER patient who was sent for testing without an assigned room
        // Try to get an exam room for review, or go to waiting
        const examRoom = this.roomManager.reserve(RoomType.ExamRoom, patient.id);
        if (examRoom) {
          patient.assignedRoomId = examRoom.id;
          patient.transition('MovingToExamPostTest');
          await this.navigateTo(patient, examRoom);
          examRoom.addOccupant(patient.id);
          this.roomManager.occupy(examRoom.id);
        } else {
          // No exam room — transition directly to WaitingForResults
          // so the review step can pick them up
          patient.transition('WaitingForResults');
        }
      }
    }
  }

  // ── Step 10: Assign doctors to review results ───────────────────────────

  private async processResultReview(dt: number): Promise<void> {
    // Detect patients waiting for results (arrived back at exam room)
    for (const patient of this.patients.values()) {
      if (patient.state === 'MovingToExamPostTest' && !patient.isMoving) {
        patient.transition('WaitingForResults');
      }
    }

    // Process doctors currently reviewing
    for (const doctor of this.doctors.values()) {
      if (doctor.state === 'ReviewingResults' && doctor.isActionComplete()) {
        const patient = doctor.currentPatientId ? this.patients.get(doctor.currentPatientId) : null;
        if (patient) {
          // Mark all orders as reviewed
          for (const order of patient.pendingOrders) {
            if (order.status === 'Completed') order.status = 'Reviewed';
          }
          // Now diagnose and treat
          await this.diagnoseAndTreat(patient, doctor);
        }
      }
    }

    // Assign idle doctors to patients waiting for review
    for (const patient of this.patients.values()) {
      if (patient.state !== 'WaitingForResults') continue;

      // Find the patient's assigned doctor, or any idle doctor
      let doctor: Doctor | undefined;
      if (patient.assignedDoctorId) {
        const assigned = this.doctors.get(patient.assignedDoctorId);
        if (assigned?.isAvailable) doctor = assigned;
      }
      if (!doctor) {
        doctor = Array.from(this.doctors.values()).find((d) => d.isAvailable);
      }
      if (!doctor) continue;

      // Path doctor to patient's exam room
      doctor.currentPatientId = patient.id;
      doctor.addPatient(patient.id);
      patient.assignedDoctorId = doctor.id;
      const examRoom = patient.assignedRoomId ? this.map.getRoom(patient.assignedRoomId) : null;
      if (examRoom) {
        doctor.assignedRoomId = examRoom.id;
        // Don't set doctor.roomId until arrival
        doctor.transition('MovingToPatient');
        await this.navigateTo(doctor, examRoom);
        examRoom.addOccupant(doctor.id);
      }

      // When doctor arrives, start review (handled next tick)
      // For now, transition patient
      patient.transition('InReview');
      const reviewDuration = randBetween(10, 20);
      patient.resetAction(reviewDuration);
      doctor.resetAction(reviewDuration);

      // If doctor has already arrived (same room), start reviewing immediately
      if (!doctor.isMoving) {
        doctor.transition('ReviewingResults');
      }
    }

    // Handle doctors arriving at patient for review
    for (const doctor of this.doctors.values()) {
      if (doctor.state === 'MovingToPatient' && !doctor.isMoving) {
        const patient = doctor.currentPatientId ? this.patients.get(doctor.currentPatientId) : null;
        if (patient && patient.state === 'InReview') {
          doctor.transition('ReviewingResults');
        }
      }
    }
  }

  // ── OR queue — route surgical patients to OR ───────────────────────────

  private async processORQueue(): Promise<void> {
    // Process patients in surgery
    for (const doctor of this.doctors.values()) {
      if (doctor.state === 'InSurgery' && doctor.currentPatientId) {
        const patient = this.patients.get(doctor.currentPatientId);
        if (patient && patient.state === 'InSurgery' && patient.isActionComplete()) {
          // Surgery complete
          const diagDef = patient.diagnosis ? DIAGNOSES[patient.diagnosis] : null;

          // Release OR
          if (patient.assignedRoomId) {
            const orRoom = this.map.getRoom(patient.assignedRoomId);
            orRoom?.removeOccupant(doctor.id);
          }
          this.releasePatientRoom(patient);

          // Free the doctor
          this.releaseDoctor(doctor, patient.id, patient);

          // Route to ICU if needed, else pharmacy/discharge
          if (diagDef?.requiresICU) {
            this.icuQueue.push(patient.id);
            patient.transition('WaitingForRoom');
          } else if (diagDef?.requiresPharmacy) {
            await this.routeToPharmacyDirect(patient);
          } else {
            this.startTreatment(patient);
          }
        }
      }
    }

    // Process patients arriving at OR
    for (const patient of this.patients.values()) {
      if (patient.state === 'MovingToOR' && !patient.isMoving) {
        // Start surgery — find the doctor assigned to this patient
        if (patient.assignedDoctorId) {
          const doctor = this.doctors.get(patient.assignedDoctorId);
          if (doctor && !doctor.isMoving) {
            const diagDef = patient.diagnosis ? DIAGNOSES[patient.diagnosis] : null;
            const surgeryDuration = diagDef
              ? randBetween(diagDef.treatmentMinMinutes, diagDef.treatmentMaxMinutes)
              : randBetween(60, 120);
            patient.resetAction(surgeryDuration);
            patient.transition('InSurgery');
            doctor.resetAction(surgeryDuration);
            doctor.transition('InSurgery');
          }
        }
      }
    }

    // Assign new patients from OR queue
    const toRemove: string[] = [];
    for (const patientId of this.orQueue) {
      const patient = this.patients.get(patientId);
      if (!patient || patient.state !== 'WaitingForOR') continue;

      const orRoom = this.roomManager.reserve(RoomType.OR, patientId);
      if (!orRoom) break; // No OR available

      // Find Surgery-specialty doctor, or fall back to any available
      let doctor = Array.from(this.doctors.values()).find(
        (d) => d.isAvailable && d.specialty === 'Surgery',
      );
      if (!doctor) {
        doctor = Array.from(this.doctors.values()).find((d) => d.isAvailable);
      }
      if (!doctor) break;

      toRemove.push(patientId);

      // Release previous room if any
      this.releasePatientRoom(patient);

      // Free previous doctor if any
      if (patient.assignedDoctorId) {
        const prevDoc = this.doctors.get(patient.assignedDoctorId);
        if (prevDoc) {
          if (prevDoc.currentPatientId === patient.id) {
            this.releaseDoctor(prevDoc, patient.id, patient);
          } else {
            prevDoc.removePatient(patient.id);
            patient.assignedDoctorId = null;
          }
        } else {
          patient.assignedDoctorId = null;
        }
      }

      // Remove patient from waiting room occupancy (placed there by diagnoseAndTreat surgery path)
      if (patient.roomId) {
        const prevRoom = this.map.getRoom(patient.roomId);
        prevRoom?.removeOccupant(patient.id);
      }

      // Assign surgery doctor
      this.assignDoctorToPatient(doctor, patient, orRoom);
      doctor.transition('MovingToPatient');

      // Path both to OR
      patient.transition('MovingToOR');
      await this.navigateTo(patient, orRoom);
      await this.navigateTo(doctor, orRoom);

      orRoom.addOccupant(patientId);
      orRoom.addOccupant(doctor.id);
      this.roomManager.occupy(orRoom.id);

      this.eventBus.emit('patient:surgery', { patientId, doctorId: doctor.id, roomId: orRoom.id });
    }

    this.orQueue = this.orQueue.filter((id) => !toRemove.includes(id));

    // Mark remaining WaitingForOR patients as blocked so medivac timer ticks
    for (const patientId of this.orQueue) {
      const patient = this.patients.get(patientId);
      if (patient && patient.state === 'WaitingForOR') {
        patient.isBlocked = true;
      }
    }
  }

  // ── Step 11: Pharmacy ───────────────────────────────────────────────────

  private async processPharmacy(dt: number): Promise<void> {
    for (const patient of this.patients.values()) {
      if (patient.state === 'MovingToPharmacy' && !patient.isMoving) {
        const baseDuration = randBetween(10, 20);
        // Use pharmacy fallback multiplier when downtime active, otherwise use cyber/EHR multiplier
        const pharmacyFallback = this.getPharmacyFallbackFn();
        const multiplier = pharmacyFallback ? pharmacyFallback.durationMult : this.getPharmacyMultiplier();
        const pharmacyDuration = Math.round(baseDuration * multiplier);
        patient.resetAction(pharmacyDuration);
        patient.transition('AtPharmacy');

        // Send an idle nurse to the pharmacy to administer medication
        const idleNurse = Array.from(this.nurses.values()).find((n) => n.isAvailable);
        if (idleNurse) {
          idleNurse.assignedPatientId = patient.id;
          idleNurse.transition('MovingToPatient');
          const pharmacy = this.map.getRoomsByType(RoomType.Pharmacy)[0];
          if (pharmacy) {
            await this.navigateTo(idleNurse, pharmacy);
          }
        }
      }
      if (patient.state === 'AtPharmacy' && patient.isActionComplete()) {
        // Free any nurse administering to this patient
        for (const nurse of this.nurses.values()) {
          if (nurse.assignedPatientId === patient.id) {
            nurse.assignedPatientId = null;
            nurse.leaveRoom();
            nurse.transition('Idle');
          }
        }
        // Emit dispensing event for metrics tracking
        this.eventBus.emit('pharmacy:dispensed', { patientId: patient.id });
        // Clear pharmacy room assignment and start treatment
        patient.leaveRoom();
        this.startTreatment(patient);
      }
    }

    // Handle nurses arriving at pharmacy — start administering
    for (const nurse of this.nurses.values()) {
      if (nurse.state === 'MovingToPatient' && !nurse.isMoving && nurse.assignedPatientId) {
        const patient = this.patients.get(nurse.assignedPatientId);
        if (patient && patient.state === 'AtPharmacy') {
          nurse.transition('Administering');
        }
      }
    }
  }

  // ── Step 12: Treatments ─────────────────────────────────────────────────

  private processTreatments(dt: number): void {
    for (const patient of this.patients.values()) {
      if (patient.state !== 'InTreatment') continue;
      if (!patient.isActionComplete()) continue;

      patient.transition('Discharging');
    }
  }

  // ── ICU admissions — transfer post-surgery/critical patients ───────────

  private async processICUAdmissions(): Promise<void> {
    if (this.icuQueue.length === 0) return;

    const toRemove: string[] = [];
    for (const patientId of this.icuQueue) {
      const patient = this.patients.get(patientId);
      if (!patient || patient.state !== 'WaitingForRoom') continue;

      const diagDef = patient.diagnosis ? DIAGNOSES[patient.diagnosis] : null;
      const needsPump = diagDef?.requiresInfusionPump === true;

      // Try to get an ICU bed with a pump if needed
      let icuBed = needsPump
        ? this.roomManager.reserveWithDevice(RoomType.ICU, patientId, DeviceType.InfusionPump)
        : this.roomManager.reserve(RoomType.ICU, patientId);

      // Fallback: if pump-equipped bed not available, try any ICU bed
      if (!icuBed && needsPump) {
        icuBed = this.roomManager.reserve(RoomType.ICU, patientId);
      }
      if (!icuBed) break; // No ICU bed available

      toRemove.push(patientId);

      // Reserve infusion pump if needed and available in the assigned room
      if (needsPump && this.deviceManager) {
        const pump = this.deviceManager.findAvailableInRoom(icuBed.id, DeviceType.InfusionPump);
        if (pump) {
          this.deviceManager.reserve(pump.id, patientId);
          patient.assignedDeviceId = pump.id;
        }
      }

      patient.assignedRoomId = icuBed.id;
      // Don't set patient.roomId until arrival

      // Path patient to ICU
      patient.transition('MovingToICU');
      await this.navigateTo(patient, icuBed);

      icuBed.addOccupant(patientId);
      this.roomManager.occupy(icuBed.id);

      this.eventBus.emit('patient:icuAdmit', { patientId, roomId: icuBed.id });
    }

    this.icuQueue = this.icuQueue.filter((id) => !toRemove.includes(id));
  }

  // ── ICU rounds — tick ICU timers, handle discharge ────────────────────

  private processICURounds(dt: number): void {
    for (const patient of this.patients.values()) {
      // Patient arrived at ICU — start ICU stay
      if (patient.state === 'MovingToICU' && !patient.isMoving) {
        const diagDef = patient.diagnosis ? DIAGNOSES[patient.diagnosis] : null;
        const icuDuration = diagDef?.icuMinMinutes && diagDef?.icuMaxMinutes
          ? randBetween(diagDef.icuMinMinutes, diagDef.icuMaxMinutes)
          : randBetween(180, 300);
        patient.resetAction(icuDuration);
        patient.transition('InICU');
      }

      // ICU stay complete — discharge
      if (patient.state === 'InICU' && patient.isActionComplete()) {
        // Release assigned device (infusion pump)
        if (patient.assignedDeviceId && this.deviceManager) {
          this.deviceManager.release(patient.assignedDeviceId);
          patient.assignedDeviceId = null;
        }

        // Release ICU bed
        this.releasePatientRoom(patient);

        // Route to pharmacy if needed, else discharge
        const diagDef = patient.diagnosis ? DIAGNOSES[patient.diagnosis] : null;
        if (diagDef?.requiresPharmacy) {
          this.routeToPharmacyDirect(patient);
        } else {
          patient.transition('Discharging');
        }
      }
    }
  }

  // ── Step 13: Discharges ─────────────────────────────────────────────────

  private async processDischarges(): Promise<void> {
    for (const patient of this.patients.values()) {
      if (patient.state !== 'Discharging') continue;

      // Patient is walking to exit — wait for arrival
      if (patient.isMoving) continue;

      // Already set up — patient has finished walking to exit
      if (this.dischargingSetUp.has(patient.id)) {
        this.dischargingSetUp.delete(patient.id);
        patient.transition('Discharged');
        continue;
      }

      // First time in Discharging — set up exit path
      // Release any room
      this.releasePatientRoom(patient);

      // Free the doctor (only yank to Idle if still actively working on THIS patient)
      if (patient.assignedDoctorId) {
        const doctor = this.doctors.get(patient.assignedDoctorId);
        if (doctor) {
          if (doctor.currentPatientId === patient.id) {
            this.releaseDoctor(doctor, patient.id, patient);
          } else {
            doctor.removePatient(patient.id);
            patient.assignedDoctorId = null;
          }
        } else {
          patient.assignedDoctorId = null;
        }
      }

      const exitPath = await this.pathfinder.findPath(
        { x: Math.round(patient.x), y: Math.round(patient.y) },
        this.entranceTile,
      );
      if (exitPath && exitPath.length > 0) {
        this.dischargingSetUp.add(patient.id);
        patient.setPath(exitPath);
      } else {
        // No path found — just discharge immediately
        patient.transition('Discharged');
      }

      this.eventBus.emit('patient:discharged', { patientId: patient.id });
    }
  }

  // ── Navigation & assignment helpers ─────────────────────────────────────

  private async navigateTo(person: Person<any>, target: { centerX: number; centerY: number; id?: string }): Promise<void> {
    const path = await this.pathfinder.findPath(
      { x: Math.round(person.x), y: Math.round(person.y) },
      { x: target.centerX, y: target.centerY },
    );
    if (path) {
      if (target.id) {
        person.navigateToRoom(path, target.id);
      } else {
        person.setPath(path);
      }
    }
  }

  private assignDoctorToPatient(doctor: Doctor, patient: Patient, room: { id: string }): void {
    doctor.addPatient(patient.id);
    doctor.currentPatientId = patient.id;
    doctor.assignedRoomId = room.id;
    // Don't set doctor.roomId here — set it when the doctor actually arrives
    patient.assignedDoctorId = doctor.id;
    patient.assignedRoomId = room.id;
    // Don't set patient.roomId here — set it when the patient actually arrives
  }

  private releasePatientRoom(patient: Patient): void {
    if (!patient.assignedRoomId) return;
    const room = this.map.getRoom(patient.assignedRoomId);
    room?.removeOccupant(patient.id);
    this.roomManager.release(patient.assignedRoomId);
    patient.assignedRoomId = null;
    patient.leaveRoom();
  }

  private releaseDoctor(doctor: Doctor, patientId: string, patient?: Patient): void {
    doctor.removePatient(patientId);
    this.freeDoctorFromRoom(doctor);
    if (doctor.state !== 'Idle' && doctor.state !== 'OffShift') {
      doctor.transition('Idle');
    }
    if (patient) {
      patient.assignedDoctorId = null;
    }
  }

  private freeDoctorFromRoom(doctor: Doctor): void {
    if (doctor.assignedRoomId) {
      const room = this.map.getRoom(doctor.assignedRoomId);
      room?.removeOccupant(doctor.id);
    }
    doctor.assignedRoomId = null;
    doctor.leaveRoom();
  }

  // ── Helpers ─────────────────────────────────────────────────────────────

  private async diagnoseAndTreat(patient: Patient, doctor: Doctor): Promise<void> {
    // Pick diagnosis
    const complaint = patient.complaint ? COMPLAINTS[patient.complaint] : null;
    if (complaint) {
      const diagDef = pickDiagnosis(complaint);
      patient.diagnosis = diagDef.name;

      // Surgery pathway — route to OR
      if (diagDef.treatment === 'surgery') {
        // Release current room (remove doctor occupant first)
        if (patient.assignedRoomId) {
          const room = this.map.getRoom(patient.assignedRoomId);
          room?.removeOccupant(doctor.id);
        }
        this.releasePatientRoom(patient);

        // Free the current doctor (surgery doc will be assigned by OR queue)
        this.releaseDoctor(doctor, patient.id, patient);

        patient.transition('WaitingForOR');
        this.orQueue.push(patient.id);
        // Teleport patient to waiting room so they physically vacate the exam room.
        // WAIT states don't process movement (Patient.WAIT only increments waitTime),
        // so navigateTo() would leave a dangling path that never completes.
        const waitRoomForOR = this.map.getRoomsByType(RoomType.WaitingRoom)[0];
        if (waitRoomForOR) {
          patient.x = waitRoomForOR.centerX;
          patient.y = waitRoomForOR.centerY;
          patient.roomId = waitRoomForOR.id;
          waitRoomForOR.addOccupant(patient.id);
        }
        return;
      }

      if (diagDef.requiresPharmacy) {
        // Route to pharmacy first
        await this.routeToPharmacy(patient, doctor);
        return;
      }

      // Start treatment directly
      const treatDuration = randBetween(diagDef.treatmentMinMinutes, diagDef.treatmentMaxMinutes);
      patient.resetAction(treatDuration);
      patient.transition('InTreatment');
      doctor.resetAction(treatDuration);
      doctor.transition('Treating');
    } else {
      // No complaint data — short treatment
      patient.resetAction(randBetween(5, 15));
      patient.transition('InTreatment');
      doctor.transition('Treating');
      doctor.resetAction(randBetween(5, 15));
    }
  }

  private async routeToPharmacy(patient: Patient, doctor: Doctor): Promise<void> {
    // Release doctor
    this.releaseDoctor(doctor, patient.id, patient);

    // Release patient's room (starts cleaning timer) — patient is leaving for good
    this.releasePatientRoom(patient);

    // Path patient to pharmacy
    const pharmacy = this.map.getRoomsByType(RoomType.Pharmacy)[0];
    if (pharmacy) {
      patient.transition('MovingToPharmacy');
      await this.navigateTo(patient, pharmacy);
    } else {
      // No pharmacy — skip to treatment
      this.startTreatment(patient);
    }
  }

  /** Route patient to pharmacy without a doctor (used after ICU discharge) */
  private async routeToPharmacyDirect(patient: Patient): Promise<void> {
    const pharmacy = this.map.getRoomsByType(RoomType.Pharmacy)[0];
    if (pharmacy) {
      patient.transition('MovingToPharmacy');
      await this.navigateTo(patient, pharmacy);
    } else {
      this.startTreatment(patient);
    }
  }

  private startTreatment(patient: Patient): void {
    const diagDef = patient.diagnosis ? DIAGNOSES[patient.diagnosis] : null;
    const treatDuration = diagDef
      ? randBetween(diagDef.treatmentMinMinutes, diagDef.treatmentMaxMinutes)
      : randBetween(5, 15);
    patient.resetAction(treatDuration);
    patient.transition('InTreatment');
  }

  // ── Public accessors ────────────────────────────────────────────────────

  getCheckInQueueLength(): number { return this.checkInQueue.length; }
  getWaitingQueueLength(): number { return this.waitingQueue.length; }
  getTriageQueueLength(): number { return this.triageQueue.length; }
  getLabQueueLength(): number { return this.labQueue.length; }
  getERQueueLength(): number { return this.erQueue.length; }
  getORQueueLength(): number { return this.orQueue.length; }
  getICUQueueLength(): number { return this.icuQueue.length; }
  getOrderCount(): number { return this.orders.size; }

  // ── Save/Load support ────────────────────────────────────────────────

  getQueues(): {
    checkInQueue: string[];
    triageQueue: string[];
    waitingQueue: string[];
    labQueue: string[];
    erQueue: string[];
    orQueue: string[];
    icuQueue: string[];
  } {
    return {
      checkInQueue: [...this.checkInQueue],
      triageQueue: [...this.triageQueue],
      waitingQueue: [...this.waitingQueue],
      labQueue: [...this.labQueue],
      erQueue: [...this.erQueue],
      orQueue: [...this.orQueue],
      icuQueue: [...this.icuQueue],
    };
  }

  getOrders(): Map<string, Order> { return this.orders; }
  getDischargingSetUp(): Set<string> { return this.dischargingSetUp; }
  getFallbackRetries(): Map<string, number> { return this.fallbackRetries; }

  restoreQueues(data: {
    checkInQueue: string[];
    triageQueue: string[];
    waitingQueue: string[];
    labQueue: string[];
    erQueue: string[];
    orQueue: string[];
    icuQueue: string[];
    orders: Map<string, Order>;
    dischargingSetUp: Set<string>;
    fallbackRetries: Map<string, number>;
  }): void {
    this.checkInQueue = data.checkInQueue;
    this.triageQueue = data.triageQueue;
    this.waitingQueue = data.waitingQueue;
    this.labQueue = data.labQueue;
    this.erQueue = data.erQueue;
    this.orQueue = data.orQueue;
    this.icuQueue = data.icuQueue;
    this.orders = data.orders;
    this.dischargingSetUp = data.dischargingSetUp;
    this.fallbackRetries = data.fallbackRetries;
  }
}
