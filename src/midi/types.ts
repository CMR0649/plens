import type { TempoEvent } from "../types";

export interface DroppedStat {
  kind: string;
  count: number;
}

export interface ChannelStat {
  channel: number;
  notes: number;
}

export interface MidiTrackPreview {
  sourceIndex: number;
  name: string;
  noteCount: number;
  channels: ChannelStat[];
  dropped: DroppedStat[];
  unmatchedOff: number;
  unmatchedOn: number;
}

export interface MidiPreview {
  name: string;
  format: number;
  division: number;
  tracks: MidiTrackPreview[];
  tempoEvents: TempoEvent[];
  dropped: DroppedStat[];
  warnings: string[];
}

export interface ImportedNote {
  midi: number;
  startTick: number;
  durationTick: number;
  velocity: number;
}

export interface ImportedTrack {
  name: string;
  notes: ImportedNote[];
  channels: ChannelStat[];
  dropped: DroppedStat[];
  unmatchedOff: number;
  unmatchedOn: number;
}

export interface MidiImportResult {
  name: string;
  sourcePpq: number;
  projectPpq: number;
  tracks: ImportedTrack[];
  tempoMap: TempoEvent[];
  dropped: DroppedStat[];
  warnings: string[];
}

export interface MidiExportIssue {
  trackId: string;
  trackName: string;
  noteId: string;
  field: string;
  message: string;
}

export interface MidiExportOutcome {
  saved: boolean;
  path: string | null;
  issues: MidiExportIssue[];
  warnings: string[];
}
