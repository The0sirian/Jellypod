/** Playing at another tuning than the usual A = 440 Hz (downloaded songs, in the gapless engine). */
export type TuneMethod = 'pitch' | 'slowed';

export const MIN_HZ = 300;
export const MAX_HZ = 500;
export const MAX_SLOWED = 50;

/** What was typed as a frequency, or null when it isn't usable. */
export function parseHz(text: string): number | null {
  const hz = Number(text.trim().replace(',', '.'));
  return text.trim() && hz >= MIN_HZ && hz <= MAX_HZ ? hz : null;
}

/** What was typed as a "slowed" percentage, or null when it isn't usable. */
export function parseSlowed(text: string): number | null {
  const percent = Number(text.trim().replace('%', '').replace(',', '.'));
  return text.trim() && percent >= 0 && percent <= MAX_SLOWED ? percent : null;
}

/** 'slowed' changes speed and pitch together; 'pitch' shifts the pitch (in cents) and keeps the speed. */
export function tuningOf(hz: number, method: TuneMethod, slowedPercent = 0): { rate: number; cents: number } {
  const ratio = hz / 440;
  // Slowed Mode comes on top of the tuning.
  const slow = 1 - slowedPercent / 100;
  return method === 'slowed' ? { rate: ratio * slow, cents: 0 } : { rate: slow, cents: 1200 * Math.log2(ratio) };
}
