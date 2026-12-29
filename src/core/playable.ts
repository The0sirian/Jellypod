/** No imports: scripts/test-playable.mjs runs this as it is. */

/**
 * The next position from `from` (dir 1 forwards, -1 back) that `can` be played, going round the end when `wrap`.
 * Undefined when there is none.
 */
export function nextPlayable(from: number, dir: 1 | -1, length: number, wrap: boolean, can: (i: number) => boolean): number | undefined {
  for (let step = 1; step <= length; step++) {
    let i = from + dir * step;
    if (i < 0 || i >= length) {
      if (!wrap) return undefined;
      i = (i + length) % length;
    }
    if (can(i)) return i;
  }
  return undefined;
}
