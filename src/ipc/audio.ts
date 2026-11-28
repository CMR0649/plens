import { Channel } from "@tauri-apps/api/core";
import type { AudioAssetInfo } from "../types";
import { invokeCommand } from "./commands";

export interface AudioFileMeta {
  hash: string;
  name: string;
  sizeBytes: number;
}

export interface DecodeProgress {
  hash: string;
  stage: "decode" | "transfer";
  percent: number | null;
}

export function hashAudioFile(path: string): Promise<AudioFileMeta> {
  return invokeCommand<AudioFileMeta>("hash_audio_file", { path });
}

export function decodeAudio(
  path: string,
  hash: string,
): Promise<AudioAssetInfo> {
  return invokeCommand<AudioAssetInfo>("decode_audio", { path, hash });
}

export function streamAudio(
  hash: string,
  onChunk: (chunk: ArrayBuffer | Uint8Array) => void,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const channel = new Channel<ArrayBuffer>();

    channel.onmessage = (chunk) => {
      if (chunk.byteLength === 0) {
        resolve();
        return;
      }

      try {
        onChunk(chunk);
      } catch (error) {
        reject(error);
      }
    };

    invokeCommand<void>("stream_audio", {
      hash,
      onChunk: channel,
    }).catch(reject);
  });
}
