/**
 * An inert copy of a finished board: what the player saw, without the game behind it (its listeners and
 * state can be freed). Canvases are copied pixel for pixel.
 */
export function stillOf(root: HTMLElement): HTMLElement {
  const copy = root.cloneNode(true) as HTMLElement;
  const from = root.querySelectorAll('canvas');
  copy.querySelectorAll('canvas').forEach((c, i) => {
    if (from[i].width && from[i].height) c.getContext('2d')?.drawImage(from[i], 0, 0);
  });
  return copy;
}
