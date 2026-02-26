import { DeviceType } from '../simulation/devices/DeviceType';
import { RoomType } from '../simulation/hospital/RoomType';

export interface StaffConfig {
  doctors: { name: string; specialty: string; shiftStart: number; shiftEnd: number }[];
  nurses: { name: string; shiftStart: number; shiftEnd: number }[];
  receptionists: { name: string }[];
  technicians: { name: string; shiftStart: number; shiftEnd: number }[];
}

export interface DevicePlacement {
  type: DeviceType;
  label: string;
  roomId: string;
  deviceSubType?: string;
  idPrefix: string;
}

export interface PatientArrivalConfig {
  /** Average patients per game-hour */
  ratePerHour: number;
  /** Severity distribution [minor, moderate, severe] summing to 1 */
  severityDistribution: [number, number, number];
}

export const DEFAULT_STAFF: StaffConfig = {
  doctors: [
    { name: 'Dr. Chen', specialty: 'General', shiftStart: 6, shiftEnd: 18 },
    { name: 'Dr. Patel', specialty: 'General', shiftStart: 6, shiftEnd: 18 },
    { name: 'Dr. Johnson', specialty: 'Surgery', shiftStart: 8, shiftEnd: 20 },
    { name: 'Dr. Garcia', specialty: 'Emergency', shiftStart: 18, shiftEnd: 6 },
    { name: 'Dr. Kim', specialty: 'General', shiftStart: 14, shiftEnd: 2 },
    { name: 'Dr. Rivera', specialty: 'Emergency', shiftStart: 6, shiftEnd: 18 },
    { name: 'Dr. Williams', specialty: 'Intensivist', shiftStart: 6, shiftEnd: 18 },
    { name: 'Dr. Lee', specialty: 'Intensivist', shiftStart: 18, shiftEnd: 6 },
  ],
  nurses: [
    { name: 'Nurse Adams', shiftStart: 6, shiftEnd: 18 },
    { name: 'Nurse Brown', shiftStart: 6, shiftEnd: 18 },
    { name: 'Nurse Clark', shiftStart: 8, shiftEnd: 20 },
    { name: 'Nurse Davis', shiftStart: 18, shiftEnd: 6 },
    { name: 'Nurse Evans', shiftStart: 14, shiftEnd: 2 },
    { name: 'Nurse Foster', shiftStart: 6, shiftEnd: 18 },
  ],
  receptionists: [
    { name: 'Alice' },
    { name: 'Bob' },
  ],
  technicians: [
    { name: 'Tech Martinez', shiftStart: 6, shiftEnd: 18 },
    { name: 'Tech Wilson', shiftStart: 10, shiftEnd: 22 },
    { name: 'Tech Thompson', shiftStart: 18, shiftEnd: 6 },
  ],
};

export const DEFAULT_DEVICES: DevicePlacement[] = [
  // Lab analyzers
  { type: DeviceType.LabAnalyzer,    label: 'Analyzer 1',  roomId: 'lab',     idPrefix: 'lab'     },
  { type: DeviceType.LabAnalyzer,    label: 'Analyzer 2',  roomId: 'lab',     idPrefix: 'lab'     },
  { type: DeviceType.LabAnalyzer,    label: 'Analyzer 3',  roomId: 'lab',     idPrefix: 'lab'     },
  { type: DeviceType.LabAnalyzer,    label: 'Analyzer 4',  roomId: 'lab',     idPrefix: 'lab'     },
  // Imaging devices
  { type: DeviceType.ImagingMachine, label: 'X-Ray',       roomId: 'imaging', idPrefix: 'xray',   deviceSubType: 'xray'    },
  { type: DeviceType.ImagingMachine, label: 'CT Scanner',  roomId: 'imaging', idPrefix: 'ct',     deviceSubType: 'ct_scan' },
  // ER infusion pumps
  { type: DeviceType.InfusionPump,   label: 'Pump A',      roomId: 'er-1',    idPrefix: 'pump'    },
  { type: DeviceType.InfusionPump,   label: 'Pump B',      roomId: 'er-2',    idPrefix: 'pump'    },
  { type: DeviceType.InfusionPump,   label: 'Pump C',      roomId: 'er-3',    idPrefix: 'pump'    },
  { type: DeviceType.InfusionPump,   label: 'Pump D',      roomId: 'er-4',    idPrefix: 'pump'    },
  // ICU infusion pumps
  { type: DeviceType.InfusionPump,   label: 'ICU Pump 1',  roomId: 'icu-1',   idPrefix: 'pump'    },
  { type: DeviceType.InfusionPump,   label: 'ICU Pump 2',  roomId: 'icu-3',   idPrefix: 'pump'    },
  // ICU monitors
  { type: DeviceType.Monitor,        label: 'Monitor A',   roomId: 'icu-1',   idPrefix: 'monitor' },
  { type: DeviceType.Monitor,        label: 'Monitor B',   roomId: 'icu-2',   idPrefix: 'monitor' },
  { type: DeviceType.Monitor,        label: 'Monitor C',   roomId: 'icu-3',   idPrefix: 'monitor' },
  { type: DeviceType.Monitor,        label: 'Monitor D',   roomId: 'icu-4',   idPrefix: 'monitor' },
  // ICU ventilators
  { type: DeviceType.Ventilator,     label: 'Vent 1',      roomId: 'icu-1',   idPrefix: 'vent'    },
  { type: DeviceType.Ventilator,     label: 'Vent 2',      roomId: 'icu-3',   idPrefix: 'vent'    },
  // OR monitors
  { type: DeviceType.Monitor,        label: 'OR Mon 1',    roomId: 'or-1',    idPrefix: 'monitor' },
  { type: DeviceType.Monitor,        label: 'OR Mon 2',    roomId: 'or-2',    idPrefix: 'monitor' },
];

export const DEFAULT_ARRIVAL: PatientArrivalConfig = {
  ratePerHour: 2,
  severityDistribution: [0.6, 0.3, 0.1],
};

/**
 * Network topology mode.
 * - 'segmented': 6 VLAN segments provide isolation; threats only affect their listed segments
 * - 'flat': entire hospital on one segment; any network threat affects all rooms + all EHR modules
 */
export const NETWORK_MODE: 'flat' | 'segmented' = 'segmented';

/**
 * Time-of-day arrival multipliers (index = hour 0–23).
 * Scaled so daily average ≈ ratePerHour.
 * Based on typical ED arrival patterns:
 *   - Overnight (22–06): ~40% of base rate
 *   - Morning ramp (06–10): 80–110%
 *   - Peak daytime (10–18): 130–150%
 *   - Evening taper (18–22): 80–100%
 */
export const ARRIVAL_HOURLY_MULTIPLIER: number[] = [
  // 00   01    02    03    04    05
  0.35, 0.30, 0.25, 0.25, 0.30, 0.40,
  // 06   07    08    09    10    11
  0.70, 0.90, 1.10, 1.25, 1.40, 1.50,
  // 12   13    14    15    16    17
  1.50, 1.45, 1.40, 1.35, 1.30, 1.20,
  // 18   19    20    21    22    23
  1.05, 0.90, 0.75, 0.60, 0.50, 0.40,
];

const FIRST_NAMES = [
  'James', 'Mary', 'John', 'Patricia', 'Robert', 'Jennifer', 'Michael', 'Linda',
  'David', 'Elizabeth', 'William', 'Barbara', 'Richard', 'Susan', 'Joseph', 'Jessica',
  'Thomas', 'Sarah', 'Daniel', 'Karen', 'Matthew', 'Lisa', 'Anthony', 'Nancy',
];

const LAST_NAMES = [
  'Smith', 'Johnson', 'Williams', 'Brown', 'Jones', 'Garcia', 'Miller', 'Davis',
  'Rodriguez', 'Martinez', 'Hernandez', 'Lopez', 'Gonzalez', 'Wilson', 'Anderson',
  'Thomas', 'Taylor', 'Moore', 'Jackson', 'Martin', 'Lee', 'Perez', 'Thompson',
];

export function randomPatientName(): string {
  const first = FIRST_NAMES[Math.floor(Math.random() * FIRST_NAMES.length)];
  const last = LAST_NAMES[Math.floor(Math.random() * LAST_NAMES.length)];
  return `${first} ${last}`;
}
