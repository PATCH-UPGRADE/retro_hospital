import { Person } from './Person';

export abstract class Staff<S extends string> extends Person<S> {
  shiftStart: number;
  shiftEnd: number;

  constructor(prefix: string, name: string, x: number, y: number, initialState: S, moveSpeed: number, shiftStart: number, shiftEnd: number) {
    super(prefix, name, x, y, initialState, moveSpeed);
    this.shiftStart = shiftStart;
    this.shiftEnd = shiftEnd;
  }

  get isAvailable(): boolean {
    return this.state === 'Idle';
  }

  /** Clear all type-specific assignments. Override in subclasses. */
  clearAssignments(): void {
    // Base no-op — subclasses override to clear their specific fields
  }
}
