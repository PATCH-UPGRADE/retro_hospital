import { Entity } from '../entities/Entity';
import { StateMachine } from '../state/StateMachine';
import { DeviceType } from './DeviceType';
import type { DeviceTelemetry } from './DeviceTelemetry';
import { createInitialTelemetry, tickTelemetry } from './TelemetrySimulator';
import type { DeviceAdapter, DeviceSnapshot } from './DeviceAdapter';

export type DeviceState = 'Idle' | 'InUse' | 'Maintenance' | 'Broken';

const prefixCounters = new Map<string, number>();

function nextDeviceId(prefix: string): string {
  const n = (prefixCounters.get(prefix) ?? 0) + 1;
  prefixCounters.set(prefix, n);
  return `${prefix}-${n}`;
}

/** Reset device ID counters (call alongside resetEntityIds in tests) */
export function resetDeviceIds(): void {
  prefixCounters.clear();
}

/** Get current device prefix counter values (for save) */
export function getDevicePrefixCounters(): Record<string, number> {
  const result: Record<string, number> = {};
  for (const [k, v] of prefixCounters) result[k] = v;
  return result;
}

/** Set device prefix counter values (for load) */
export function setDevicePrefixCounters(map: Record<string, number>): void {
  prefixCounters.clear();
  for (const [k, v] of Object.entries(map)) prefixCounters.set(k, v);
}

export class MedicalDevice extends Entity {
  readonly deviceType: DeviceType;
  readonly deviceSubType: string | null;
  readonly label: string;
  private fsm: StateMachine<DeviceState, this>;
  assignedPatientId: string | null = null;
  /** Game-minutes of usage since last maintenance */
  usageMinutes: number = 0;
  /** Maintenance needed every N game-minutes */
  readonly maintenanceInterval: number;
  /** Chance of breaking per tick when overdue for maintenance (0-1) */
  readonly breakdownChance: number;

  /** Live telemetry data — updated every tick */
  telemetry: DeviceTelemetry;

  /** Set by CyberThreatManager when this device is under attack */
  isCompromised: boolean = false;

  /** Set by CyberThreatManager to silence alarms */
  alarmsSupressed: boolean = false;

  /** Optional adapter for real-device integration */
  private adapter: DeviceAdapter | null = null;
  private adapterUnsub: (() => void) | null = null;
  private pendingSnapshot: DeviceSnapshot | null = null;

  constructor(
    deviceType: DeviceType,
    label: string,
    x: number,
    y: number,
    maintenanceInterval: number = 480,
    breakdownChance: number = 0.001,
    deviceSubType: string | null = null,
    idPrefix: string = 'device',
  ) {
    super('device', x, y, nextDeviceId(idPrefix));
    this.deviceType = deviceType;
    this.deviceSubType = deviceSubType;
    this.label = label;
    this.maintenanceInterval = maintenanceInterval;
    this.breakdownChance = breakdownChance;
    this.fsm = new StateMachine<DeviceState, this>('Idle', this);
    this.setupStates();
    this.fsm.start();

    this.telemetry = createInitialTelemetry(deviceType, this.id, deviceSubType);
  }

  private setupStates(): void {
    this.fsm.addState('Idle', {});
    this.fsm.addState('InUse', {
      onUpdate: (ctx, dt) => {
        // Skip simulated wear when a live adapter is driving this device
        if (ctx.adapter) return;
        ctx.usageMinutes += dt;
        if (ctx.usageMinutes > ctx.maintenanceInterval && Math.random() < ctx.breakdownChance) {
          ctx.transition('Broken');
        }
      },
    });
    this.fsm.addState('Maintenance', {
      onEnter: (ctx) => {
        ctx.usageMinutes = 0;
      },
    });
    this.fsm.addState('Broken', {
      onEnter: (ctx) => {
        ctx.assignedPatientId = null;
      },
    });
  }

  get state(): DeviceState {
    return this.fsm.currentState;
  }

  transition(to: DeviceState): void {
    this.fsm.transition(to);
  }

  /** Set state directly without triggering callbacks (for save/load). */
  forceState(to: DeviceState): void {
    this.fsm.forceState(to);
  }

  override update(dt: number): void {
    this.fsm.update(dt);

    // Apply pending adapter snapshot if available
    if (this.pendingSnapshot) {
      this.applySnapshot(this.pendingSnapshot);
      this.pendingSnapshot = null;
    }

    // Only tick simulated telemetry when no live adapter is driving this device —
    // otherwise the sim overwrites broker-supplied values every frame
    if (!this.adapter) {
      this.telemetry = tickTelemetry(this.telemetry, this.state, dt);
    }

    // Apply cyber flags back into telemetry so consumers get consistent state
    (this.telemetry as { alarmsSupressed: boolean }).alarmsSupressed = this.alarmsSupressed;
    (this.telemetry as { isCompromised: boolean }).isCompromised = this.isCompromised;
  }

  get isAvailable(): boolean {
    return this.state === 'Idle';
  }

  get needsMaintenance(): boolean {
    return this.usageMinutes >= this.maintenanceInterval;
  }

  // ── Adapter integration ────────────────────────────────────────────────────

  attachAdapter(adapter: DeviceAdapter): void {
    this.detachAdapter();
    this.adapter = adapter;
    this.adapterUnsub = adapter.onUpdate((snap) => {
      this.pendingSnapshot = snap;
    });
  }

  detachAdapter(): void {
    if (this.adapterUnsub) {
      this.adapterUnsub();
      this.adapterUnsub = null;
    }
    this.adapter = null;
    this.pendingSnapshot = null;
  }

  applySnapshot(snap: DeviceSnapshot): void {
    // 1. Apply explicit state if provided (latest wins)
    if (snap.state) {
      if (this.state !== snap.state) this.transition(snap.state);
    } else if (!snap.isOnline) {
      // Legacy: isOnline=false without explicit state → Broken
      if (this.state !== 'Broken') this.transition('Broken');
    }

    // 2. Merge telemetry fields from snapshot
    if (snap.telemetry && snap.telemetry.deviceType === this.telemetry.deviceType) {
      this.telemetry = { ...this.telemetry, ...snap.telemetry } as DeviceTelemetry;
    }

    // 3. Apply compromise flags from telemetry
    if (snap.telemetry) {
      if ('isCompromised' in snap.telemetry) {
        this.isCompromised = !!snap.telemetry.isCompromised;
      }
      if ('alarmsSupressed' in snap.telemetry) {
        this.alarmsSupressed = !!snap.telemetry.alarmsSupressed;
      }
    }
  }

  get hasAdapter(): boolean {
    return this.adapter !== null;
  }

  get adapterSource(): string {
    if (!this.adapter) return 'Simulated';
    if (this.adapter.constructor.name === 'MockDeviceAdapter') return 'Mock';
    return 'Live: connected';
  }
}
