/** App-level models, decoupled from the generated Jellyfin DTOs so the UI and DB stay simple. */

export interface Session {
  serverUrl: string;
  userId: string;
  userName: string;
  token: string;
  deviceId: string;
}

export interface Library {
  id: string;
  name: string;
  collectionType?: string;
}

export interface Album {
  id: string;
  name: string;
  artist: string;
  year?: number;
  /** Total length in seconds, when the server reports it (used for sorting Cover Flow). */
  duration?: number;
  /** When it was added to the library (milliseconds), for the Recently added sort. */
  added?: number;
  /** Marked as a favourite on the server. */
  favorite?: boolean;
  /** Disliked on the server. */
  ignored?: boolean;
  /** Item id whose Primary image to show (usually the album itself). */
  imageItemId?: string;
  /** Genre names, kept for browsing Genres offline. */
  genres?: string[];
}

export interface Artist {
  id: string;
  name: string;
  added?: number;
  favorite?: boolean;
  /** Disliked on the server. */
  ignored?: boolean;
  imageItemId?: string;
}

export interface Playlist {
  id: string;
  name: string;
  /** Number of songs, when the server reports it. */
  count?: number;
  /** Item id whose Primary image is the playlist's cover, when it has one. */
  imageItemId?: string;
  /** Changes when that cover does. */
  imageTag?: string;
  added?: number;
  favorite?: boolean;
  /** Disliked on the server. */
  ignored?: boolean;
}

export interface Genre {
  id: string;
  name: string;
  ignored?: boolean;
}

export interface Track {
  id: string;
  /** This song's place in the playlist it was loaded from (removing needs it). */
  entryId?: string;
  /** Release year (the Year Quiz). */
  year?: number;
  name: string;
  albumId?: string;
  albumName?: string;
  artist: string;
  indexNumber?: number;
  discNumber?: number;
  /** Seconds. */
  duration: number;
  /** File container reported by the server (mp3, flac, m4a, ...). */
  container?: string;
  /** Saved server position in seconds (0 if none). */
  resumePosition: number;
  added?: number;
  favorite?: boolean;
  /** Disliked on the server. */
  ignored?: boolean;
  imageItemId?: string;
  /** Genre names, kept for browsing Genres offline. */
  genres?: string[];
}

export const TICKS_PER_SECOND = 10_000_000;
