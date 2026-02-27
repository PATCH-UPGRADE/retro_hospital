import { TestType } from './MedicalData';

export type OrderStatus = 'Ordered' | 'PatientEnRoute' | 'InProgress' | 'Completed' | 'Reviewed';

export interface Order {
  id: string;
  patientId: string;
  doctorId: string;
  testType: TestType;
  status: OrderStatus;
  /** Room the test should be performed in */
  targetRoomId: string | null;
  /** Device assigned to this order (for imaging) */
  deviceId: string | null;
  /** Technician assigned to run the test */
  technicianId: string | null;
  /** Game-time when the order was created */
  orderedAt: number;
  /** Game-time when the test started */
  startedAt: number | null;
  /** Game-time when the test will complete */
  completesAt: number | null;
  /** Whether this order was completed via a downtime fallback pathway */
  usedFallback: boolean;
}

let nextOrderId = 1;

export function createOrder(
  patientId: string,
  doctorId: string,
  testType: TestType,
  currentTime: number,
): Order {
  return {
    id: `order-${nextOrderId++}`,
    patientId,
    doctorId,
    testType,
    status: 'Ordered',
    targetRoomId: null,
    deviceId: null,
    technicianId: null,
    orderedAt: currentTime,
    startedAt: null,
    completesAt: null,
    usedFallback: false,
  };
}

/** Reset order ID counter (for tests) */
export function resetOrderIds(): void {
  nextOrderId = 1;
}

/** Get current order ID counter value (for save) */
export function getOrderIdCounter(): number {
  return nextOrderId;
}

/** Set order ID counter value (for load) */
export function setOrderIdCounter(n: number): void {
  nextOrderId = n;
}
