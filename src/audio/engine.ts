import type { Project, Track } from "../types";
import { useProjectStore } from "../state/projectStore";
import { useUiStore } from "../state/uiStore";
import { secondsToTick, tickToSeconds, ticksPerBar, ticksPerBeat } from "../editor/time";
import { getAnalyser, getAudioContext, getCachedAudioBuffer, getMasterGain } from "./audioContext";
import { MidiSynth } from "./midiSynth";

const LOOKAHEAD_SECONDS = 0.1;
const SCHEDULER_INTERVAL_MS = 25;
const GAIN_RAMP_SECONDS = 0.005;
const STOP_DELAY_MS = 12;
const RESTART_DELAY_MS = 20;

interface TrackGraph {
  gain: GainNode;
  panner: StereoPannerNode;
  splitter?: ChannelSplitterNode;
  analyserLeft?: AnalyserNode;
  analyserRight?: AnalyserNode;
  synth?: MidiSynth;
}

export interface MeterLevel {
  left: number;
  right: number;
}

function peakDb(data: Float32Array): number {
  let peak = 0;
  for (const value of data) {
    const absolute = Math.abs(value);
    if (absolute > peak) {
      peak = absolute;
    }
  }
  return peak > 0.000001 ? 20 * Math.log10(peak) : -60;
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
  private meterSink: GainNode | null = null;
  private graphs = new Map<string, TrackGraph>();
  private sources = new Map<string, AudioBufferSourceNode>();
  private scheduledNotes = new Map<string, number>();
  private scheduledBeats = new Map<string, number>();
  private intervalId: number | null = null;
  private rafId: number | null = null;
  private restartTimer: number | null = null;
  private playing = false;
  private starting = false;
  private startSeconds = 0;
  private startContextTime = 0;
  private lastStartTick = 0;

  constructor() {
    useProjectStore.subscribe((state, previous) => {
      if (!this.context) {
        return;
      }

      this.syncGraph(state.project);

      if (
        state.project.tempoMap !== previous.project.tempoMap ||
        state.project.ppq !== previous.project.ppq
      ) {
        this.onTempoMapChanged(state.project, previous.project);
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
        const splitter = this.context.createChannelSplitter(2);
        const analyserLeft = this.context.createAnalyser();
        const analyserRight = this.context.createAnalyser();
        analyserLeft.fftSize = 256;
        analyserRight.fftSize = 256;
        if (!this.meterSink) {
          this.meterSink = this.context.createGain();
          this.meterSink.gain.value = 0;
          this.meterSink.connect(this.master);
        }
        gain.connect(panner);
        panner.connect(this.master);
        panner.connect(splitter);
        splitter.connect(analyserLeft, 0);
        splitter.connect(analyserRight, 1);
        analyserLeft.connect(this.meterSink);
        analyserRight.connect(this.meterSink);
        graph = {
          gain,
          panner,
          splitter,
          analyserLeft,
          analyserRight,
        };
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
      graph.splitter?.disconnect();
      graph.analyserLeft?.disconnect();
      graph.analyserRight?.disconnect();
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

  private timelineAt(now = this.context?.currentTime ?? 0): {
    tick: number;
    seconds: number;
    continuousTick: number;
    continuousSeconds: number;
  } {
    const project = useProjectStore.getState().project;
    const ui = useUiStore.getState();
    const elapsed = Math.max(0, now - this.startContextTime);
    const continuousSeconds = this.startSeconds + elapsed;
    const continuousTick = secondsToTick(
      continuousSeconds,
      project.ppq,
      project.tempoMap,
    );
    let tick = continuousTick;

    if (ui.loopEnabled && ui.loopEndTick > ui.loopStartTick) {
      const length = ui.loopEndTick - ui.loopStartTick;

      if (tick >= ui.loopEndTick) {
        tick = ui.loopStartTick + ((tick - ui.loopStartTick) % length);
      }
    }

    return {
      tick,
      seconds: tickToSeconds(tick, project.ppq, project.tempoMap),
      continuousTick,
      continuousSeconds,
    };
  }

  private currentPosition(now = this.context?.currentTime ?? 0): number {
    return this.timelineAt(now).tick;
  }

  private timelineEndTick(project: Project): number {
    const end = this.projectEndTick(project);
    return end > 0
      ? end
      : ticksPerBar(project.ppq, project.timeSignature);
  }

  private projectEndTick(project: Project): number {
    let end = 0;

    for (const track of project.tracks) {
      if (track.kind === "midi") {
        for (const note of track.notes) {
          end = Math.max(end, note.startTick + note.durationTick);
        }
      } else if (track.audio) {
        const startSeconds = tickToSeconds(
          track.offsetTick ?? 0,
          project.ppq,
          project.tempoMap,
        );
        const endTick = secondsToTick(
          startSeconds + track.audio.durationSeconds,
          project.ppq,
          project.tempoMap,
        );
        end = Math.max(end, endTick);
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
    const ppq = project.ppq;
    const tempoMap = project.tempoMap;
    const looping = ui.loopEnabled && ui.loopEndTick > ui.loopStartTick;
    const currentSeconds = tickToSeconds(positionTick, ppq, tempoMap);
    const loopStartSeconds = tickToSeconds(ui.loopStartTick, ppq, tempoMap);
    const loopEndSeconds = tickToSeconds(ui.loopEndTick, ppq, tempoMap);

    for (const track of project.tracks) {
      if (track.kind !== "audio" || !track.audio) {
        continue;
      }

      const buffer = getCachedAudioBuffer(track.audio.hash);
      const graph = this.graphs.get(track.id);
      if (!buffer || !graph) {
        continue;
      }

      const audioStartSeconds = tickToSeconds(
        track.offsetTick ?? 0,
        ppq,
        tempoMap,
      );
      const audioEndSeconds =
        audioStartSeconds + track.audio.durationSeconds;
      if (audioEndSeconds <= audioStartSeconds) {
        continue;
      }

      const source = this.context.createBufferSource();
      source.buffer = buffer;
      source.connect(graph.gain);

      let startDelaySeconds = 0;
      let bufferOffsetSeconds = 0;

      if (looping) {
        const activeStartSeconds = Math.max(
          loopStartSeconds,
          audioStartSeconds,
        );
        const activeEndSeconds = Math.min(
          loopEndSeconds,
          audioEndSeconds,
        );
        if (activeEndSeconds - activeStartSeconds < 0.005) {
          source.disconnect();
          continue;
        }

        let sourceStartSeconds = currentSeconds;

        if (sourceStartSeconds < activeStartSeconds) {
          startDelaySeconds = activeStartSeconds - sourceStartSeconds;
          sourceStartSeconds = activeStartSeconds;
        } else if (sourceStartSeconds >= activeEndSeconds) {
          startDelaySeconds =
            loopEndSeconds -
            sourceStartSeconds +
            (activeStartSeconds - loopStartSeconds);
          sourceStartSeconds = activeStartSeconds;
        }

        source.loop = true;
        source.loopStart = Math.max(
          0,
          activeStartSeconds - audioStartSeconds,
        );
        source.loopEnd = Math.min(
          buffer.duration,
          activeEndSeconds - audioStartSeconds,
        );
        if (source.loopEnd - source.loopStart < 0.005) {
          source.disconnect();
          continue;
        }
        bufferOffsetSeconds = Math.max(
          0,
          sourceStartSeconds - audioStartSeconds,
        );
      } else {
        if (currentSeconds >= audioEndSeconds) {
          source.disconnect();
          continue;
        }

        if (currentSeconds < audioStartSeconds) {
          startDelaySeconds = audioStartSeconds - currentSeconds;
          bufferOffsetSeconds = 0;
        } else {
          startDelaySeconds = 0;
          bufferOffsetSeconds = Math.max(
            0,
            currentSeconds - audioStartSeconds,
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

  getMeterLevels(): Map<string, MeterLevel> {
    const levels = new Map<string, MeterLevel>();
    for (const [id, graph] of this.graphs) {
      if (!graph.analyserLeft || !graph.analyserRight) {
        continue;
      }
      const leftData = new Float32Array(graph.analyserLeft.fftSize);
      const rightData = new Float32Array(graph.analyserRight.fftSize);
      graph.analyserLeft.getFloatTimeDomainData(leftData);
      graph.analyserRight.getFloatTimeDomainData(rightData);
      levels.set(id, {
        left: peakDb(leftData),
        right: peakDb(rightData),
      });
    }
    return levels;
  }

  getMasterMeter(): MeterLevel {
    const analyser = getAnalyser();
    if (!analyser) {
      return { left: -60, right: -60 };
    }
    const data = new Float32Array(analyser.fftSize);
    analyser.getFloatTimeDomainData(data);
    const level = peakDb(data);
    return { left: level, right: level };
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
    currentSeconds: number,
    contextBase: number,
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
    const regionEnd = looping ? loopEnd : this.timelineEndTick(project);
    const firstBeat = Math.ceil(regionStart / beatTicks) * beatTicks;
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

      const time =
        contextBase +
        (tickToSeconds(occurrence, project.ppq, project.tempoMap) -
          currentSeconds);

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
    const contextBase = Math.max(now, this.startContextTime);
    const timeline = this.timelineAt(contextBase);
    const continuousTick = timeline.continuousTick;
    const currentSeconds = timeline.continuousSeconds;
    const windowEndTick = secondsToTick(
      currentSeconds + LOOKAHEAD_SECONDS,
      project.ppq,
      project.tempoMap,
    );
    const looping = ui.loopEnabled && ui.loopEndTick > ui.loopStartTick;
    const loopLen = ui.loopEndTick - ui.loopStartTick;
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

        const time =
          contextBase +
          (tickToSeconds(occurrence, project.ppq, project.tempoMap) -
            currentSeconds);

        if (time < now - 0.01) {
          continue;
        }

        const durationSeconds =
          tickToSeconds(
            occurrence + note.durationTick,
            project.ppq,
            project.tempoMap,
          ) -
          tickToSeconds(occurrence, project.ppq, project.tempoMap);

        synth.noteOn(
          note.midi,
          note.velocity,
          Math.max(now, time),
          Math.max(0.01, durationSeconds),
        );
        this.scheduledNotes.set(key, occurrence);
      }
    }

    this.scheduleMetronome(
      project,
      continuousTick,
      windowEndTick,
      looping,
      currentSeconds,
      contextBase,
    );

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
      const end = this.timelineEndTick(useProjectStore.getState().project);

      if (position >= end) {
        this.pause();
        ui.setPlayheadTick(end);
        return;
      }
    }

    this.rafId = requestAnimationFrame(this.updatePlayhead);
  };

  play(): void {
    if (this.playing || this.starting) {
      return;
    }

    if (!this.ensureContext() || !this.context || !this.master) {
      return;
    }

    const context = this.context;

    if (context.state === "suspended" || context.state === "interrupted") {
      this.starting = true;
      void context
        .resume()
        .then(() => {
          this.starting = false;
          if (context.state !== "running") {
            useUiStore
              .getState()
              .setErrorMessage("音频上下文无法启动，请检查系统音频设备");
            return;
          }
          this.beginPlayback();
        })
        .catch((error: unknown) => {
          this.starting = false;
          useUiStore
            .getState()
            .setErrorMessage(
              `音频上下文启动失败：${error instanceof Error ? error.message : String(error)}`,
            );
        });
      return;
    }

    this.beginPlayback();
  }

  private beginPlayback(): void {
    if (this.playing || !this.context) {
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
      const end = this.timelineEndTick(project);

      if (position >= end) {
        position = 0;
      }
    }

    this.lastStartTick = position;
    this.startSeconds = tickToSeconds(
      position,
      project.ppq,
      project.tempoMap,
    );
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

  getLastStartTick(): number {
    return this.lastStartTick;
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
    const ui = useUiStore.getState();
    ui.setIsPlaying(false);

    if (ui.pauseBehavior === "none") {
      ui.setPlayheadTick(position);
      return;
    }

    ui.setPlayheadTick(this.lastStartTick);
    if (ui.pauseBehavior === "startAndView") {
      const visibleTicks = Math.max(
        1,
        (window.innerWidth - 78) / ui.viewport.pixelsPerTick,
      );
      ui.setViewport({
        ...ui.viewport,
        scrollX: Math.max(0, this.lastStartTick - visibleTicks * 0.15),
      });
    }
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

  private onTempoMapChanged(project: Project, previous: Project): void {
    if (!this.playing || !this.context) {
      return;
    }

    const now = this.context.currentTime;
    const ui = useUiStore.getState();
    const elapsed = Math.max(0, now - this.startContextTime);
    let tick = secondsToTick(
      this.startSeconds + elapsed,
      previous.ppq,
      previous.tempoMap,
    );

    if (ui.loopEnabled && ui.loopEndTick > ui.loopStartTick) {
      const length = ui.loopEndTick - ui.loopStartTick;

      if (tick >= ui.loopEndTick) {
        tick = ui.loopStartTick + ((tick - ui.loopStartTick) % length);
      }
    }

    this.startContextTime = now;
    this.startSeconds = tickToSeconds(tick, project.ppq, project.tempoMap);
    this.scheduledNotes.clear();
    this.scheduledBeats.clear();
    ui.setPlayheadTick(tick);
  }

}

export const audioEngine = new AudioEngine();
