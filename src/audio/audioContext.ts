let audioContext: AudioContext | null = null;
let masterGain: GainNode | null = null;
let analyser: AnalyserNode | null = null;
const audioBuffers = new Map<string, AudioBuffer>();

export function getAudioContext(): AudioContext {
  if (!audioContext) {
    audioContext = new AudioContext();
    masterGain = audioContext.createGain();
    masterGain.gain.value = 1;
    analyser = audioContext.createAnalyser();
    analyser.fftSize = 1024;
    analyser.smoothingTimeConstant = 0.8;
    masterGain.connect(analyser);
    analyser.connect(audioContext.destination);
  }

  if (audioContext.state === "suspended") {
    void audioContext.resume();
  }

  return audioContext;
}

export function getMasterGain(): GainNode {
  getAudioContext();
  return masterGain as GainNode;
}

export function getAnalyser(): AnalyserNode | null {
  return analyser;
}

export function cacheAudioBuffer(hash: string, buffer: AudioBuffer): void {
  audioBuffers.set(hash, buffer);
}

export function getCachedAudioBuffer(hash: string): AudioBuffer | null {
  return audioBuffers.get(hash) ?? null;
}
