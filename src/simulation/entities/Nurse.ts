import { Person } from './Person';
import { Staff } from './Staff';

export type NurseState = 'Idle' | 'MovingToPatient' | 'Triaging' | 'Assisting' | 'Administering' | 'OnBreak' | 'OffShift';

export class Nurse extends Staff<NurseState> {
  assignedPatientId: string | null = null;

  constructor(name: string, x: number, y: number, shiftStart: number = 6, shiftEnd: number = 18) {
    super('nurse', name, x, y, 'OffShift', 2, shiftStart, shiftEnd);
    this.setupStates();
  }

  private setupStates(): void {
    this.addState('Idle', Person.IDLE);
    this.addState('MovingToPatient', Person.MOVE);
    this.addState('Triaging', Person.TIMED);
    this.addState('Assisting', Person.IDLE);
    this.addState('Administering', Person.IDLE);
    this.addState('OnBreak', Person.MOVE);
    this.addState('OffShift', Person.MOVE);
  }

  override clearAssignments(): void {
    this.assignedPatientId = null;
  }
}
