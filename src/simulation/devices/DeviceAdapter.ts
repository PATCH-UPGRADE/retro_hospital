import type { DeviceTelemetry, AlarmCode } from './DeviceTelemetry';

export interface DeviceSnapshot {
  deviceId: string;
  timestamp: number;
  telemetry: Partial<DeviceTelemetry>;
  alarms: AlarmCode[];
  isOnline: boolean;
  /** Optional explicit device state from external controller (latest wins) */
  state?: 'Idle' | 'InUse' | 'Maintenance' | 'Broken';
}

export interface DeviceAdapter {
  readonly deviceId: string;
  connect(): Promise<void>;
  disconnect(): void;
  getLatestSnapshot(): DeviceSnapshot | null;
  /** Register a callback. Returns an unsubscribe function. */
  onUpdate(cb: (snap: DeviceSnapshot) => void): () => void;
}

/**
 * MockDeviceAdapter feeds the same simulated telemetry back through the adapter
 * interface, proving the integration path works without a live device.
 */
export class MockDeviceAdapter implements DeviceAdapter {
  readonly deviceId: string;
  private latestSnapshot: DeviceSnapshot | null = null;
  private listeners: Set<(snap: DeviceSnapshot) => void> = new Set();
  private connected = false;

  constructor(deviceId: string) {
    this.deviceId = deviceId;
  }

  async connect(): Promise<void> {
    this.connected = true;
  }

  disconnect(): void {
    this.connected = false;
    this.listeners.clear();
  }

  getLatestSnapshot(): DeviceSnapshot | null {
    return this.latestSnapshot;
  }

  onUpdate(cb: (snap: DeviceSnapshot) => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  /** Called by the test harness to push a snapshot as if it came from hardware */
  pushSnapshot(snap: DeviceSnapshot): void {
    if (!this.connected) return;
    this.latestSnapshot = snap;
    for (const cb of this.listeners) {
      cb(snap);
    }
  }

  get isConnected(): boolean {
    return this.connected;
  }
}
