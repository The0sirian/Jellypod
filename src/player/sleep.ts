/** No imports: scripts/test-sleep.mjs runs this as it is. */

/** Off, a moment to stop at (ms since 1970), or when the playing song ends. */
export type Sleep = null | { until: number } | 'song';

const CHOICES = [0, 15, 30, 45, 60, 'song'] as const;
export type SleepChoice = (typeof CHOICES)[number];

export const sleepOf = (choice: SleepChoice, now: number): Sleep =>
  choice === 'song' ? 'song' : choice ? { until: now + choice * 60_000 } : null;

/** The next or previous choice. A running timer counts as the shortest choice that still covers what is left. */
export function stepSleep(sleep: Sleep, dir: number, now: number): SleepChoice {
  let at = sleep === 'song' ? CHOICES.length - 1 : 0;
  if (sleep && sleep !== 'song') at = CHOICES.findIndex((c) => c !== 'song' && c * 60_000 >= sleep.until - now);
  return CHOICES[(at + Math.sign(dir) + CHOICES.length) % CHOICES.length];
}

/** 'Off', '12 min' or 'End of Song'. */
export const sleepLabel = (sleep: Sleep, now: number) =>
  sleep === 'song' ? 'End of Song' : sleep ? `${Math.max(1, Math.ceil((sleep.until - now) / 60_000))} min` : 'Off';
