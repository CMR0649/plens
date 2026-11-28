export type SnapId =
  | "off"
  | "1/4"
  | "1/8"
  | "1/16"
  | "1/32"
  | "1/4T"
  | "1/8T"
  | "1/16T"
  | "1/32T";

export interface SnapOption {
  id: SnapId;
  label: string;
  /** 一个 1/4 音符对应的分母。 */
  division: number | null;
  triplet: boolean;
}

export const SNAP_OPTIONS: SnapOption[] = [
  { id: "off", label: "Off", division: null, triplet: false },
  { id: "1/4", label: "1/4", division: 4, triplet: false },
  { id: "1/8", label: "1/8", division: 8, triplet: false },
  { id: "1/16", label: "1/16", division: 16, triplet: false },
  { id: "1/32", label: "1/32", division: 32, triplet: false },
  { id: "1/4T", label: "1/4T", division: 4, triplet: true },
  { id: "1/8T", label: "1/8T", division: 8, triplet: true },
  { id: "1/16T", label: "1/16T", division: 16, triplet: true },
  { id: "1/32T", label: "1/32T", division: 32, triplet: true },
];

export const DEFAULT_SNAP: SnapId = "1/16";

export function snapTicksFor(snap: SnapId, ppq: number): number | null {
  const option = SNAP_OPTIONS.find((entry) => entry.id === snap);

  if (!option || option.division === null) {
    return null;
  }

  const straightTicks = (ppq * 4) / option.division;
  return Math.max(1, Math.round(option.triplet ? (straightTicks * 2) / 3 : straightTicks));
}

export function snapTick(
  tick: number,
  snapTicks: number | null,
  enabled = true,
): number {
  if (!enabled || !snapTicks) {
    return Math.round(tick);
  }

  return Math.round(tick / snapTicks) * snapTicks;
}

export function floorSnapTick(tick: number, snapTicks: number | null): number {
  if (!snapTicks) {
    return Math.floor(tick);
  }

  return Math.floor(tick / snapTicks) * snapTicks;
}
