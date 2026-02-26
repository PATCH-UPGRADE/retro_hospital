import { describe, it, expect, beforeEach } from 'vitest';
import { Patient } from '../../src/simulation/entities/Patient';
import { resetEntityIds } from '../../src/simulation/entities/Entity';

describe('Patient', () => {
  beforeEach(() => {
    resetEntityIds();
  });

  it('starts in Arriving state', () => {
    const p = new Patient('John Doe', 0, 0, 'minor');
    p.start();
    expect(p.state).toBe('Arriving');
  });

  it('tracks severity', () => {
    const p = new Patient('Jane Doe', 0, 0, 'severe');
    expect(p.severity).toBe('severe');
  });

  it('transitions through the standard exam workflow', () => {
    const p = new Patient('Test Patient', 0, 0);
    p.start();

    p.transition('WaitingForCheckIn');
    expect(p.state).toBe('WaitingForCheckIn');

    p.transition('CheckingIn');
    expect(p.state).toBe('CheckingIn');

    p.transition('WaitingForTriage');
    expect(p.state).toBe('WaitingForTriage');

    p.transition('InTriage');
    expect(p.state).toBe('InTriage');

    p.transition('WaitingForRoom');
    expect(p.state).toBe('WaitingForRoom');

    p.transition('MovingToExam');
    expect(p.state).toBe('MovingToExam');

    p.transition('WaitingForDoctor');
    expect(p.state).toBe('WaitingForDoctor');

    p.transition('InExam');
    expect(p.state).toBe('InExam');

    p.transition('MovingToLab');
    expect(p.state).toBe('MovingToLab');

    p.transition('WaitingForTest');
    expect(p.state).toBe('WaitingForTest');

    p.transition('InTest');
    expect(p.state).toBe('InTest');

    p.transition('MovingToExamPostTest');
    expect(p.state).toBe('MovingToExamPostTest');

    p.transition('WaitingForResults');
    expect(p.state).toBe('WaitingForResults');

    p.transition('InReview');
    expect(p.state).toBe('InReview');

    p.transition('MovingToPharmacy');
    expect(p.state).toBe('MovingToPharmacy');

    p.transition('AtPharmacy');
    expect(p.state).toBe('AtPharmacy');

    p.transition('InTreatment');
    expect(p.state).toBe('InTreatment');

    p.transition('Discharging');
    expect(p.state).toBe('Discharging');

    p.transition('Discharged');
    expect(p.state).toBe('Discharged');
  });

  it('transitions through ER → OR → ICU workflow', () => {
    const p = new Patient('ER Patient', 0, 0, 'severe');
    p.start();

    p.transition('WaitingForCheckIn');
    p.transition('CheckingIn');
    p.transition('WaitingForTriage');
    p.transition('InTriage');
    p.transition('WaitingForRoom');

    // ER pathway
    p.transition('MovingToER');
    expect(p.state).toBe('MovingToER');
    p.transition('InERBay');
    expect(p.state).toBe('InERBay');

    // OR pathway
    p.transition('WaitingForOR');
    expect(p.state).toBe('WaitingForOR');
    p.transition('MovingToOR');
    expect(p.state).toBe('MovingToOR');
    p.transition('InSurgery');
    expect(p.state).toBe('InSurgery');

    // ICU pathway
    p.transition('MovingToICU');
    expect(p.state).toBe('MovingToICU');
    p.transition('InICU');
    expect(p.state).toBe('InICU');

    p.transition('Discharging');
    p.transition('Discharged');
    expect(p.state).toBe('Discharged');
  });

  it('tracks ESI level', () => {
    const p = new Patient('ESI Patient', 0, 0, 'severe');
    expect(p.esiLevel).toBe(5); // default
    p.esiLevel = 2;
    expect(p.esiLevel).toBe(2);
  });

  it('accumulates wait time while WaitingForRoom', () => {
    const p = new Patient('Waiter', 0, 0);
    p.start();
    p.transition('WaitingForRoom');

    p.update(5);
    p.update(3);
    expect(p.waitTime).toBe(8);
  });

  it('tracks action timer for timed states', () => {
    const p = new Patient('Timer', 0, 0);
    p.start();
    p.transition('CheckingIn');
    p.resetAction(5);

    p.update(3);
    expect(p.actionTimer).toBe(3);
    expect(p.isActionComplete()).toBe(false);

    p.update(3);
    expect(p.actionTimer).toBe(6);
    expect(p.isActionComplete()).toBe(true);
  });

  it('moves along a path', () => {
    const p = new Patient('Mover', 0, 0);
    p.start();
    p.setPath([{ x: 1, y: 0 }, { x: 2, y: 0 }, { x: 3, y: 0 }]);

    expect(p.isMoving).toBe(true);
    p.moveAlongPath(10);
    expect(p.x).toBeGreaterThan(0);
  });

  it('has a name', () => {
    const p = new Patient('Alice Smith', 5, 3);
    expect(p.name).toBe('Alice Smith');
  });

  it('tracks complaint and diagnosis', () => {
    const p = new Patient('Medical', 0, 0, 'moderate');
    p.complaint = 'Fever';
    expect(p.complaint).toBe('Fever');
    p.diagnosis = 'UTI';
    expect(p.diagnosis).toBe('UTI');
  });

  it('tracks orders', () => {
    const p = new Patient('Orders', 0, 0);
    expect(p.pendingOrders).toHaveLength(0);
    expect(p.completedOrders).toHaveLength(0);
    expect(p.allOrdersComplete).toBe(true);
  });
});
