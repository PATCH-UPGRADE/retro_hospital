import { describe, it, expect, beforeEach } from 'vitest';
import { EventBus } from '../../src/simulation/EventBus';
import { DowntimeManager } from '../../src/simulation/downtime/DowntimeManager';
import { FALLBACK_DEFINITIONS } from '../../src/config/DowntimeConfig';
import { createOrder, resetOrderIds } from '../../src/simulation/medical/Order';

describe('DowntimeManager', () => {
  let eventBus: EventBus;
  let dm: DowntimeManager;

  beforeEach(() => {
    eventBus = new EventBus();
    dm = new DowntimeManager(eventBus);
  });

  it('activates imaging fallback when imaging disabled', () => {
    dm.update(false, 1.0, 1.0);
    expect(dm.isDowntimeModeActive()).toBe(true);
    expect(dm.getActiveFallbacks()).toContain('imaging');
    expect(dm.getFallback('imaging')).toEqual(FALLBACK_DEFINITIONS.imaging);
  });

  it('deactivates imaging fallback when imaging re-enabled', () => {
    dm.update(false, 1.0, 1.0);
    expect(dm.getActiveFallbacks()).toContain('imaging');

    dm.update(true, 1.0, 1.0);
    expect(dm.getActiveFallbacks()).not.toContain('imaging');
    expect(dm.isDowntimeModeActive()).toBe(false);
  });

  it('activates lab fallback at multiplier >= 3.0 but not at 2.0', () => {
    dm.update(true, 2.0, 1.0);
    expect(dm.getActiveFallbacks()).not.toContain('lab');

    dm.update(true, 3.0, 1.0);
    expect(dm.getActiveFallbacks()).toContain('lab');
  });

  it('activates pharmacy fallback at multiplier >= 3.0', () => {
    dm.update(true, 1.0, 3.0);
    expect(dm.getActiveFallbacks()).toContain('pharmacy');
  });

  it('emits downtime:activated and downtime:deactivated events', () => {
    const events: string[] = [];
    eventBus.on('downtime:activated', (data: any) => events.push(`on:${data.pathway}`));
    eventBus.on('downtime:deactivated', (data: any) => events.push(`off:${data.pathway}`));

    dm.update(false, 1.0, 1.0); // activate imaging
    dm.update(true, 1.0, 1.0);  // deactivate imaging

    expect(events).toEqual(['on:imaging', 'off:imaging']);
  });

  it('does not re-emit activation if already active', () => {
    const events: string[] = [];
    eventBus.on('downtime:activated', () => events.push('activated'));

    dm.update(false, 1.0, 1.0);
    dm.update(false, 1.0, 1.0); // same state, no re-emit

    expect(events).toHaveLength(1);
  });

  it('tracks fallback usage stats', () => {
    dm.recordFallbackUsed();
    dm.recordFallbackUsed();
    dm.recordFallbackFailure();

    expect(dm.fallbacksUsed).toBe(2);
    expect(dm.fallbackFailures).toBe(1);
  });

  it('returns null fallback for inactive pathway', () => {
    dm.update(true, 1.0, 1.0); // everything normal
    expect(dm.getFallback('imaging')).toBeNull();
    expect(dm.getFallback('lab')).toBeNull();
    expect(dm.getFallback('pharmacy')).toBeNull();
  });

  it('supports multiple simultaneous fallbacks', () => {
    dm.update(false, 3.0, 3.0); // all three active
    expect(dm.getActiveFallbacks()).toHaveLength(3);
    expect(dm.isDowntimeModeActive()).toBe(true);
  });
});

describe('Order.usedFallback', () => {
  beforeEach(() => {
    resetOrderIds();
  });

  it('defaults to false', () => {
    const order = createOrder('p-1', 'd-1', 'blood_work', 0);
    expect(order.usedFallback).toBe(false);
  });

  it('can be set to true', () => {
    const order = createOrder('p-1', 'd-1', 'xray', 0);
    order.usedFallback = true;
    expect(order.usedFallback).toBe(true);
  });
});
