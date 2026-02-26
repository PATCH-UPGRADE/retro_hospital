import { describe, it, expect, beforeEach } from 'vitest';
import { Patient } from '../../src/simulation/entities/Patient';
import { Doctor } from '../../src/simulation/entities/Doctor';
import { resetEntityIds } from '../../src/simulation/entities/Entity';

describe('Person auto-room-presence', () => {
  beforeEach(() => {
    resetEntityIds();
  });

  // ── Core navigateToRoom contract ──────────────────────────────────────

  it('navigateToRoom sets destinationRoomId and clears roomId', () => {
    const p = new Patient('Alice', 0, 0);
    p.start();
    p.roomId = 'exam-1';
    p.navigateToRoom([{ x: 5, y: 5 }], 'lab-1');

    expect(p.destinationRoomId).toBe('lab-1');
    expect(p.roomId).toBeNull();
    expect(p.isMoving).toBe(true);
  });

  it('navigateToRoom with empty path enters room immediately', () => {
    const p = new Patient('Hank', 5, 5);
    p.start();
    p.roomId = 'exam-1';
    p.navigateToRoom([], 'lab-1');

    expect(p.roomId).toBe('lab-1');
    expect(p.destinationRoomId).toBeNull();
    expect(p.isMoving).toBe(false);
  });

  it('sequential navigateToRoom overrides previous destination', () => {
    const p = new Patient('Ivy', 0, 0);
    p.start();
    p.navigateToRoom([{ x: 5, y: 0 }], 'lab-1');
    expect(p.destinationRoomId).toBe('lab-1');

    // Second call overrides
    p.navigateToRoom([{ x: 3, y: 0 }], 'pharmacy-1');
    expect(p.destinationRoomId).toBe('pharmacy-1');
    expect(p.roomId).toBeNull();

    // Complete second path — arrives at pharmacy, not lab
    p.moveAlongPath(5);
    expect(p.roomId).toBe('pharmacy-1');
  });

  // ── moveAlongPath auto-arrival ────────────────────────────────────────

  it('moveAlongPath auto-sets roomId on path completion when destinationRoomId is set', () => {
    const p = new Patient('Bob', 0, 0);
    p.start();
    p.navigateToRoom([{ x: 1, y: 0 }], 'exam-1');

    // Move enough to exhaust the 1-tile path (moveSpeed=2, 1 game-minute = 2 tiles)
    p.moveAlongPath(1);

    expect(p.isMoving).toBe(false);
    expect(p.roomId).toBe('exam-1');
    expect(p.destinationRoomId).toBeNull();
  });

  it('moveAlongPath does NOT set roomId when destinationRoomId is null (bare setPath)', () => {
    const p = new Patient('Carol', 0, 0);
    p.start();
    p.setPath([{ x: 1, y: 0 }]);

    p.moveAlongPath(1);

    expect(p.isMoving).toBe(false);
    expect(p.roomId).toBeNull();
    expect(p.destinationRoomId).toBeNull();
  });

  it('repeated moveAlongPath after arrival is idempotent', () => {
    const p = new Patient('Jay', 0, 0);
    p.start();
    p.navigateToRoom([{ x: 1, y: 0 }], 'exam-1');
    p.moveAlongPath(1);
    expect(p.roomId).toBe('exam-1');

    // Call again — should return false, roomId unchanged, no re-trigger
    const result = p.moveAlongPath(1);
    expect(result).toBe(false);
    expect(p.roomId).toBe('exam-1');
    expect(p.destinationRoomId).toBeNull();
  });

  it('roomId stays null during movement, only set on final arrival', () => {
    const p = new Patient('Grace', 0, 0);
    p.start();
    // Path with multiple steps
    p.navigateToRoom([{ x: 1, y: 0 }, { x: 2, y: 0 }, { x: 3, y: 0 }], 'icu-1');

    // Move partway (speed=2, 0.5 minutes = 1 tile)
    p.moveAlongPath(0.5);
    expect(p.isMoving).toBe(true);
    expect(p.roomId).toBeNull();
    expect(p.destinationRoomId).toBe('icu-1');

    // Move to end
    p.moveAlongPath(2);
    expect(p.isMoving).toBe(false);
    expect(p.roomId).toBe('icu-1');
    expect(p.destinationRoomId).toBeNull();
  });

  // ── Safety rails ──────────────────────────────────────────────────────

  it('setPath clears stale destinationRoomId', () => {
    const p = new Patient('Dave', 0, 0);
    p.start();
    p.navigateToRoom([{ x: 5, y: 5 }], 'lab-1');
    expect(p.destinationRoomId).toBe('lab-1');

    // Override with bare setPath — clears destination
    p.setPath([{ x: 3, y: 3 }]);
    expect(p.destinationRoomId).toBeNull();
  });

  it('transition() clears stale destinationRoomId', () => {
    const p = new Patient('Eve', 0, 0);
    p.start();
    p.navigateToRoom([{ x: 5, y: 5 }], 'lab-1');
    expect(p.destinationRoomId).toBe('lab-1');

    p.transition('WaitingForCheckIn');
    expect(p.destinationRoomId).toBeNull();
  });

  it('transition() does NOT clear roomId (only destinationRoomId)', () => {
    const p = new Patient('Ken', 0, 0);
    p.start();
    p.roomId = 'exam-1';

    p.transition('InExam');
    expect(p.roomId).toBe('exam-1');
    expect(p.destinationRoomId).toBeNull();
  });

  // ── leaveRoom ─────────────────────────────────────────────────────────

  it('leaveRoom() clears both roomId and destinationRoomId', () => {
    const p = new Patient('Frank', 0, 0);
    p.start();
    p.roomId = 'exam-1';
    p.destinationRoomId = 'lab-1';

    p.leaveRoom();

    expect(p.roomId).toBeNull();
    expect(p.destinationRoomId).toBeNull();
  });

  it('leaveRoom() mid-transit cancels auto-arrival', () => {
    const p = new Patient('Lara', 0, 0);
    p.start();
    p.navigateToRoom([{ x: 1, y: 0 }, { x: 2, y: 0 }, { x: 3, y: 0 }], 'icu-1');

    // Move partway
    p.moveAlongPath(0.5);
    expect(p.isMoving).toBe(true);

    // Leave mid-transit
    p.leaveRoom();
    expect(p.destinationRoomId).toBeNull();

    // Complete path — should NOT auto-set roomId
    p.moveAlongPath(5);
    expect(p.isMoving).toBe(false);
    expect(p.roomId).toBeNull();
  });

  // ── MOVE state integration ────────────────────────────────────────────

  it('update() via MOVE state triggers auto-arrival', () => {
    const p = new Patient('Mia', 0, 0);
    p.start();
    // Patient starts in Arriving state which uses MOVE behavior
    p.navigateToRoom([{ x: 1, y: 0 }], 'waiting-1');

    // Simulate ticks via update — Arriving state calls moveAlongPath
    p.update(1); // 1 game-minute at speed 2 = 2 tiles, path is 1 tile

    expect(p.isMoving).toBe(false);
    expect(p.roomId).toBe('waiting-1');
    expect(p.destinationRoomId).toBeNull();
  });

  // ── Works across entity types ─────────────────────────────────────────

  it('auto-arrival works for Doctor (not just Patient)', () => {
    const d = new Doctor('Dr. Smith', 0, 0);
    d.start();
    d.navigateToRoom([{ x: 1, y: 0 }], 'exam-1');

    d.moveAlongPath(1);

    expect(d.roomId).toBe('exam-1');
    expect(d.destinationRoomId).toBeNull();
  });

  it('Doctor leaveRoom works', () => {
    const d = new Doctor('Dr. Jones', 0, 0);
    d.start();
    d.roomId = 'exam-1';

    d.leaveRoom();

    expect(d.roomId).toBeNull();
    expect(d.destinationRoomId).toBeNull();
  });
});
