import { describe, it, expect, beforeEach } from 'vitest';
import { RoomManager } from '../../src/simulation/hospital/RoomManager';
import { HospitalMap } from '../../src/simulation/hospital/HospitalMap';
import { RoomType } from '../../src/simulation/hospital/RoomType';

function createTestMap(): HospitalMap {
  const map = new HospitalMap(30, 16);
  map.addRoom({ id: 'exam-1', type: RoomType.ExamRoom, label: 'Exam 1', x: 0, y: 0, width: 4, height: 3, capacity: 2 });
  map.addRoom({ id: 'exam-2', type: RoomType.ExamRoom, label: 'Exam 2', x: 5, y: 0, width: 4, height: 3, capacity: 2 });
  map.addRoom({ id: 'er-1', type: RoomType.ER, label: 'ER 1', x: 0, y: 4, width: 4, height: 3, capacity: 4 });
  map.addRoom({ id: 'er-2', type: RoomType.ER, label: 'ER 2', x: 5, y: 4, width: 4, height: 3, capacity: 4 });
  map.addRoom({ id: 'or-1', type: RoomType.OR, label: 'OR 1', x: 0, y: 8, width: 4, height: 3, capacity: 4 });
  map.addRoom({ id: 'icu-1', type: RoomType.ICU, label: 'ICU 1', x: 0, y: 12, width: 4, height: 3, capacity: 2 });
  map.addRoom({ id: 'icu-2', type: RoomType.ICU, label: 'ICU 2', x: 5, y: 12, width: 4, height: 3, capacity: 2 });
  return map;
}

describe('RoomManager', () => {
  let map: HospitalMap;
  let rm: RoomManager;

  beforeEach(() => {
    map = createTestMap();
    rm = new RoomManager(map);
  });

  it('starts with all rooms available', () => {
    expect(rm.getAvailableCount()).toBe(2);
    expect(rm.getStatus('exam-1')).toBe('Available');
    expect(rm.getStatus('exam-2')).toBe('Available');
  });

  it('reserves a room', () => {
    const room = rm.reserve(RoomType.ExamRoom,'patient-1');
    expect(room).not.toBeNull();
    expect(rm.getStatus(room!.id)).toBe('Reserved');
    expect(rm.getReservedPatientId(room!.id)).toBe('patient-1');
    expect(rm.getAvailableCount()).toBe(1);
  });

  it('returns null when no rooms available', () => {
    rm.reserve(RoomType.ExamRoom,'p1');
    rm.reserve(RoomType.ExamRoom,'p2');
    const room = rm.reserve(RoomType.ExamRoom,'p3');
    expect(room).toBeNull();
  });

  it('transitions Reserved → Occupied', () => {
    const room = rm.reserve(RoomType.ExamRoom,'p1')!;
    rm.occupy(room.id);
    expect(rm.getStatus(room.id)).toBe('Occupied');
    expect(rm.getOccupiedCount()).toBe(1);
  });

  it('transitions Occupied → Cleaning → Available', () => {
    const origRandom = Math.random;
    Math.random = () => 0.5; // above 0.05 threshold — skip maintenance

    const room = rm.reserve(RoomType.ExamRoom,'p1')!;
    rm.occupy(room.id);
    rm.release(room.id);
    expect(rm.getStatus(room.id)).toBe('Cleaning');

    // Tick 10 minutes — still cleaning
    rm.update(10);
    expect(rm.getStatus(room.id)).toBe('Cleaning');

    // Tick 5 more minutes — should be available (15 total)
    rm.update(5);
    expect(rm.getStatus(room.id)).toBe('Available');
    expect(rm.getAvailableCount()).toBe(2);

    Math.random = origRandom;
  });

  it('lists all room statuses', () => {
    const statuses = rm.getAllStatuses();
    expect(statuses.length).toBe(7); // 2 exam + 2 ER + 1 OR + 2 ICU
    expect(statuses.every((s) => s.status === 'Available')).toBe(true);
  });

  it('reserves ER bays', () => {
    const er = rm.reserve(RoomType.ER,'p1');
    expect(er).not.toBeNull();
    expect(rm.getStatus(er!.id)).toBe('Reserved');
    expect(rm.getAvailableCountByType(RoomType.ER)).toBe(1);

    const er2 = rm.reserve(RoomType.ER,'p2');
    expect(er2).not.toBeNull();
    expect(rm.getAvailableCountByType(RoomType.ER)).toBe(0);

    const er3 = rm.reserve(RoomType.ER,'p3');
    expect(er3).toBeNull();
  });

  it('reserves OR rooms', () => {
    const or = rm.reserve(RoomType.OR,'p1');
    expect(or).not.toBeNull();
    expect(rm.getStatus(or!.id)).toBe('Reserved');
    expect(rm.getAvailableCountByType(RoomType.OR)).toBe(0); // only 1 OR

    const or2 = rm.reserve(RoomType.OR,'p2');
    expect(or2).toBeNull();
  });

  it('reserves ICU beds', () => {
    const icu = rm.reserve(RoomType.ICU,'p1');
    expect(icu).not.toBeNull();
    expect(rm.getAvailableCountByType(RoomType.ICU)).toBe(1);

    const icu2 = rm.reserve(RoomType.ICU,'p2');
    expect(icu2).not.toBeNull();
    expect(rm.getAvailableCountByType(RoomType.ICU)).toBe(0);

    const icu3 = rm.reserve(RoomType.ICU,'p3');
    expect(icu3).toBeNull();
  });

  it('ER cleaning takes 10 minutes', () => {
    const origRandom = Math.random;
    Math.random = () => 0.5;

    const er = rm.reserve(RoomType.ER,'p1')!;
    rm.occupy(er.id);
    rm.release(er.id);
    expect(rm.getStatus(er.id)).toBe('Cleaning');

    rm.update(9);
    expect(rm.getStatus(er.id)).toBe('Cleaning');
    rm.update(1);
    expect(rm.getStatus(er.id)).toBe('Available');

    Math.random = origRandom;
  });

  it('OR cleaning takes 45 minutes', () => {
    const origRandom = Math.random;
    Math.random = () => 0.5;

    const or = rm.reserve(RoomType.OR,'p1')!;
    rm.occupy(or.id);
    rm.release(or.id);
    expect(rm.getStatus(or.id)).toBe('Cleaning');

    rm.update(44);
    expect(rm.getStatus(or.id)).toBe('Cleaning');
    rm.update(1);
    expect(rm.getStatus(or.id)).toBe('Available');

    Math.random = origRandom;
  });

  it('ICU cleaning takes 20 minutes', () => {
    const origRandom = Math.random;
    Math.random = () => 0.5;

    const icu = rm.reserve(RoomType.ICU,'p1')!;
    rm.occupy(icu.id);
    rm.release(icu.id);
    expect(rm.getStatus(icu.id)).toBe('Cleaning');

    rm.update(19);
    expect(rm.getStatus(icu.id)).toBe('Cleaning');
    rm.update(1);
    expect(rm.getStatus(icu.id)).toBe('Available');

    Math.random = origRandom;
  });

  describe('Maintenance state', () => {
    it('Available → Maintenance → Available (timer expires)', () => {
      expect(rm.getStatus('exam-1')).toBe('Available');
      rm.setMaintenance('exam-1');
      expect(rm.getStatus('exam-1')).toBe('Maintenance');

      // ExamRoom maintenance = 30 minutes
      rm.update(29);
      expect(rm.getStatus('exam-1')).toBe('Maintenance');
      rm.update(1);
      expect(rm.getStatus('exam-1')).toBe('Available');
    });

    it('maintenance durations vary by room type', () => {
      // ER = 20 minutes
      rm.setMaintenance('er-1');
      rm.update(19);
      expect(rm.getStatus('er-1')).toBe('Maintenance');
      rm.update(1);
      expect(rm.getStatus('er-1')).toBe('Available');

      // OR = 60 minutes
      rm.setMaintenance('or-1');
      rm.update(59);
      expect(rm.getStatus('or-1')).toBe('Maintenance');
      rm.update(1);
      expect(rm.getStatus('or-1')).toBe('Available');

      // ICU = 30 minutes
      rm.setMaintenance('icu-1');
      rm.update(29);
      expect(rm.getStatus('icu-1')).toBe('Maintenance');
      rm.update(1);
      expect(rm.getStatus('icu-1')).toBe('Available');
    });

    it('cannot reserve a room in Maintenance', () => {
      rm.setMaintenance('exam-1');
      rm.setMaintenance('exam-2');
      const room = rm.reserve(RoomType.ExamRoom,'p1');
      expect(room).toBeNull();
    });
  });

  describe('OutOfService state', () => {
    it('Available → OutOfService → Available (manual clear)', () => {
      rm.setOutOfService('exam-1');
      expect(rm.getStatus('exam-1')).toBe('OutOfService');

      // Does not auto-resolve with time
      rm.update(100);
      expect(rm.getStatus('exam-1')).toBe('OutOfService');

      rm.clearOutOfService('exam-1');
      expect(rm.getStatus('exam-1')).toBe('Available');
    });

    it('cannot reserve a room that is OutOfService', () => {
      rm.setOutOfService('exam-1');
      rm.setOutOfService('exam-2');
      const room = rm.reserve(RoomType.ExamRoom,'p1');
      expect(room).toBeNull();
    });
  });

  describe('post-cleaning maintenance', () => {
    it('Cleaning → Maintenance with random chance', () => {
      // Deterministically trigger post-cleaning maintenance
      const origRandom = Math.random;
      Math.random = () => 0.01; // below 0.05 threshold

      const room = rm.reserve(RoomType.ExamRoom,'p1')!;
      rm.occupy(room.id);
      rm.release(room.id);
      expect(rm.getStatus(room.id)).toBe('Cleaning');

      // Complete cleaning (ExamRoom = 15 min)
      rm.update(15);
      expect(rm.getStatus(room.id)).toBe('Maintenance');

      // Maintenance completes (ExamRoom = 30 min)
      rm.update(30);
      expect(rm.getStatus(room.id)).toBe('Available');

      Math.random = origRandom;
    });

    it('Cleaning → Available when random roll is above threshold', () => {
      const origRandom = Math.random;
      Math.random = () => 0.5; // above 0.05 threshold

      const room = rm.reserve(RoomType.ExamRoom,'p1')!;
      rm.occupy(room.id);
      rm.release(room.id);
      rm.update(15);
      expect(rm.getStatus(room.id)).toBe('Available');

      Math.random = origRandom;
    });
  });

  it('getAllStatuses returns all managed room types', () => {
    const statuses = rm.getAllStatuses();
    // 2 exam + 2 ER + 1 OR + 2 ICU = 7
    expect(statuses.length).toBe(7);
  });
});
