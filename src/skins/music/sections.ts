/** Splits a sorted list under headers, keeping its order: a new header whenever the letter changes. */
export function sections<T>(items: T[], letter: (item: T) => string): { title: string; data: T[] }[] {
  const out: { title: string; data: T[] }[] = [];
  for (const item of items) {
    const title = letter(item);
    const last = out[out.length - 1];
    if (last?.title === title) last.data.push(item);
    else out.push({ title, data: [item] });
  }
  return out;
}
