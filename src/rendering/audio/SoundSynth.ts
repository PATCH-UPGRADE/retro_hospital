export interface Note {
  freq: number;
  duration: number;
  type?: OscillatorType;
  volume?: number;
}

export class SoundSynth {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private _sfxGain: GainNode | null = null;
  private _musicGain: GainNode | null = null;
  private _sfxVolume = 0.3;
  private _musicVolume = 0.15;
  private _muted = false;

  private ensureContext(): AudioContext {
    if (!this.ctx) {
      this.ctx = new AudioContext();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this._muted ? 0 : 1;
      this.masterGain.connect(this.ctx.destination);

      this._sfxGain = this.ctx.createGain();
      this._sfxGain.gain.value = this._sfxVolume;
      this._sfxGain.connect(this.masterGain);

      this._musicGain = this.ctx.createGain();
      this._musicGain.gain.value = this._musicVolume;
      this._musicGain.connect(this.masterGain);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
    return this.ctx;
  }

  get audioContext(): AudioContext | null {
    return this.ctx;
  }

  /** The gain node SFX should connect to */
  get sfxGain(): GainNode {
    this.ensureContext();
    return this._sfxGain!;
  }

  /** The gain node music should connect to */
  get musicGain(): GainNode {
    this.ensureContext();
    return this._musicGain!;
  }

  playTone(freq: number, duration: number, type: OscillatorType = 'square', volume = 1): void {
    const ctx = this.ensureContext();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.value = freq;
    gain.gain.value = volume;

    osc.connect(gain);
    gain.connect(this._sfxGain!);

    const now = ctx.currentTime;
    osc.start(now);
    gain.gain.setValueAtTime(volume, now + duration - 0.01);
    gain.gain.linearRampToValueAtTime(0, now + duration);
    osc.stop(now + duration + 0.01);
  }

  playNoise(duration: number, volume = 0.3): void {
    const ctx = this.ensureContext();
    const bufferSize = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const gain = ctx.createGain();
    gain.gain.value = volume;

    source.connect(gain);
    gain.connect(this._sfxGain!);

    const now = ctx.currentTime;
    source.start(now);
    gain.gain.setValueAtTime(volume, now + duration - 0.01);
    gain.gain.linearRampToValueAtTime(0, now + duration);
  }

  playSequence(notes: Note[], _tempo = 120): void {
    const ctx = this.ensureContext();
    let offset = ctx.currentTime;

    for (const note of notes) {
      const dur = note.duration / 1000; // ms to seconds
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const vol = note.volume ?? 0.5;

      osc.type = note.type ?? 'square';
      osc.frequency.value = note.freq;
      gain.gain.value = vol;

      osc.connect(gain);
      gain.connect(this._sfxGain!);

      osc.start(offset);
      gain.gain.setValueAtTime(vol, offset + dur - 0.01);
      gain.gain.linearRampToValueAtTime(0, offset + dur);
      osc.stop(offset + dur + 0.01);

      offset += dur;
    }
  }

  playFreqSweep(startFreq: number, endFreq: number, duration: number, type: OscillatorType = 'square', volume = 0.4): void {
    const ctx = this.ensureContext();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.value = startFreq;
    gain.gain.value = volume;

    osc.connect(gain);
    gain.connect(this._sfxGain!);

    const now = ctx.currentTime;
    const dur = duration / 1000;
    osc.frequency.linearRampToValueAtTime(endFreq, now + dur);
    osc.start(now);
    gain.gain.setValueAtTime(volume, now + dur - 0.01);
    gain.gain.linearRampToValueAtTime(0, now + dur);
    osc.stop(now + dur + 0.01);
  }

  setSfxVolume(v: number): void {
    this._sfxVolume = Math.max(0, Math.min(1, v));
    if (this._sfxGain) {
      this._sfxGain.gain.value = this._sfxVolume;
    }
  }

  setMusicVolume(v: number): void {
    this._musicVolume = Math.max(0, Math.min(1, v));
    if (this._musicGain) {
      this._musicGain.gain.value = this._musicVolume;
    }
  }

  get sfxVolume(): number {
    return this._sfxVolume;
  }

  get musicVolumeProp(): number {
    return this._musicVolume;
  }

  setMuted(muted: boolean): void {
    this._muted = muted;
    if (this.masterGain) {
      this.masterGain.gain.value = muted ? 0 : 1;
    }
  }

  get muted(): boolean {
    return this._muted;
  }

  destroy(): void {
    if (this.ctx) {
      this.ctx.close();
      this.ctx = null;
      this.masterGain = null;
      this._sfxGain = null;
      this._musicGain = null;
    }
  }
}
