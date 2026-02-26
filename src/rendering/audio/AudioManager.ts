import { EventBus } from '../../simulation/EventBus';
import { SoundSynth } from './SoundSynth';
import { playSfx, SfxName } from './SoundEffects';
import { ChiptuneLoop } from './ChiptuneLoop';

const SFX_EVENTS: SfxName[] = [
  'patient:arrived',
  'patient:discharged',
  'patient:lwbs',
  'patient:medivac',
  'patient:diverted',
  'cyber:activated',
  'cyber:resolved',
  'downtime:activated',
  'downtime:deactivated',
  'exercise:inject_triggered',
  'exercise:completed',
  'pharmacy:dispensed',
];

const RATE_LIMIT_MS = 200;

export class AudioManager {
  private synth: SoundSynth;
  private loop: ChiptuneLoop;
  private unsubscribers: (() => void)[] = [];
  private lastPlayTime: Map<string, number> = new Map();
  private started = false;
  private gestureHandler: (() => void) | null = null;

  constructor() {
    this.synth = new SoundSynth();
    this.loop = new ChiptuneLoop(this.synth);
  }

  init(eventBus: EventBus): void {
    for (const event of SFX_EVENTS) {
      const unsub = eventBus.on(event, () => {
        if (!this.started) return;
        const now = performance.now();
        const last = this.lastPlayTime.get(event) ?? 0;
        if (now - last < RATE_LIMIT_MS) return;
        this.lastPlayTime.set(event, now);
        playSfx(this.synth, event);
      });
      this.unsubscribers.push(unsub);
    }

    // Start audio on first user gesture (browser autoplay policy)
    this.gestureHandler = () => {
      if (this.started) return;
      this.started = true;
      this.loop.start();
    };
    document.addEventListener('pointerdown', this.gestureHandler, { once: false });
    document.addEventListener('keydown', this.gestureHandler, { once: false });
  }

  toggleMute(): boolean {
    const newMuted = !this.synth.muted;
    this.synth.setMuted(newMuted);
    return newMuted;
  }

  get muted(): boolean {
    return this.synth.muted;
  }

  get sfxVolume(): number {
    return this.synth.sfxVolume;
  }

  get musicVolume(): number {
    return this.synth.musicVolumeProp;
  }

  setSfxVolume(v: number): void {
    this.synth.setSfxVolume(v);
  }

  setMusicVolume(v: number): void {
    this.synth.setMusicVolume(v);
  }

  destroy(): void {
    for (const unsub of this.unsubscribers) unsub();
    this.unsubscribers = [];
    if (this.gestureHandler) {
      document.removeEventListener('pointerdown', this.gestureHandler);
      document.removeEventListener('keydown', this.gestureHandler);
      this.gestureHandler = null;
    }
    this.loop.destroy();
    this.synth.destroy();
  }
}
