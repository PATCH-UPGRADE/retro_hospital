import { describe, it, expect, beforeEach } from 'vitest';
import { MedicalDevice } from '../../src/simulation/devices/MedicalDevice';
import { DeviceType } from '../../src/simulation/devices/DeviceType';
import { CyberThreatManager } from '../../src/simulation/cyber/CyberThreatManager';
import { CYBER_SCENARIOS, CyberThreatScenario } from '../../src/simulation/cyber/CyberThreatScenario';
import { EventBus } from '../../src/simulation/EventBus';
import { resetEntityIds } from '../../src/simulation/entities/Entity';

describe('CyberThreatManager', () => {
  let devices: Map<string, MedicalDevice>;
  let eventBus: EventBus;
  let manager: CyberThreatManager;

  beforeEach(() => {
    resetEntityIds();
    devices = new Map();
    eventBus = new EventBus();

    // Lab analyzer
    const analyzer = new MedicalDevice(DeviceType.LabAnalyzer, 'Analyzer 1', 5, 5);
    analyzer.roomId = 'lab';
    devices.set(analyzer.id, analyzer);

    // Imaging machines
    const xray = new MedicalDevice(DeviceType.ImagingMachine, 'X-Ray', 10, 5, 480, 0.001, 'xray');
    xray.roomId = 'imaging';
    devices.set(xray.id, xray);

    const ct = new MedicalDevice(DeviceType.ImagingMachine, 'CT Scanner', 10, 5, 480, 0.001, 'ct_scan');
    ct.roomId = 'imaging';
    devices.set(ct.id, ct);

    // Infusion pumps
    const pump1 = new MedicalDevice(DeviceType.InfusionPump, 'Pump 1', 1, 10);
    pump1.roomId = 'icu-1';
    devices.set(pump1.id, pump1);

    const pump2 = new MedicalDevice(DeviceType.InfusionPump, 'Pump 2', 5, 10);
    pump2.roomId = 'icu-2';
    devices.set(pump2.id, pump2);

    // Monitor
    const monitor = new MedicalDevice(DeviceType.Monitor, 'Monitor 1', 2, 10);
    monitor.roomId = 'icu-1';
    devices.set(monitor.id, monitor);

    manager = new CyberThreatManager(devices, eventBus);
  });

  // ── activate / resolve ───────────────────────────────────────────────────

  it('activate marks soft-compromise devices as compromised without breaking them', () => {
    // pump_attack is a soft compromise: tampers telemetry + suppresses alarms but device stays running
    const scenario = CYBER_SCENARIOS.find((s) => s.id === 'pump_attack')!;
    manager.activate(scenario);

    for (const device of devices.values()) {
      if (device.deviceType === DeviceType.InfusionPump) {
        // Soft compromise: still Idle (not Broken), but isCompromised + alarmsSupressed
        expect(device.state).toBe('Idle');
        expect(device.isCompromised).toBe(true);
        expect(device.alarmsSupressed).toBe(true);
      } else {
        expect(device.isCompromised).toBe(false);
      }
    }
  });

  it('activate transitions hard-compromise devices to Broken', () => {
    // ct_compromise and ransomware are hard compromises — device goes Broken
    const scenario = CYBER_SCENARIOS.find((s) => s.id === 'ct_compromise')!;
    manager.activate(scenario);

    for (const device of devices.values()) {
      if (device.deviceType === DeviceType.ImagingMachine && device.deviceSubType === 'ct_scan') {
        expect(device.state).toBe('Broken');
        expect(device.isCompromised).toBe(true);
      } else {
        expect(device.state).toBe('Idle');
      }
    }
  });

  it('activate returns existing threat on duplicate call', () => {
    const scenario = CYBER_SCENARIOS.find((s) => s.id === 'pump_attack')!;
    const first = manager.activate(scenario);
    const second = manager.activate(scenario);
    expect(first).toBe(second);
  });

  it('resolve clears compromise flags on affected devices', () => {
    const scenario = CYBER_SCENARIOS.find((s) => s.id === 'pump_attack')!;
    manager.activate(scenario);
    manager.resolve('pump_attack');

    for (const device of devices.values()) {
      if (device.deviceType === DeviceType.InfusionPump) {
        expect(device.state).toBe('Idle');
        expect(device.isCompromised).toBe(false);
        expect(device.alarmsSupressed).toBe(false);
      }
    }
  });

  it('resolve removes threat from active list', () => {
    const scenario = CYBER_SCENARIOS.find((s) => s.id === 'pump_attack')!;
    manager.activate(scenario);
    expect(manager.isActive('pump_attack')).toBe(true);
    manager.resolve('pump_attack');
    expect(manager.isActive('pump_attack')).toBe(false);
    expect(manager.getActiveThreats()).toHaveLength(0);
  });

  it('resolve on unknown id is a no-op', () => {
    expect(() => manager.resolve('nonexistent')).not.toThrow();
  });

  // ── deviceType + subType filtering ──────────────────────────────────────

  it('ct_compromise targets only ct_scan subtype', () => {
    const scenario = CYBER_SCENARIOS.find((s) => s.id === 'ct_compromise')!;
    manager.activate(scenario);

    for (const device of devices.values()) {
      if (device.deviceType === DeviceType.ImagingMachine && device.deviceSubType === 'ct_scan') {
        expect(device.state).toBe('Broken');
      } else if (device.deviceType === DeviceType.ImagingMachine && device.deviceSubType === 'xray') {
        expect(device.state).toBe('Idle');
      }
    }
  });

  // ── room-based targeting ─────────────────────────────────────────────────

  it('ransomware targets devices in lab and icu rooms', () => {
    const scenario = CYBER_SCENARIOS.find((s) => s.id === 'ransomware')!;
    manager.activate(scenario);

    const labAnalyzer = [...devices.values()].find((d) => d.roomId === 'lab')!;
    expect(labAnalyzer.state).toBe('Broken');

    const pump = [...devices.values()].find((d) => d.roomId === 'icu-1')!;
    expect(pump.state).toBe('Broken');

    // X-Ray and CT are in 'imaging' — also targeted by ransomware
    for (const d of devices.values()) {
      if (d.roomId === 'imaging') {
        expect(d.state).toBe('Broken');
      }
    }
  });

  // ── getAffectedRoomIds ───────────────────────────────────────────────────

  it('getAffectedRoomIds returns rooms with broken devices', () => {
    const scenario = CYBER_SCENARIOS.find((s) => s.id === 'pump_attack')!;
    manager.activate(scenario);

    const affected = manager.getAffectedRoomIds();
    expect(affected.has('icu-1')).toBe(true);
    expect(affected.has('icu-2')).toBe(true);
    expect(affected.has('lab')).toBe(false);
  });

  it('getAffectedRoomIds is empty when no active threats', () => {
    expect(manager.getAffectedRoomIds().size).toBe(0);
  });

  it('getAffectedRoomIds combines rooms from multiple active threats', () => {
    const pump = CYBER_SCENARIOS.find((s) => s.id === 'pump_attack')!;
    const labScenario = CYBER_SCENARIOS.find((s) => s.id === 'lab_ransomware')!;
    manager.activate(pump);
    manager.activate(labScenario);

    const affected = manager.getAffectedRoomIds();
    expect(affected.has('icu-1')).toBe(true);
    expect(affected.has('lab')).toBe(true);
  });

  // ── auto-resolve countdown ───────────────────────────────────────────────

  it('auto-resolves after durationMinutes elapsed', () => {
    const scenario = CYBER_SCENARIOS.find((s) => s.id === 'ct_compromise')!; // 5 days = 7200 min
    manager.activate(scenario, 0);
    expect(manager.isActive('ct_compromise')).toBe(true);

    // Tick just under the duration (5 days - 1 min)
    manager.update(7199);
    expect(manager.isActive('ct_compromise')).toBe(true);

    // Tick past the threshold
    manager.update(2);
    expect(manager.isActive('ct_compromise')).toBe(false);
  });

  it('manual-only threat (durationMinutes=0) does not auto-resolve', () => {
    const manualScenario: CyberThreatScenario = {
      id: 'manual_test',
      name: 'Manual Test',
      description: 'Manual only',
      icon: 'MT',
      targets: [{ mode: 'deviceType', deviceType: DeviceType.Monitor }],
      durationMinutes: 0,
      forcesDiversion: false,
      pharmacyMultiplier: 1.0,
      labMultiplier: 1.0,
      imagingEnabled: true,
    };
    manager.activate(manualScenario, 0);

    manager.update(9999);
    expect(manager.isActive('manual_test')).toBe(true);

    manager.resolve('manual_test');
    expect(manager.isActive('manual_test')).toBe(false);
  });

  // ── event emission ───────────────────────────────────────────────────────

  it('emits cyber:activated event on activate', () => {
    const events: unknown[] = [];
    eventBus.on('cyber:activated', (payload) => events.push(payload));

    const scenario = CYBER_SCENARIOS.find((s) => s.id === 'monitoring_down')!;
    manager.activate(scenario);

    expect(events).toHaveLength(1);
    expect((events[0] as { scenarioId: string }).scenarioId).toBe('monitoring_down');
  });

  it('emits cyber:resolved event on resolve', () => {
    const events: unknown[] = [];
    eventBus.on('cyber:resolved', (payload) => events.push(payload));

    const scenario = CYBER_SCENARIOS.find((s) => s.id === 'monitoring_down')!;
    manager.activate(scenario);
    manager.resolve('monitoring_down');

    expect(events).toHaveLength(1);
    expect((events[0] as { scenarioId: string }).scenarioId).toBe('monitoring_down');
  });

  // ── getActiveThreats ─────────────────────────────────────────────────────

  it('getActiveThreats lists all active threats', () => {
    const pump = CYBER_SCENARIOS.find((s) => s.id === 'pump_attack')!;
    const mon = CYBER_SCENARIOS.find((s) => s.id === 'monitoring_down')!;
    manager.activate(pump);
    manager.activate(mon);

    const active = manager.getActiveThreats();
    expect(active).toHaveLength(2);
    const ids = active.map((t) => t.scenario.id);
    expect(ids).toContain('pump_attack');
    expect(ids).toContain('monitoring_down');
  });

  // ── pharmacy multiplier ──────────────────────────────────────────────────

  it('getPharmacyDelayMultiplier returns 1.0 when no threats active', () => {
    expect(manager.getPharmacyDelayMultiplier()).toBe(1.0);
  });

  it('getPharmacyDelayMultiplier returns 3.0 during ransomware', () => {
    const ransomware = CYBER_SCENARIOS.find((s) => s.id === 'ransomware')!;
    manager.activate(ransomware);
    expect(manager.getPharmacyDelayMultiplier()).toBe(3.0);
  });

  it('getPharmacyDelayMultiplier returns max across multiple active threats', () => {
    const labRw = CYBER_SCENARIOS.find((s) => s.id === 'lab_ransomware')!; // 2.0
    const ransomware = CYBER_SCENARIOS.find((s) => s.id === 'ransomware')!;  // 3.0
    manager.activate(labRw);
    manager.activate(ransomware);
    expect(manager.getPharmacyDelayMultiplier()).toBe(3.0);
  });

  it('getPharmacyDelayMultiplier returns 1.0 after threat resolves', () => {
    const ransomware = CYBER_SCENARIOS.find((s) => s.id === 'ransomware')!;
    manager.activate(ransomware);
    expect(manager.getPharmacyDelayMultiplier()).toBe(3.0);
    manager.resolve('ransomware');
    expect(manager.getPharmacyDelayMultiplier()).toBe(1.0);
  });

  it('ransomware scenario targets pharmacy room', () => {
    const ransomware = CYBER_SCENARIOS.find((s) => s.id === 'ransomware')!;
    const pharmacyTarget = ransomware.targets.find((t) => t.roomId === 'pharmacy');
    expect(pharmacyTarget).toBeDefined();
  });

  it('lab_ransomware has pharmacyMultiplier 2.0', () => {
    const labRw = CYBER_SCENARIOS.find((s) => s.id === 'lab_ransomware')!;
    expect(labRw.pharmacyMultiplier).toBe(2.0);
  });
});
