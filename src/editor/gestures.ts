import type { Note } from "../types";

export interface PanGesture {
  kind: "pan";
  startX: number;
  startY: number;
  scrollX: number;
  scrollY: number;
}

export interface DrawGesture {
  kind: "draw";
  note: Note;
}

export interface MarqueeGesture {
  kind: "marquee";
  startX: number;
  startY: number;
  currentX: number;
  currentY: number;
}

export interface NoteDragGesture {
  kind: "note";
  mode: "move" | "copy";
  originals: Note[];
  primaryId: string;
  startX: number;
  startY: number;
  startTick: number;
  startPitch: number;
  deltaTick: number;
  deltaPitch: number;
  moved: boolean;
}

export interface ResizeGesture {
  kind: "resize";
  original: Note;
  durationTick: number;
  startX: number;
  startY: number;
  moved: boolean;
}

export interface VelocityGesture {
  kind: "velocity";
  noteId: string;
  velocity: number;
}

export interface KeyboardGesture {
  kind: "keyboard";
  pitch: number;
}

export interface LoopGesture {
  kind: "loop";
  startTick: number;
  currentTick: number;
  startX: number;
  moved: boolean;
}

export type Gesture =
  | PanGesture
  | DrawGesture
  | MarqueeGesture
  | NoteDragGesture
  | ResizeGesture
  | VelocityGesture
  | KeyboardGesture
  | LoopGesture
  | null;
