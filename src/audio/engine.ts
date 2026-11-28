import type { Project, Track } from "../types";
import { useProjectStore } from "../state/projectStore";
import { useUiStore } from "../state/uiStore";
import { ticksPerBeat } from "../editor/time";
import { getAudioContext, getCachedAudioBuffer, getMasterGain } from "./audioContext";
import { MidiSynth } from "./midiSynth";

const LOOKAHEAD_SECONDS = 0.1;
const SCHEDULER_INTERVAL_MS = 25;
const GAIN_RAMP_SECONDS = 0.005;
const STOP_DELAY_MS = 12;
const RESTART_DELAY_MS = 20;

interface TrackGraph {
  gain: GainNode;
  panner: StereoPannerNode;
  synth?: MidiSynth;
}

interface OccurrenceOptions {
  continuousTick: number;
  windowEndTick: number;
  loopStart: number;
  loopEnd: number;
  loopLen: number;
  looping: boolean;
}

function occurrenceForTick(tick: number, options: OccurrenceOptions): number | null {
  const { continuousTick, windowEndTick, loopStart, loopEnd, loopLen, looping } =
    options;

  if (!looping) {
    return tick >= continuousTick && tick <= windowEndTick ? tick : null;
  }

  if (tick < loopStart || tick >= loopEnd) {
    return null;
  }

  const cycle = Math.floor((continuousTick - loopStart) / loopLen);
  let occurrence = tick + Math.max(0, cycle) * loopLen;

  if (occurrence < continuousTick) {
    occurrence += loopLen;
  }

  return occurrence <= windowEndTick ? occurrence : null;
}

class AudioEngine {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private graphs = new Map<string, TrackGraph>();
  private sources = new Map<string, AudioBufferSourceNode>();
  private scheduledNotes = new Map<string, number>();
  private scheduledBeats = new Map<string, number>();
  private intervalId: number | null = null;
  private rafId: number | null = null;
  private restartTimer: number | null = null;
  private playing = false;
  private startTick = 0;
  private startContextTime = 0;
  private lastBpm = 120;

  constructor() {
    useProjectStore.subscribe((state, previous) => {
      if (!this.context) {
        return;
      }

      this.syncGraph(state.project);

      if (state.project.bpm !== previous.project.bpm) {
        this.onBpmChanged(state.project, previous.project.bpm);
      }
    });
  }

  private ensureContext(): boolean {
    if (!this.context) {
      this.context = getAudioContext();
      this.master = getMasterGain();
      this.master.gain.value = 0.0001;
      this.syncGraph(useProjectStore.getState().project);
    }

    return Boolean(this.context && this.master);
  }

  private syncGraph(project: Project): void {
    if (!this.context || !this.master) {
      return;
    }

    const now = this.context.currentTime;
    const anySolo = project.tracks.some((track) => track.solo);
    const live = new Set<string>();

    for (const track of project.tracks) {
      live.add(track.id);
      let graph = this.graphs.get(track.id);

      if (!graph) {
        const gain = this.context.createGain();
        const panner = this.context.createStereoPanner();
        gain.connect(panner);
        panner.connect(this.master);
        graph = { gain, panner };
        this.graphs.set(track.id, graph);
        gain.gain.value = track.gain * this.audibleFactor(track, anySolo);
        panner.pan.value = track.pan;
      }

      if (track.kind === "midi" && !graph.synth) {
        graph.synth = new MidiSynth(this.context, graph.gain);
      }

      if (track.kind === "audio" && graph.synth) {
        graph.synth.dispose();
        graph.synth = undefined;
      }

      const targetGain = track.gain * this.audibleFactor(track, anySolo);
      graph.gain.gain.cancelScheduledValues(now);
      graph.gain.gain.setValueAtTime(
        Math.max(0.0001, graph.gain.gain.value),
        now,
      );
      graph.gain.gain.linearRampToValueAtTime(
        targetGain,
        now + GAIN_RAMP_SECONDS,
      );
      graph.panner.pan.cancelScheduledValues(now);
      graph.panner.pan.setValueAtTime(graph.panner.pan.value, now);
      graph.panner.pan.linearRampToValueAtTime(
        track.pan,
        now + GAIN_RAMP_SECONDS,
      );
    }

    for (const [id, graph] of this.graphs) {
      if (live.has(id)) {
        continue;
      }

      graph.synth?.dispose();
      graph.gain.disconnect();
      graph.panner.disconnect();
      this.graphs.delete(id);
      this.stopSource(id);
    }
  }

  private audibleFactor(track: Track, anySolo: boolean): number {
    if (anySolo) {
      return track.solo ? 1 : 0;
    }

    return track.mute ? 0 : 1;
  }

  private ticksPerSecond(): number {
    const { ppq } = useProjectStore.getState().project;
    return (ppq * this.lastBpm) / 60;
  }

  private currentPosition(now = this.context?.currentTime ?? 0): number {
    const ui = useUiStore.getState();
    let position =
      this.startTick + Math.max(0, now - this.startContextTime) * this.ticksPerSecond();

    if (ui.loopEnabled && ui.loopEndTick > ui.loopStartTick) {
      const length = ui.loopEndTick - ui.loopStartTick;

      if (position >= ui.loopEndTick) {
        position = ui.loopStartTick + ((position - ui.loopStartTick) % length);
      }
    }

    return position;
  }

  private projectEndTick(project: Project): number {
    const tps = this.ticksPerSecond();
    let end = 0;

    for (const track of project.tracks) {
      if (track.kind === "midi") {
        for (const note of track.notes) {
          end = Math.max(end, note.startTick + note.durationTick);
        }
      } else if (track.audio) {
        end = Math.max(
          end,
          (track.offsetTick ?? 0) + track.audio.durationSeconds * tps,
        );
      }
    }

    return end;
  }

  private fadeMaster(target: number, at = this.context?.currentTime ?? 0): void {
    if (!this.master || !this.context) {
      return;
    }

    const gain = this.master.gain;
    gain.cancelScheduledValues(at);
    gain.setValueAtTime(Math.max(0.0001, gain.value), at);
    gain.linearRampToValueAtTime(Math.max(0.0001, target), at + GAIN_RAMP_SECONDS);
  }

  private startAudioSources(atTime: number, positionTick: number): void {
    if (!this.context) {
      return;
    }

    const project = useProjectStore.getState().project;
    const ui = useUiStore.getState();
    const tps = this.ticksPerSecond();
    const looping = ui.loopEnabled && ui.loopEndTick > ui.loopStartTick;

    for (const track of project.tracks) {
      if (track.kind !== "audio" || !track.audio) {
        continue;
      }

      const buffer = getCachedAudioBuffer(track.audio.hash);
      const graph = this.graphs.get(track.id);
      if (!buffer || !graph) {
        continue;
      }

      const audioStart = track.offsetTick ?? 0;
      const audioEnd = audioStart + track.audio.durationSeconds * tps;
      if (audioEnd <= audioStart) {
        continue;
      }

      const source = this.context.createBufferSource();
      source.buffer = buffer;
      source.connect(graph.gain);

      let startDelaySeconds = 0;
      let bufferOffsetSeconds = 0;

      if (looping) {
        const activeStart = Math.max(ui.loopStartTick, audioStart);
        const activeEnd = Math.min(ui.loopEndTick, audioEnd);
        if (activeEnd - activeStart < 1) {
          source.disconnect();
          continue;
        }

        let sourceStartTick = positionTick;

        if (sourceStartTick < activeStart) {
          startDelaySeconds = (activeStart - sourceStartTick) / tps;
          sourceStartTick = activeStart;
        } else if (sourceStartTick >= activeEnd) {
          startDelaySeconds =
            (ui.loopEndTick - sourceStartTick + (activeStart - ui.loopStartTick)) /
            tps;
          sourceStartTick = activeStart;
        }

        source.loop = true;
        source.loopStart = (activeStart - audioStart) / tps;
        source.loopEnd = (activeEnd - audioStart) / tps;
        bufferOffsetSeconds = Math.max(
          0,
          (sourceStartTick - audioStart) / tps,
        );
      } else {
        if (positionTick >= audioEnd) {
          source.disconnect();
          continue;
        }

        if (positionTick < audioStart) {
          startDelaySeconds = (audioStart - positionTick) / tps;
          bufferOffsetSeconds = 0;
        } else {
          startDelaySeconds = 0;
          bufferOffsetSeconds = Math.max(
            0,
            (positionTick - audioStart) / tps,
          );
        }
      }

      bufferOffsetSeconds = Math.min(
        Math.max(0, bufferOffsetSeconds),
        Math.max(0, buffer.duration - 0.001),
      );
      source.start(atTime + startDelaySeconds, bufferOffsetSeconds);
      source.onended = () => {
        source.disconnect();
        if (this.sources.get(track.id) === source) {
          this.sources.delete(track.id);
        }
      };
      this.sources.set(track.id, source);
    }
  }

  private stopSource(trackId: string): void {
    const source = this.sources.get(trackId);

    if (!source) {
      return;
    }

    this.sources.delete(trackId);

    try {
      source.stop();
    } catch {
      // 已停止的 source 忽略。
    }

    source.disconnect();
  }

  private stopAllSources(): void {
    const sources = [...this.sources.values()];
    this.sources.clear();

    window.setTimeout(() => {
      for (const source of sources) {
        try {
          source.stop();
        } catch {
          // 已停止的 source 忽略。
        }
        source.disconnect();
      }
    }, STOP_DELAY_MS);
  }

  private allNotesOff(): void {
    for (const graph of this.graphs.values()) {
      graph.synth?.allNotesOff();
    }
  }

  private clearScheduler(): void {
    if (this.intervalId !== null) {
      window.clearInterval(this.intervalId);
      this.intervalId = null;
    }

    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  private scheduleMetronome(
    project: Project,
    continuousTick: number,
    windowEndTick: number,
    looping: boolean,
  ): void {
    if (!this.context || !this.master) {
      return;
    }

    const ui = useUiStore.getState();

    if (!ui.metronomeEnabled) {
      return;
    }

    const beatTicks = ticksPerBeat(project.ppq, project.timeSignature);
    const loopStart = ui.loopStartTick;
    const loopEnd = ui.loopEndTick;
    const loopLen = loopEnd - loopStart;
    const regionStart = looping ? loopStart : 0;
    const regionEnd = looping ? loopEnd : this.projectEndTick(project);
    const firstBeat = Math.ceil(regionStart / beatTicks) * beatTicks;
    const tps = this.ticksPerSecond();
    const options: OccurrenceOptions = {
      continuousTick,
      windowEndTick,
      loopStart,
      loopEnd,
      loopLen,
      looping,
    };

    for (
      let beat = firstBeat;
      beat < regionEnd;
      beat += beatTicks
    ) {
      const occurrence = occurrenceForTick(beat, options);

      if (occurrence === null) {
        continue;
      }

      const key = `beat:${beat}:${occurrence}`;

      if (this.scheduledBeats.has(key)) {
        continue;
      }

      const time = this.startContextTime + (occurrence - this.startTick) / tps;

      if (time < this.context.currentTime - 0.01) {
        continue;
      }

      const beatIndex = Math.round(beat / beatTicks);
      const accent =
        beatIndex % project.timeSignature.numerator === 0;
      this.click(Math.max(this.context.currentTime, time), accent);
      this.scheduledBeats.set(key, occurrence);
    }
  }

  private click(time: number, accent: boolean): void {
    if (!this.context || !this.master) {
      return;
    }

    const oscillator = this.context.createOscillator();
    const gain = this.context.createGain();
    const volume = useUiStore.getState().metronomeVolume;
    oscillator.type = "sine";
    oscillator.frequency.setValueAtTime(accent ? 1760 : 1180, time);
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(volume * (accent ? 0.16 : 0.1), time + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.035);
    oscillator.connect(gain).connect(this.master);
    oscillator.start(time);
    oscillator.stop(time + 0.04);
  }

  private scheduleTick = (): void => {
    if (!this.playing || !this.context) {
      return;
    }

    const project = useProjectStore.getState().project;
    const ui = useUiStore.getState();
    const now = this.context.currentTime;
    const continuousTick =
      this.startTick + Math.max(0, now - this.startContextTime) * this.ticksPerSecond();
    const windowEndTick =
      continuousTick + LOOKAHEAD_SECONDS * this.ticksPerSecond();
    const looping = ui.loopEnabled && ui.loopEndTick > ui.loopStartTick;
    const loopLen = ui.loopEndTick - ui.loopStartTick;
    const tps = this.ticksPerSecond();
    const options: OccurrenceOptions = {
      continuousTick,
      windowEndTick,
      loopStart: ui.loopStartTick,
      loopEnd: ui.loopEndTick,
      loopLen,
      looping,
    };

    for (const track of project.tracks) {
      if (track.kind !== "midi") {
        continue;
      }

      const synth = this.graphs.get(track.id)?.synth;

      if (!synth) {
        continue;
      }

      for (const note of track.notes) {
        const occurrence = occurrenceForTick(note.startTick, options);

        if (occurrence === null) {
          continue;
        }

        const key = `${note.id}:${occurrence}`;

        if (this.scheduledNotes.has(key)) {
          continue;
        }

        const time = this.startContextTime + (occurrence - this.startTick) / tps;

        if (time < now - 0.01) {
          continue;
        }

        synth.noteOn(
          note.midi,
          note.velocity,
          Math.max(now, time),
          note.durationTick / tps,
        );
        this.scheduledNotes.set(key, occurrence);
      }
    }

    this.scheduleMetronome(project, continuousTick, windowEndTick, looping);

    if (this.scheduledNotes.size > 8000) {
      for (const [key, occurrence] of this.scheduledNotes) {
        if (occurrence < continuousTick - 480) {
          this.scheduledNotes.delete(key);
        }
      }
    }

    if (this.scheduledBeats.size > 8000) {
      for (const [key, occurrence] of this.scheduledBeats) {
        if (occurrence < continuousTick - 480) {
          this.scheduledBeats.delete(key);
        }
      }
    }
  };

  private updatePlayhead = (): void => {
    if (!this.playing || !this.context) {
      return;
    }

    const position = this.currentPosition();
    const ui = useUiStore.getState();
    ui.setPlayheadTick(position);

    if (!(ui.loopEnabled && ui.loopEndTick > ui.loopStartTick)) {
      const end = this.projectEndTick(useProjectStore.getState().project);

      if (end > 0 && position >= end) {
        this.pause();
        ui.setPlayheadTick(end);
        return;
      }
    }

    this.rafId = requestAnimationFrame(this.updatePlayhead);
  };

  play(): void {
    if (this.playing) {
      return;
    }

    if (!this.ensureContext() || !this.context || !this.master) {
      return;
    }

    if (this.restartTimer !== null) {
      window.clearTimeout(this.restartTimer);
      this.restartTimer = null;
    }

    const project = useProjectStore.getState().project;
    const ui = useUiStore.getState();
    const looping = ui.loopEnabled && ui.loopEndTick > ui.loopStartTick;
    let position = ui.playheadTick;

    if (looping) {
      if (position < ui.loopStartTick || position >= ui.loopEndTick) {
        position = ui.loopStartTick;
      }
    } else {
      const end = this.projectEndTick(project);

      if (end <= 0) {
        return;
      }

      if (position >= end) {
        position = 0;
      }
    }

    this.lastBpm = project.bpm;
    this.startTick = position;
    this.startContextTime = this.context.currentTime + 0.03;
    this.scheduledNotes.clear();
    this.scheduledBeats.clear();
    this.playing = true;
    ui.setIsPlaying(true);
    ui.setPlayheadTick(position);
    this.fadeMaster(1, this.context.currentTime);
    this.startAudioSources(this.startContextTime, position);
    this.scheduleTick();

    this.intervalId = window.setInterval(
      this.scheduleTick,
      SCHEDULER_INTERVAL_MS,
    );
    this.rafId = requestAnimationFrame(this.updatePlayhead);
  }

  pause(): void {
    if (this.restartTimer !== null) {
      window.clearTimeout(this.restartTimer);
      this.restartTimer = null;
    }

    if (!this.playing || !this.context) {
      return;
    }

    const position = this.currentPosition();
    this.playing = false;
    this.fadeMaster(0, this.context.currentTime);
    this.clearScheduler();
    this.allNotesOff();
    this.stopAllSources();
    useUiStore.getState().setIsPlaying(false);
    useUiStore.getState().setPlayheadTick(position);
  }

  stop(): void {
    if (this.restartTimer !== null) {
      window.clearTimeout(this.restartTimer);
      this.restartTimer = null;
    }

    if (this.playing && this.context) {
      this.fadeMaster(0, this.context.currentTime);
      this.clearScheduler();
      this.allNotesOff();
      this.stopAllSources();
    }

    this.playing = false;
    useUiStore.getState().setIsPlaying(false);
    useUiStore.getState().setPlayheadTick(0);
  }

  seek(tick: number): void {
    const target = Math.max(0, tick);

    if (!this.playing) {
      useUiStore.getState().setPlayheadTick(target);
      return;
    }

    this.restartAt(target);
  }

  setLoopRegion(startTick: number, endTick: number): void {
    const ui = useUiStore.getState();
    const start = Math.max(0, Math.min(startTick, endTick));
    const end = Math.max(0, Math.max(startTick, endTick));

    if (end - start < 1) {
      return;
    }

    ui.setLoopRegion(start, end);
    ui.setLoopEnabled(true);

    if (this.playing) {
      this.restartAt(start);
    }
  }

  setLoopEnabled(enabled: boolean): void {
    const ui = useUiStore.getState();

    if (enabled && ui.loopEndTick <= ui.loopStartTick) {
      return;
    }

    ui.setLoopEnabled(enabled);

    if (this.playing) {
      const current = this.currentPosition();
      this.restartAt(
        enabled && (current < ui.loopStartTick || current >= ui.loopEndTick)
          ? ui.loopStartTick
          : current,
      );
    }
  }

  toggleLoop(): void {
    const ui = useUiStore.getState();

    if (ui.loopEndTick <= ui.loopStartTick) {
      return;
    }

    this.setLoopEnabled(!ui.loopEnabled);
  }

  private restartAt(tick: number): void {
    if (!this.context) {
      useUiStore.getState().setPlayheadTick(tick);
      return;
    }

    this.fadeMaster(0, this.context.currentTime);
    this.clearScheduler();
    this.allNotesOff();
    this.stopAllSources();
    this.playing = false;
    useUiStore.getState().setIsPlaying(false);
    useUiStore.getState().setPlayheadTick(Math.max(0, tick));

    if (this.restartTimer !== null) {
      window.clearTimeout(this.restartTimer);
    }

    this.restartTimer = window.setTimeout(() => {
      this.restartTimer = null;
      this.play();
    }, RESTART_DELAY_MS);
  }

  private onBpmChanged(project: Project, previousBpm: number): void {
    if (!this.playing || !this.context) {
      this.lastBpm = project.bpm;
      return;
    }

    const now = this.context.currentTime;
    const oldTps = (project.ppq * previousBpm) / 60;
    let position = this.startTick + Math.max(0, now - this.startContextTime) * oldTps;
    const ui = useUiStore.getState();

    if (ui.loopEnabled && ui.loopEndTick > ui.loopStartTick) {
      const length = ui.loopEndTick - ui.loopStartTick;

      if (position >= ui.loopEndTick) {
        position = ui.loopStartTick + ((position - ui.loopStartTick) % length);
      }
    }

    this.startTick = position;
    this.startContextTime = now;
    this.lastBpm = project.bpm;
    useUiStore.getState().setPlayheadTick(position);
  }
}

export const audioEngine = new AudioEngine();
