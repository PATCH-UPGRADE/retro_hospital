import type { DeviceAdapter, DeviceSnapshot } from './DeviceAdapter';

// ── Broker message types (browser-received) ───────────────────────────────────

export interface DeviceInfo {
  deviceId: string;
  deviceType: string;
  label: string;
  roomId?: string;
}

export type BrokerMessage =
  | { type: 'registry';       devices: DeviceInfo[] }
  | { type: 'device:online';  deviceId: string; deviceType: string; label: string; roomId?: string }
  | { type: 'device:offline'; deviceId: string }
  | { type: 'snapshot';       deviceId: string; timestamp: number; telemetry: unknown; alarms: string[]; isOnline: boolean; state?: string }
  | { type: 'pong' };

// ── Shared broker connection (one WebSocket, many adapters) ───────────────────

type BrokerEventMap = {
  'registry':       (devices: DeviceInfo[]) => void;
  'device:online':  (info: DeviceInfo) => void;
  'device:offline': (deviceId: string) => void;
  'snapshot':       (snap: DeviceSnapshot) => void;
  'open':           () => void;
  'close':          () => void;
};

export class BrokerConnection {
  private ws: WebSocket | null = null;
  private connectPromise: Promise<void> | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private handlers: { [K in keyof BrokerEventMap]?: Set<BrokerEventMap[K]> } = {};
  private _connected = false;

  constructor(readonly url: string) {}

  get connected(): boolean { return this._connected; }

  connect(): Promise<void> {
    if (this.connectPromise) return this.connectPromise;

    this.connectPromise = new Promise<void>((resolve, reject) => {
      const ws = new WebSocket(this.url);
      this.ws = ws;

      ws.onopen = () => {
        this._connected = true;
        // Subscribe to all device streams
        ws.send(JSON.stringify({ type: 'subscribe' }));
        this.emit('open');
        resolve();
      };

      ws.onerror = () => {
        reject(new Error(`BrokerConnection: failed to connect to ${this.url}`));
      };

      ws.onmessage = (event: MessageEvent) => {
        let msg: BrokerMessage;
        try {
          msg = JSON.parse(event.data as string) as BrokerMessage;
        } catch {
          return;
        }
        this.handleMessage(msg);
      };

      ws.onclose = () => {
        this._connected = false;
        this.connectPromise = null;
        this.emit('close');
        // Auto-reconnect after 3 s
        this.reconnectTimer = setTimeout(() => {
          this.reconnectTimer = null;
          this.connect().catch(() => { /* will retry */ });
        }, 3000);
      };
    });

    return this.connectPromise;
  }

  disconnect(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.ws?.close();
    this.ws = null;
    this.connectPromise = null;
    this._connected = false;
  }

  on<K extends keyof BrokerEventMap>(event: K, cb: BrokerEventMap[K]): () => void {
    if (!this.handlers[event]) this.handlers[event] = new Set() as never;
    (this.handlers[event] as Set<BrokerEventMap[K]>).add(cb);
    return () => (this.handlers[event] as Set<BrokerEventMap[K]>).delete(cb);
  }

  private handleMessage(msg: BrokerMessage): void {
    switch (msg.type) {
      case 'registry':
        this.emit('registry', msg.devices);
        break;
      case 'device:online':
        this.emit('device:online', { deviceId: msg.deviceId, deviceType: msg.deviceType, label: msg.label, roomId: msg.roomId });
        break;
      case 'device:offline':
        this.emit('device:offline', msg.deviceId);
        break;
      case 'snapshot': {
        const snap: DeviceSnapshot = {
          deviceId:  msg.deviceId,
          timestamp: msg.timestamp,
          telemetry: msg.telemetry as DeviceSnapshot['telemetry'],
          alarms:    msg.alarms as DeviceSnapshot['alarms'],
          isOnline:  msg.isOnline,
          state:     msg.state as DeviceSnapshot['state'],
        };
        this.emit('snapshot', snap);
        break;
      }
      // pong — ignore
    }
  }

  private emit<K extends keyof BrokerEventMap>(event: K, ...args: Parameters<BrokerEventMap[K]>): void {
    const cbs = this.handlers[event];
    if (!cbs) return;
    for (const cb of cbs) {
      (cb as (...a: unknown[]) => void)(...args);
    }
  }
}

// ── WebSocketDeviceAdapter ────────────────────────────────────────────────────

/**
 * A DeviceAdapter that receives telemetry from the broker for a specific device.
 * Multiple adapters share one BrokerConnection (one WebSocket total).
 */
export class WebSocketDeviceAdapter implements DeviceAdapter {
  readonly deviceId: string;
  private conn: BrokerConnection;
  private latestSnapshot: DeviceSnapshot | null = null;
  private listeners = new Set<(snap: DeviceSnapshot) => void>();
  private unsub: (() => void) | null = null;

  constructor(deviceId: string, conn: BrokerConnection) {
    this.deviceId = deviceId;
    this.conn = conn;
  }

  async connect(): Promise<void> {
    await this.conn.connect();
    this.unsub = this.conn.on('snapshot', (snap) => {
      if (snap.deviceId !== this.deviceId) return;
      this.latestSnapshot = snap;
      for (const cb of this.listeners) cb(snap);
    });
  }

  disconnect(): void {
    this.unsub?.();
    this.unsub = null;
    this.listeners.clear();
  }

  getLatestSnapshot(): DeviceSnapshot | null {
    return this.latestSnapshot;
  }

  onUpdate(cb: (snap: DeviceSnapshot) => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }
}
