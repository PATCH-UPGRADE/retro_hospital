import { Person } from '../entities/Person';
import { Staff } from '../entities/Staff';
import { Technician } from '../entities/Technician';
import { HospitalMap } from '../hospital/HospitalMap';
import { RoomType } from '../hospital/RoomType';
import { Pathfinder } from '../pathfinding/Pathfinder';

type ShiftStaff = Staff<any>;

export class ShiftManager {
  private staff: ShiftStaff[] = [];
  private map: HospitalMap;
  private pathfinder: Pathfinder;

  constructor(map: HospitalMap, pathfinder: Pathfinder) {
    this.map = map;
    this.pathfinder = pathfinder;
  }

  addStaff(person: ShiftStaff): void {
    this.staff.push(person);
  }

  /** Call each tick with current game hour to transition staff on/off shift */
  update(hour: number): void {
    for (const person of this.staff) {
      const onShift = this.isOnShift(person, hour);

      if (onShift && person.state === 'OffShift') {
        person.roomId = null;

        // Technicians return to the lab when coming on shift
        if (person instanceof Technician) {
          const labRoom = this.map.getRoomsByType(RoomType.Lab)[0];
          if (labRoom) {
            this.navigateTo(person, labRoom);
            person.roomId = labRoom.id;
          }
        }

        person.transition('Idle');
      } else if (!onShift && person.state !== 'OffShift') {
        // Clear assignments when going off shift
        person.clearAssignments();

        // Walk staff to the staff room
        const staffRoom = this.map.getRoomsByType(RoomType.StaffRoom)[0];
        if (staffRoom) {
          this.navigateTo(person, staffRoom);
          person.roomId = staffRoom.id;
        }

        person.transition('OffShift');
      }
    }
  }

  private isOnShift(person: ShiftStaff, hour: number): boolean {
    const start = person.shiftStart;
    const end = person.shiftEnd;
    if (start < end) {
      return hour >= start && hour < end;
    }
    // Overnight shift (e.g., 22-6)
    return hour >= start || hour < end;
  }

  getOnShiftStaff(): ShiftStaff[] {
    return this.staff.filter((s) => s.state !== 'OffShift');
  }

  private navigateTo(person: Person<any>, target: { centerX: number; centerY: number }): void {
    this.pathfinder.findPath(
      { x: Math.round(person.x), y: Math.round(person.y) },
      { x: target.centerX, y: target.centerY },
    ).then((path) => {
      if (path) person.setPath(path);
    });
  }
}
