export const SYNTH_OSCILLATOR: OscillatorType = "triangle";

export const SYNTH_ADSR = {
  attack: 0.006,
  decay: 0.045,
  sustain: 0.66,
  release: 0.08,
};

export function midiToFrequency(midi: number): number {
  return 440 * 2 ** ((midi - 69) / 12);
}

export function velocityToPeak(velocity: number): number {
  const normalized = Math.min(127, Math.max(1, velocity)) / 127;
  return 0.025 + normalized * 0.11;
}
