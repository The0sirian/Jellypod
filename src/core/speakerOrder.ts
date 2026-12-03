/** Playing speakers first, then the most recently used, then by name. */
export function sortSpeakers<T extends { player_id: string; name: string; playback_state?: string }>(speakers: T[], recent: string[]): T[] {
  const playing = (s: T) => (s.playback_state === 'playing' ? 0 : 1);
  const used = (s: T) => {
    const at = recent.indexOf(s.player_id);
    return at < 0 ? recent.length : at;
  };
  return [...speakers].sort((a, b) => playing(a) - playing(b) || used(a) - used(b) || a.name.localeCompare(b.name));
}
