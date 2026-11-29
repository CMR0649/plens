import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { open } from "@tauri-apps/plugin-dialog";
import type { AudioAssetInfo } from "../types";
import { useProjectStore } from "../state/projectStore";
import { useUiStore } from "../state/uiStore";
import {
  decodeAudio,
  hashAudioFile,
  streamAudio,
  type DecodeProgress,
} from "../ipc/audio";
import {
  cacheAudioBuffer,
  getAudioContext,
  getCachedAudioBuffer,
} from "./audioContext";
import { IpcCommandError } from "../ipc/commands";

const AUDIO_EXTENSIONS = ["wav", "mp3", "flac", "ogg", "oga"];

function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}
const infoCache = new Map<string, AudioAssetInfo>();
let importQueue = Promise.resolve();
let progressListener: Promise<UnlistenFn> | null = null;
let activeImportHash: string | null = null;

function errorMessage(error: unknown): string {
  if (error instanceof IpcCommandError) {
    return error.message;
  }

  if (error instanceof Error) {
    return error.message;
  }

  return String(error);
}

async function ensureProgressListener(): Promise<void> {
  if (progressListener) {
    return;
  }

  progressListener = listen<DecodeProgress>(
    "audio://decode-progress",
    (event) => {
      if (!activeImportHash || event.payload.hash !== activeImportHash) {
        return;
      }

      const current = useUiStore.getState().importStatus;

      if (!current) {
        return;
      }

      useUiStore.getState().setImportStatus({
        ...current,
        stage: event.payload.stage,
        percent: event.payload.percent,
      });
    },
  );
}

function fileLabel(path: string): string {
  return path.split(/[\\/]/).pop() ?? "音频";
}

async function importPath(path: string): Promise<void> {
  const ui = useUiStore.getState();
  ui.setErrorMessage(null);
  ui.setImportStatus({
    label: fileLabel(path),
    stage: "hash",
    percent: null,
  });

  const meta = await hashAudioFile(path);
  const cached = infoCache.get(meta.hash);

  if (cached && getCachedAudioBuffer(meta.hash)) {
    const id = useProjectStore.getState().addAudioTrack(cached);
    useUiStore.getState().setSelectedTrack(id);
    useUiStore.getState().setStatusMessage("就绪");
    return;
  }

  activeImportHash = meta.hash;
  ui.setImportStatus({
    label: meta.name,
    stage: "decode",
    percent: null,
  });

  const decoded = await decodeAudio(path, meta.hash);
  const info = { ...decoded, sourcePath: path };
  infoCache.set(meta.hash, info);

  const context = getAudioContext();
  const buffer = context.createBuffer(
    info.channels,
    info.frames,
    info.sampleRate,
  );
  let frameOffset = 0;
  let chunkCount = 0;
  let firstChunkBytes = 0;
  let chunkType = "";
  let chunkError: Error | null = null;

  ui.setImportStatus({
    label: info.name,
    stage: "transfer",
    percent: 0,
  });

  await streamAudio(meta.hash, (payload: ArrayBuffer | Uint8Array) => {
    chunkCount += 1;

    try {
      let samples: Float32Array;

      if (payload instanceof ArrayBuffer) {
        firstChunkBytes ||= payload.byteLength;
        chunkType ||= "ArrayBuffer";
        samples = new Float32Array(payload);
      } else {
        firstChunkBytes ||= payload.byteLength;
        chunkType ||= payload.constructor.name;
        samples = new Float32Array(
          payload.buffer,
          payload.byteOffset,
          payload.byteLength / 4,
        );
      }

      const frames = samples.length / info.channels;

      if (!Number.isInteger(frames) || frameOffset + frames > info.frames) {
        throw new Error(
          `音频分块数据不完整（块 ${chunkCount}，${frames} 帧）`,
        );
      }

      for (let channel = 0; channel < info.channels; channel += 1) {
        buffer
          .getChannelData(channel)
          .set(
            samples.subarray(channel * frames, (channel + 1) * frames),
            frameOffset,
          );
      }

      frameOffset += frames;
    } catch (error) {
      chunkError = error instanceof Error ? error : new Error(String(error));
    }
  });

  if (chunkError) {
    throw chunkError;
  }

  if (frameOffset !== info.frames) {
    throw new Error(
      `音频数据长度与元数据不一致（${frameOffset}/${info.frames} 帧，${chunkCount} 块，首块 ${firstChunkBytes} 字节，${chunkType}）`,
    );
  }

  cacheAudioBuffer(meta.hash, buffer);
  const id = useProjectStore.getState().addAudioTrack(info);
  useUiStore.getState().setSelectedTrack(id);
  useUiStore.getState().setStatusMessage("就绪");
}

export async function loadAudioAssetFromPath(
  path: string,
  hash: string,
  label?: string,
): Promise<AudioAssetInfo> {
  await ensureProgressListener();
  const ui = useUiStore.getState();
  activeImportHash = hash;
  ui.setImportStatus({
    label: label ?? fileLabel(path),
    stage: "decode",
    percent: null,
  });

  const decoded = await decodeAudio(path, hash);
  const info = { ...decoded, sourcePath: path };
  const context = getAudioContext();
  const buffer = context.createBuffer(
    info.channels,
    info.frames,
    info.sampleRate,
  );
  let frameOffset = 0;

  ui.setImportStatus({
    label: info.name,
    stage: "transfer",
    percent: 0,
  });

  await streamAudio(hash, (payload: ArrayBuffer | Uint8Array) => {
    const samples =
      payload instanceof ArrayBuffer
        ? new Float32Array(payload)
        : new Float32Array(
            payload.buffer,
            payload.byteOffset,
            payload.byteLength / 4,
          );
    const frames = samples.length / info.channels;

    if (!Number.isInteger(frames) || frameOffset + frames > info.frames) {
      throw new Error("音频分块数据不完整");
    }

    for (let channel = 0; channel < info.channels; channel += 1) {
      buffer
        .getChannelData(channel)
        .set(
          samples.subarray(channel * frames, (channel + 1) * frames),
          frameOffset,
        );
    }

    frameOffset += frames;
  });

  if (frameOffset !== info.frames) {
    throw new Error("音频数据长度与元数据不一致");
  }

  cacheAudioBuffer(hash, buffer);
  infoCache.set(hash, info);
  activeImportHash = null;
  useUiStore.getState().setImportStatus(null);
  return info;
}

export function importAudioFiles(paths: string[]): Promise<void> {
  importQueue = importQueue.then(async () => {
    if (!isTauriRuntime() || paths.length === 0) {
      return;
    }

    await ensureProgressListener();

    for (const path of paths) {
      try {
        await importPath(path);
      } catch (error) {
        useUiStore.getState().setErrorMessage(errorMessage(error));
        useUiStore.getState().setImportStatus(null);
        activeImportHash = null;
      }
    }

    activeImportHash = null;
    useUiStore.getState().setImportStatus(null);
  });

  return importQueue;
}

export async function openAudioFilesDialog(): Promise<void> {
  if (!isTauriRuntime()) {
    return;
  }

  try {
    const selected = await open({
      multiple: true,
      directory: false,
      title: "导入音频",
      filters: [{ name: "音频", extensions: AUDIO_EXTENSIONS }],
    });

    if (!selected) {
      return;
    }

    const paths = Array.isArray(selected) ? selected : [selected];
    await importAudioFiles(paths);
  } catch (error) {
    useUiStore.getState().setErrorMessage(errorMessage(error));
  }
}

export function setupAudioDrop(): () => void {
  if (!isTauriRuntime()) {
    return () => {};
  }

  let disposed = false;
  let unlisten: UnlistenFn | null = null;

  void getCurrentWebview()
    .onDragDropEvent((event) => {
      if (event.payload.type === "drop" && event.payload.paths.length > 0) {
        void importAudioFiles(event.payload.paths);
      }
    })
    .then((remove) => {
      if (disposed) {
        remove();
      } else {
        unlisten = remove;
      }
    })
    .catch((error: unknown) => {
      useUiStore.getState().setErrorMessage(errorMessage(error));
    });

  return () => {
    disposed = true;
    unlisten?.();
  };
}
