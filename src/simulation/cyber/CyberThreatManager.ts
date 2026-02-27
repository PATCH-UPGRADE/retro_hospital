import { MedicalDevice } from '../devices/MedicalDevice';
import { EventBus } from '../EventBus';
import { CyberThreatScenario, CyberTarget, CYBER_SCENARIOS } from './CyberThreatScenario';
import type { DeviceTelemetry } from '../devices/DeviceTelemetry';
import { HospitalNetwork } from '../network/HospitalNetwork';
import { EHRSystem } from '../network/EHRSystem';
import { VLANSegmentId, EHRModuleName, NetworkSegmentState, EHRModuleState } from '../network/NetworkTypes';

export interface ActiveThreat {
  scenario: CyberThreatScenario;
  affectedDeviceIds: string[];
  affectedRoomIds: Set<string>;
  startTime: number;
  /** Game-minutes remaining until auto-resolve (0 = manual only) */
  remainingMinutes: number;
  resolved: boolean;
}

/**
 * Scenarios that suppress alarms instead of (or in addition to) breaking devices.
 * pump_attack: silently doubles rate + suppresses alarms
 * monitoring_down: network cut — alarms can't fire remotely
 * lateral_movement: soft-compromises monitors and pumps silently
 */
const ALARM_SUPPRESSION_SCENARIOS = new Set(['pump_attack', 'monitoring_down', 'lateral_movement']);

/** Scenarios that use tampered telemetry instead of the Broken state */
const SOFT_COMPROMISE_SCENARIOS = new Set(['pump_attack', 'monitoring_down', 'lateral_movement']);

export class CyberThreatManager {
  private devices: Map<string, MedicalDevice>;
  private activeThreats: Map<string, ActiveThreat> = new Map();
  private eventBus: EventBus;
  private network: HospitalNetwork | null;
  private ehr: EHRSystem | null;

  /** Per-device tampered telemetry overrides */
  private tamperedTelemetry: Map<string, Partial<DeviceTelemetry>> = new Map();

  constructor(
    devices: Map<string, MedicalDevice>,
    eventBus: EventBus,
    network?: HospitalNetwork,
    ehr?: EHRSystem,
  ) {
    this.devices = devices;
    this.eventBus = eventBus;
    this.network = network ?? null;
    this.ehr = ehr ?? null;
  }

  activate(scenario: CyberThreatScenario, currentTime: number = 0): ActiveThreat {
    // If already active, return existing
    const existing = this.activeThreats.get(scenario.id);
    if (existing && !existing.resolved) return existing;

    const affectedDeviceIds: string[] = [];
    const affectedRoomIds = new Set<string>();
    const isSoft = SOFT_COMPROMISE_SCENARIOS.has(scenario.id);
    const suppressAlarms = ALARM_SUPPRESSION_SCENARIOS.has(scenario.id);

    for (const device of this.devices.values()) {
      if (!this.matchesTarget(device, scenario.targets)) continue;

      affectedDeviceIds.push(device.id);
      if (device.roomId) affectedRoomIds.add(device.roomId);

      // Mark compromised on the device
      device.isCompromised = true;

      if (suppressAlarms) {
        device.alarmsSupressed = true;
      }

      if (isSoft) {
        // Soft compromise: tamper telemetry but don't break the device
        this.applyTamperedTelemetry(device, scenario.id);
      } else {
        // Hard compromise: break the device as before
        if (device.state !== 'Broken') {
          device.transition('Broken');
        }
      }
    }

    // Apply network and EHR targets
    if (scenario.networkTargets) {
      for (const target of scenario.networkTargets) {
        if (target.segmentId && this.network) {
          this.network.setSegmentState(target.segmentId, target.targetState);
        }
        if (target.ehrModule && this.ehr) {
          this.ehr.setModuleState(target.ehrModule, target.targetState);
        }
      }
    }

    const threat: ActiveThreat = {
      scenario,
      affectedDeviceIds,
      affectedRoomIds,
      startTime: currentTime,
      remainingMinutes: scenario.durationMinutes,
      resolved: false,
    };

    this.activeThreats.set(scenario.id, threat);
    this.eventBus.emit('cyber:activated', {
      scenarioId: scenario.id,
      affectedRoomIds: Array.from(affectedRoomIds),
      affectedDeviceIds,
    });

    return threat;
  }

  resolve(scenarioId: string): void {
    const threat = this.activeThreats.get(scenarioId);
    if (!threat || threat.resolved) return;

    const isSoft = SOFT_COMPROMISE_SCENARIOS.has(scenarioId);

    for (const deviceId of threat.affectedDeviceIds) {
      const device = this.devices.get(deviceId);
      if (!device) continue;

      // Only clear compromise if no other active threat also targets this device
      const stillTargeted = this.isDeviceTargetedByOtherThreat(deviceId, scenarioId);
      if (!stillTargeted) {
        device.isCompromised = false;
        device.alarmsSupressed = false;
        this.tamperedTelemetry.delete(deviceId);

        if (!isSoft && device.state === 'Broken') {
          device.transition('Idle');
        }
      }
    }

    // Capture threat data before deletion for after-action reports
    const resolvedThreatData = {
      scenarioId,
      scenarioName: threat.scenario.name,
      activatedAt: threat.startTime,
      resolvedAt: threat.startTime + (threat.scenario.durationMinutes - threat.remainingMinutes),
      affectedDeviceIds: [...threat.affectedDeviceIds],
      affectedRoomIds: Array.from(threat.affectedRoomIds),
    };

    threat.resolved = true;
    this.activeThreats.delete(scenarioId);

    // Recompute network/EHR states from remaining active threats
    this.recomputeNetworkStates();

    this.eventBus.emit('cyber:resolved', resolvedThreatData);
  }

  update(dt: number): void {
    for (const [scenarioId, threat] of this.activeThreats) {
      if (threat.resolved) continue;
      if (threat.remainingMinutes <= 0) continue; // manual-only

      threat.remainingMinutes -= dt;
      if (threat.remainingMinutes <= 0) {
        this.resolve(scenarioId);
      }
    }

    // Re-apply tampered telemetry each tick so drift doesn't wash it out
    for (const [deviceId, tampered] of this.tamperedTelemetry) {
      const device = this.devices.get(deviceId);
      if (!device || !device.isCompromised) continue;
      device.telemetry = { ...device.telemetry, ...tampered } as DeviceTelemetry;
    }
  }

  getActiveThreats(): ActiveThreat[] {
    return Array.from(this.activeThreats.values()).filter((t) => !t.resolved);
  }

  getAffectedRoomIds(): Set<string> {
    const rooms = new Set<string>();
    for (const threat of this.activeThreats.values()) {
      if (!threat.resolved) {
        for (const roomId of threat.affectedRoomIds) {
          rooms.add(roomId);
        }
      }
    }
    return rooms;
  }

  isActive(scenarioId: string): boolean {
    const threat = this.activeThreats.get(scenarioId);
    return !!threat && !threat.resolved;
  }

  /**
   * True when any active threat has forcesDiversion=true (e.g. ransomware EHR outage).
   */
  isCyberDiversionForced(): boolean {
    for (const threat of this.activeThreats.values()) {
      if (!threat.resolved && threat.scenario.forcesDiversion) return true;
    }
    return false;
  }

  /**
   * Returns the highest pharmacy delay multiplier across all active threats + EHR state.
   */
  getPharmacyDelayMultiplier(): number {
    let max = 1.0;
    for (const threat of this.activeThreats.values()) {
      if (!threat.resolved && threat.scenario.pharmacyMultiplier > max) {
        max = threat.scenario.pharmacyMultiplier;
      }
    }
    const ehrMult = this.ehr?.getPharmacyMultiplier() ?? 1.0;
    return Math.max(max, ehrMult);
  }

  /**
   * Returns the highest lab processing multiplier across all active threats + EHR state.
   */
  getLabMultiplier(): number {
    let max = 1.0;
    for (const threat of this.activeThreats.values()) {
      if (!threat.resolved && threat.scenario.labMultiplier > max) {
        max = threat.scenario.labMultiplier;
      }
    }
    const ehrMult = this.ehr?.getLabMultiplier() ?? 1.0;
    return Math.max(max, ehrMult);
  }

  /**
   * Returns false if any active scenario disables imaging OR EHR PACS/CPOE is down.
   */
  isImagingEnabled(): boolean {
    for (const threat of this.activeThreats.values()) {
      if (!threat.resolved && !threat.scenario.imagingEnabled) return false;
    }
    if (this.ehr && !this.ehr.isImagingEnabled()) return false;
    return true;
  }

  /**
   * Returns the highest admission (check-in + triage) multiplier from EHR state.
   */
  getAdmissionMultiplier(): number {
    return this.ehr?.getAdmissionMultiplier() ?? 1.0;
  }

  getScenarioById(id: string): CyberThreatScenario | undefined {
    return CYBER_SCENARIOS.find((s) => s.id === id);
  }

  /**
   * Recompute network/EHR states as the max-severity across all remaining active threats.
   * Called after a threat resolves, or after a network mode switch.
   */
  recomputeNetworkStates(): void {
    if (!this.network && !this.ehr) return;

    // Reset both to online
    this.network?.reset();
    this.ehr?.reset();

    // Re-apply all remaining active threats at max severity
    for (const threat of this.activeThreats.values()) {
      if (threat.resolved || !threat.scenario.networkTargets) continue;
      for (const target of threat.scenario.networkTargets) {
        if (target.segmentId && this.network) {
          // Use forceSegmentState with max severity comparison
          const current = this.network.getSegmentState(target.segmentId);
          if (this.severityOf(target.targetState) > this.severityOf(current)) {
            this.network.forceSegmentState(target.segmentId, target.targetState);
          }
        }
        if (target.ehrModule && this.ehr) {
          const current = this.ehr.getModuleState(target.ehrModule);
          if (this.severityOf(target.targetState) > this.severityOfEHR(current)) {
            this.ehr.setModuleState(target.ehrModule, target.targetState);
          }
        }
      }
    }
  }

  private severityOf(state: 'degraded' | 'offline' | 'online'): number {
    return state === 'offline' ? 2 : state === 'degraded' ? 1 : 0;
  }

  private severityOfEHR(state: 'online' | 'degraded' | 'offline'): number {
    return state === 'offline' ? 2 : state === 'degraded' ? 1 : 0;
  }

  private isDeviceTargetedByOtherThreat(deviceId: string, excludeScenarioId: string): boolean {
    for (const [sid, threat] of this.activeThreats) {
      if (sid === excludeScenarioId || threat.resolved) continue;
      if (threat.affectedDeviceIds.includes(deviceId)) return true;
    }
    return false;
  }

  private applyTamperedTelemetry(device: MedicalDevice, scenarioId: string): void {
    const t = device.telemetry;

    if ((scenarioId === 'pump_attack' || scenarioId === 'lateral_movement') && t.deviceType === 'InfusionPump') {
      const tampered: Partial<typeof t> = {
        rateMLperHr: t.rateMLperHr * (2 + Math.random() * 3), // 2x-5x the set rate
      };
      this.tamperedTelemetry.set(device.id, tampered);
      device.telemetry = { ...t, ...tampered };
    } else if ((scenarioId === 'monitoring_down' || scenarioId === 'lateral_movement') && t.deviceType === 'Monitor') {
      // Vitals freeze at last known value — no new data
      const tampered: Partial<typeof t> = {};
      this.tamperedTelemetry.set(device.id, tampered);
    }
  }

  // ── Save/Load support ────────────────────────────────────────────────

  getActiveThreatMap(): Map<string, ActiveThreat> { return this.activeThreats; }
  getTamperedTelemetry(): Map<string, Partial<DeviceTelemetry>> { return this.tamperedTelemetry; }

  restoreState(threats: Array<{
    scenarioId: string;
    affectedDeviceIds: string[];
    affectedRoomIds: string[];
    startTime: number;
    remainingMinutes: number;
  }>): void {
    this.activeThreats.clear();
    this.tamperedTelemetry.clear();

    for (const saved of threats) {
      const scenario = CYBER_SCENARIOS.find((s) => s.id === saved.scenarioId);
      if (!scenario) continue;

      const threat: ActiveThreat = {
        scenario,
        affectedDeviceIds: saved.affectedDeviceIds,
        affectedRoomIds: new Set(saved.affectedRoomIds),
        startTime: saved.startTime,
        remainingMinutes: saved.remainingMinutes,
        resolved: false,
      };
      this.activeThreats.set(saved.scenarioId, threat);

      // Re-apply device compromise state
      const isSoft = SOFT_COMPROMISE_SCENARIOS.has(saved.scenarioId);
      const suppressAlarms = ALARM_SUPPRESSION_SCENARIOS.has(saved.scenarioId);
      for (const deviceId of saved.affectedDeviceIds) {
        const device = this.devices.get(deviceId);
        if (!device) continue;
        device.isCompromised = true;
        if (suppressAlarms) device.alarmsSupressed = true;
        if (isSoft) this.applyTamperedTelemetry(device, saved.scenarioId);
      }
    }
  }

  private matchesTarget(device: MedicalDevice, targets: CyberTarget[]): boolean {
    for (const target of targets) {
      switch (target.mode) {
        case 'deviceType':
          if (device.deviceType === target.deviceType) {
            if (target.deviceSubType && device.deviceSubType !== target.deviceSubType) continue;
            return true;
          }
          break;
        case 'room':
          if (device.roomId === target.roomId) return true;
          break;
        case 'deviceId':
          if (device.id === target.deviceId) return true;
          break;
      }
    }
    return false;
  }
}
