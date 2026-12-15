/** Vue Flow's per-axis edge velocity in screen pixels per frame. */
export function workflowAutoPanVelocity(position: number, size: number, speed: number): number {
  const distance = 40;
  if (position < distance) return Math.min(distance, Math.max(1, distance - position)) / distance * speed;
  if (position > size - distance) return -Math.min(distance, Math.max(1, position - (size - distance))) / distance * speed;
  return 0;
}
