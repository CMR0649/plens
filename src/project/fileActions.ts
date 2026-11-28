import { open, save } from "@tauri-apps/plugin-dialog";
import { audioEngine } from "../audio/engine";
import { loadAudioAssetFromPath } from "../audio/importAudio";
import { createNoteId } from "../editor/ids";
import { normalizeTempoMap } from "../editor/time";
import { exportMidiFile, importMidiFile } from "../ipc/midi";
import { openProjectBundle, saveProjectBundle } from "../ipc/project";
import { useProjectStore } from "../state/projectStore";
import { useUiStore } from "../state/uiStore";
import { useSpectrumSettings } from "../spectrum/settingsStore";
import type { Project, Track } from "../types";
import type { MidiExportOutcome, MidiImportResult } from "../midi/types";
import type { ProjectSaveResult } from "./types";

const COLORS = [
  "var(--color-track-1)",
  "var(--color-track-2)",
  "var(--color-track-3)",
];

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export function safeFileStem(title: string): string {
  const stem = title.trim().replace(/[\\/:*?"<>|]/g, "_");
  return stem || "未命名工程";
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }
  return String(error);
}

export async function pickProjectFile(): Promise<string | null> {
  if (!isTauriRuntime()) {
    return null;
  }
  const selected = await open({
    multiple: false,
    directory: false,
    title: "打开 PitchLens 工程",
    filters: [{ name: "PitchLens 工程", extensions: ["plpf"] }],
  });
  return typeof selected === "string" ? selected : null;
}

export async function pickMidiFile(): Promise<string | null> {
  if (!isTauriRuntime()) {
    return null;
  }
  const selected = await open({
    multiple: false,
    directory: false,
    title: "选择 MIDI 文件",
    filters: [{ name: "MIDI", extensions: ["mid", "midi"] }],
  });
  return typeof selected === "string" ? selected : null;
}

export async function pickProjectSavePath(
  title: string,
): Promise<string | null> {
  if (!isTauriRuntime()) {
    return null;
  }
  return save({
    title: "保存 PitchLens 工程",
    defaultPath: `${safeFileStem(title)}.plpf`,
    filters: [{ name: "PitchLens 工程", extensions: ["plpf"] }],
  });
}

export async function pickMidiSavePath(title: string): Promise<string | null> {
  if (!isTauriRuntime()) {
    return null;
  }
  return save({
    title: "导出 MIDI",
    defaultPath: `${safeFileStem(title)}.mid`,
    filters: [{ name: "MIDI", extensions: ["mid"] }],
  });
}

export async function loadProjectFromPath(path: string): Promise<void> {
  const bundle = await openProjectBundle(path);
  const project: Project = bundle.project;
  const warnings = [...bundle.warnings];

  for (const track of project.tracks) {
    if (track.kind !== "audio" || !track.audio) {
      continue;
    }

    const sourcePath = track.audio.sourcePath;
    if (!sourcePath) {
      warnings.push(`音频轨“${track.name}”没有源文件路径`);
      continue;
    }

    try {
      const info = await loadAudioAssetFromPath(
        sourcePath,
        track.audio.hash,
        track.name,
      );
      track.audio = { ...track.audio, ...info };
    } catch (error) {
      warnings.push(
        `音频轨“${track.name}”加载失败：${errorMessage(error)}`,
      );
    }
  }

  audioEngine.stop();
  useProjectStore.getState().replaceProject(project);
  useProjectStore.temporal.getState().clear();
  useSpectrumSettings.getState().setActiveAudioTrackId(null);
  const first = project.tracks[0]?.id ?? "";
  useUiStore.getState().setSelectedTrack(first);
  useUiStore.getState().setSelection([]);
  useUiStore.getState().setPlayheadTick(0);
  useUiStore.getState().setIsPlaying(false);
  useUiStore.getState().setLoopRegion(0, 0);
  useUiStore.getState().setLoopEnabled(false);
  useUiStore.getState().setImportStatus(null);
  useUiStore
    .getState()
    .setStatusMessage(
      warnings.length > 0
        ? `工程已打开；${warnings.join("；")}`
        : "就绪",
    );
}

export async function saveProjectToPath(
  path: string,
  project: Project,
  embedAudio: boolean,
): Promise<ProjectSaveResult> {
  const result = await saveProjectBundle(path, project, embedAudio);
  useUiStore
    .getState()
    .setStatusMessage(
      `工程已保存${result.embeddedAssets > 0 ? ` · 嵌入 ${result.embeddedAssets} 个音频` : ""}`,
    );
  if (result.warnings.length > 0) {
    useUiStore
      .getState()
      .setStatusMessage(`工程已保存；${result.warnings.join("；")}`);
  }
  return result;
}

function trackFromImported(
  imported: MidiImportResult["tracks"][number],
  colorIndex: number,
): Track {
  return {
    id: `track-${createNoteId()}`,
    name: imported.name,
    color: COLORS[colorIndex % COLORS.length],
    kind: "midi",
    notes: imported.notes.map((note) => ({
      id: createNoteId(),
      midi: note.midi,
      startTick: note.startTick,
      durationTick: note.durationTick,
      velocity: note.velocity,
    })),
    gain: 1,
    pan: 0,
    mute: false,
    solo: false,
  };
}

export async function importMidiToProject(
  path: string,
  selectedTracks: number[],
  mode: "open" | "import",
): Promise<MidiImportResult> {
  const current = useProjectStore.getState().project;
  const result = await importMidiFile(
    path,
    selectedTracks,
    mode === "open" ? null : current.ppq,
    mode === "open",
  );
  const baseCount = mode === "open" ? 0 : current.tracks.length;
  const tracks = result.tracks.map((track, index) =>
    trackFromImported(track, baseCount + index),
  );

  if (mode === "open") {
    const project: Project = {
      title: result.name || "未命名工程",
      ppq: result.projectPpq,
      tempoMap: normalizeTempoMap(result.tempoMap),
      timeSignature: { numerator: 4, denominator: 4 },
      tracks,
    };
    audioEngine.stop();
    useProjectStore.getState().replaceProject(project);
    useProjectStore.temporal.getState().clear();
    useSpectrumSettings.getState().setActiveAudioTrackId(null);
    useUiStore.getState().setSelectedTrack(tracks[0]?.id ?? "");
    useUiStore.getState().setSelection([]);
    useUiStore.getState().setPlayheadTick(0);
    useUiStore.getState().setLoopRegion(0, 0);
    useUiStore.getState().setLoopEnabled(false);
    useUiStore.getState().setViewport({
      scrollX: 0,
      scrollY: 344,
      rowHeight: 12,
      pixelsPerTick: 0.12,
    });
  } else {
    useProjectStore.getState().appendTracks(tracks);
    useUiStore.getState().setSelectedTrack(tracks[0]?.id ?? "");
    useUiStore.getState().setSelection([]);
  }

  useUiStore
    .getState()
    .setStatusMessage(
      result.warnings.length > 0
        ? `MIDI 已导入；${result.warnings.join("；")}`
        : "MIDI 已导入",
    );
  return result;
}

export async function exportMidiToPath(
  path: string,
  project: Project,
): Promise<MidiExportOutcome> {
  const outcome = await exportMidiFile(path, project);
  if (outcome.saved) {
    useUiStore.getState().setStatusMessage("MIDI 已导出");
  }
  return outcome;
}

export function formatDroppedStats(
  stats: { kind: string; count: number }[],
): string {
  return stats.map((stat) => `${stat.kind} ${stat.count}`).join("，");
}

export function formatChannels(
  channels: { channel: number; notes: number }[],
): string {
  return channels
    .map((channel) => `CH ${channel.channel + 1}: ${channel.notes}`)
    .join(" · ");
}
