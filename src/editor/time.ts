import type { TimeSignature } from "../types";

export const TIME_SIGNATURES: TimeSignature[] = [
  { numerator: 4, denominator: 4 },
  { numerator: 3, denominator: 4 },
  { numerator: 6, denominator: 8 },
  { numerator: 5, denominator: 4 },
  { numerator: 7, denominator: 8 },
  { numerator: 2, denominator: 4 },
];

export function timeSignatureKey(signature: TimeSignature): string {
  return `${signature.numerator}/${signature.denominator}`;
}

export function parseTimeSignature(key: string): TimeSignature {
  const [numerator, denominator] = key.split("/").map(Number);
  return { numerator, denominator };
}

export function ticksPerBeat(ppq: number, signature: TimeSignature): number {
  return (ppq * 4) / signature.denominator;
}

export function ticksPerBar(ppq: number, signature: TimeSignature): number {
  return ticksPerBeat(ppq, signature) * signature.numerator;
}

export interface BarBeatTick {
  bar: number;
  beat: number;
  tick: number;
}

export function tickToBarBeatTick(
  tick: number,
  ppq: number,
  signature: TimeSignature,
): BarBeatTick {
  const beatTicks = ticksPerBeat(ppq, signature);
  const barTicks = beatTicks * signature.numerator;
  const safeTick = Math.max(0, tick);
  const barIndex = Math.floor(safeTick / barTicks);
  const inBar = safeTick - barIndex * barTicks;
  const beatIndex = Math.floor(inBar / beatTicks);
  const inBeat = Math.floor(inBar - beatIndex * beatTicks);

  return {
    bar: barIndex + 1,
    beat: beatIndex + 1,
    tick: Math.max(0, inBeat),
  };
}

export function formatBarBeatTick(
  tick: number,
  ppq: number,
  signature: TimeSignature,
): string {
  const position = tickToBarBeatTick(tick, ppq, signature);
  return `${String(position.bar).padStart(3, "0")}:${String(position.beat).padStart(2, "0")}:${String(position.tick).padStart(3, "0")}`;
}

export function tickToSeconds(tick: number, ppq: number, bpm: number): number {
  return (tick / ppq) * (60 / bpm);
}

export function formatTimeMs(tick: number, ppq: number, bpm: number): string {
  const totalMs = Math.max(0, Math.round(tickToSeconds(tick, ppq, bpm) * 1000));
  const minutes = Math.floor(totalMs / 60000);
  const seconds = Math.floor((totalMs % 60000) / 1000);
  const milliseconds = totalMs % 1000;

  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}.${String(milliseconds).padStart(3, "0")}`;
}
