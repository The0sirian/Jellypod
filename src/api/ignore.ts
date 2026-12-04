import type { Api } from '@jellyfin/sdk';
import { getUserDataApi } from '@jellyfin/sdk/lib/utils/api/user-data-api';
import { getLibraryApi } from '@jellyfin/sdk/lib/utils/api/library-api';

/** Ignored is the user's "dislike" on the server: set it, or clear the rating again. */
export async function setIgnored(api: Api, userId: string, itemId: string, on: boolean) {
  const userData = getUserDataApi(api);
  if (on) await userData.updateUserItemRating({ itemId, userId, likes: false });
  else await userData.deleteUserItemRating({ itemId, userId });
}

/**
 * Whether one song, album, artist or genre is disliked. Asked per item: Jellyfin's "Dislikes" list filter (10.11)
 * returns the liked items instead, so it can't be used.
 */
export async function getIgnored(api: Api, userId: string, itemId: string): Promise<boolean> {
  const res = await getLibraryApi(api).getItem({ itemId, userId });
  return res.data.UserData?.Likes === false;
}
