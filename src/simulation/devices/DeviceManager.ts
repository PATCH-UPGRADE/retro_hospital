import { MedicalDevice } from './MedicalDevice';
import { DeviceType } from './DeviceType';
import type { DeviceAdapter } from './DeviceAdapter';

export class DeviceManager {
  private devices: Map<string, MedicalDevice>;

  constructor(devices: Map<string, MedicalDevice>) {
    this.devices = devices;
  }

  /** Find an available device in a specific room matching type and optional subType */
  findAvailableInRoom(roomId: string, deviceType: DeviceType, deviceSubType?: string): MedicalDevice | null {
    for (const device of this.devices.values()) {
      if (device.roomId !== roomId) continue;
      if (device.deviceType !== deviceType) continue;
      if (deviceSubType !== undefined && device.deviceSubType !== deviceSubType) continue;
      if (!device.isAvailable) continue;
      return device;
    }
    return null;
  }

  /** Find any available device matching type and optional subType, optionally restricted to certain rooms */
  findAvailable(deviceType: DeviceType, deviceSubType?: string, inRoomIds?: string[]): MedicalDevice | null {
    for (const device of this.devices.values()) {
      if (device.deviceType !== deviceType) continue;
      if (deviceSubType !== undefined && device.deviceSubType !== deviceSubType) continue;
      if (inRoomIds && device.roomId && !inRoomIds.includes(device.roomId)) continue;
      if (!device.isAvailable) continue;
      return device;
    }
    return null;
  }

  /** Check if a room has at least one available device of the given type */
  hasAvailableInRoom(roomId: string, deviceType: DeviceType): boolean {
    return this.findAvailableInRoom(roomId, deviceType) !== null;
  }

  /** Reserve a device for a patient — transitions to InUse */
  reserve(deviceId: string, patientId: string): void {
    const device = this.devices.get(deviceId);
    if (device) {
      device.assignedPatientId = patientId;
      device.transition('InUse');
    }
  }

  /** Release a device — transitions back to Idle */
  release(deviceId: string): void {
    const device = this.devices.get(deviceId);
    if (device) {
      device.assignedPatientId = null;
      device.transition('Idle');
    }
  }

  /** Attach a real-device adapter to a specific device (adapter must already be connected) */
  registerAdapter(deviceId: string, adapter: DeviceAdapter): void {
    const device = this.devices.get(deviceId);
    if (device) {
      device.attachAdapter(adapter);
    }
  }

  /** Detach and disconnect a device adapter */
  removeAdapter(deviceId: string): void {
    const device = this.devices.get(deviceId);
    if (device) {
      device.detachAdapter();
    }
  }

  /** Return the full MedicalDevice object (for rich telemetry access) */
  getFullDevice(id: string): MedicalDevice | undefined {
    return this.devices.get(id);
  }

  /**
   * Find a simulation device by its DeviceType string name and optional roomId.
   * Used by DeviceBrokerClient to match broker-announced devices whose IDs
   * don't correspond to internal simulation IDs (e.g. "ct-scan-1" → "device-6").
   */
  findByTypeAndRoom(deviceTypeName: string, roomId?: string): MedicalDevice | undefined {
    for (const device of this.devices.values()) {
      if (device.deviceType !== deviceTypeName) continue;
      if (roomId && device.roomId !== roomId) continue;
      return device;
    }
    return undefined;
  }
}
