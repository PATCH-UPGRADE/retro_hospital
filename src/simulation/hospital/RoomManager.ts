import { Room } from './Room';
import { RoomType } from './RoomType';
import { HospitalMap } from './HospitalMap';
import { DeviceManager } from '../devices/DeviceManager';
import { DeviceType } from '../devices/DeviceType';

export type RoomStatus = 'Available' | 'Reserved' | 'Occupied' | 'Cleaning' | 'Maintenance' | 'OutOfService';

export type ManagedRoomType = RoomType.ExamRoom | RoomType.ER | RoomType.OR | RoomType.ICU;

const ROOM_TYPE_CONFIG: Record<ManagedRoomType, { cleaningMinutes: number; maintenanceMinutes: number }> = {
  [RoomType.ExamRoom]: { cleaningMinutes: 15, maintenanceMinutes: 30 },
  [RoomType.ER]:       { cleaningMinutes: 10, maintenanceMinutes: 20 },
  [RoomType.OR]:       { cleaningMinutes: 45, maintenanceMinutes: 60 },
  [RoomType.ICU]:      { cleaningMinutes: 20, maintenanceMinutes: 30 },
};

const POST_CLEANING_MAINTENANCE_CHANCE = 0.05;

interface ManagedRoomState {
  room: Room;
  roomType: ManagedRoomType;
  status: RoomStatus;
  reservedForPatientId: string | null;
  cleaningTimer: number;
  maintenanceTimer: number;
}

export class RoomManager {
  private rooms: Map<string, ManagedRoomState> = new Map();
  private deviceManager: DeviceManager | null = null;

  constructor(map: HospitalMap, deviceManager?: DeviceManager) {
    this.deviceManager = deviceManager ?? null;
    const managedTypes: ManagedRoomType[] = [RoomType.ExamRoom, RoomType.ER, RoomType.OR, RoomType.ICU];
    for (const type of managedTypes) {
      for (const room of map.getRoomsByType(type)) {
        this.rooms.set(room.id, {
          room,
          roomType: type,
          status: 'Available',
          reservedForPatientId: null,
          cleaningTimer: 0,
          maintenanceTimer: 0,
        });
      }
    }
  }

  setDeviceManager(dm: DeviceManager): void {
    this.deviceManager = dm;
  }

  /** Find and reserve an available room of the given type. */
  reserve(type: ManagedRoomType, patientId: string): Room | null {
    for (const state of this.rooms.values()) {
      if (state.roomType === type && state.status === 'Available') {
        state.status = 'Reserved';
        state.reservedForPatientId = patientId;
        return state.room;
      }
    }
    return null;
  }

  /** Find and reserve a room that has a specific device type available. */
  reserveWithDevice(type: ManagedRoomType, patientId: string, deviceType?: DeviceType): Room | null {
    if (!deviceType || !this.deviceManager) {
      return this.reserve(type, patientId);
    }
    // First pass: find room with available device
    for (const state of this.rooms.values()) {
      if (state.roomType === type && state.status === 'Available') {
        if (this.deviceManager.hasAvailableInRoom(state.room.id, deviceType)) {
          state.status = 'Reserved';
          state.reservedForPatientId = patientId;
          return state.room;
        }
      }
    }
    return null;
  }

  /** Mark a reserved room as occupied (patient has arrived). */
  occupy(roomId: string): void {
    const state = this.rooms.get(roomId);
    if (state && (state.status === 'Reserved' || state.status === 'Available')) {
      state.status = 'Occupied';
    }
  }

  /** Release a room — starts the cleaning timer. */
  release(roomId: string): void {
    const state = this.rooms.get(roomId);
    if (state) {
      state.status = 'Cleaning';
      state.reservedForPatientId = null;
      state.cleaningTimer = 0;
    }
  }

  /** Put an available room into timed maintenance. */
  setMaintenance(roomId: string): void {
    const state = this.rooms.get(roomId);
    if (state && state.status === 'Available') {
      state.status = 'Maintenance';
      state.maintenanceTimer = 0;
    }
  }

  /** Take an available room out of service (stays until manually cleared). */
  setOutOfService(roomId: string): void {
    const state = this.rooms.get(roomId);
    if (state && state.status === 'Available') {
      state.status = 'OutOfService';
    }
  }

  /** Return an out-of-service room to available. */
  clearOutOfService(roomId: string): void {
    const state = this.rooms.get(roomId);
    if (state && state.status === 'OutOfService') {
      state.status = 'Available';
    }
  }

  /** Tick cleaning and maintenance timers. Call once per scheduler update. */
  update(dt: number): void {
    for (const state of this.rooms.values()) {
      const config = ROOM_TYPE_CONFIG[state.roomType];
      if (state.status === 'Cleaning') {
        state.cleaningTimer += dt;
        if (state.cleaningTimer >= config.cleaningMinutes) {
          state.cleaningTimer = 0;
          // Small chance of routine maintenance after cleaning
          if (Math.random() < POST_CLEANING_MAINTENANCE_CHANCE) {
            state.status = 'Maintenance';
            state.maintenanceTimer = 0;
          } else {
            state.status = 'Available';
          }
        }
      } else if (state.status === 'Maintenance') {
        state.maintenanceTimer += dt;
        if (state.maintenanceTimer >= config.maintenanceMinutes) {
          state.status = 'Available';
          state.maintenanceTimer = 0;
        }
      }
    }
  }

  getStatus(roomId: string): RoomStatus | undefined {
    return this.rooms.get(roomId)?.status;
  }

  getReservedPatientId(roomId: string): string | null {
    return this.rooms.get(roomId)?.reservedForPatientId ?? null;
  }

  /** Get count of rooms of a given type that are in a given status. */
  getCountByStatus(type: ManagedRoomType, status: RoomStatus): number {
    let count = 0;
    for (const state of this.rooms.values()) {
      if (state.roomType === type && state.status === status) count++;
    }
    return count;
  }

  /** Alias kept for readability at call sites. */
  getAvailableCountByType(type: ManagedRoomType): number {
    return this.getCountByStatus(type, 'Available');
  }

  /** Get count of available exam rooms (backwards compatible). */
  getAvailableCount(): number {
    return this.getCountByStatus(RoomType.ExamRoom, 'Available');
  }

  /** Get count of occupied exam rooms (backwards compatible). */
  getOccupiedCount(): number {
    return this.getCountByStatus(RoomType.ExamRoom, 'Occupied');
  }

  getAllStatuses(): Array<{ roomId: string; status: RoomStatus }> {
    return Array.from(this.rooms.entries())
      .map(([roomId, state]) => ({
        roomId,
        status: state.status,
      }));
  }

  // ── Save/Load support ────────────────────────────────────────────────

  getRoomStates(): Array<{
    roomId: string;
    status: RoomStatus;
    reservedForPatientId: string | null;
    cleaningTimer: number;
    maintenanceTimer: number;
  }> {
    return Array.from(this.rooms.entries()).map(([roomId, state]) => ({
      roomId,
      status: state.status,
      reservedForPatientId: state.reservedForPatientId,
      cleaningTimer: state.cleaningTimer,
      maintenanceTimer: state.maintenanceTimer,
    }));
  }

  restoreState(rooms: Array<{
    roomId: string;
    status: RoomStatus;
    reservedForPatientId: string | null;
    cleaningTimer: number;
    maintenanceTimer: number;
  }>): void {
    for (const saved of rooms) {
      const state = this.rooms.get(saved.roomId);
      if (state) {
        state.status = saved.status;
        state.reservedForPatientId = saved.reservedForPatientId;
        state.cleaningTimer = saved.cleaningTimer;
        state.maintenanceTimer = saved.maintenanceTimer;
      }
    }
  }
}
