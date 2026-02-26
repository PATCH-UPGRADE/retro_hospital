import { SoundSynth } from './SoundSynth';

const MUSIC_URL = '/whole_hospital_simulator.mp3';

export class ChiptuneLoop {
  private synth: SoundSynth;
  private audio: HTMLAudioElement | null = null;
  private sourceNode: MediaElementAudioSourceNode | null = null;
  private _playing = false;

  constructor(synth: SoundSynth) {
    this.synth = synth;
  }

  get isPlaying(): boolean {
    return this._playing;
  }

  start(): void {
    if (this._playing) return;
    this._playing = true;

    if (!this.audio) {
      this.audio = new Audio(MUSIC_URL);
      this.audio.loop = true;

      // Route through the synth's music gain node for volume control
      const musicGain = this.synth.musicGain;
      const ctx = this.synth.audioContext!;
      this.sourceNode = ctx.createMediaElementSource(this.audio);
      this.sourceNode.connect(musicGain);
    }

    this.audio.play().catch(() => {
      // Autoplay blocked — will retry on next user gesture
      this._playing = false;
    });
  }

  stop(): void {
    this._playing = false;
    if (this.audio) {
      this.audio.pause();
    }
  }

  destroy(): void {
    this.stop();
    if (this.sourceNode) {
      this.sourceNode.disconnect();
      this.sourceNode = null;
    }
    if (this.audio) {
      this.audio.src = '';
      this.audio = null;
    }
  }
}
