import { Person } from './Person';

export type ReceptionistState = 'Idle' | 'CheckingIn' | 'Scheduling';

export class Receptionist extends Person<ReceptionistState> {
  assignedPatientId: string | null = null;

  constructor(name: string, x: number, y: number) {
    super('receptionist', name, x, y, 'Idle', 0);
    this.setupStates();
  }

  private setupStates(): void {
    this.addState('Idle', Person.IDLE);
    this.addState('CheckingIn', Person.IDLE);
    this.addState('Scheduling', Person.IDLE);
  }

  get isAvailable(): boolean {
    return this.state === 'Idle';
  }
}
