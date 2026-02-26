export enum RoomType {
  ER = 'ER',
  OR = 'OR',
  ICU = 'ICU',
  ExamRoom = 'ExamRoom',
  WaitingRoom = 'WaitingRoom',
  Pharmacy = 'Pharmacy',
  Lab = 'Lab',
  Office = 'Office',
  Hallway = 'Hallway',
  Reception = 'Reception',
  StaffRoom = 'StaffRoom',
  Imaging = 'Imaging',
}

export const ROOM_COLORS: Record<RoomType, number> = {
  [RoomType.ER]: 0xff4444,
  [RoomType.OR]: 0x44ff44,
  [RoomType.ICU]: 0xff8844,
  [RoomType.ExamRoom]: 0x4488ff,
  [RoomType.WaitingRoom]: 0xcccccc,
  [RoomType.Pharmacy]: 0xaa44ff,
  [RoomType.Lab]: 0x44ffff,
  [RoomType.Office]: 0xffff44,
  [RoomType.Hallway]: 0x888888,
  [RoomType.Reception]: 0xff88cc,
  [RoomType.StaffRoom]: 0x6688aa,
  [RoomType.Imaging]: 0xff6600,
};
