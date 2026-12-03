import { Redirect } from 'expo-router';

/** The Music skin is made of its own screens (app/(music)): this only goes there. */
export function MusicRoot() {
  return <Redirect href="/music" />;
}
