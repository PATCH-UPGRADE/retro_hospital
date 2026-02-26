import { describe, it, expect } from 'vitest';
import { GameClock } from '../../src/simulation/time/GameClock';

describe('GameClock', () => {
  it('starts at the configured hour', () => {
    const clock = new GameClock(8);
    expect(clock.hour).toBe(8);
    expect(clock.minute).toBe(0);
  });

  it('advances time: 1 real second = 1 game minute at 1x', () => {
    const clock = new GameClock(6);
    clock.setSpeed(1);
    clock.tick(1); // 1 real second
    expect(clock.minute).toBe(1);
  });

  it('advances time at 10x speed', () => {
    const clock = new GameClock(6);
    clock.setSpeed(10);
    clock.tick(1); // 1 real second = 10 game minutes
    expect(clock.minute).toBe(10);
  });

  it('advances time at 60x speed', () => {
    const clock = new GameClock(6);
    clock.setSpeed(60);
    clock.tick(1); // 1 real second = 60 game minutes = 1 game hour
    expect(clock.hour).toBe(7);
    expect(clock.minute).toBe(0);
  });

  it('does not advance when paused (speed 0)', () => {
    const clock = new GameClock(6);
    clock.setSpeed(0);
    clock.tick(10);
    expect(clock.elapsed).toBe(0);
    expect(clock.paused).toBe(true);
  });

  it('wraps hours correctly', () => {
    const clock = new GameClock(23);
    clock.setSpeed(60);
    clock.tick(2); // 120 game minutes = 2 hours → hour 1
    expect(clock.hour).toBe(1);
  });

  it('tracks days', () => {
    const clock = new GameClock(6);
    clock.setSpeed(60);
    clock.tick(24); // 24 real seconds * 60 = 1440 game minutes = 24 hours
    expect(clock.day).toBe(1);
  });

  it('formats time string', () => {
    const clock = new GameClock(9);
    clock.setSpeed(1);
    clock.tick(5);
    expect(clock.timeString).toBe('09:05');
  });

  it('formats display string', () => {
    const clock = new GameClock(6);
    expect(clock.displayString).toBe('Day 1 06:00');
  });
});
