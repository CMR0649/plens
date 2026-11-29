export function gainToDb(gain: number): number {
  if (gain <= 0.00001) {
    return -60;
  }
  return Math.max(-60, 20 * Math.log10(gain));
}

export function dbToGain(db: number): number {
  return Math.pow(10, db / 20);
}

export function formatDb(gain: number): string {
  const db = gainToDb(gain);
  return db <= -60 ? "-∞" : db.toFixed(1);
}

export function formatPan(pan: number): string {
  if (Math.abs(pan) < 0.005) return "C";
  return `${pan < 0 ? "L" : "R"}${Math.round(Math.abs(pan) * 100)}`;
}
