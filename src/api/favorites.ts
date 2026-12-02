import type { Api } from '@jellyfin/sdk';
import { getUserDataApi } from '@jellyfin/sdk/lib/utils/api/user-data-api';

/** Marks an album, song, artist or playlist as a favourite on the server, or removes the mark. */
export async function setFavorite(api: Api, userId: string, itemId: string, on: boolean) {
  const userData = getUserDataApi(api);
  if (on) await userData.markFavoriteItem({ itemId, userId });
  else await userData.unmarkFavoriteItem({ itemId, userId });
}
