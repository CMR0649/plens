import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { create } from "zustand";
import { IpcCommandError } from "../ipc/commands";
import { analyzeSpectrum, streamSpectrum } from "../ipc/spectrum";
import { useUiStore } from "../state/uiStore";
import {
  DEFAULT_SPECTRUM_PARAMS,
  type SpectrumEntry,
  type SpectrumLoadingStatus,
  type SpectrumProgress,
} from "./types";

const MAX_CACHED_SPECTRA = 2;
const MAX_PYRAMID_LEVELS = 16;

interface SpectrumDataState {
  entries: Record<string, SpectrumEntry>;
  order: string[];
  loading: Record<string, boolean>;
  status: SpectrumLoadingStatus | null;
  errors: Record<string, string | null>;
  ensureSpectrum: (hash: string) => Promise<void>;
}

let listenerReady: Promise<UnlistenFn> | null = null;
const inflight = new Map<string, Promise<void>>();

function errorMessage(error: unknown): string {
  if (error instanceof IpcCommandError) {
    return error.message;
  }
  if (error instanceof Error) {
    return error.message;
  }
  return String(error);
}

function ensureProgressListener(): Promise<void> {
  if (!listenerReady) {
    listenerReady = listen<SpectrumProgress>(
      "spectrum://progress",
      (event) => {
        const state = useSpectrumData.getState();
        if (!state.loading[event.payload.hash]) {
          return;
        }

        useSpectrumData.setState({
          status: {
            hash: event.payload.hash,
            stage: event.payload.stage,
            percent: event.payload.percent,
          },
        });
      },
    );
  }

  return listenerReady.then(() => undefined);
}

export function buildPyramid(
  matrix: Uint8Array,
  bins: number,
  frames: number,
): { levels: Uint8Array[]; factors: number[] } {
  const levels: Uint8Array[] = [matrix];
  const factors: number[] = [1];
  let previous = matrix;
  let previousFrames = frames;

  while (
    previousFrames > 1 &&
    levels.length < MAX_PYRAMID_LEVELS
  ) {
    const nextFrames = Math.ceil(previousFrames / 2);
    const next = new Uint8Array(nextFrames * bins);

    for (let frame = 0; frame < nextFrames; frame += 1) {
      const firstFrame = frame * 2;
      const firstBase = firstFrame * bins;
      const outputBase = frame * bins;
      next.set(previous.subarray(firstBase, firstBase + bins), outputBase);

      const secondFrame = firstFrame + 1;
      if (secondFrame < previousFrames) {
        const secondBase = secondFrame * bins;
        for (let bin = 0; bin < bins; bin += 1) {
          const value = previous[secondBase + bin];
          if (value > next[outputBase + bin]) {
            next[outputBase + bin] = value;
          }
        }
      }
    }

    levels.push(next);
    factors.push(factors[factors.length - 1] * 2);
    previous = next;
    previousFrames = nextFrames;
  }

  return { levels, factors };
}

export const useSpectrumData = create<SpectrumDataState>((set, get) => ({
  entries: {},
  order: [],
  loading: {},
  status: null,
  errors: {},
  ensureSpectrum: (hash) => {
    if (get().entries[hash]) {
      return Promise.resolve();
    }

    const pending = inflight.get(hash);
    if (pending) {
      return pending;
    }

    const promise = (async () => {
      await ensureProgressListener();
      set((state) => ({
        loading: { ...state.loading, [hash]: true },
        status: { hash, stage: "analyze", percent: null },
        errors: { ...state.errors, [hash]: null },
      }));
      useUiStore.getState().setErrorMessage(null);

      try {
        const response = await analyzeSpectrum(
          hash,
          DEFAULT_SPECTRUM_PARAMS,
        );
        const { bins, frames } = response.meta;
        const expectedBytes = bins * frames;
        const matrix = new Uint8Array(expectedBytes);
        let offset = 0;

        set((state) => ({
          status: { hash, stage: "transfer", percent: 0 },
          loading: { ...state.loading, [hash]: true },
        }));

        await streamSpectrum(hash, DEFAULT_SPECTRUM_PARAMS, (chunk) => {
          const bytes =
            chunk instanceof ArrayBuffer ? new Uint8Array(chunk) : chunk;
          if (offset + bytes.length > expectedBytes) {
            throw new Error("频谱矩阵数据超出元数据长度");
          }
          matrix.set(bytes, offset);
          offset += bytes.length;
        });

        if (offset !== expectedBytes) {
          throw new Error(
            `频谱矩阵数据不完整（${offset}/${expectedBytes} 字节）`,
          );
        }

        const { levels, factors } = buildPyramid(matrix, bins, frames);
        const entry: SpectrumEntry = {
          meta: response.meta,
          matrix,
          levels,
          factors,
          cacheHit: response.cacheHit,
          elapsedMs: response.elapsedMs,
        };

        set((state) => {
          const entries = { ...state.entries, [hash]: entry };
          const order = [
            ...state.order.filter((item) => item !== hash),
            hash,
          ];

          while (order.length > MAX_CACHED_SPECTRA) {
            const evicted = order.shift();
            if (evicted) {
              delete entries[evicted];
            }
          }

          const loading = { ...state.loading };
          delete loading[hash];

          return {
            entries,
            order,
            loading,
            status: null,
          };
        });
      } catch (error) {
        const message = errorMessage(error);
        set((state) => {
          const loading = { ...state.loading };
          delete loading[hash];
          return {
            loading,
            status: null,
            errors: { ...state.errors, [hash]: message },
          };
        });
        useUiStore.getState().setErrorMessage(message);
      } finally {
        inflight.delete(hash);
      }
    })();

    inflight.set(hash, promise);
    return promise;
  },
}));
