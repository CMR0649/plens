import type { Project } from "../types";
import type {
  MidiExportOutcome,
  MidiImportResult,
  MidiPreview,
} from "../midi/types";
import { invokeCommand } from "./commands";

export function inspectMidiFile(path: string): Promise<MidiPreview> {
  return invokeCommand<MidiPreview>("inspect_midi_file", { path });
}

export function importMidiFile(
  path: string,
  selectedTracks: number[],
  targetPpq: number | null,
  includeTempo: boolean,
): Promise<MidiImportResult> {
  return invokeCommand<MidiImportResult>("import_midi_file", {
    path,
    selectedTracks,
    targetPpq,
    includeTempo,
  });
}

export function exportMidiFile(
  path: string,
  project: Project,
): Promise<MidiExportOutcome> {
  return invokeCommand<MidiExportOutcome>("export_midi_file", {
    path,
    project,
  });
}
