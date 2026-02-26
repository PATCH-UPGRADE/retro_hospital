import { Room, RoomConfig } from './Room';
import { RoomType } from './RoomType';

export class HospitalMap {
  readonly width: number;
  readonly height: number;
  private rooms: Map<string, Room> = new Map();
  /** Grid: 0 = walkable, 1 = wall */
  private grid: number[][];
  /** Tiles that are hallways or connectors (for pathfinding-only grid) */
  private hallwayTiles: Set<string> = new Set();

  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
    this.grid = Array.from({ length: height }, () => Array(width).fill(1));
  }

  addRoom(config: RoomConfig): Room {
    const room = new Room(config);
    this.rooms.set(room.id, room);
    // Mark room interior as walkable
    for (let y = room.y; y < room.y + room.height; y++) {
      for (let x = room.x; x < room.x + room.width; x++) {
        if (y >= 0 && y < this.height && x >= 0 && x < this.width) {
          this.grid[y][x] = 0;
        }
      }
    }
    return room;
  }

  /** Mark a tile as walkable (e.g., hallway connections) */
  setWalkable(x: number, y: number): void {
    if (y >= 0 && y < this.height && x >= 0 && x < this.width) {
      this.grid[y][x] = 0;
    }
  }

  /** Mark a tile as a hallway/connector (walkable + used for pathfinding grid) */
  setHallway(x: number, y: number): void {
    this.setWalkable(x, y);
    this.hallwayTiles.add(`${x},${y}`);
  }

  isWalkable(x: number, y: number): boolean {
    if (y < 0 || y >= this.height || x < 0 || x >= this.width) return false;
    return this.grid[y][x] === 0;
  }

  getRoom(id: string): Room | undefined {
    return this.rooms.get(id);
  }

  getRoomAt(x: number, y: number): Room | undefined {
    for (const room of this.rooms.values()) {
      if (x >= room.x && x < room.x + room.width &&
          y >= room.y && y < room.y + room.height) {
        return room;
      }
    }
    return undefined;
  }

  getRoomsByType(type: RoomType): Room[] {
    return Array.from(this.rooms.values()).filter((r) => r.type === type);
  }

  getAllRooms(): Room[] {
    return Array.from(this.rooms.values());
  }

  getGrid(): readonly (readonly number[])[] {
    return this.grid;
  }

  /** Grid where only hallway/connector tiles are walkable (rooms blocked) */
  getPathfindingGrid(): readonly (readonly number[])[] {
    const grid = Array.from({ length: this.height }, () => Array(this.width).fill(1));
    for (const key of this.hallwayTiles) {
      const [x, y] = key.split(',').map(Number);
      grid[y][x] = 0;
    }
    return grid;
  }
}
