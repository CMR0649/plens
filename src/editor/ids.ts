let fallbackCounter = 0;

export function createNoteId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }

  fallbackCounter += 1;
  return `note-${Date.now().toString(36)}-${fallbackCounter.toString(36)}`;
}
