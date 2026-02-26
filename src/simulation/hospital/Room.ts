import { RoomType } from './RoomType';

export interface RoomConfig {
  id: string;
  type: RoomType;
  label: string;
  /** Grid position (top-left corner in tiles) */
  x: number;
  y: number;
  /** Size in tiles */
  width: number;
  height: number;
  capacity: number;
}

export class Room {
  readonly id: string;
  readonly type: RoomType;
  readonly label: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly capacity: number;
  private occupantIds: Set<string> = new Set();

  constructor(config: RoomConfig) {
    this.id = config.id;
    this.type = config.type;
    this.label = config.label;
    this.x = config.x;
    this.y = config.y;
    this.width = config.width;
    this.height = config.height;
    this.capacity = config.capacity;
  }

  get occupantCount(): number {
    return this.occupantIds.size;
  }

  get isFull(): boolean {
    return this.occupantIds.size >= this.capacity;
  }

  get occupants(): ReadonlySet<string> {
    return this.occupantIds;
  }

  /** Center tile position */
  get centerX(): number {
    return this.x + Math.floor(this.width / 2);
  }

  get centerY(): number {
    return this.y + Math.floor(this.height / 2);
  }

  addOccupant(entityId: string): boolean {
    if (this.isFull) return false;
    this.occupantIds.add(entityId);
    return true;
  }

  removeOccupant(entityId: string): void {
    this.occupantIds.delete(entityId);
  }

  hasOccupant(entityId: string): boolean {
    return this.occupantIds.has(entityId);
  }
}
