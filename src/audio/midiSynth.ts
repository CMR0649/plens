import {
  midiToFrequency,
  SYNTH_ADSR,
  SYNTH_OSCILLATOR,
  velocityToPeak,
} from "./synthConfig";

interface Voice {
  oscillator: OscillatorNode;
  gain: GainNode;
  endTime: number;
}

const VOICE_COUNT = 16;

/** 固定声部池；振荡器常驻，用包络门控，避免每个音符重建节点。 */
export class MidiSynth {
  private readonly context: AudioContext;
  private readonly voices: Voice[] = [];

  constructor(context: AudioContext, destination: AudioNode) {
    this.context = context;

    for (let index = 0; index < VOICE_COUNT; index += 1) {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = SYNTH_OSCILLATOR;
      oscillator.frequency.value = 440;
      gain.gain.value = 0.0001;
      oscillator.connect(gain).connect(destination);
      oscillator.start();
      this.voices.push({ oscillator, gain, endTime: 0 });
    }
  }

  private takeVoice(time: number): Voice {
    let selected = this.voices[0];
    let earliest = Number.POSITIVE_INFINITY;

    for (const voice of this.voices) {
      if (voice.endTime <= time) {
        return voice;
      }

      if (voice.endTime < earliest) {
        earliest = voice.endTime;
        selected = voice;
      }
    }

    return selected;
  }

  noteOn(
    midi: number,
    velocity: number,
    time: number,
    durationSeconds: number,
  ): void {
    const duration = Math.max(0.03, durationSeconds);
    const voice = this.takeVoice(time);
    const peak = velocityToPeak(velocity);
    const attackEnd = time + SYNTH_ADSR.attack;
    const decayEnd = attackEnd + SYNTH_ADSR.decay;
    const releaseStart = Math.max(
      decayEnd,
      time + duration - SYNTH_ADSR.release,
    );

    voice.oscillator.frequency.cancelScheduledValues(time);
    voice.oscillator.frequency.setValueAtTime(midiToFrequency(midi), time);

    const envelope = voice.gain.gain;
    envelope.cancelScheduledValues(time);
    envelope.setValueAtTime(0.0001, time);
    envelope.exponentialRampToValueAtTime(peak, attackEnd);
    envelope.exponentialRampToValueAtTime(peak * SYNTH_ADSR.sustain, decayEnd);
    envelope.setValueAtTime(peak * SYNTH_ADSR.sustain, releaseStart);
    envelope.exponentialRampToValueAtTime(0.0001, time + duration);
    voice.endTime = time + duration;
  }

  allNotesOff(): void {
    const now = this.context.currentTime;

    for (const voice of this.voices) {
      const envelope = voice.gain.gain;
      envelope.cancelScheduledValues(now);
      envelope.setValueAtTime(Math.max(0.0001, envelope.value), now);
      envelope.linearRampToValueAtTime(0.0001, now + 0.005);
      voice.endTime = 0;
    }
  }

  dispose(): void {
    for (const voice of this.voices) {
      try {
        voice.oscillator.stop();
      } catch {
        // 已停止的振荡器忽略。
      }
      voice.oscillator.disconnect();
      voice.gain.disconnect();
    }
    this.voices.length = 0;
  }
}
