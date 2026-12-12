import { create } from "zustand";
import { temporal } from "zundo";
import type {
  AudioAssetInfo,
  Note,
  Project,
  TimeSignature,
  Track,
} from "../types";
import { createNoteId } from "../editor/ids";
import { MAX_VELOCITY, MIN_VELOCITY } from "../editor/constants";
import { clamp } from "../editor/geometry";
import { normalizeTempoMap } from "../editor/time";

export const DEFAULT_PPQ = 480;
export const DEFAULT_BPM = 120;

export interface NotePatch {
  midi?: number;
  startTick?: number;
  durationTick?: number;
  velocity?: number;
}

export interface NoteUpdate {
  id: string;
  patch: NotePatch;
}

const DEFAULT_PROJECT: Project = {
  title: "未命名工程",
  ppq: DEFAULT_PPQ,
  tempoMap: [{ tick: 0, bpm: DEFAULT_BPM }],
  timeSignature: { numerator: 4, denominator: 4 },
  tracks: [
    {
      id: "track-1",
      name: "轨道 1",
      color: "var(--track-blue)",
      kind: "midi",
      notes: [],
      gain: 1,
      pan: 0,
      mute: false,
      solo: false,
    },
  ],
};

export function sanitizeNote(note: Note): Note {
  return {
    id: note.id,
    midi: clamp(Math.round(note.midi), 0, 127),
    startTick: Math.max(0, Math.round(note.startTick)),
    durationTick: Math.max(1, Math.round(note.durationTick)),
    velocity: clamp(Math.round(note.velocity), MIN_VELOCITY, MAX_VELOCITY),
  };
}

function patchNote(note: Note, patch: NotePatch): Note {
  return sanitizeNote({ ...note, ...patch });
}

export interface ProjectState {
  project: Project;
  addNotes: (trackId: string, notes: Note[]) => void;
  updateNotes: (trackId: string, updates: NoteUpdate[]) => void;
  deleteNotes: (trackId: string, ids: string[]) => void;
  setTitle: (title: string) => void;
  setTimeSignature: (signature: TimeSignature) => void;
  setBpm: (bpm: number) => void;
  addTempoEvent: (tick: number, bpm: number) => void;
  replaceProject: (project: Project) => void;
  appendTracks: (tracks: Track[]) => void;
  toggleTrackMute: (trackId: string) => void;
  toggleTrackSolo: (trackId: string) => void;
  addAudioTrack: (audio: AudioAssetInfo) => string;
  addEmptyMidiTrack: () => string;
  moveAudioTrack: (trackId: string, deltaTick: number) => void;
  bindAudioTrack: (trackId: string, midiTrackId: string | null) => void;
  setTrackGain: (trackId: string, gain: number) => void;
  setTrackPan: (trackId: string, pan: number) => void;
  setTrackColor: (trackId: string, color: string) => void;
  deleteTrack: (trackId: string) => void;
}

export const useProjectStore = create<ProjectState>()(
  temporal(
    (set) => ({
      project: DEFAULT_PROJECT,
      addNotes: (trackId, notes) =>
        set((state) => ({
          project: {
            ...state.project,
            tracks: state.project.tracks.map((track) =>
              track.id === trackId
                ? { ...track, notes: [...track.notes, ...notes.map(sanitizeNote)] }
                : track,
            ),
          },
        })),
      updateNotes: (trackId, updates) =>
        set((state) => {
          const patchById = new Map(updates.map((update) => [update.id, update.patch]));

          return {
            project: {
              ...state.project,
              tracks: state.project.tracks.map((track) =>
                track.id === trackId
                  ? {
                      ...track,
                      notes: track.notes.map((note) => {
                        const patch = patchById.get(note.id);
                        return patch ? patchNote(note, patch) : note;
                      }),
                    }
                  : track,
              ),
            },
          };
        }),
      deleteNotes: (trackId, ids) =>
        set((state) => {
          const idSet = new Set(ids);

          return {
            project: {
              ...state.project,
              tracks: state.project.tracks.map((track) =>
                track.id === trackId
                  ? { ...track, notes: track.notes.filter((note) => !idSet.has(note.id)) }
                  : track,
              ),
            },
          };
        }),
      setTitle: (title) =>
        set((state) => ({
          project: { ...state.project, title: title.trim() || "未命名工程" },
        })),
      setTimeSignature: (timeSignature) =>
        set((state) => ({
          project: { ...state.project, timeSignature },
        })),
      setBpm: (bpm) =>
        set((state) => {
          const value = clamp(Math.round(bpm), 20, 300);
          const tempoMap = normalizeTempoMap(
            state.project.tempoMap.map((event) =>
              event.tick === 0 ? { ...event, bpm: value } : event,
            ),
          );
          return { project: { ...state.project, tempoMap } };
        }),
      addTempoEvent: (tick, bpm) =>
        set((state) => ({
          project: {
            ...state.project,
            tempoMap: normalizeTempoMap([
              ...state.project.tempoMap,
              { tick: Math.max(0, Math.round(tick)), bpm },
            ]),
          },
        })),
      replaceProject: (project) =>
        set({
          project: {
            ...project,
            title: project.title?.trim() || "未命名工程",
            tempoMap: normalizeTempoMap(project.tempoMap ?? []),
          },
        }),
      appendTracks: (tracks) =>
        set((state) => ({
          project: {
            ...state.project,
            tracks: [...state.project.tracks, ...tracks],
          },
        })),
      toggleTrackMute: (trackId) =>
        set((state) => ({
          project: {
            ...state.project,
            tracks: state.project.tracks.map((track) =>
              track.id === trackId ? { ...track, mute: !track.mute } : track,
            ),
          },
        })),
      toggleTrackSolo: (trackId) =>
        set((state) => ({
          project: {
            ...state.project,
            tracks: state.project.tracks.map((track) =>
              track.id === trackId ? { ...track, solo: !track.solo } : track,
            ),
          },
        })),
      addEmptyMidiTrack: () => {
        const id = `track-${createNoteId()}`;
        let name = "";
        set((state) => {
          const midiCount = state.project.tracks.filter(
            (track) => track.kind === "midi",
          ).length;
          name = `轨道 ${midiCount + 1}`;
          return {
            project: {
              ...state.project,
              tracks: [
                ...state.project.tracks,
                {
                  id,
                  name,
                  color: "var(--track-blue)",
                  kind: "midi",
                  notes: [],
                  gain: 1,
                  pan: 0,
                  mute: false,
                  solo: false,
                },
              ],
            },
          };
        });
        return id;
      },
      addAudioTrack: (audio) => {
        const id = `track-${createNoteId()}`;
        const colors = ["var(--track-blue)"];
        set((state) => ({
          project: {
            ...state.project,
            tracks: [
              ...state.project.tracks,
              {
                id,
                name: audio.name,
                color: colors[state.project.tracks.length % colors.length],
                kind: "audio",
                notes: [],
                audio,
                gain: 1,
                pan: 0,
                mute: false,
                solo: false,
              },
            ],
          },
        }));
        return id;
      },
      moveAudioTrack: (trackId, deltaTick) =>
        set((state) => {
          const audio = state.project.tracks.find(
            (track) => track.id === trackId && track.kind === "audio",
          );

          if (!audio || !Number.isFinite(deltaTick) || deltaTick === 0) {
            return state;
          }

          const bound = audio.boundTrackId
            ? state.project.tracks.find(
                (track) =>
                  track.id === audio.boundTrackId && track.kind === "midi",
              )
            : undefined;
          const minOffset = audio.offsetTick ?? 0;
          let minimumDelta = -minOffset;

          if (bound && bound.notes.length > 0) {
            minimumDelta = Math.max(
              minimumDelta,
              -Math.min(...bound.notes.map((note) => note.startTick)),
            );
          }

          const delta = Math.max(Math.round(deltaTick), minimumDelta);
          if (delta === 0) {
            return state;
          }

          const boundId = bound?.id;
          return {
            project: {
              ...state.project,
              tracks: state.project.tracks.map((track) => {
                if (track.id === audio.id) {
                  return {
                    ...track,
                    offsetTick: Math.max(0, (track.offsetTick ?? 0) + delta),
                  };
                }

                if (track.id === boundId) {
                  return {
                    ...track,
                    notes: track.notes.map((note) => ({
                      ...note,
                      startTick: Math.max(0, note.startTick + delta),
                    })),
                  };
                }

                return track;
              }),
            },
          };
        }),
      bindAudioTrack: (trackId, midiTrackId) =>
        set((state) => {
          if (
            midiTrackId !== null &&
            !state.project.tracks.some(
              (track) => track.id === midiTrackId && track.kind === "midi",
            )
          ) {
            return state;
          }

          return {
            project: {
              ...state.project,
              tracks: state.project.tracks.map((track) =>
                track.id === trackId && track.kind === "audio"
                  ? {
                      ...track,
                      boundTrackId: midiTrackId ?? undefined,
                    }
                  : track,
              ),
            },
          };
        }),
      setTrackColor: (trackId, color) =>
        set((state) => ({
          project: {
            ...state.project,
            tracks: state.project.tracks.map((track) =>
              track.id === trackId ? { ...track, color } : track,
            ),
          },
        })),
      deleteTrack: (trackId) =>
        set((state) => ({
          project: {
            ...state.project,
            tracks: state.project.tracks.filter((track) => track.id !== trackId),
          },
        })),
      setTrackGain: (trackId, gain) =>
        set((state) => ({
          project: {
            ...state.project,
            tracks: state.project.tracks.map((track) =>
              track.id === trackId
                ? { ...track, gain: Math.min(2, Math.max(0, gain)) }
                : track,
            ),
          },
        })),
      setTrackPan: (trackId, pan) =>
        set((state) => ({
          project: {
            ...state.project,
            tracks: state.project.tracks.map((track) =>
              track.id === trackId
                ? { ...track, pan: Math.min(1, Math.max(-1, pan)) }
                : track,
            ),
          },
        })),
    }),
    {
      limit: 100,
      partialize: (state) => ({ project: state.project }),
    },
  ),
);
