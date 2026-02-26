import { RoomConfig } from '../simulation/hospital/Room';
import { RoomType } from '../simulation/hospital/RoomType';

/** Map dimensions in tiles */
export const MAP_WIDTH = 28;
export const MAP_HEIGHT = 14;

/**
 * Small community hospital layout (≈25-50 beds):
 * - 4 exam rooms, 4 ER bays, 2 ORs, 4 ICU beds
 * - Waiting room, pharmacy, lab, reception
 * - Perimeter path around the entire map for full connectivity
 *
 * Layout (1 tile = 32px):
 * y=0:     [========= Perimeter path (top) ===========]
 * y=1-2:   [Reception][  Waiting Room  ][Pharmacy][Staff Room]
 * y=3:     [============ Hallway ======================]
 * y=4-5:   [Ex1][Ex2][Ex3][Ex4]        [Laboratory   ]
 * y=6:     [============ Hallway ======================]
 * y=7-8:   [ER1][ER2][ER3][ER4]  [OR1][OR2]
 * y=9:     [============ Hallway ======================]
 * y=10-11: [ICU1][ICU2][ICU3][ICU4]    [Imaging     ]
 * y=12:    [============ Hallway ======================]
 * y=13:    [========= Perimeter path (bottom) =========]
 *
 * x=0 and x=27: Perimeter path (left/right edges)
 */
export const ROOM_DEFINITIONS: RoomConfig[] = [
  // Row 1-2: Front area
  { id: 'reception', type: RoomType.Reception, label: 'Reception', x: 1, y: 1, width: 4, height: 2, capacity: 4 },
  { id: 'waiting', type: RoomType.WaitingRoom, label: 'Waiting Room', x: 6, y: 1, width: 10, height: 2, capacity: 20 },
  { id: 'pharmacy', type: RoomType.Pharmacy, label: 'Pharmacy', x: 17, y: 1, width: 4, height: 2, capacity: 4 },
  { id: 'staff-room', type: RoomType.StaffRoom, label: 'Staff Room', x: 22, y: 1, width: 5, height: 2, capacity: 10 },

  // Row 4-5: Exam rooms + Lab
  { id: 'exam-1', type: RoomType.ExamRoom, label: 'Exam 1', x: 1, y: 4, width: 3, height: 2, capacity: 2 },
  { id: 'exam-2', type: RoomType.ExamRoom, label: 'Exam 2', x: 5, y: 4, width: 3, height: 2, capacity: 2 },
  { id: 'exam-3', type: RoomType.ExamRoom, label: 'Exam 3', x: 9, y: 4, width: 3, height: 2, capacity: 2 },
  { id: 'exam-4', type: RoomType.ExamRoom, label: 'Exam 4', x: 13, y: 4, width: 3, height: 2, capacity: 2 },
  { id: 'lab', type: RoomType.Lab, label: 'Laboratory', x: 18, y: 4, width: 6, height: 2, capacity: 6 },

  // Row 7-8: ER bays + Operating rooms
  { id: 'er-1', type: RoomType.ER, label: 'ER Bay 1', x: 1, y: 7, width: 3, height: 2, capacity: 4 },
  { id: 'er-2', type: RoomType.ER, label: 'ER Bay 2', x: 5, y: 7, width: 3, height: 2, capacity: 4 },
  { id: 'er-3', type: RoomType.ER, label: 'ER Bay 3', x: 9, y: 7, width: 3, height: 2, capacity: 4 },
  { id: 'er-4', type: RoomType.ER, label: 'ER Bay 4', x: 13, y: 7, width: 3, height: 2, capacity: 4 },
  { id: 'or-1', type: RoomType.OR, label: 'OR 1', x: 18, y: 7, width: 3, height: 2, capacity: 4 },
  { id: 'or-2', type: RoomType.OR, label: 'OR 2', x: 22, y: 7, width: 3, height: 2, capacity: 4 },

  // Row 10-11: ICU beds
  { id: 'icu-1', type: RoomType.ICU, label: 'ICU 1', x: 1, y: 10, width: 3, height: 2, capacity: 2 },
  { id: 'icu-2', type: RoomType.ICU, label: 'ICU 2', x: 5, y: 10, width: 3, height: 2, capacity: 2 },
  { id: 'icu-3', type: RoomType.ICU, label: 'ICU 3', x: 9, y: 10, width: 3, height: 2, capacity: 2 },
  { id: 'icu-4', type: RoomType.ICU, label: 'ICU 4', x: 13, y: 10, width: 3, height: 2, capacity: 2 },

  // Imaging room (right of ICU row)
  { id: 'imaging', type: RoomType.Imaging, label: 'Imaging', x: 18, y: 10, width: 8, height: 2, capacity: 4 },
];

/** Hallway row Y positions (full-width walkable rows) */
export const HALLWAY_ROWS = [3, 6, 9, 12];

/** Entry point for patients arriving (top perimeter, near reception) */
export const ENTRANCE_TILE = { x: 3, y: 0 };
