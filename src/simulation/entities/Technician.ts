import { Person } from './Person';
import { Staff } from './Staff';

export type TechnicianState = 'Idle' | 'Operating' | 'Maintaining' | 'OffShift';

export class Technician extends Staff<TechnicianState> {
  assignedDeviceId: string | null = null;
  assignedOrderId: string | null = null;

  constructor(name: string, x: number, y: number, shiftStart: number = 6, shiftEnd: number = 22) {
    super('tech', name, x, y, 'OffShift', 2, shiftStart, shiftEnd);
    this.setupStates();
  }

  private setupStates(): void {
    this.addState('Idle', Person.MOVE);
    this.addState('Operating', Person.TIMED);
    this.addState('Maintaining', Person.MOVE);
    this.addState('OffShift', Person.MOVE);
  }

  override clearAssignments(): void {
    this.assignedDeviceId = null;
    this.assignedOrderId = null;
  }
}
