/**
 * Save file format types for the Hospital Digital Twin.
 * SAVE_VERSION is bumped when the schema changes in a breaking way.
 */

import type { PatientState } from '../entities/Patient';
import type { DoctorState } from '../entities/Doctor';
import type { NurseState } from '../entities/Nurse';
import type { ReceptionistState } from '../entities/Receptionist';
import type { TechnicianState } from '../entities/Technician';
import type { DeviceState } from '../devices/MedicalDevice';
import type { OrderStatus } from '../medical/Order';
import type { TestType, ComplaintName, DiagnosisName, ESILevel, SeverityLevel } from '../medical/MedicalData';
import type { RoomStatus } from '../hospital/RoomManager';
import type { NetworkSegmentState, EHRModuleState, VLANSegmentId, EHRModuleName } from '../network/NetworkTypes';
import type { DowntimePathway } from '../../config/DowntimeConfig';
import type { ExerciseState, InjectHistoryEntry } from '../exercise/ExerciseTypes';
import type { SurgeLevel } from '../surge/SurgeManager';
import type { TimeSpeed } from '../time/GameClock';

export const SAVE_VERSION = 1;

// ── Top-level save file ─────────────────────────────────────────────────

export interface SaveFile {
  version: number;
  savedAt: string; // ISO timestamp
  label: string;   // user-friendly label ("Day 3 14:30")
  clock: SavedClock;
  counters: SavedCounters;
  patients: SavedPatient[];
  doctors: SavedDoctor[];
  nurses: SavedNurse[];
  receptionists: SavedReceptionist[];
  technicians: SavedTechnician[];
  devices: SavedDevice[];
  scheduler: SavedScheduler;
  rooms: SavedRoom[];
  cyber: SavedCyber;
  network: SavedNetwork;
  ehr: SavedEHR;
  downtime: SavedDowntime;
  exercise: SavedExercise;
  surge: SavedSurge;
  afterAction: SavedAfterAction;
}

// ── Clock ──────────────────────────────────────────────────────────────

export interface SavedClock {
  totalMinutes: number;
  speed: TimeSpeed;
}

// ── ID counters ────────────────────────────────────────────────────────

export interface SavedCounters {
  entityIdCounter: number;
  orderIdCounter: number;
  devicePrefixCounters: Record<string, number>;
  dischargedCount: number;
  arrivalAccumulator: number;
  lastHour: number;
  medicationsDispensedWindow: number;
}

// ── Entities ───────────────────────────────────────────────────────────

export interface SavedPatient {
  id: string;
  name: string;
  x: number;
  y: number;
  roomId: string | null;
  state: PatientState;
  severity: SeverityLevel;
  waitTime: number;
  totalTime: number;
  isBlocked: boolean;
  assignedDoctorId: string | null;
  assignedRoomId: string | null;
  assignedNurseId: string | null;
  assignedDeviceId: string | null;
  blockedTime: number;
  isMedivaced: boolean;
  complaint: ComplaintName | null;
  triagePriority: number;
  diagnosis: DiagnosisName | null;
  esiLevel: ESILevel;
  actionTimer: number;
  actionDuration: number;
  destinationRoomId: string | null;
  pendingOrders: SavedOrder[];
  completedOrders: SavedOrder[];
}

export interface SavedDoctor {
  id: string;
  state: DoctorState;
  x: number;
  y: number;
  roomId: string | null;
  currentPatientId: string | null;
  patientIds: string[];
  assignedRoomId: string | null;
  actionTimer: number;
  actionDuration: number;
  destinationRoomId: string | null;
}

export interface SavedNurse {
  id: string;
  state: NurseState;
  x: number;
  y: number;
  roomId: string | null;
  assignedPatientId: string | null;
  actionTimer: number;
  actionDuration: number;
  destinationRoomId: string | null;
}

export interface SavedReceptionist {
  id: string;
  state: ReceptionistState;
  x: number;
  y: number;
  roomId: string | null;
  assignedPatientId: string | null;
  actionTimer: number;
  actionDuration: number;
}

export interface SavedTechnician {
  id: string;
  state: TechnicianState;
  x: number;
  y: number;
  roomId: string | null;
  assignedDeviceId: string | null;
  assignedOrderId: string | null;
  actionTimer: number;
  actionDuration: number;
  destinationRoomId: string | null;
}

export interface SavedDevice {
  id: string;
  state: DeviceState;
  x: number;
  y: number;
  roomId: string | null;
  assignedPatientId: string | null;
  usageMinutes: number;
  isCompromised: boolean;
  alarmsSupressed: boolean;
}

// ── Orders ─────────────────────────────────────────────────────────────

export interface SavedOrder {
  id: string;
  patientId: string;
  doctorId: string;
  testType: TestType;
  status: OrderStatus;
  targetRoomId: string | null;
  deviceId: string | null;
  technicianId: string | null;
  orderedAt: number;
  startedAt: number | null;
  completesAt: number | null;
  usedFallback: boolean;
}

// ── Scheduler ──────────────────────────────────────────────────────────

export interface SavedScheduler {
  checkInQueue: string[];
  triageQueue: string[];
  waitingQueue: string[];
  labQueue: string[];
  erQueue: string[];
  orQueue: string[];
  icuQueue: string[];
  orders: SavedOrder[];
  dischargingSetUp: string[];
  fallbackRetries: Record<string, number>;
}

// ── Rooms ──────────────────────────────────────────────────────────────

export interface SavedRoom {
  roomId: string;
  status: RoomStatus;
  reservedForPatientId: string | null;
  cleaningTimer: number;
  maintenanceTimer: number;
}

// ── Cyber ──────────────────────────────────────────────────────────────

export interface SavedActiveThreat {
  scenarioId: string;
  affectedDeviceIds: string[];
  affectedRoomIds: string[];
  startTime: number;
  remainingMinutes: number;
}

export interface SavedCyber {
  activeThreats: SavedActiveThreat[];
}

// ── Network ────────────────────────────────────────────────────────────

export interface SavedNetwork {
  mode: 'flat' | 'segmented';
  segmentStates: Record<string, NetworkSegmentState>;
}

// ── EHR ────────────────────────────────────────────────────────────────

export interface SavedEHR {
  moduleStates: Record<string, EHRModuleState>;
}

// ── Downtime ───────────────────────────────────────────────────────────

export interface SavedDowntime {
  activeFallbacks: DowntimePathway[];
  fallbacksUsed: number;
  fallbackFailures: number;
}

// ── Exercise ───────────────────────────────────────────────────────────

export interface SavedExercise {
  state: ExerciseState;
  exerciseId: string | null;
  nextInjectId: string | null;
  visitedInjectIds: string[];
  startTime: number;
  savedSpeed: TimeSpeed;
  history: InjectHistoryEntry[];
}

// ── Surge ──────────────────────────────────────────────────────────────

export interface SavedSurge {
  lwbsCount: number;
  divertedCount: number;
  medivacCount: number;
  testDivertedCount: number;
}

// ── After Action ───────────────────────────────────────────────────────

export interface SavedAfterAction {
  lwbsTotal: number;
  medivacTotal: number;
  divertedTotal: number;
  testDivertedTotal: number;
  fallbacksUsedTotal: number;
  fallbackFailuresTotal: number;
}
