import { describe, it, expect, beforeEach } from 'vitest';
import { MedicalDevice } from '../../src/simulation/devices/MedicalDevice';
import { DeviceType } from '../../src/simulation/devices/DeviceType';
import { DeviceManager } from '../../src/simulation/devices/DeviceManager';
import { resetEntityIds } from '../../src/simulation/entities/Entity';

describe('DeviceManager', () => {
  let devices: Map<string, MedicalDevice>;
  let dm: DeviceManager;

  beforeEach(() => {
    resetEntityIds();
    devices = new Map();

    const analyzer = new MedicalDevice(DeviceType.LabAnalyzer, 'Analyzer 1', 5, 5);
    analyzer.roomId = 'lab';
    devices.set(analyzer.id, analyzer);

    const xray = new MedicalDevice(DeviceType.ImagingMachine, 'X-Ray', 10, 5, 480, 0.001, 'xray');
    xray.roomId = 'imaging';
    devices.set(xray.id, xray);

    const ct = new MedicalDevice(DeviceType.ImagingMachine, 'CT Scanner', 10, 5, 480, 0.001, 'ct_scan');
    ct.roomId = 'imaging';
    devices.set(ct.id, ct);

    const pump = new MedicalDevice(DeviceType.InfusionPump, 'Pump 1', 0, 8);
    pump.roomId = 'icu-1';
    devices.set(pump.id, pump);

    dm = new DeviceManager(devices);
  });

  it('findAvailableInRoom returns matching device', () => {
    const device = dm.findAvailableInRoom('lab', DeviceType.LabAnalyzer);
    expect(device).not.toBeNull();
    expect(device!.deviceType).toBe(DeviceType.LabAnalyzer);
  });

  it('findAvailableInRoom returns null when device is InUse', () => {
    const device = dm.findAvailableInRoom('lab', DeviceType.LabAnalyzer);
    expect(device).not.toBeNull();
    dm.reserve(device!.id, 'patient-1');
    expect(device!.state).toBe('InUse');

    const next = dm.findAvailableInRoom('lab', DeviceType.LabAnalyzer);
    expect(next).toBeNull();
  });

  it('findAvailableInRoom returns null for wrong room', () => {
    const device = dm.findAvailableInRoom('imaging', DeviceType.LabAnalyzer);
    expect(device).toBeNull();
  });

  it('reserve transitions device to InUse and sets patientId', () => {
    const device = dm.findAvailable(DeviceType.InfusionPump);
    expect(device).not.toBeNull();
    dm.reserve(device!.id, 'patient-1');
    expect(device!.state).toBe('InUse');
    expect(device!.assignedPatientId).toBe('patient-1');
  });

  it('release transitions device back to Idle', () => {
    const device = dm.findAvailable(DeviceType.InfusionPump);
    dm.reserve(device!.id, 'patient-1');
    dm.release(device!.id);
    expect(device!.state).toBe('Idle');
    expect(device!.assignedPatientId).toBeNull();
  });

  it('deviceSubType filtering works for ImagingMachine', () => {
    const xray = dm.findAvailableInRoom('imaging', DeviceType.ImagingMachine, 'xray');
    expect(xray).not.toBeNull();
    expect(xray!.label).toBe('X-Ray');

    const ct = dm.findAvailableInRoom('imaging', DeviceType.ImagingMachine, 'ct_scan');
    expect(ct).not.toBeNull();
    expect(ct!.label).toBe('CT Scanner');
  });

  it('deviceSubType filtering returns null when subType does not match', () => {
    const result = dm.findAvailableInRoom('imaging', DeviceType.ImagingMachine, 'mri');
    expect(result).toBeNull();
  });

  it('hasAvailableInRoom returns true/false correctly', () => {
    expect(dm.hasAvailableInRoom('lab', DeviceType.LabAnalyzer)).toBe(true);
    expect(dm.hasAvailableInRoom('lab', DeviceType.ImagingMachine)).toBe(false);
    expect(dm.hasAvailableInRoom('imaging', DeviceType.ImagingMachine)).toBe(true);
  });

  it('findAvailable with inRoomIds filter works', () => {
    const device = dm.findAvailable(DeviceType.ImagingMachine, 'xray', ['imaging']);
    expect(device).not.toBeNull();

    const none = dm.findAvailable(DeviceType.ImagingMachine, 'xray', ['lab']);
    expect(none).toBeNull();
  });

  it('Broken device is not available', () => {
    const device = dm.findAvailableInRoom('lab', DeviceType.LabAnalyzer);
    expect(device).not.toBeNull();
    device!.transition('Broken');
    expect(dm.findAvailableInRoom('lab', DeviceType.LabAnalyzer)).toBeNull();
  });
});
