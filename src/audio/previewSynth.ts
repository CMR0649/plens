import { getAudioContext } from "./audioContext";
import {
  midiToFrequency,
  SYNTH_ADSR,
  SYNTH_OSCILLATOR,
  velocityToPeak,
} from "./synthConfig";

/**
 * 编辑试听音：Web Audio 振荡器 + 快速 ADSR。
 *
 * 阶段 3 的音频播放会复用同一个 AudioContext。
 */
export function previewPitch(
  midi: number,
  velocity = 100,
  durationMs = 180,
): void {
  const audio = getAudioContext();
  const now = audio.currentTime;
  const duration = Math.min(1.2, Math.max(0.05, durationMs / 1000));
  const frequency = midiToFrequency(midi);
  const peak = velocityToPeak(velocity);

  const master = audio.createGain();
  master.gain.setValueAtTime(0.0001, now);
  master.gain.exponentialRampToValueAtTime(peak, now + SYNTH_ADSR.attack);
  master.gain.exponentialRampToValueAtTime(
    peak * SYNTH_ADSR.sustain,
    now + SYNTH_ADSR.decay,
  );
  master.gain.setValueAtTime(
    peak * SYNTH_ADSR.sustain,
    now + Math.max(SYNTH_ADSR.decay, duration - SYNTH_ADSR.release),
  );
  master.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  master.connect(audio.destination);

  const primary = audio.createOscillator();
  primary.type = SYNTH_OSCILLATOR;
  primary.frequency.setValueAtTime(frequency, now);
  primary.connect(master);
  primary.start(now);
  primary.stop(now + duration + 0.02);

  const sub = audio.createOscillator();
  sub.type = "sine";
  sub.frequency.setValueAtTime(frequency / 2, now);
  const subGain = audio.createGain();
  subGain.gain.setValueAtTime(0.28, now);
  sub.connect(subGain).connect(master);
  sub.start(now);
  sub.stop(now + duration + 0.02);
}
