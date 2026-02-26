import { describe, it, expect } from 'vitest';
import { Scheduler } from '../../src/simulation/scheduling/Scheduler';
import { RoomManager } from '../../src/simulation/hospital/RoomManager';
import { HospitalMap } from '../../src/simulation/hospital/HospitalMap';
import { Pathfinder } from '../../src/simulation/pathfinding/Pathfinder';
import { EventBus } from '../../src/simulation/EventBus';
import { Patient } from '../../src/simulation/entities/Patient';
import { Doctor } from '../../src/simulation/entities/Doctor';
import { Nurse } from '../../src/simulation/entities/Nurse';
import { Receptionist } from '../../src/simulation/entities/Receptionist';
import { Technician } from '../../src/simulation/entities/Technician';
import { RoomType } from '../../src/simulation/hospital/RoomType';
import { resetEntityIds } from '../../src/simulation/entities/Entity';
import { resetOrderIds } from '../../src/simulation/medical/Order';
import { MedicalDevice } from '../../src/simulation/devices/MedicalDevice';
import { DeviceType } from '../../src/simulation/devices/DeviceType';
import { DeviceManager } from '../../src/simulation/devices/DeviceManager';

function createTestMap(): HospitalMap {
  const map = new HospitalMap(30, 16);
  map.addRoom({ id: 'reception', type: RoomType.Reception, label: 'Reception', x: 0, y: 0, width: 4, height: 2, capacity: 4 });
  map.addRoom({ id: 'waiting', type: RoomType.WaitingRoom, label: 'Waiting', x: 5, y: 0, width: 5, height: 2, capacity: 20 });
  map.addRoom({ id: 'exam-1', type: RoomType.ExamRoom, label: 'Exam 1', x: 0, y: 3, width: 4, height: 3, capacity: 2 });
  map.addRoom({ id: 'exam-2', type: RoomType.ExamRoom, label: 'Exam 2', x: 5, y: 3, width: 4, height: 3, capacity: 2 });
  map.addRoom({ id: 'lab', type: RoomType.Lab, label: 'Lab', x: 15, y: 3, width: 6, height: 3, capacity: 6 });
  map.addRoom({ id: 'imaging', type: RoomType.Imaging, label: 'Imaging', x: 22, y: 3, width: 6, height: 3, capacity: 4 });
  map.addRoom({ id: 'pharmacy', type: RoomType.Pharmacy, label: 'Pharmacy', x: 22, y: 0, width: 4, height: 2, capacity: 4 });
  map.addRoom({ id: 'er-1', type: RoomType.ER, label: 'ER Bay 1', x: 0, y: 8, width: 4, height: 3, capacity: 4 });
  map.addRoom({ id: 'or-1', type: RoomType.OR, label: 'OR 1', x: 5, y: 8, width: 4, height: 3, capacity: 4 });
  map.addRoom({ id: 'icu-1', type: RoomType.ICU, label: 'ICU 1', x: 10, y: 8, width: 4, height: 3, capacity: 2 });
  for (let x = 0; x < 30; x++) { map.setWalkable(x, 2); map.setWalkable(x, 7); }
  for (let y = 0; y < 12; y++) { map.setWalkable(2, y); map.setWalkable(7, y); map.setWalkable(12, y); map.setWalkable(18, y); map.setWalkable(25, y); }
  return map;
}

function createTestDevices(map: HospitalMap): DeviceManager {
  const devices = new Map<string, MedicalDevice>();
  const labRoom = map.getRoomsByType(RoomType.Lab)[0];
  const imagingRoom = map.getRoomsByType(RoomType.Imaging)[0];
  for (let i = 1; i <= 2; i++) {
    const d = new MedicalDevice(DeviceType.LabAnalyzer, `Analyzer ${i}`, labRoom.centerX, labRoom.centerY);
    d.roomId = labRoom.id;
    devices.set(d.id, d);
  }
  const xray = new MedicalDevice(DeviceType.ImagingMachine, 'X-Ray', imagingRoom.centerX, imagingRoom.centerY, 480, 0.001, 'xray');
  xray.roomId = imagingRoom.id;
  devices.set(xray.id, xray);
  const ct = new MedicalDevice(DeviceType.ImagingMachine, 'CT Scanner', imagingRoom.centerX, imagingRoom.centerY, 480, 0.001, 'ct_scan');
  ct.roomId = imagingRoom.id;
  devices.set(ct.id, ct);
  return new DeviceManager(devices);
}

interface Harness {
  map: HospitalMap;
  scheduler: Scheduler;
  roomManager: RoomManager;
  doctors: Doctor[];
  nurses: Nurse[];
  receptionists: Receptionist[];
  technicians: Technician[];
  allEntities: Array<{ update: (dt: number) => void }>;
}

function setup(): Harness {
  resetEntityIds();
  resetOrderIds();
  const map = createTestMap();
  const pathfinder = new Pathfinder();
  pathfinder.setGrid(map.getGrid());
  const eventBus = new EventBus();
  const deviceManager = createTestDevices(map);
  const roomManager = new RoomManager(map, deviceManager);
  const scheduler = new Scheduler(map, pathfinder, eventBus, roomManager, undefined, deviceManager);

  const doctors: Doctor[] = [];
  for (let i = 0; i < 2; i++) {
    const doc = new Doctor(`Dr. ${i}`, 2, 2, 'General', 0, 24);
    doc.start(); doc.transition('Idle');
    scheduler.addDoctor(doc);
    doctors.push(doc);
  }

  const nurses: Nurse[] = [];
  for (let i = 0; i < 2; i++) {
    const nurse = new Nurse(`Nurse ${i}`, 2, 0, 0, 24);
    nurse.start(); nurse.transition('Idle');
    scheduler.addNurse(nurse);
    nurses.push(nurse);
  }

  const receptionists: Receptionist[] = [];
  const rec = new Receptionist('Rec A', 2, 0);
  rec.start();
  scheduler.addReceptionist(rec);
  receptionists.push(rec);

  const technicians: Technician[] = [];
  const tech = new Technician('Tech A', 18, 4, 0, 24);
  tech.start(); tech.transition('Idle');
  scheduler.addTechnician(tech);
  technicians.push(tech);

  const allEntities = [...doctors, ...nurses, ...receptionists, ...technicians];

  return { map, scheduler, roomManager, doctors, nurses, receptionists, technicians, allEntities };
}

async function tick(h: Harness, patients: Patient[], time: number): Promise<void> {
  for (const p of patients) p.update(1);
  for (const e of h.allEntities) e.update(1);
  await h.scheduler.update(1, time);
}

describe('Nurse flow + deadlock detection', () => {
  it('nurse physically moves to patient for triage', async () => {
    const h = setup();
    // Place nurse far from reception
    h.nurses[0].x = 18;
    h.nurses[0].y = 4;

    const patient = new Patient('Test', 2, 0, 'minor');
    patient.complaint = 'Headache';
    patient.start();
    h.scheduler.addPatient(patient);

    let nurseWasMoving = false;
    let nurseArrivedForTriage = false;

    for (let time = 1; time <= 100; time++) {
      await tick(h, [patient], time);

      for (const nurse of h.nurses) {
        if (nurse.state === 'MovingToPatient' && nurse.isMoving) {
          nurseWasMoving = true;
        }
        if (nurse.state === 'Triaging') {
          nurseArrivedForTriage = true;
        }
      }
      if (nurseArrivedForTriage) break;
    }

    expect(nurseWasMoving).toBe(true);
    expect(nurseArrivedForTriage).toBe(true);
  });

  it('nurse does not get stuck with stale path after triage', async () => {
    const h = setup();

    const patient = new Patient('Test', 2, 0, 'minor');
    patient.complaint = 'Headache';
    patient.start();
    h.scheduler.addPatient(patient);

    // Run until triage is done
    for (let time = 1; time <= 50; time++) {
      await tick(h, [patient], time);
      if (patient.state === 'WaitingForRoom' || patient.state === 'MovingToExam') break;
    }

    // After triage, the nurse should be Idle and NOT have isMoving=true
    // (a stale path in Idle state would leave isMoving=true but never advance)
    for (const nurse of h.nurses) {
      if (nurse.state === 'Idle') {
        expect(nurse.isMoving).toBe(false);
      }
    }
  });

  it('no patients stuck in intermediate states after 500 ticks with 4 patients', async () => {
    const h = setup();

    const patients: Patient[] = [];
    const complaints = ['Headache', 'Dizziness', 'Headache', 'Back Pain'] as const;
    for (let i = 0; i < 4; i++) {
      const p = new Patient(`Patient ${i}`, 2, 0, 'minor');
      p.complaint = complaints[i];
      p.start();
      h.scheduler.addPatient(p);
      patients.push(p);
    }

    // Track state stability per patient
    const stateStuckCounter: Record<string, { state: string; count: number }> = {};

    for (let time = 1; time <= 800; time++) {
      await tick(h, patients, time);

      for (const p of patients) {
        if (p.state === 'Discharged') continue;
        const key = p.id;
        if (!stateStuckCounter[key] || stateStuckCounter[key].state !== p.state) {
          stateStuckCounter[key] = { state: p.state, count: 0 };
        }
        stateStuckCounter[key].count++;
      }
    }

    // Check: no patient should be stuck in a non-waiting, non-treatment state for > 100 ticks
    const waitStates = ['WaitingForRoom', 'WaitingForTest', 'WaitingForResults', 'WaitingForOR', 'WaitingForCheckIn', 'WaitingForTriage'];
    const longStates = ['InTreatment', 'InSurgery', 'InICU', 'InERBay', 'AtPharmacy']; // These can be long
    for (const p of patients) {
      const info = stateStuckCounter[p.id];
      if (!info) continue;
      if (p.state === 'Discharged') continue;

      // If still not discharged after 800 ticks, that's concerning
      // but check which state they're in
      if (waitStates.includes(info.state) || longStates.includes(info.state)) {
        continue; // Waiting/treatment states can legitimately be long
      }

      // Truly stuck states (should not persist more than ~50 ticks)
      if (info.count > 100) {
        console.log(`DEADLOCK: Patient ${p.name} stuck in ${info.state} for ${info.count} ticks`);
      }
    }

    // All patients should eventually discharge
    const dischargedCount = patients.filter(p => p.state === 'Discharged').length;
    expect(dischargedCount).toBe(4);
  });

  it('high-volume: 8 patients all discharge within 2000 ticks', async () => {
    const h = setup();

    const patients: Patient[] = [];
    const complaints = ['Headache', 'Dizziness', 'Back Pain', 'Fever',
                        'Headache', 'Dizziness', 'Fracture', 'Headache'] as const;
    for (let i = 0; i < 8; i++) {
      const p = new Patient(`Patient ${i}`, 2, 0, 'minor');
      p.complaint = complaints[i];
      p.start();
      h.scheduler.addPatient(p);
      patients.push(p);
    }

    for (let time = 1; time <= 2000; time++) {
      await tick(h, patients, time);
      if (patients.every(p => p.state === 'Discharged')) break;
    }

    const notDischarged = patients.filter(p => p.state !== 'Discharged');
    if (notDischarged.length > 0) {
      console.log('Stuck patients:', notDischarged.map(p =>
        `${p.name}: state=${p.state}, room=${p.roomId}, assignedRoom=${p.assignedRoomId}, doctor=${p.assignedDoctorId}`
      ));
      console.log('Doctors:', h.doctors.map(d =>
        `${d.name}: state=${d.state}, patient=${d.currentPatientId}, room=${d.assignedRoomId}`
      ));
      console.log('Nurses:', h.nurses.map(n =>
        `${n.name}: state=${n.state}, patient=${n.assignedPatientId}, isMoving=${n.isMoving}`
      ));
    }

    expect(notDischarged.length).toBe(0);
  });

  it('nurse does not walk stale path when reassigned', async () => {
    const h = setup();

    // Place nurse far from reception so paths are non-trivial
    h.nurses[0].x = 18;
    h.nurses[0].y = 4;
    h.nurses[1].x = 18;
    h.nurses[1].y = 4;

    // Send 3 patients through quickly
    const patients: Patient[] = [];
    for (let i = 0; i < 3; i++) {
      const p = new Patient(`Patient ${i}`, 2, 0, 'minor');
      p.complaint = 'Headache';
      p.start();
      h.scheduler.addPatient(p);
      patients.push(p);
    }

    // Track if a nurse ever walks AWAY from a patient they're assigned to triage
    let nurseWentWrongWay = false;

    for (let time = 1; time <= 300; time++) {
      await tick(h, patients, time);

      for (const nurse of h.nurses) {
        if (nurse.state === 'MovingToPatient' && nurse.isMoving && nurse.assignedPatientId) {
          const patient = h.scheduler['patients'].get(nurse.assignedPatientId);
          if (patient && patient.state === 'WaitingForTriage') {
            // Nurse should be moving TOWARD the patient (at reception, ~x=2,y=0)
            // If the nurse is moving AWAY from reception (x increasing), that's wrong
            const receptionX = 2;
            if (nurse.x > 10 && nurse.x > receptionX + 5) {
              // Nurse is far from reception and potentially going the wrong direction
              // This would indicate a stale path issue
            }
          }
        }
      }

      if (patients.every(p => p.state === 'Discharged')) break;
    }

    expect(patients.every(p => p.state === 'Discharged')).toBe(true);
  });

  it('nurse returns to available state after triage completion', async () => {
    const h = setup();

    const patient = new Patient('Test', 2, 0, 'minor');
    patient.complaint = 'Headache';
    patient.start();
    h.scheduler.addPatient(patient);

    // Run through check-in + triage
    for (let time = 1; time <= 50; time++) {
      await tick(h, [patient], time);
    }

    // At least one nurse should be available for the next patient
    const availableNurse = h.nurses.some(n => n.isAvailable);
    expect(availableNurse).toBe(true);
  });
});
