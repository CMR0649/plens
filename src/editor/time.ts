import type { TempoEvent, TimeSignature } from "../types";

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

/** 将 1-based 小节号换算为 tick。 */
export function barToTick(
  bar: number,
  ppq: number,
  signature: TimeSignature,
): number {
  return Math.max(0, bar - 1) * ticksPerBar(ppq, signature);
}

/** 将 1-based 拍号换算为 tick。 */
export function beatToTick(
  beat: number,
  ppq: number,
  signature: TimeSignature,
): number {
  return Math.max(0, beat - 1) * ticksPerBeat(ppq, signature);
}

/** 将 1-based 小节、拍与拍内 tick 换算为绝对 tick。 */
export function barBeatTickToTick(
  position: BarBeatTick,
  ppq: number,
  signature: TimeSignature,
): number {
  const beatTicks = ticksPerBeat(ppq, signature);
  return (
    barToTick(position.bar, ppq, signature) +
    Math.max(0, position.beat - 1) * beatTicks +
    Math.max(0, position.tick)
  );
}

export function tickToBar(
  tick: number,
  ppq: number,
  signature: TimeSignature,
): number {
  return Math.max(0, tick) / ticksPerBar(ppq, signature);
}

export function tickToBeat(
  tick: number,
  ppq: number,
  signature: TimeSignature,
): number {
  return Math.max(0, tick) / ticksPerBeat(ppq, signature);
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

/** 规范化 tempo map：按 tick 排序、同 tick 后者覆盖、保证 tick 0 存在。 */
export function normalizeTempoMap(events: TempoEvent[]): TempoEvent[] {
  const sorted = [...events]
    .filter(
      (event) =>
        Number.isFinite(event.tick) &&
        Number.isFinite(event.bpm) &&
        event.tick >= 0,
    )
    .map((event) => ({
      tick: Math.round(event.tick),
      bpm: Math.min(300, Math.max(20, event.bpm)),
    }))
    .sort((a, b) => a.tick - b.tick);
  const deduped: TempoEvent[] = [];

  for (const event of sorted) {
    if (deduped.length > 0 && deduped[deduped.length - 1].tick === event.tick) {
      deduped[deduped.length - 1] = event;
    } else {
      deduped.push(event);
    }
  }

  if (deduped.length === 0) {
    return [{ tick: 0, bpm: 120 }];
  }
  if (deduped[0].tick > 0) {
    deduped.unshift({ tick: 0, bpm: deduped[0].bpm });
  }

  return deduped;
}

export function tempoAtTick(tempoMap: TempoEvent[], tick: number): number {
  let bpm = tempoMap[0]?.bpm ?? 120;

  for (const event of tempoMap) {
    if (event.tick > tick) {
      break;
    }
    bpm = event.bpm;
  }

  return bpm;
}

export function tickToSeconds(
  tick: number,
  ppq: number,
  tempoMap: TempoEvent[],
): number {
  const target = Math.max(0, tick);
  let seconds = 0;
  let previousTick = 0;
  let bpm = tempoMap[0]?.bpm ?? 120;

  for (const event of tempoMap) {
    if (event.tick > target) {
      break;
    }
    if (event.tick > previousTick) {
      seconds += ((event.tick - previousTick) / ppq) * (60 / bpm);
      previousTick = event.tick;
    }
    bpm = event.bpm;
  }

  return seconds + ((target - previousTick) / ppq) * (60 / bpm);
}

export function secondsToTick(
  seconds: number,
  ppq: number,
  tempoMap: TempoEvent[],
): number {
  const target = Math.max(0, seconds);
  let consumed = 0;
  let previousTick = 0;
  let bpm = tempoMap[0]?.bpm ?? 120;

  for (const event of tempoMap) {
    if (event.tick <= previousTick) {
      bpm = event.bpm;
      continue;
    }
    const segmentSeconds = ((event.tick - previousTick) / ppq) * (60 / bpm);

    if (consumed + segmentSeconds >= target) {
      return previousTick + ((target - consumed) * bpm * ppq) / 60;
    }

    consumed += segmentSeconds;
    previousTick = event.tick;
    bpm = event.bpm;
  }

  return previousTick + ((target - consumed) * bpm * ppq) / 60;
}

export function formatTimeMs(
  tick: number,
  ppq: number,
  tempoMap: TempoEvent[],
): string {
  const totalMs = Math.max(
    0,
    Math.round(tickToSeconds(tick, ppq, tempoMap) * 1000),
  );
  const minutes = Math.floor(totalMs / 60000);
  const seconds = Math.floor((totalMs % 60000) / 1000);
  const milliseconds = totalMs % 1000;

  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}.${String(milliseconds).padStart(3, "0")}`;
}
