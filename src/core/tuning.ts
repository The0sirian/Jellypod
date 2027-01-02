/** Playing at another tuning than the usual A = 440 Hz (downloaded songs, in the gapless engine). */
export type TuneMethod = 'pitch' | 'slowed';

export const MIN_HZ = 300;
export const MAX_HZ = 500;

/** What was typed as a frequency, or null when it isn't usable. */
export function parseHz(text: string): number | null {
  const hz = Number(text.trim().replace(',', '.'));
  return text.trim() && hz >= MIN_HZ && hz <= MAX_HZ ? hz : null;
}

/** 'slowed' changes speed and pitch together; 'pitch' shifts the pitch (in cents) and keeps the speed. */
export function tuningOf(hz: number, method: TuneMethod): { rate: number; cents: number } {
  const ratio = hz / 440;
  return method === 'slowed' ? { rate: ratio, cents: 0 } : { rate: 1, cents: 1200 * Math.log2(ratio) };
}
