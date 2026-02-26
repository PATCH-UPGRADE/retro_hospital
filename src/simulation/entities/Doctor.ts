import { Person } from './Person';
import { Staff } from './Staff';

export type DoctorState =
  | 'Idle'
  | 'MovingToPatient'
  | 'Examining'
  | 'ReviewingResults'
  | 'Treating'
  | 'Stabilizing'
  | 'InSurgery'
  | 'MovingToIdle'
  | 'OnBreak'
  | 'OffShift';

export class Doctor extends Staff<DoctorState> {
  /** The patient the doctor is currently physically attending */
  currentPatientId: string | null = null;
  /** All patients this doctor is responsible for (may be waiting on tests) */
  patientIds: string[] = [];
  assignedRoomId: string | null = null;
  readonly specialty: string;

  // Keep legacy alias for compatibility
  get assignedPatientId(): string | null { return this.currentPatientId; }
  set assignedPatientId(id: string | null) { this.currentPatientId = id; }

  constructor(name: string, x: number, y: number, specialty: string = 'General', shiftStart: number = 6, shiftEnd: number = 18) {
    super('doctor', name, x, y, 'OffShift', 2, shiftStart, shiftEnd);
    this.specialty = specialty;
    this.setupStates();
  }

  private setupStates(): void {
    this.addState('Idle', Person.IDLE);
    this.addState('MovingToPatient', Person.MOVE);
    this.addState('Examining', Person.TIMED);
    this.addState('ReviewingResults', Person.TIMED);
    this.addState('Treating', Person.TIMED);
    this.addState('Stabilizing', Person.TIMED);
    this.addState('InSurgery', Person.TIMED);
    this.addState('MovingToIdle', Person.MOVE);
    this.addState('OnBreak', Person.MOVE);
    this.addState('OffShift', Person.MOVE);
  }

  /** Add a patient to this doctor's managed list */
  addPatient(patientId: string): void {
    if (!this.patientIds.includes(patientId)) {
      this.patientIds.push(patientId);
    }
  }

  /** Remove a patient from this doctor's managed list */
  removePatient(patientId: string): void {
    this.patientIds = this.patientIds.filter((id) => id !== patientId);
    if (this.currentPatientId === patientId) {
      this.currentPatientId = null;
    }
  }

  /** Clear all assignments */
  override clearAssignments(): void {
    this.currentPatientId = null;
    this.patientIds = [];
    this.assignedRoomId = null;
  }
}
