export function acceptSnapshot(
  currentRevision: number,
  incomingRevision: number,
) {
  return incomingRevision >= currentRevision;
}
