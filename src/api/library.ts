import type { Api } from '@jellyfin/sdk';
import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models';
import { BaseItemKind, ItemFields, ItemFilter, ItemSortBy, MediaType, SortOrder } from '@jellyfin/sdk/lib/generated-client/models';
import { getInstantMixApi } from '@jellyfin/sdk/lib/utils/api/instant-mix-api';
import { getLibraryApi } from '@jellyfin/sdk/lib/utils/api/library-api';
import { getGenreApi } from '@jellyfin/sdk/lib/utils/api/genre-api';
import { getPlaylistApi } from '@jellyfin/sdk/lib/utils/api/playlist-api';
import { getUserViewApi } from '@jellyfin/sdk/lib/utils/api/user-view-api';
import { getArtistApi } from '@jellyfin/sdk/lib/utils/api/artist-api';
import { getAuthenticationApi } from '@jellyfin/sdk/lib/utils/api/authentication-api';
import { TICKS_PER_SECOND, type Album, type Artist, type Genre, type Library, type Playlist, type Track } from './types';

export async function login(api: Api, username: string, password: string) {
  const res = await getAuthenticationApi(api).authenticateUserByName({
    authenticateUserByName: { Username: username, Pw: password },
  });
  const token = res.data.AccessToken;
  const user = res.data.User;
  if (!token || !user?.Id) throw new Error('Login failed: no token returned');
  return { token, userId: user.Id, userName: user.Name ?? username };
}

export async function getLibraries(api: Api, userId: string): Promise<Library[]> {
  const res = await getUserViewApi(api).getUserViews({ userId });
  return (res.data.Items ?? [])
    .filter((v) => v.CollectionType === 'music' || v.CollectionType === undefined || v.CollectionType === null)
    .map((v) => ({ id: v.Id!, name: v.Name ?? 'Library', collectionType: v.CollectionType ?? undefined }));
}

export async function getAlbums(
  api: Api,
  userId: string,
  opts: { parentId?: string; artistId?: string; genreId?: string; favorite?: boolean },
): Promise<Album[]> {
  const res = await getLibraryApi(api).getItems({
    userId,
    parentId: opts.parentId,
    albumArtistIds: opts.artistId ? [opts.artistId] : undefined,
    genreIds: opts.genreId ? [opts.genreId] : undefined,
    isFavorite: opts.favorite ? true : undefined,
    includeItemTypes: [BaseItemKind.MusicAlbum],
    fields: [ItemFields.DateCreated],
    recursive: true,
    sortBy: opts.artistId ? [ItemSortBy.ProductionYear, ItemSortBy.SortName] : [ItemSortBy.SortName],
    sortOrder: [SortOrder.Ascending],
    limit: 2000,
  });
  return (res.data.Items ?? []).map(toAlbum);
}

export async function getArtists(api: Api, userId: string, parentId?: string, favorite?: boolean): Promise<Artist[]> {
  const res = await getArtistApi(api).getAlbumArtists({
    userId, parentId, isFavorite: favorite ? true : undefined, fields: [ItemFields.DateCreated], limit: 2000,
  });
  return (res.data.Items ?? []).map(toArtist);
}

export async function getAlbum(api: Api, userId: string, albumId: string): Promise<Album> {
  const res = await getLibraryApi(api).getItem({ userId, itemId: albumId });
  return toAlbum(res.data);
}

export async function getAlbumTracks(api: Api, userId: string, albumId: string): Promise<Track[]> {
  const res = await getLibraryApi(api).getItems({
    userId,
    parentId: albumId,
    includeItemTypes: [BaseItemKind.Audio],
    recursive: true,
    sortBy: [ItemSortBy.ParentIndexNumber, ItemSortBy.IndexNumber, ItemSortBy.SortName],
    fields: [ItemFields.MediaSources],
  });
  return (res.data.Items ?? []).map(toTrack);
}

/** Upper bound for "all songs": the whole list is loaded at once, so this keeps huge libraries manageable. */
const SONG_LIMIT = 5000;

/**
 * Every song (or only favourites), sorted by title. With `random` the server picks a random selection in
 * random order instead, which is unbiased even when the library is bigger than the limit.
 */
export async function getSongs(
  api: Api,
  userId: string,
  opts: {
    parentId?: string; favorite?: boolean; random?: boolean; limit?: number;
    /** Only songs by this artist, in this genre, or from these years (the Music Quiz themes). */
    artistId?: string; genreId?: string; years?: number[];
  },
): Promise<Track[]> {
  const res = await getLibraryApi(api).getItems({
    userId,
    parentId: opts.parentId,
    isFavorite: opts.favorite ? true : undefined,
    artistIds: opts.artistId ? [opts.artistId] : undefined,
    genreIds: opts.genreId ? [opts.genreId] : undefined,
    years: opts.years,
    includeItemTypes: [BaseItemKind.Audio],
    fields: [ItemFields.DateCreated],
    recursive: true,
    sortBy: [opts.random ? ItemSortBy.Random : ItemSortBy.SortName],
    sortOrder: opts.random ? undefined : [SortOrder.Ascending],
    limit: opts.limit ?? SONG_LIMIT,
  });
  return (res.data.Items ?? []).map(toTrack);
}

/** The songs you have played most, most first. */
export async function getMostPlayed(api: Api, userId: string, limit = 50): Promise<Track[]> {
  const res = await getLibraryApi(api).getItems({
    userId, includeItemTypes: [BaseItemKind.Audio], recursive: true, fields: [ItemFields.DateCreated],
    filters: [ItemFilter.IsPlayed], sortBy: [ItemSortBy.PlayCount], sortOrder: [SortOrder.Descending], limit,
  });
  return (res.data.Items ?? []).map(toTrack);
}

/** Jellyfin's Instant Mix: songs like this song, album or artist. */
export async function getInstantMix(api: Api, userId: string, itemId: string): Promise<Track[]> {
  const res = await getInstantMixApi(api).getInstantMixFromItem({ itemId, userId, limit: 100 });
  return (res.data.Items ?? []).map(toTrack);
}

/** Every album, fetched page by page (the normal album list stops at 2000). */
export async function getAllAlbums(api: Api, userId: string): Promise<Album[]> {
  const PAGE = 500;
  const all: Album[] = [];
  for (let start = 0; ; start += PAGE) {
    const res = await getLibraryApi(api).getItems({
      userId,
      includeItemTypes: [BaseItemKind.MusicAlbum],
      recursive: true,
      sortBy: [ItemSortBy.SortName],
      sortOrder: [SortOrder.Ascending],
      startIndex: start,
      limit: PAGE,
    });
    const items = res.data.Items ?? [];
    all.push(...items.map(toAlbum));
    if (items.length < PAGE) break;
  }
  return all;
}

/** One random album, or null for an empty library. */
export async function getRandomAlbum(api: Api, userId: string): Promise<Album | null> {
  const res = await getLibraryApi(api).getItems({
    userId,
    includeItemTypes: [BaseItemKind.MusicAlbum],
    recursive: true,
    sortBy: [ItemSortBy.Random],
    limit: 1,
  });
  const first = res.data.Items?.[0];
  return first ? toAlbum(first) : null;
}

export interface SearchResults {
  artists: Artist[];
  albums: Album[];
  tracks: Track[];
  playlists: Playlist[];
}

/** Artists, albums, songs and playlists matching a search term. */
export async function searchLibrary(api: Api, userId: string, term: string): Promise<SearchResults> {
  const [artists, albums, tracks, playlists] = await Promise.all([
    getArtistApi(api).getAlbumArtists({ userId, searchTerm: term, limit: 20 }),
    getLibraryApi(api).getItems({ userId, searchTerm: term, includeItemTypes: [BaseItemKind.MusicAlbum], recursive: true, limit: 30 }),
    getLibraryApi(api).getItems({ userId, searchTerm: term, includeItemTypes: [BaseItemKind.Audio], recursive: true, limit: 50 }),
    getLibraryApi(api).getItems({ userId, searchTerm: term, includeItemTypes: [BaseItemKind.Playlist], mediaTypes: [MediaType.Audio], recursive: true, limit: 20 }),
  ]);
  return {
    artists: (artists.data.Items ?? []).map(toArtist),
    albums: (albums.data.Items ?? []).map(toAlbum),
    tracks: (tracks.data.Items ?? []).map(toTrack),
    playlists: (playlists.data.Items ?? []).map((p) => ({
      id: p.Id!, name: p.Name ?? 'Playlist', count: p.ChildCount ?? undefined, imageItemId: p.ImageTags?.Primary ? p.Id! : undefined,
    })),
  };
}

/** The server only matches names, so albums by a found artist or holding a found song are added after those. */
export async function withRelatedAlbums(api: Api, userId: string, r: SearchResults): Promise<SearchResults> {
  const songAlbums = [...new Set(r.tracks.map((t) => t.albumId).filter((id): id is string => !!id))];
  const [byArtist, bySong] = await Promise.all([
    Promise.all(r.artists.map((a) => getAlbums(api, userId, { artistId: a.id }))),
    getItemsByIds(api, userId, songAlbums),
  ]);
  const all = [...r.albums, ...byArtist.flat(), ...bySong.map(toAlbum)];
  return { ...r, albums: [...new Map(all.map((a) => [a.id, a])).values()] };
}

/** Audio playlists. Jellyfin keeps playlists in their own library, so they aren't under the music library id. */
export async function getPlaylists(api: Api, userId: string): Promise<Playlist[]> {
  const res = await getLibraryApi(api).getItems({
    userId,
    includeItemTypes: [BaseItemKind.Playlist],
    mediaTypes: [MediaType.Audio],
    fields: [ItemFields.DateCreated],
    recursive: true,
    sortBy: [ItemSortBy.SortName],
    sortOrder: [SortOrder.Ascending],
  });
  return (res.data.Items ?? []).map((p) => ({
    id: p.Id!,
    name: p.Name ?? 'Playlist',
    count: p.ChildCount ?? undefined,
    imageItemId: p.ImageTags?.Primary ? p.Id! : undefined,
    imageTag: p.ImageTags?.Primary ?? undefined,
    added: p.DateCreated ? Date.parse(p.DateCreated) : undefined,
    favorite: p.UserData?.IsFavorite ?? undefined, ignored: p.UserData?.Likes === false || undefined,
  }));
}

export async function getPlaylistTracks(api: Api, userId: string, playlistId: string): Promise<Track[]> {
  const res = await getPlaylistApi(api).getPlaylistItems({ playlistId, userId, fields: [ItemFields.MediaSources, ItemFields.DateCreated] });
  return (res.data.Items ?? []).map(toTrack);
}

/** The artist to open for a song: its album artist, or else its first artist. */
export async function getTrackArtist(api: Api, userId: string, trackId: string): Promise<{ id: string; name: string } | null> {
  const res = await getLibraryApi(api).getItems({ userId, ids: [trackId] });
  const item = res.data.Items?.[0];
  const artist = item?.AlbumArtists?.[0] ?? item?.ArtistItems?.[0];
  return artist?.Id ? { id: artist.Id, name: artist.Name ?? 'Artist' } : null;
}

export async function addToPlaylist(api: Api, userId: string, playlistId: string, trackId: string) {
  await getPlaylistApi(api).addItemToPlaylist({ playlistId, userId, ids: [trackId] });
}

export async function removeFromPlaylist(api: Api, playlistId: string, entryId: string) {
  await getPlaylistApi(api).removeItemFromPlaylist({ playlistId, entryIds: [entryId] });
}

export async function createPlaylist(api: Api, userId: string, name: string, trackId: string) {
  const res = await getPlaylistApi(api).createPlaylist({ createPlaylistDto: { Name: name, Ids: [trackId], UserId: userId, MediaType: MediaType.Audio } });
  return res.data.Id;
}

/** Genres that have albums in the library. */
export async function getGenres(api: Api, userId: string, parentId?: string): Promise<Genre[]> {
  const res = await getGenreApi(api).getGenres({
    userId,
    parentId,
    includeItemTypes: [BaseItemKind.MusicAlbum],
    sortBy: [ItemSortBy.SortName],
    sortOrder: [SortOrder.Ascending],
  });
  return (res.data.Items ?? []).map((g) => ({ id: g.Id!, name: g.Name ?? 'Unknown genre', ignored: g.UserData?.Likes === false || undefined }));
}

export function toAlbum(i: BaseItemDto): Album {
  return {
    id: i.Id!,
    name: i.Name ?? 'Unknown album',
    artist: i.AlbumArtist ?? i.Artists?.[0] ?? 'Unknown artist',
    year: i.ProductionYear ?? undefined,
    duration: i.RunTimeTicks ? i.RunTimeTicks / TICKS_PER_SECOND : undefined,
    added: i.DateCreated ? Date.parse(i.DateCreated) : undefined,
    favorite: i.UserData?.IsFavorite ?? undefined, ignored: i.UserData?.Likes === false || undefined,
    imageItemId: i.ImageTags?.Primary ? i.Id! : undefined,
    genres: i.Genres?.length ? i.Genres : undefined,
  };
}

/** Albums or songs by id, with their genres: used to refresh what is kept on the phone for offline browsing. */
export async function getItemsByIds(api: Api, userId: string, ids: string[]): Promise<BaseItemDto[]> {
  if (!ids.length) return [];
  const res = await getLibraryApi(api).getItems({
    userId, ids, fields: [ItemFields.Genres, ItemFields.DateCreated, ItemFields.MediaSources, ItemFields.Etag], limit: ids.length,
  });
  return res.data.Items ?? [];
}

export function toArtist(a: BaseItemDto): Artist {
  return {
    id: a.Id!,
    name: a.Name ?? 'Unknown artist',
    added: a.DateCreated ? Date.parse(a.DateCreated) : undefined,
    favorite: a.UserData?.IsFavorite ?? undefined, ignored: a.UserData?.Likes === false || undefined,
    imageItemId: a.ImageTags?.Primary ? a.Id! : undefined,
  };
}

export function toTrack(i: BaseItemDto): Track {
  const ticks = i.UserData?.PlaybackPositionTicks ?? 0;
  return {
    id: i.Id!,
    name: i.Name ?? 'Unknown track',
    albumId: i.AlbumId ?? undefined,
    albumName: i.Album ?? undefined,
    year: i.ProductionYear ?? undefined,
    entryId: i.PlaylistItemId ?? undefined,
    artist: i.Artists?.join(', ') || i.AlbumArtist || 'Unknown artist',
    indexNumber: i.IndexNumber ?? undefined,
    discNumber: i.ParentIndexNumber ?? undefined,
    duration: (i.RunTimeTicks ?? 0) / TICKS_PER_SECOND,
    container: i.MediaSources?.[0]?.Container ?? i.Container ?? undefined,
    resumePosition: ticks / TICKS_PER_SECOND,
    added: i.DateCreated ? Date.parse(i.DateCreated) : undefined,
    favorite: i.UserData?.IsFavorite ?? undefined, ignored: i.UserData?.Likes === false || undefined,
    imageItemId: i.AlbumId && i.AlbumPrimaryImageTag ? i.AlbumId : i.ImageTags?.Primary ? i.Id! : undefined,
    genres: i.Genres?.length ? i.Genres : undefined,
  };
}
