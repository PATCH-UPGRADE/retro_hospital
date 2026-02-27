import { Entity } from './Entity';
import { StateMachine, StateConfig } from '../state/StateMachine';
import { PathPoint } from '../pathfinding/Pathfinder';

export abstract class Person<S extends string> extends Entity {
  /** State behavior: move along path each tick */
  protected static readonly MOVE: StateConfig<any, any> = {
    onUpdate: (ctx, dt) => { ctx.moveAlongPath(dt); },
  };
  /** State behavior: increment action timer each tick */
  protected static readonly TIMED: StateConfig<any, any> = {
    onUpdate: (ctx, dt) => { ctx.actionTimer += dt; },
  };
  /** State behavior: no-op (idle) */
  protected static readonly IDLE: StateConfig<any, any> = {};

  readonly name: string;
  protected fsm: StateMachine<S, any>;
  private path: PathPoint[] = [];
  private pathIndex: number = 0;
  /** Tiles per game-minute */
  readonly moveSpeed: number;

  /** Accumulates game-minutes for the current timed action */
  actionTimer: number = 0;
  /** Target duration for the current timed action */
  actionDuration: number = 0;

  /** Room ID that will be auto-assigned to roomId when path completes */
  destinationRoomId: string | null = null;

  constructor(prefix: string, name: string, x: number, y: number, initialState: S, moveSpeed: number = 2) {
    super(prefix, x, y);
    this.name = name;
    this.moveSpeed = moveSpeed;
    this.fsm = new StateMachine<S, this>(initialState, this);
  }

  /** Start a timed action with the given duration in game-minutes */
  resetAction(duration: number): void {
    this.actionTimer = 0;
    this.actionDuration = duration;
  }

  /** Returns true when the current action timer has reached its duration */
  isActionComplete(): boolean {
    return this.actionTimer >= this.actionDuration && this.actionDuration > 0;
  }

  get state(): S {
    return this.fsm.currentState;
  }

  protected addState(name: S, config: StateConfig<S, any>): void {
    this.fsm.addState(name, config);
  }

  start(): void {
    this.fsm.start();
  }

  transition(to: S): void {
    // Clear stale path on state change — callers set a fresh path after transition if needed
    this.path = [];
    this.pathIndex = 0;
    this.destinationRoomId = null;
    this.fsm.transition(to);
  }

  setPath(path: PathPoint[]): void {
    this.path = path;
    this.pathIndex = 0;
    this.destinationRoomId = null;
  }

  /** Navigate to a room: clears current roomId (leaving), stores destination for auto-arrival */
  navigateToRoom(path: PathPoint[], roomId: string): void {
    this.roomId = null;
    if (path.length === 0) {
      // Already at destination — enter immediately
      this.roomId = roomId;
      this.destinationRoomId = null;
    } else {
      this.destinationRoomId = roomId;
      this.path = path;
      this.pathIndex = 0;
    }
  }

  /** Clear room presence without navigating (e.g., nurse done at room) */
  leaveRoom(): void {
    this.roomId = null;
    this.destinationRoomId = null;
  }

  get isMoving(): boolean {
    return this.pathIndex < this.path.length;
  }

  /** Move along path. Returns true if still moving. */
  moveAlongPath(gameMinutes: number): boolean {
    if (this.pathIndex >= this.path.length) return false;

    const tilesToMove = this.moveSpeed * gameMinutes;
    let remaining = tilesToMove;

    while (remaining > 0 && this.pathIndex < this.path.length) {
      const target = this.path[this.pathIndex];
      const dx = target.x - this.x;
      const dy = target.y - this.y;
      const dist = Math.sqrt(dx * dx + dy * dy);

      if (dist <= remaining) {
        this.x = target.x;
        this.y = target.y;
        remaining -= dist;
        this.pathIndex++;
      } else {
        const ratio = remaining / dist;
        this.x += dx * ratio;
        this.y += dy * ratio;
        remaining = 0;
      }
    }

    const stillMoving = this.pathIndex < this.path.length;

    // Auto-arrival: when path exhausted and we have a destination room, enter it
    if (!stillMoving && this.destinationRoomId) {
      this.roomId = this.destinationRoomId;
      this.destinationRoomId = null;
    }

    return stillMoving;
  }

  /** Set state directly without triggering callbacks (for save/load). */
  forceState(state: S): void {
    this.path = [];
    this.pathIndex = 0;
    this.fsm.forceState(state);
  }

  override update(dt: number): void {
    this.fsm.update(dt);
  }
}
