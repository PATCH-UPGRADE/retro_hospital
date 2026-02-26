import { Person } from './Person';
import { StateConfig } from '../state/StateMachine';
import { ComplaintName, DiagnosisName, ESILevel, SeverityLevel } from '../medical/MedicalData';
import { Order } from '../medical/Order';

export type PatientState =
  | 'Arriving'
  | 'WaitingForCheckIn'
  | 'CheckingIn'
  | 'WaitingForTriage'
  | 'InTriage'
  | 'WaitingForRoom'
  | 'MovingToExam'
  | 'WaitingForDoctor'
  | 'InExam'
  | 'MovingToLab'
  | 'WaitingForTest'
  | 'InTest'
  | 'MovingToExamPostTest'
  | 'WaitingForResults'
  | 'InReview'
  | 'MovingToPharmacy'
  | 'AtPharmacy'
  | 'InTreatment'
  | 'MovingToER'
  | 'InERBay'
  | 'WaitingForOR'
  | 'MovingToOR'
  | 'InSurgery'
  | 'MovingToICU'
  | 'InICU'
  | 'Discharging'
  | 'Discharged';

export type Severity = SeverityLevel;

export class Patient extends Person<PatientState> {
  /** State behavior: increment wait time each tick */
  private static readonly WAIT: StateConfig<any, any> = {
    onUpdate: (ctx, dt) => { ctx.waitTime += dt; },
  };

  readonly severity: Severity;
  /** Game minutes waited so far */
  waitTime: number = 0;
  /** True when the patient is stuck waiting for an unavailable/broken device or overloaded room */
  isBlocked: boolean = false;

  // Assignments
  assignedDoctorId: string | null = null;
  assignedRoomId: string | null = null;
  assignedNurseId: string | null = null;
  /** Therapeutic device (e.g. infusion pump) assigned outside of orders */
  assignedDeviceId: string | null = null;

  /** Game-minutes spent continuously blocked (waiting for unavailable resource) */
  blockedTime: number = 0;
  /** True if patient was transferred to another facility via medivac */
  isMedivaced: boolean = false;

  // Medical data
  complaint: ComplaintName | null = null;
  triagePriority: number = 5; // 1 = highest, 5 = lowest
  diagnosis: DiagnosisName | null = null;
  esiLevel: ESILevel = 5;

  // Orders
  pendingOrders: Order[] = [];
  completedOrders: Order[] = [];

  constructor(name: string, x: number, y: number, severity: Severity = 'minor') {
    super('patient', name, x, y, 'Arriving', 1.5);
    this.severity = severity;
    this.setupStates();
  }

  private setupStates(): void {
    this.addState('Arriving', Person.MOVE);
    this.addState('WaitingForCheckIn', Patient.WAIT);
    this.addState('CheckingIn', Person.TIMED);
    this.addState('WaitingForTriage', Patient.WAIT);
    this.addState('InTriage', Person.TIMED);
    this.addState('WaitingForRoom', Patient.WAIT);
    this.addState('MovingToExam', Person.MOVE);
    this.addState('WaitingForDoctor', Patient.WAIT);
    this.addState('InExam', Person.TIMED);
    this.addState('MovingToLab', Person.MOVE);
    this.addState('WaitingForTest', Patient.WAIT);
    this.addState('InTest', Person.TIMED);
    this.addState('MovingToExamPostTest', Person.MOVE);
    this.addState('WaitingForResults', Patient.WAIT);
    this.addState('InReview', Person.TIMED);
    this.addState('MovingToPharmacy', Person.MOVE);
    this.addState('AtPharmacy', Person.TIMED);
    this.addState('InTreatment', Person.TIMED);
    this.addState('MovingToER', Person.MOVE);
    this.addState('InERBay', Person.TIMED);
    this.addState('WaitingForOR', Patient.WAIT);
    this.addState('MovingToOR', Person.MOVE);
    this.addState('InSurgery', Person.TIMED);
    this.addState('MovingToICU', Person.MOVE);
    this.addState('InICU', Person.TIMED);
    this.addState('Discharging', Person.MOVE);
    this.addState('Discharged', Person.IDLE);
  }

  /** Whether all pending orders have been completed */
  get allOrdersComplete(): boolean {
    return this.pendingOrders.length === 0 ||
      this.pendingOrders.every((o) => o.status === 'Completed' || o.status === 'Reviewed');
  }

  /** Whether all orders have been reviewed by a doctor */
  get allOrdersReviewed(): boolean {
    return this.pendingOrders.length === 0 ||
      this.pendingOrders.every((o) => o.status === 'Reviewed');
  }
}
