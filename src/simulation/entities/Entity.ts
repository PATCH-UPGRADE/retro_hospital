let nextId = 1;

export class Entity {
  readonly id: string;
  x: number;
  y: number;
  roomId: string | null = null;

  constructor(prefix: string, x: number, y: number, id?: string) {
    this.id = id ?? `${prefix}-${nextId++}`;
    this.x = x;
    this.y = y;
  }

  /** Override in subclasses to advance per-tick logic */
  update(dt: number): void {}
}

/** Reset ID counter (for tests) */
export function resetEntityIds(): void {
  nextId = 1;
}

/** Get current entity ID counter value (for save) */
export function getEntityIdCounter(): number {
  return nextId;
}

/** Set entity ID counter value (for load) */
export function setEntityIdCounter(n: number): void {
  nextId = n;
}
