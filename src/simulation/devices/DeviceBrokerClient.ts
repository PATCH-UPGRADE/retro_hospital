import { BrokerConnection, WebSocketDeviceAdapter, type DeviceInfo } from './WebSocketDeviceAdapter';
import type { DeviceManager } from './DeviceManager';

export type BrokerStatus = 'disconnected' | 'connecting' | 'connected' | 'error';

/**
 * DeviceBrokerClient manages the connection between the broker and DeviceManager.
 *
 * On connect:
 *   - Receives the device registry from the broker
 *   - For each device whose ID matches a known simulation device, creates a
 *     WebSocketDeviceAdapter and registers it with DeviceManager
 *
 * On device:online / device:offline:
 *   - Dynamically registers/unregisters adapters
 *
 * Usage:
 *   const broker = new DeviceBrokerClient('ws://localhost:3001', deviceManager);
 *   await broker.connect();
 */
export class DeviceBrokerClient {
  readonly conn: BrokerConnection;
  private deviceManager: DeviceManager;
  private adapters = new Map<string, WebSocketDeviceAdapter>();       // keyed by simId
  private brokerToSimId = new Map<string, string>();                   // brokerId → simId
  private unsubscribers: Array<() => void> = [];

  private _status: BrokerStatus = 'disconnected';
  private _knownBrokerDevices: Map<string, DeviceInfo> = new Map();

  onStatusChange?: (status: BrokerStatus) => void;
  onDeviceRegistered?: (deviceId: string, info: DeviceInfo) => void;
  onDeviceUnregistered?: (deviceId: string) => void;

  constructor(brokerUrl: string, deviceManager: DeviceManager) {
    this.conn = new BrokerConnection(brokerUrl);
    this.deviceManager = deviceManager;
  }

  get status(): BrokerStatus { return this._status; }

  /** All devices currently announced by the broker (whether matched or not) */
  get knownBrokerDevices(): ReadonlyMap<string, DeviceInfo> { return this._knownBrokerDevices; }

  async connect(): Promise<void> {
    this.setStatus('connecting');
    try {
      await this.conn.connect();
    } catch (err) {
      this.setStatus('error');
      throw err;
    }
    this.setStatus('connected');

    // ── Registry (full list on subscribe) ──────────────────────────────────
    this.unsubscribers.push(
      this.conn.on('registry', (devices) => {
        for (const info of devices) {
          this._knownBrokerDevices.set(info.deviceId, info);
          this.tryRegister(info);
        }
      }),
    );

    // ── Device came online ─────────────────────────────────────────────────
    this.unsubscribers.push(
      this.conn.on('device:online', (info) => {
        this._knownBrokerDevices.set(info.deviceId, info);
        this.tryRegister(info);
      }),
    );

    // ── Device went offline ────────────────────────────────────────────────
    this.unsubscribers.push(
      this.conn.on('device:offline', (deviceId) => {
        this._knownBrokerDevices.delete(deviceId);
        this.unregister(deviceId);
      }),
    );

    // ── Connection events ──────────────────────────────────────────────────
    this.unsubscribers.push(
      this.conn.on('open',  () => this.setStatus('connected')),
      this.conn.on('close', () => this.setStatus('disconnected')),
    );
  }

  disconnect(): void {
    for (const unsub of this.unsubscribers) unsub();
    this.unsubscribers = [];

    for (const [id, adapter] of this.adapters) {
      adapter.disconnect();
      this.deviceManager.removeAdapter(id);
    }
    this.adapters.clear();
    this.brokerToSimId.clear();
    this._knownBrokerDevices.clear();

    this.conn.disconnect();
    this.setStatus('disconnected');
  }

  private tryRegister(info: DeviceInfo): void {
    // 1. Exact ID match (device translator uses the same ID as the simulation)
    let simDevice = this.deviceManager.getFullDevice(info.deviceId);

    // 2. Fallback: match by deviceType + roomId (e.g. panel uses "ct-scan-1" but sim uses "device-6")
    if (!simDevice) {
      simDevice = this.deviceManager.findByTypeAndRoom(info.deviceType, info.roomId);
    }

    if (!simDevice) return; // no corresponding simulation device — skip silently

    const simId = simDevice.id;
    if (this.adapters.has(simId)) return; // already registered

    const adapter = new WebSocketDeviceAdapter(info.deviceId, this.conn);
    adapter.connect().then(() => {
      this.adapters.set(simId, adapter);
      this.brokerToSimId.set(info.deviceId, simId);
      this.deviceManager.registerAdapter(simId, adapter);
      this.onDeviceRegistered?.(simId, info);
    }).catch((err: Error) => {
      console.warn(`DeviceBrokerClient: failed to connect adapter for ${info.deviceId}:`, err.message);
    });
  }

  private unregister(brokerId: string): void {
    // brokerId may be the panel's custom ID (e.g. "ct-scan-1"); resolve to simId
    const simId = this.brokerToSimId.get(brokerId) ?? brokerId;
    const adapter = this.adapters.get(simId);
    if (!adapter) return;
    adapter.disconnect();
    this.deviceManager.removeAdapter(simId);
    this.adapters.delete(simId);
    this.brokerToSimId.delete(brokerId);
    this.onDeviceUnregistered?.(simId);
  }

  private setStatus(s: BrokerStatus): void {
    if (this._status === s) return;
    this._status = s;
    this.onStatusChange?.(s);
  }
}
