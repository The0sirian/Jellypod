export interface Play { playedAt: number; id: string; name: string; artist: string; album?: string; duration: number }
export interface Top { name: string; plays: number }

const top = (names: (string | undefined)[], n: number): Top[] => {
  const counts = new Map<string, number>();
  for (const name of names) if (name) counts.set(name, (counts.get(name) ?? 0) + 1);
  return [...counts].map(([name, plays]) => ({ name, plays })).sort((a, b) => b.plays - a.plays || a.name.localeCompare(b.name)).slice(0, n);
};

/** One calendar year of finished plays. */
export function summarise(plays: Play[], year: number, n = 5) {
  const mine = plays.filter((p) => new Date(p.playedAt).getFullYear() === year);
  return {
    plays: mine.length,
    minutes: Math.round(mine.reduce((sum, p) => sum + p.duration, 0) / 60),
    songs: top(mine.map((p) => `${p.name} · ${p.artist}`), n),
    artists: top(mine.map((p) => p.artist), n),
    albums: top(mine.map((p) => p.album), n),
  };
}
