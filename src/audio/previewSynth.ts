let context: AudioContext | null = null;

function getContext(): AudioContext | null {
  if (typeof window === "undefined") {
    return null;
  }

  if (!context) {
    context = new AudioContext();
  }

  if (context.state === "suspended") {
    void context.resume();
  }

  return context;
}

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
  const audio = getContext();

  if (!audio) {
    return;
  }

  const now = audio.currentTime;
  const duration = Math.min(1.2, Math.max(0.05, durationMs / 1000));
  const frequency = 440 * 2 ** ((midi - 69) / 12);
  const peak = 0.035 + (Math.min(127, Math.max(1, velocity)) / 127) * 0.11;

  const master = audio.createGain();
  master.gain.setValueAtTime(0.0001, now);
  master.gain.exponentialRampToValueAtTime(peak, now + 0.008);
  master.gain.exponentialRampToValueAtTime(peak * 0.62, now + 0.045);
  master.gain.setValueAtTime(peak * 0.62, now + duration * 0.72);
  master.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  master.connect(audio.destination);

  const primary = audio.createOscillator();
  primary.type = "triangle";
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
