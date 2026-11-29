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

interface SustainedPreview {
  master: GainNode;
  primary: OscillatorNode;
  sub: OscillatorNode;
  subGain: GainNode;
}

let sustainedPreview: SustainedPreview | null = null;

/** 绘制音符时按住鼠标的持续试听；松开鼠标由 stopPreviewPitch 停止。 */
export function startPreviewPitch(midi: number, velocity = 100): void {
  stopPreviewPitch();

  const audio = getAudioContext();
  const now = audio.currentTime;
  const frequency = midiToFrequency(midi);
  const peak = velocityToPeak(velocity);
  const master = audio.createGain();
  master.gain.setValueAtTime(0.0001, now);
  master.gain.exponentialRampToValueAtTime(peak, now + SYNTH_ADSR.attack);
  master.gain.exponentialRampToValueAtTime(
    peak * SYNTH_ADSR.sustain,
    now + SYNTH_ADSR.decay,
  );
  master.connect(audio.destination);

  const primary = audio.createOscillator();
  primary.type = SYNTH_OSCILLATOR;
  primary.frequency.setValueAtTime(frequency, now);
  primary.connect(master);
  primary.start(now);

  const sub = audio.createOscillator();
  sub.type = "sine";
  sub.frequency.setValueAtTime(frequency / 2, now);
  const subGain = audio.createGain();
  subGain.gain.setValueAtTime(0.24, now);
  sub.connect(subGain).connect(master);
  sub.start(now);

  sustainedPreview = { master, primary, sub, subGain };
}

export function updatePreviewPitch(midi: number): void {
  if (!sustainedPreview) {
    startPreviewPitch(midi);
    return;
  }

  const audio = getAudioContext();
  const now = audio.currentTime;
  const frequency = midiToFrequency(midi);
  sustainedPreview.primary.frequency.setValueAtTime(frequency, now);
  sustainedPreview.sub.frequency.setValueAtTime(frequency / 2, now);
}

export function stopPreviewPitch(): void {
  if (!sustainedPreview) {
    return;
  }

  const audio = getAudioContext();
  const now = audio.currentTime;
  const { master, primary, sub } = sustainedPreview;
  sustainedPreview = null;

  master.gain.cancelScheduledValues(now);
  master.gain.setValueAtTime(Math.max(0.0001, master.gain.value), now);
  master.gain.exponentialRampToValueAtTime(0.0001, now + 0.045);

  primary.stop(now + 0.06);
  sub.stop(now + 0.06);
  window.setTimeout(() => {
    master.disconnect();
    primary.disconnect();
    sub.disconnect();
  }, 100);
}
