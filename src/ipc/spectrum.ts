import { Channel } from "@tauri-apps/api/core";
import type {
  SpectrumAnalysisResponse,
  SpectrumParams,
} from "../spectrum/types";
import { invokeCommand } from "./commands";

export function analyzeSpectrum(
  hash: string,
  params: SpectrumParams,
): Promise<SpectrumAnalysisResponse> {
  return invokeCommand<SpectrumAnalysisResponse>("analyze_spectrum", {
    hash,
    params,
  });
}

export function streamSpectrum(
  hash: string,
  params: SpectrumParams,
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

    invokeCommand<void>("stream_spectrum", {
      hash,
      params,
      onChunk: channel,
    }).catch(reject);
  });
}
