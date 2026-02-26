import { describe, it, expect, beforeEach } from 'vitest';
import { createOrder, resetOrderIds, Order } from '../../src/simulation/medical/Order';

describe('Order', () => {
  beforeEach(() => {
    resetOrderIds();
  });

  it('creates an order with correct fields', () => {
    const order = createOrder('patient-1', 'doctor-1', 'blood_work', 100);
    expect(order.id).toBe('order-1');
    expect(order.patientId).toBe('patient-1');
    expect(order.doctorId).toBe('doctor-1');
    expect(order.testType).toBe('blood_work');
    expect(order.status).toBe('Ordered');
    expect(order.orderedAt).toBe(100);
    expect(order.startedAt).toBeNull();
    expect(order.completesAt).toBeNull();
    expect(order.targetRoomId).toBeNull();
    expect(order.deviceId).toBeNull();
    expect(order.technicianId).toBeNull();
  });

  it('increments order IDs', () => {
    const o1 = createOrder('p1', 'd1', 'xray', 0);
    const o2 = createOrder('p2', 'd1', 'ecg', 5);
    expect(o1.id).toBe('order-1');
    expect(o2.id).toBe('order-2');
  });

  it('resetOrderIds resets the counter', () => {
    createOrder('p1', 'd1', 'xray', 0);
    resetOrderIds();
    const o = createOrder('p2', 'd1', 'ecg', 0);
    expect(o.id).toBe('order-1');
  });
});
