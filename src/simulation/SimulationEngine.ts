import { EventBus } from './EventBus';
import { GameClock, TimeSpeed } from './time/GameClock';
import { HospitalMap } from './hospital/HospitalMap';
import { RoomManager } from './hospital/RoomManager';
import { RoomType } from './hospital/RoomType';
import { Pathfinder } from './pathfinding/Pathfinder';
import { Scheduler } from './scheduling/Scheduler';
import { ShiftManager } from './scheduling/ShiftManager';
import { Person } from './entities/Person';
import { Patient, Severity } from './entities/Patient';
import { Doctor } from './entities/Doctor';
import { Nurse } from './entities/Nurse';
import { Receptionist } from './entities/Receptionist';
import { Technician } from './entities/Technician';
import { MedicalDevice } from './devices/MedicalDevice';
import { DeviceManager } from './devices/DeviceManager';
import { DeviceBrokerClient, type BrokerStatus } from './devices/DeviceBrokerClient';
import { CyberThreatManager, ActiveThreat } from './cyber/CyberThreatManager';
import { AfterActionCollector } from './cyber/AfterActionCollector';
import type { ExerciseSummaryReport } from './cyber/AfterActionReport';
import { DowntimeManager } from './downtime/DowntimeManager';
import { ExerciseRunner } from './exercise/ExerciseRunner';
import { EXERCISES } from './exercise/ExerciseScenarios';
import { validateExerciseJSON } from './exercise/ExerciseSchema';
import { CommandRegistry } from './exercise/CommandRegistry';
import type { ExerciseState, TabletopExercise, ExerciseInject } from './exercise/ExerciseTypes';
import { CYBER_SCENARIOS } from './cyber/CyberThreatScenario';
import { SurgeManager, SurgeLevel, DIVERSION_CHANCE_BY_SEVERITY } from './surge/SurgeManager';
import { HospitalNetwork } from './network/HospitalNetwork';
import { EHRSystem } from './network/EHRSystem';
import { VLANSegmentId, EHRModuleName, NetworkSegmentState, EHRModuleState } from './network/NetworkTypes';
import {
  ROOM_DEFINITIONS, HALLWAY_ROWS, MAP_WIDTH, MAP_HEIGHT, ENTRANCE_TILE,
} from '../config/HospitalLayout';
import {
  DEFAULT_STAFF, DEFAULT_DEVICES, DEFAULT_ARRIVAL, ARRIVAL_HOURLY_MULTIPLIER,
  randomPatientName, PatientArrivalConfig, NETWORK_MODE,
} from '../config/SimulationConfig';
import { pickComplaint, ComplaintName, SeverityLevel } from './medical/MedicalData';

export class SimulationEngine {
  readonly eventBus: EventBus;
  readonly clock: GameClock;
  readonly map: HospitalMap;
  readonly roomManager: RoomManager;
  readonly pathfinder: Pathfinder;
  readonly scheduler: Scheduler;
  readonly shiftManager: ShiftManager;
  readonly deviceManager: DeviceManager;
  readonly cyberThreatManager: CyberThreatManager;
  readonly surgeManager: SurgeManager;
  readonly afterActionCollector: AfterActionCollector;
  readonly downtimeManager: DowntimeManager;
  readonly exerciseRunner: ExerciseRunner;
  readonly commandRegistry: CommandRegistry;
  readonly network: HospitalNetwork;
  readonly ehr: EHRSystem;

  private brokerClient: DeviceBrokerClient | null = null;
  private customExercises: TabletopExercise[] = [];

  readonly patients: Map<string, Patient> = new Map();
  readonly doctors: Map<string, Doctor> = new Map();
  readonly nurses: Map<string, Nurse> = new Map();
  readonly receptionists: Map<string, Receptionist> = new Map();
  readonly technicians: Map<string, Technician> = new Map();
  readonly devices: Map<string, MedicalDevice> = new Map();

  /** Total patients who have completed discharge and left the building */
  private dischargedCount = 0;

  /** All Person entities with their render type, for unified update + query */
  private readonly people: Map<string, { person: Person<any>; type: string }> = new Map();

  private arrivalConfig: PatientArrivalConfig;
  private arrivalAccumulator: number = 0;
  private lastHour: number = -1;
  /** Medications dispensed since last getPatientStateCounts() call — used for rate graph */
  private medicationsDispensedWindow: number = 0;

  constructor() {
    this.eventBus = new EventBus();
    this.clock = new GameClock(6);
    this.map = new HospitalMap(MAP_WIDTH, MAP_HEIGHT);
    this.pathfinder = new Pathfinder();
    this.arrivalConfig = DEFAULT_ARRIVAL;

    this.buildMap();

    // Initialize RoomManager and Scheduler after map is built
    this.roomManager = new RoomManager(this.map);
    this.scheduler = new Scheduler(this.map, this.pathfinder, this.eventBus, this.roomManager, ENTRANCE_TILE);
    this.shiftManager = new ShiftManager(this.map, this.pathfinder);

    this.spawnStaff();
    this.placeDevices();

    // Create DeviceManager after devices are placed, wire into RoomManager and Scheduler
    this.deviceManager = new DeviceManager(this.devices);
    this.roomManager.setDeviceManager(this.deviceManager);
    this.scheduler.setDeviceManager(this.deviceManager);

    // Create HospitalNetwork and EHRSystem
    this.network = new HospitalNetwork(NETWORK_MODE);
    this.ehr = new EHRSystem();

    // Create CyberThreatManager with network/EHR injection; wire all multipliers into Scheduler
    this.cyberThreatManager = new CyberThreatManager(this.devices, this.eventBus, this.network, this.ehr);
    this.scheduler.setCyberMultiplierFn(() => this.cyberThreatManager.getPharmacyDelayMultiplier());
    this.scheduler.setLabMultiplierFn(() => this.cyberThreatManager.getLabMultiplier());
    this.scheduler.setImagingEnabledFn(() => this.cyberThreatManager.isImagingEnabled());
    this.scheduler.setAdmissionMultiplierFn(() => this.cyberThreatManager.getAdmissionMultiplier());

    // Downtime manager — auto-activates fallback workflows when systems degrade
    this.downtimeManager = new DowntimeManager(this.eventBus);
    this.scheduler.setImagingFallbackFn(() => this.downtimeManager.getFallback('imaging'));
    this.scheduler.setLabFallbackFn(() => this.downtimeManager.getFallback('lab'));
    this.scheduler.setPharmacyFallbackFn(() => this.downtimeManager.getFallback('pharmacy'));
    this.scheduler.setFallbackCallbacks(
      () => this.downtimeManager.recordFallbackUsed(),
      () => this.downtimeManager.recordFallbackFailure(),
    );

    // Command registry for exercise effects
    this.commandRegistry = new CommandRegistry();
    this.registerCommands();

    // Exercise runner for tabletop exercises
    this.exerciseRunner = new ExerciseRunner(this.eventBus);
    this.exerciseRunner.configure({
      setSpeed: (speed) => this.clock.setSpeed(speed),
      getSpeed: () => this.clock.currentSpeed,
      getElapsed: () => this.clock.elapsed,
      applyCommand: (cmd) => this.commandRegistry.execute(cmd.command, cmd.params),
    });

    // Clinical capacity: exam(8) + er(16) + or(8) + icu(8) = 40 beds
    this.surgeManager = new SurgeManager(40);

    // After-action report collector — subscribes to patient events internally
    this.afterActionCollector = new AfterActionCollector(this.eventBus);

    // Wire cyber events into after-action collector
    this.eventBus.on('cyber:activated', (data: { scenarioId: string; affectedDeviceIds: string[] }) => {
      const scenario = this.cyberThreatManager.getScenarioById(data.scenarioId);
      if (scenario) {
        this.afterActionCollector.onThreatActivated(
          data.scenarioId,
          scenario.name,
          this.clock.elapsed,
        );
      }
    });

    this.eventBus.on('cyber:resolved', (data: {
      scenarioId: string; scenarioName: string; activatedAt: number; resolvedAt: number;
      affectedDeviceIds: string[]; affectedRoomIds: string[];
    }) => {
      // Derive segments/EHR modules from the scenario's networkTargets
      const scenario = this.cyberThreatManager.getScenarioById(data.scenarioId);
      const segments: string[] = [];
      const ehrModules: string[] = [];
      if (scenario?.networkTargets) {
        for (const t of scenario.networkTargets) {
          if (t.segmentId) segments.push(t.segmentId);
          if (t.ehrModule) ehrModules.push(t.ehrModule);
        }
      }

      this.afterActionCollector.onThreatResolved(
        data.scenarioId,
        data.resolvedAt,
        data.affectedDeviceIds.length,
        segments,
        ehrModules,
      );
    });

    // Exercise lifecycle → after-action collector
    this.eventBus.on('exercise:started', (data: { exerciseId: string }) => {
      const exercise = this.getAvailableExercises().find((e) => e.id === data.exerciseId);
      if (exercise) {
        this.afterActionCollector.beginExercise(
          exercise.id,
          exercise.name,
          this.clock.elapsed,
        );
      }
    });

    this.eventBus.on('exercise:completed', (_data: { exerciseId: string; history: unknown[] }) => {
      const summary = this.afterActionCollector.finalizeExercise(this.clock.elapsed);
      if (summary) {
        this.eventBus.emit('afteraction:exercise_report_ready', summary);
      }
    });

    // Count medications dispensed for metrics graph
    this.eventBus.on('pharmacy:dispensed', () => {
      this.medicationsDispensedWindow++;
    });

    // Record LWBS departures in surge metrics
    this.eventBus.on('patient:lwbs', () => {
      this.surgeManager.recordLWBS();
    });

    // Record medivac transfers in surge metrics
    this.eventBus.on('patient:medivac', () => {
      this.surgeManager.recordMedivac();
    });

    // Record test diversions in surge metrics
    this.eventBus.on('patient:test_diverted', () => {
      this.surgeManager.recordTestDiverted();
    });

    // Initialize pathfinder with hallway-only grid so paths use corridors
    this.pathfinder.setGrid(this.map.getPathfindingGrid());

    // Place initially-off-shift staff in the staff room
    this.placeOffShiftStaff();
  }

  private buildMap(): void {
    for (const roomDef of ROOM_DEFINITIONS) {
      this.map.addRoom(roomDef);
    }

    // Perimeter path around entire map for guaranteed room-to-room connectivity
    for (let x = 0; x < MAP_WIDTH; x++) {
      this.map.setHallway(x, 0);
      this.map.setHallway(x, MAP_HEIGHT - 1);
    }
    for (let y = 0; y < MAP_HEIGHT; y++) {
      this.map.setHallway(0, y);
      this.map.setHallway(MAP_WIDTH - 1, y);
    }

    // Interior hallway rows
    for (const y of HALLWAY_ROWS) {
      for (let x = 0; x < MAP_WIDTH; x++) {
        this.map.setHallway(x, y);
      }
    }

    // Vertical connectors through gaps between rooms
    const connectorXs = [4, 8, 12, 16, 21, 25];
    for (let i = 0; i < HALLWAY_ROWS.length - 1; i++) {
      const fromY = HALLWAY_ROWS[i];
      const toY = HALLWAY_ROWS[i + 1];
      for (const x of connectorXs) {
        for (let y = fromY; y <= toY; y++) {
          this.map.setHallway(x, y);
        }
      }
    }
    // Also connect top perimeter to first hallway row
    for (const x of connectorXs) {
      for (let y = 0; y <= HALLWAY_ROWS[0]; y++) {
        this.map.setHallway(x, y);
      }
    }
    // Connect last hallway row to bottom perimeter
    const lastHallway = HALLWAY_ROWS[HALLWAY_ROWS.length - 1];
    for (const x of connectorXs) {
      for (let y = lastHallway; y < MAP_HEIGHT; y++) {
        this.map.setHallway(x, y);
      }
    }
  }

  private spawnStaff(): void {
    const receptionRoom = this.map.getRoomsByType(RoomType.Reception)[0];
    const rx = receptionRoom?.centerX ?? ENTRANCE_TILE.x;
    const ry = receptionRoom?.centerY ?? ENTRANCE_TILE.y;

    // Doctors
    for (const cfg of DEFAULT_STAFF.doctors) {
      const hallY = HALLWAY_ROWS[1];
      const doc = new Doctor(cfg.name, 2, hallY, cfg.specialty, cfg.shiftStart, cfg.shiftEnd);
      doc.start();
      this.doctors.set(doc.id, doc);
      this.people.set(doc.id, { person: doc, type: 'doctor' });
      this.scheduler.addDoctor(doc);
      this.shiftManager.addStaff(doc);
    }

    // Nurses
    for (const cfg of DEFAULT_STAFF.nurses) {
      const hallY = HALLWAY_ROWS[1];
      const nurse = new Nurse(cfg.name, 5, hallY, cfg.shiftStart, cfg.shiftEnd);
      nurse.start();
      this.nurses.set(nurse.id, nurse);
      this.people.set(nurse.id, { person: nurse, type: 'nurse' });
      this.scheduler.addNurse(nurse);
      this.shiftManager.addStaff(nurse);
    }

    // Receptionists
    for (const cfg of DEFAULT_STAFF.receptionists) {
      const rec = new Receptionist(cfg.name, rx, ry);
      rec.start();
      rec.roomId = receptionRoom?.id ?? null;
      this.receptionists.set(rec.id, rec);
      this.people.set(rec.id, { person: rec, type: 'receptionist' });
      this.scheduler.addReceptionist(rec);
    }

    // Technicians
    for (const cfg of DEFAULT_STAFF.technicians) {
      const labRoom = this.map.getRoomsByType(RoomType.Lab)[0];
      const tx = labRoom?.centerX ?? 22;
      const ty = labRoom?.centerY ?? HALLWAY_ROWS[2];
      const tech = new Technician(cfg.name, tx, ty, cfg.shiftStart, cfg.shiftEnd);
      tech.start();
      tech.roomId = labRoom?.id ?? null;
      this.technicians.set(tech.id, tech);
      this.people.set(tech.id, { person: tech, type: 'technician' });
      this.scheduler.addTechnician(tech);
      this.shiftManager.addStaff(tech);
    }
  }

  private placeDevices(): void {
    // Group device configs by roomId so we can spread them within each room
    const byRoom = new Map<string, typeof DEFAULT_DEVICES>();
    for (const cfg of DEFAULT_DEVICES) {
      let list = byRoom.get(cfg.roomId);
      if (!list) { list = []; byRoom.set(cfg.roomId, list); }
      list.push(cfg);
    }

    for (const [roomId, cfgs] of byRoom) {
      const room = this.map.getRoom(roomId);
      if (!room) continue;

      // Spread devices evenly across the room's horizontal span (1 tile inset)
      const insetL = room.x + 1;
      const insetR = room.x + room.width - 1;
      const usable = Math.max(insetR - insetL, 1);

      for (let i = 0; i < cfgs.length; i++) {
        const cfg = cfgs[i];
        const dx = cfgs.length === 1
          ? room.centerX
          : insetL + Math.round((usable * i) / (cfgs.length - 1));

        const device = new MedicalDevice(
          cfg.type, cfg.label, dx, room.centerY,
          480, 0.001, cfg.deviceSubType ?? null, cfg.idPrefix,
        );
        device.roomId = roomId;
        this.devices.set(device.id, device);
      }
    }
  }

  /** Move staff who start off-shift into the staff room */
  private placeOffShiftStaff(): void {
    const staffRoom = this.map.getRoomsByType(RoomType.StaffRoom)[0];
    if (!staffRoom) return;

    for (const { person } of this.people.values()) {
      if (person.state === 'OffShift') {
        person.x = staffRoom.centerX;
        person.y = staffRoom.centerY;
        person.roomId = staffRoom.id;
      }
    }
  }

  /** Call each frame with real delta in seconds */
  async tick(realDeltaSec: number): Promise<void> {
    const gameMinutes = this.clock.tick(realDeltaSec);
    if (gameMinutes === 0) return;

    // Shift management (check once per hour change)
    if (this.clock.hour !== this.lastHour) {
      this.lastHour = this.clock.hour;
      this.shiftManager.update(this.clock.hour);
    }

    // Patient arrivals
    this.generateArrivals(gameMinutes);

    // Update all entities
    for (const { person } of this.people.values()) {
      person.update(gameMinutes);
    }
    for (const device of this.devices.values()) {
      device.update(gameMinutes);
    }

    // Cyber threat countdowns
    this.cyberThreatManager.update(gameMinutes);

    // Downtime manager: auto-activate/deactivate fallback pathways
    this.downtimeManager.update(
      this.cyberThreatManager.isImagingEnabled(),
      this.cyberThreatManager.getLabMultiplier(),
      this.cyberThreatManager.getPharmacyDelayMultiplier(),
    );

    // Exercise runner: check for timed injects
    this.exerciseRunner.update();

    // Surge level: recompute each tick from current patient load
    this.surgeManager.update(
      this.patients.size,
      this.scheduler.getWaitingQueueLength(),
      this.cyberThreatManager.isCyberDiversionForced(),
    );

    // Device → room state sync
    this.processDeviceRoomStates();

    // Scheduling — pass dt and current game time
    const currentTime = this.clock.elapsed;
    await this.scheduler.update(gameMinutes, currentTime);

    // Clean up discharged patients who have left
    for (const [id, patient] of this.patients) {
      if (patient.state === 'Discharged' && !patient.isMoving) {
        this.dischargedCount++;
        this.patients.delete(id);
        this.people.delete(id);
        this.scheduler.removePatient(id);
        this.eventBus.emit('patient:left', { patientId: id });
      }
    }
  }

  private processDeviceRoomStates(): void {
    // Group devices by roomId
    const devicesByRoom = new Map<string, { hasBroken: boolean; hasMaintenance: boolean }>();
    for (const device of this.devices.values()) {
      if (!device.roomId) continue;
      let entry = devicesByRoom.get(device.roomId);
      if (!entry) {
        entry = { hasBroken: false, hasMaintenance: false };
        devicesByRoom.set(device.roomId, entry);
      }
      if (device.state === 'Broken') entry.hasBroken = true;
      if (device.state === 'Maintenance') entry.hasMaintenance = true;
    }

    for (const [roomId, info] of devicesByRoom) {
      const status = this.roomManager.getStatus(roomId);
      if (!status) continue;

      if (info.hasBroken && status === 'Available') {
        this.roomManager.setOutOfService(roomId);
      } else if (info.hasMaintenance && status === 'Available') {
        this.roomManager.setMaintenance(roomId);
      } else if (status === 'OutOfService' && !info.hasBroken) {
        this.roomManager.clearOutOfService(roomId);
      }
    }
  }

  private generateArrivals(gameMinutes: number): void {
    const hourMultiplier = ARRIVAL_HOURLY_MULTIPLIER[this.clock.hour] ?? 1;
    const arrivalRate = (this.arrivalConfig.ratePerHour * hourMultiplier) / 60;
    this.arrivalAccumulator += arrivalRate * gameMinutes;

    while (this.arrivalAccumulator >= 1) {
      this.arrivalAccumulator -= 1;

      // Pre-pick complaint to know severity before admitting
      const complaint = pickComplaint();
      const severity = complaint.severity as SeverityLevel;

      // Ambulance diversion: probabilistically block incoming patients when active
      if (this.surgeManager.isDiversionActive) {
        const blockChance = DIVERSION_CHANCE_BY_SEVERITY[severity] ?? 0.5;
        if (Math.random() < blockChance) {
          this.surgeManager.recordDiverted();
          this.eventBus.emit('patient:diverted', { severity });
          continue;
        }
      }

      this.spawnPatient(complaint.name, severity);
    }
  }

  private spawnPatient(complaintName: ComplaintName, severity: SeverityLevel): void {
    const name = randomPatientName();
    const patient = new Patient(name, ENTRANCE_TILE.x, ENTRANCE_TILE.y, severity as Severity);
    patient.complaint = complaintName;
    patient.start();

    // Path patient to reception
    const receptionRoom = this.map.getRoomsByType(RoomType.Reception)[0];
    if (receptionRoom) {
      this.pathfinder.findPath(
        ENTRANCE_TILE,
        { x: receptionRoom.centerX, y: receptionRoom.centerY },
      ).then((path) => {
        if (path) patient.setPath(path);
      });
    }

    this.patients.set(patient.id, patient);
    this.people.set(patient.id, { person: patient, type: 'patient' });
    this.scheduler.addPatient(patient);
    this.eventBus.emit('patient:arrived', { patientId: patient.id, name, severity });
  }

  // ── Broker connectivity ──────────────────────────────────────────────────

  /**
   * Connect to a device broker (e.g. ws://localhost:3001).
   * The broker relays telemetry snapshots from external device clients
   * (HL7 translators, hardware bridges, simulators) into the simulation.
   */
  async connectBroker(url: string = 'ws://localhost:3001'): Promise<void> {
    if (this.brokerClient) this.brokerClient.disconnect();
    this.brokerClient = new DeviceBrokerClient(url, this.deviceManager);
    await this.brokerClient.connect();
  }

  disconnectBroker(): void {
    this.brokerClient?.disconnect();
    this.brokerClient = null;
  }

  get brokerStatus(): BrokerStatus {
    return this.brokerClient?.status ?? 'disconnected';
  }

  /** Device IDs currently live via the broker */
  getBrokerDeviceIds(): string[] {
    if (!this.brokerClient) return [];
    return Array.from(this.brokerClient.knownBrokerDevices.keys());
  }

  triggerCyberThreat(scenarioId: string): void {
    const scenario = CYBER_SCENARIOS.find((s) => s.id === scenarioId);
    if (scenario) {
      this.cyberThreatManager.activate(scenario, this.clock.elapsed);
    }
  }

  resolveCyberThreat(scenarioId: string): void {
    this.cyberThreatManager.resolve(scenarioId);
  }

  getActiveThreats(): ActiveThreat[] {
    return this.cyberThreatManager.getActiveThreats();
  }

  getLatestExerciseSummary(): ExerciseSummaryReport | null {
    return this.afterActionCollector.latestExerciseSummary;
  }

  getAffectedRoomIds(): Set<string> {
    return this.cyberThreatManager.getAffectedRoomIds();
  }

  setSpeed(speed: TimeSpeed): void {
    this.clock.setSpeed(speed);
  }

  /** Get all person entities for rendering */
  getAllPeople(): Array<{ id: string; x: number; y: number; type: string; state: string; name: string; roomId: string | null; isBlocked: boolean }> {
    return Array.from(this.people.values()).map(({ person: p, type }) => ({
      id: p.id, x: p.x, y: p.y, type, state: p.state, name: p.name, roomId: p.roomId,
      isBlocked: (p as any).isBlocked === true,
    }));
  }

  /** Return a full MedicalDevice object by ID, for rich telemetry access */
  getDevice(id: string): import('./devices/MedicalDevice').MedicalDevice | undefined {
    return this.devices.get(id);
  }

  getNetworkMode(): 'flat' | 'segmented' {
    return this.network.getMode();
  }

  toggleNetworkMode(): void {
    const next = this.network.getMode() === 'flat' ? 'segmented' : 'flat';
    this.network.setMode(next);
    // Re-apply any active cyber threats to the new topology
    this.cyberThreatManager.recomputeNetworkStates();
  }

  getNetworkSegmentState(id: VLANSegmentId | 'all'): NetworkSegmentState {
    return this.network.getSegmentState(id);
  }

  getEHRModuleState(name: EHRModuleName): EHRModuleState {
    return this.ehr.getModuleState(name);
  }

  getEHRDegradedModules(): { name: EHRModuleName; state: EHRModuleState }[] {
    return this.ehr.getDegradedModules();
  }

  getAllDevices(): Array<{ id: string; x: number; y: number; type: string; state: string; label: string; isCompromised: boolean; alarmsSupressed: boolean; hasAdapter: boolean }> {
    return Array.from(this.devices.values()).map((d) => ({
      id: d.id, x: d.x, y: d.y, type: d.deviceType, state: d.state, label: d.label,
      isCompromised: d.isCompromised, alarmsSupressed: d.alarmsSupressed,
      hasAdapter: d.hasAdapter,
    }));
  }

  getStats() {
    return {
      totalPatients: this.patients.size,
      waitingPatients: this.scheduler.getWaitingQueueLength(),
      checkInQueue: this.scheduler.getCheckInQueueLength(),
      triageQueue: this.scheduler.getTriageQueueLength(),
      labQueue: this.scheduler.getLabQueueLength(),
      erQueue: this.scheduler.getERQueueLength(),
      orQueue: this.scheduler.getORQueueLength(),
      icuQueue: this.scheduler.getICUQueueLength(),
      examRoomsAvailable: this.roomManager.getAvailableCount(),
      examRoomsOccupied: this.roomManager.getOccupiedCount(),
      doctorsOnShift: Array.from(this.doctors.values()).filter((d) => d.state !== 'OffShift').length,
      nursesOnShift: Array.from(this.nurses.values()).filter((n) => n.state !== 'OffShift').length,
      // Surge / diversion metrics
      surgeLevel: this.surgeManager.surgeLevel as SurgeLevel,
      isDiversionActive: this.surgeManager.isDiversionActive,
      occupancyPct: this.surgeManager.occupancyPct,
      lwbsCount: this.surgeManager.lwbsCount,
      divertedCount: this.surgeManager.divertedCount,
      medivacCount: this.surgeManager.medivacCount,
      testDivertedCount: this.surgeManager.testDivertedCount,
      totalDischarged: this.dischargedCount,
    };
  }

  /** Count patients grouped into graph-friendly categories */
  getPatientStateCounts(): Record<string, number> {
    const counts: Record<string, number> = {
      CheckIn: 0, Triage: 0, Waiting: 0, Exam: 0,
      Lab: 0, ER: 0, Surgery: 0, ICU: 0, Pharmacy: 0,
    };
    const stateMap: Record<string, string> = {
      WaitingForCheckIn: 'CheckIn', CheckingIn: 'CheckIn',
      WaitingForTriage: 'Triage', InTriage: 'Triage',
      WaitingForRoom: 'Waiting',
      MovingToExam: 'Exam', WaitingForDoctor: 'Exam', InExam: 'Exam',
      InReview: 'Exam', MovingToExamPostTest: 'Exam', WaitingForResults: 'Exam',
      MovingToLab: 'Lab', WaitingForTest: 'Lab', InTest: 'Lab',
      MovingToER: 'ER', InERBay: 'ER',
      WaitingForOR: 'Surgery', MovingToOR: 'Surgery', InSurgery: 'Surgery',
      MovingToICU: 'ICU', InICU: 'ICU',
      MovingToPharmacy: 'Pharmacy', AtPharmacy: 'Pharmacy', InTreatment: 'Pharmacy',
    };
    for (const p of this.patients.values()) {
      const cat = stateMap[p.state];
      if (cat) counts[cat]++;
    }

    // Medications dispensed rate: count since last sample, then reset window
    counts.MedsRate = this.medicationsDispensedWindow;
    this.medicationsDispensedWindow = 0;

    // Device health: count broken devices (spikes during cyber attacks)
    let brokenCount = 0;
    for (const device of this.devices.values()) {
      if (device.state === 'Broken') brokenCount++;
    }
    counts.DevBroken = brokenCount;

    return counts;
  }

  // ── Exercise support ─────────────────────────────────────────────────────

  getAvailableExercises(): TabletopExercise[] {
    return [...EXERCISES, ...this.customExercises];
  }

  /** IDs of built-in exercises (cannot be deleted) */
  getBuiltInExerciseIds(): Set<string> {
    return new Set(EXERCISES.map((e) => e.id));
  }

  addExercise(exercise: TabletopExercise): void {
    const idx = this.customExercises.findIndex((e) => e.id === exercise.id);
    if (idx >= 0) {
      this.customExercises[idx] = exercise;
    } else {
      this.customExercises.push(exercise);
    }
  }

  removeExercise(exerciseId: string): void {
    // Cannot remove built-in exercises
    if (EXERCISES.some((e) => e.id === exerciseId)) return;
    this.customExercises = this.customExercises.filter((e) => e.id !== exerciseId);
  }

  importExercise(json: string): { success: true } | { success: false; error: string } {
    let parsed: unknown;
    try {
      parsed = JSON.parse(json);
    } catch {
      return { success: false, error: 'Invalid JSON' };
    }

    const result = validateExerciseJSON(parsed);
    if (!result.valid) {
      return { success: false, error: result.error };
    }

    this.addExercise(result.exercise);
    return { success: true };
  }

  startExercise(exerciseId: string): void {
    const exercise = this.getAvailableExercises().find((e) => e.id === exerciseId);
    if (exercise) {
      this.exerciseRunner.start(exercise);
    }
  }

  getExerciseState(): ExerciseState {
    return this.exerciseRunner.state;
  }

  getPendingInject(): ExerciseInject | null {
    return this.exerciseRunner.currentInject;
  }

  makeExerciseChoice(choiceId: string | null): void {
    this.exerciseRunner.selectChoice(choiceId);
  }

  // ── Save/Load support ──────────────────────────────────────────────────

  getDischargedCount(): number { return this.dischargedCount; }
  getArrivalAccumulator(): number { return this.arrivalAccumulator; }
  getLastHour(): number { return this.lastHour; }
  getMedicationsDispensedWindow(): number { return this.medicationsDispensedWindow; }

  restoreCounters(data: {
    dischargedCount: number;
    arrivalAccumulator: number;
    lastHour: number;
    medicationsDispensedWindow: number;
  }): void {
    this.dischargedCount = data.dischargedCount;
    this.arrivalAccumulator = data.arrivalAccumulator;
    this.lastHour = data.lastHour;
    this.medicationsDispensedWindow = data.medicationsDispensedWindow;
  }

  /** Register a person entity into the people map (for load). */
  registerPerson(person: Person<any>, type: string): void {
    this.people.set(person.id, { person, type });
  }

  /** Remove all current patients (for load — will reconstruct from save). */
  clearPatients(): void {
    for (const id of this.patients.keys()) {
      this.people.delete(id);
      this.scheduler.removePatient(id);
    }
    this.patients.clear();
  }

  private registerCommands(): void {
    const knownScenarioIds = CYBER_SCENARIOS.map((s) => s.id);
    const VALID_SEVERITIES = ['minor', 'moderate', 'severe'] as const;
    const VALID_SPEEDS = [0, 1, 10, 60] as const;

    const requireString = (params: Record<string, unknown> | undefined, key: string): string | null => {
      if (!params || typeof params[key] !== 'string' || !params[key]) return `${key}: required string`;
      return null;
    };

    this.commandRegistry.register('trigger_threat', {
      description: 'Activate a cyber threat scenario',
      validateParams: (params) => {
        const err = requireString(params, 'scenarioId');
        if (err) return err;
        if (!knownScenarioIds.includes(params!.scenarioId as string)) {
          return `scenarioId: unknown scenario '${params!.scenarioId}'`;
        }
        return null;
      },
      execute: (params) => this.triggerCyberThreat(params!.scenarioId as string),
    });

    this.commandRegistry.register('resolve_threat', {
      description: 'Resolve an active cyber threat scenario',
      validateParams: (params) => {
        const err = requireString(params, 'scenarioId');
        if (err) return err;
        if (!knownScenarioIds.includes(params!.scenarioId as string)) {
          return `scenarioId: unknown scenario '${params!.scenarioId}'`;
        }
        return null;
      },
      execute: (params) => this.resolveCyberThreat(params!.scenarioId as string),
    });

    this.commandRegistry.register('spawn_patients', {
      description: 'Spawn patients into the simulation',
      validateParams: (params) => {
        if (params?.count !== undefined && (typeof params.count !== 'number' || params.count < 1)) {
          return 'count: must be a positive number';
        }
        if (params?.severity !== undefined && !(VALID_SEVERITIES as readonly string[]).includes(params.severity as string)) {
          return `severity: must be one of ${VALID_SEVERITIES.join(', ')}`;
        }
        return null;
      },
      execute: (params) => {
        const count = (params?.count as number) ?? 1;
        const severity = (params?.severity as string) ?? 'moderate';
        for (let i = 0; i < count; i++) {
          const complaint = pickComplaint();
          this.spawnPatient(complaint.name, severity as SeverityLevel);
        }
      },
    });

    this.commandRegistry.register('disable_device', {
      description: 'Transition a device to Broken state',
      validateParams: (params) => requireString(params, 'deviceId'),
      execute: (params) => {
        const device = this.devices.get(params!.deviceId as string);
        if (device) device.transition('Broken');
      },
    });

    this.commandRegistry.register('repair_device', {
      description: 'Transition a device to Idle state',
      validateParams: (params) => requireString(params, 'deviceId'),
      execute: (params) => {
        const device = this.devices.get(params!.deviceId as string);
        if (device) device.transition('Idle');
      },
    });

    this.commandRegistry.register('compromise_device', {
      description: 'Soft-compromise a device (isCompromised + alarmsSupressed)',
      validateParams: (params) => requireString(params, 'deviceId'),
      execute: (params) => {
        const device = this.devices.get(params!.deviceId as string);
        if (device) {
          device.isCompromised = true;
          device.alarmsSupressed = true;
        }
      },
    });

    this.commandRegistry.register('set_staff_state', {
      description: 'Transition a staff member to a given state',
      validateParams: (params) => {
        const idErr = requireString(params, 'staffId');
        if (idErr) return idErr;
        return requireString(params, 'state');
      },
      execute: (params) => {
        const entry = this.people.get(params!.staffId as string);
        if (entry) entry.person.transition(params!.state as string);
      },
    });

    this.commandRegistry.register('set_patient_state', {
      description: 'Transition a patient to a given workflow state',
      validateParams: (params) => {
        const idErr = requireString(params, 'patientId');
        if (idErr) return idErr;
        return requireString(params, 'state');
      },
      execute: (params) => {
        const patient = this.patients.get(params!.patientId as string);
        if (patient) (patient as any).transition(params!.state as string);
      },
    });

    this.commandRegistry.register('set_speed', {
      description: 'Change simulation speed',
      validateParams: (params) => {
        if (!params || typeof params.speed !== 'number') return 'speed: required number';
        if (!(VALID_SPEEDS as readonly number[]).includes(params.speed)) {
          return `speed: must be one of ${VALID_SPEEDS.join(', ')}`;
        }
        return null;
      },
      execute: (params) => this.clock.setSpeed(params!.speed as TimeSpeed),
    });

    this.commandRegistry.register('show_message', {
      description: 'Display a message in the exercise overlay',
      validateParams: (params) => requireString(params, 'text'),
      execute: (params) => this.eventBus.emit('exercise:message', { text: params!.text as string }),
    });
  }
}
