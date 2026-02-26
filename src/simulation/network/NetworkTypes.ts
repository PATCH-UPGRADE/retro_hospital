export type VLANSegmentId = 'admin' | 'clinical' | 'icu-or' | 'imaging' | 'lab' | 'management';
export type NetworkSegmentState = 'online' | 'degraded' | 'offline';
export type EHRModuleName = 'cpoe' | 'lis' | 'pacs' | 'pharmacy' | 'adt';
export type EHRModuleState = 'online' | 'degraded' | 'offline';

export interface NetworkTarget {
  segmentId?: VLANSegmentId;
  ehrModule?: EHRModuleName;
  targetState: 'degraded' | 'offline';
}

/** Maps room IDs to their VLAN segment (segmented mode) */
export const ROOM_TO_SEGMENT: Record<string, VLANSegmentId> = {
  reception: 'admin', waiting: 'admin', 'staff-room': 'admin', pharmacy: 'admin',
  'exam-1': 'clinical', 'exam-2': 'clinical', 'exam-3': 'clinical', 'exam-4': 'clinical',
  'er-1': 'clinical', 'er-2': 'clinical', 'er-3': 'clinical', 'er-4': 'clinical',
  'icu-1': 'icu-or', 'icu-2': 'icu-or', 'icu-3': 'icu-or', 'icu-4': 'icu-or',
  'or-1': 'icu-or', 'or-2': 'icu-or',
  imaging: 'imaging',
  lab: 'lab',
};

export const SEGMENT_COLORS: Record<VLANSegmentId, number> = {
  admin: 0x4466ff,
  clinical: 0x44ff88,
  'icu-or': 0xff8844,
  imaging: 0x44ddff,
  lab: 0xffdd44,
  management: 0xaa44ff,
};
