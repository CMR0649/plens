import type { Note, Track } from "../types";
import { useProjectStore } from "../state/projectStore";
import { useUiStore } from "../state/uiStore";
import { createNoteId } from "./ids";
import { snapTicksFor } from "./snap";

let clipboard: Array<Omit<Note, "id">> = [];

function getActiveTrack(): Track | undefined {
  const { selectedTrackId } = useUiStore.getState();
  return useProjectStore
    .getState()
    .project.tracks.find((track) => track.id === selectedTrackId);
}

export function selectedNotesOf(track: Track | undefined): Note[] {
  if (!track) {
    return [];
  }

  const selected = new Set(useUiStore.getState().selectedNoteIds);
  return track.notes.filter((note) => selected.has(note.id));
}

export function selectAll(): void {
  const track = getActiveTrack();

  if (!track) {
    return;
  }

  useUiStore.getState().setSelection(track.notes.map((note) => note.id));
}

export function copySelection(): void {
  const selected = selectedNotesOf(getActiveTrack());

  if (selected.length === 0) {
    return;
  }

  const firstTick = Math.min(...selected.map((note) => note.startTick));
  clipboard = selected.map(({ id: _id, ...note }) => ({
    ...note,
    startTick: note.startTick - firstTick,
  }));
}

export function cutSelection(): void {
  copySelection();
  deleteSelection();
}

export function deleteSelection(): void {
  const track = getActiveTrack();
  const selected = selectedNotesOf(track);

  if (!track || selected.length === 0) {
    return;
  }

  useProjectStore
    .getState()
    .deleteNotes(track.id, selected.map((note) => note.id));
  useUiStore.getState().clearSelection();
}

export function pasteClipboard(): void {
  const track = getActiveTrack();

  if (!track || clipboard.length === 0) {
    return;
  }

  const baseTick = Math.max(0, useUiStore.getState().playheadTick);
  const notes = clipboard.map((note) => ({
    ...note,
    id: createNoteId(),
    startTick: baseTick + note.startTick,
  }));

  useProjectStore.getState().addNotes(track.id, notes);
  useUiStore.getState().setSelection(notes.map((note) => note.id));
}

export function quantizeSelection(): void {
  const track = getActiveTrack();
  const selected = selectedNotesOf(track);

  if (!track || selected.length === 0) {
    return;
  }

  const ui = useUiStore.getState();
  const snapTicks = snapTicksFor(ui.rollSnap, useProjectStore.getState().project.ppq);

  if (!snapTicks) {
    return;
  }

  const updates = selected.map((note) => ({
    id: note.id,
    patch: {
      startTick: Math.round(note.startTick / snapTicks) * snapTicks,
    },
  }));

  useProjectStore.getState().updateNotes(track.id, updates);
}

export function pruneSelectionToActiveTrack(): void {
  const track = getActiveTrack();

  if (!track) {
    useUiStore.getState().clearSelection();
    return;
  }

  useUiStore
    .getState()
    .pruneSelection(track.notes.map((note) => note.id));
}

export function undoProject(): void {
  const temporal = useProjectStore.temporal.getState();

  if (temporal.pastStates.length === 0) {
    return;
  }

  temporal.undo();
  pruneSelectionToActiveTrack();
}

export function redoProject(): void {
  const temporal = useProjectStore.temporal.getState();

  if (temporal.futureStates.length === 0) {
    return;
  }

  temporal.redo();
  pruneSelectionToActiveTrack();
}
