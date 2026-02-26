export interface Appointment {
  id: string;
  patientId: string;
  doctorId: string | null;
  roomId: string | null;
  /** Scheduled game-hour (0-23) */
  scheduledHour: number;
  /** Scheduled game-minute (0-59) */
  scheduledMinute: number;
  /** Duration in game-minutes */
  duration: number;
  status: 'scheduled' | 'in-progress' | 'completed' | 'cancelled';
}

let nextApptId = 1;
export function createAppointment(
  patientId: string,
  scheduledHour: number,
  scheduledMinute: number,
  duration: number = 30,
): Appointment {
  return {
    id: `appt-${nextApptId++}`,
    patientId,
    doctorId: null,
    roomId: null,
    scheduledHour,
    scheduledMinute,
    duration,
    status: 'scheduled',
  };
}
