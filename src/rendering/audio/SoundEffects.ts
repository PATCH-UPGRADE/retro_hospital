import { SoundSynth } from './SoundSynth';

// Note frequencies (equal temperament)
const C4 = 261.63, D4 = 293.66, E4 = 329.63, G4 = 392.00;
const C5 = 523.25, D5 = 587.33, E5 = 659.25, G5 = 783.99;
const A5 = 880.00;
const C6 = 1046.50, E6 = 1318.51;
const C7 = 2093.00;

export type SfxName =
  | 'patient:arrived'
  | 'patient:discharged'
  | 'patient:lwbs'
  | 'patient:medivac'
  | 'patient:diverted'
  | 'cyber:activated'
  | 'cyber:resolved'
  | 'downtime:activated'
  | 'downtime:deactivated'
  | 'exercise:inject_triggered'
  | 'exercise:completed'
  | 'pharmacy:dispensed';

type SfxRecipe = (synth: SoundSynth) => void;

const recipes: Record<SfxName, SfxRecipe> = {
  'patient:arrived': (synth) => {
    // Rising 3-note arpeggio
    synth.playSequence([
      { freq: C5, duration: 80, type: 'square', volume: 0.3 },
      { freq: E5, duration: 80, type: 'square', volume: 0.3 },
      { freq: G5, duration: 80, type: 'square', volume: 0.3 },
    ]);
  },

  'patient:discharged': (synth) => {
    // Happy 4-note major arpeggio
    synth.playSequence([
      { freq: C5, duration: 60, type: 'square', volume: 0.3 },
      { freq: E5, duration: 60, type: 'square', volume: 0.3 },
      { freq: G5, duration: 60, type: 'square', volume: 0.3 },
      { freq: C6, duration: 90, type: 'square', volume: 0.3 },
    ]);
  },

  'patient:lwbs': (synth) => {
    // Sad descending 2-note
    synth.playSequence([
      { freq: E4, duration: 150, type: 'triangle', volume: 0.35 },
      { freq: C4, duration: 200, type: 'triangle', volume: 0.3 },
    ]);
  },

  'patient:medivac': (synth) => {
    // Urgent siren sweep
    synth.playFreqSweep(400, 800, 200, 'square', 0.3);
    setTimeout(() => synth.playFreqSweep(800, 400, 200, 'square', 0.3), 200);
  },

  'patient:diverted': (synth) => {
    // Low warning buzz
    synth.playSequence([
      { freq: 200, duration: 200, type: 'square', volume: 0.25 },
      { freq: 150, duration: 200, type: 'square', volume: 0.25 },
    ]);
  },

  'cyber:activated': (synth) => {
    // Alarm klaxon — 3 alternating pulses
    synth.playSequence([
      { freq: 800, duration: 100, type: 'square', volume: 0.35 },
      { freq: 600, duration: 100, type: 'square', volume: 0.35 },
      { freq: 800, duration: 100, type: 'square', volume: 0.35 },
      { freq: 600, duration: 100, type: 'square', volume: 0.35 },
      { freq: 800, duration: 100, type: 'square', volume: 0.35 },
      { freq: 600, duration: 100, type: 'square', volume: 0.35 },
    ]);
  },

  'cyber:resolved': (synth) => {
    // Relief fanfare — rising major sweep
    synth.playSequence([
      { freq: C5, duration: 80, type: 'triangle', volume: 0.3 },
      { freq: E5, duration: 80, type: 'triangle', volume: 0.3 },
      { freq: G5, duration: 80, type: 'triangle', volume: 0.3 },
      { freq: C6, duration: 150, type: 'triangle', volume: 0.35 },
    ]);
  },

  'downtime:activated': (synth) => {
    // System failure — descending 3-tone
    synth.playSequence([
      { freq: G4, duration: 120, type: 'sawtooth', volume: 0.25 },
      { freq: D4, duration: 120, type: 'sawtooth', volume: 0.25 },
      { freq: C4, duration: 180, type: 'sawtooth', volume: 0.25 },
    ]);
  },

  'downtime:deactivated': (synth) => {
    // System restore — ascending 3-tone
    synth.playSequence([
      { freq: C4, duration: 120, type: 'triangle', volume: 0.3 },
      { freq: D4, duration: 120, type: 'triangle', volume: 0.3 },
      { freq: G4, duration: 180, type: 'triangle', volume: 0.3 },
    ]);
  },

  'exercise:inject_triggered': (synth) => {
    // Alert chime — 2 high pings
    synth.playSequence([
      { freq: E6, duration: 80, type: 'square', volume: 0.3 },
      { freq: 0.01, duration: 70, type: 'square', volume: 0 }, // gap
      { freq: E6, duration: 80, type: 'square', volume: 0.3 },
    ]);
  },

  'exercise:completed': (synth) => {
    // Victory jingle — 6-note ascending scale
    synth.playSequence([
      { freq: C5, duration: 80, type: 'triangle', volume: 0.3 },
      { freq: D5, duration: 80, type: 'triangle', volume: 0.3 },
      { freq: E5, duration: 80, type: 'triangle', volume: 0.3 },
      { freq: G5, duration: 80, type: 'triangle', volume: 0.3 },
      { freq: A5, duration: 80, type: 'triangle', volume: 0.3 },
      { freq: C6, duration: 150, type: 'triangle', volume: 0.35 },
    ]);
  },

  'pharmacy:dispensed': (synth) => {
    // Register ding — single high ping
    synth.playTone(C7, 0.08, 'triangle', 0.3);
  },
};

export function playSfx(synth: SoundSynth, name: SfxName): void {
  const recipe = recipes[name];
  if (recipe) recipe(synth);
}
