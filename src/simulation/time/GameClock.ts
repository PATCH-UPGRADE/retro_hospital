export type TimeSpeed = 0 | 1 | 10 | 60;

export class GameClock {
  /** Total elapsed game minutes since simulation start */
  private totalMinutes: number = 0;
  /** Game minutes per real second */
  private speed: TimeSpeed = 1;
  /** Starting hour of day (0-23) */
  private startHour: number;

  constructor(startHour: number = 6) {
    this.startHour = startHour;
  }

  /** Advance the clock by real-time delta (in seconds) */
  tick(realDeltaSec: number): number {
    const gameMinutesElapsed = realDeltaSec * this.speed;
    this.totalMinutes += gameMinutesElapsed;
    return gameMinutesElapsed;
  }

  get paused(): boolean {
    return this.speed === 0;
  }

  get currentSpeed(): TimeSpeed {
    return this.speed;
  }

  setSpeed(speed: TimeSpeed): void {
    this.speed = speed;
  }

  /** Current hour of day (0-23) */
  get hour(): number {
    return Math.floor((this.startHour + this.totalMinutes / 60) % 24);
  }

  /** Current minute of hour (0-59) */
  get minute(): number {
    return Math.floor(this.totalMinutes % 60);
  }

  /** Current day number (0-based) */
  get day(): number {
    return Math.floor((this.startHour * 60 + this.totalMinutes) / (24 * 60));
  }

  /** Total elapsed game minutes */
  get elapsed(): number {
    return this.totalMinutes;
  }

  /** Formatted time string HH:MM */
  get timeString(): string {
    return `${this.hour.toString().padStart(2, '0')}:${this.minute.toString().padStart(2, '0')}`;
  }

  /** Formatted day + time */
  get displayString(): string {
    return `Day ${this.day + 1} ${this.timeString}`;
  }

  /** Restore clock state from a save file. */
  restore(totalMinutes: number, speed: TimeSpeed): void {
    this.totalMinutes = totalMinutes;
    this.speed = speed;
  }
}
