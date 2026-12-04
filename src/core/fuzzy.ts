/** Typo-forgiving name matching, used when the server's own search finds nothing. */

const words = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/** Edits (add, drop, change, swap two neighbours) needed to turn `a` into the start of `b`. */
function distance(a: string, b: string): number {
  let two: number[] = [];
  let one = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(one[j] + 1, row[j - 1] + 1, one[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j], two[j - 2] + 1);
    }
    two = one;
    one = row;
  }
  return Math.min(...one);
}

/** Short words must be right (a three-letter word may be off by one next to other words); longer ones may be a letter or two off. */
const allowed = (word: string, several: boolean) => (word.length < 3 || (word.length === 3 && !several) ? 0 : word.length <= 6 ? 1 : 2);

/** The items whose name has something close to every typed word, closest first. */
export function fuzzyFind<T>(items: T[], name: (item: T) => string, term: string, limit: number): T[] {
  const typed = words(term);
  if (!typed.length) return [];
  const found: { item: T; score: number }[] = [];
  for (const item of items) {
    const parts = words(name(item));
    let score = 0;
    const all = typed.every((word) => {
      let best = Infinity;
      for (const part of parts) {
        if (part.length < word.length - allowed(word, typed.length > 1)) continue;
        best = Math.min(best, part.startsWith(word) ? 0 : distance(word, part));
        if (!best) break;
      }
      score += best;
      return best <= allowed(word, typed.length > 1);
    });
    if (all) found.push({ item, score });
  }
  return found.sort((a, b) => a.score - b.score).slice(0, limit).map((f) => f.item);
}
