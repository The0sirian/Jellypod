/** What a Music Quiz game is about: which songs the questions and the wrong answers are taken from. */
export type QuizFilter =
  | { kind: 'all' }
  | { kind: 'favorites' }
  /** Guess the album from its cover, or the year from a clip; both use every song. */
  | { kind: 'cover' }
  | { kind: 'year' }
  | { kind: 'artist'; id: string; name: string }
  | { kind: 'album'; id: string; name: string }
  | { kind: 'genre'; id: string; name: string }
  | { kind: 'playlist'; id: string; name: string }
  /** A decade, from its first year: 1990 is the 1990s. */
  | { kind: 'decade'; start: number };

/** Where the best score is kept. Random clips use the theme's own key, so older scores stay. */
export const bestKey = (filter: QuizFilter, clip: 'random' | 'start') =>
  clip === 'start' ? `${filterKey(filter)}:start` : filterKey(filter);

/** Identifies a theme, for the best score that is kept per theme. */
export function filterKey(filter: QuizFilter): string {
  switch (filter.kind) {
    case 'all':
    case 'cover':
    case 'year':
    case 'favorites': return filter.kind;
    case 'decade': return `decade-${filter.start}`;
    default: return `${filter.kind}-${filter.id}`;
  }
}

/** The theme as it is shown in the title bar. */
export function filterTitle(filter: QuizFilter): string {
  switch (filter.kind) {
    case 'all': return 'All Songs';
    case 'favorites': return 'Favorites';
    case 'cover': return 'Cover Quiz';
    case 'year': return 'Year Quiz';
    case 'decade': return `${filter.start}s`;
    default: return filter.name;
  }
}

/** The ten years of a decade, for the year filter. */
export const decadeYears = (start: number): number[] => Array.from({ length: 10 }, (_, i) => start + i);
