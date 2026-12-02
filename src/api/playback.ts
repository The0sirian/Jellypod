import type { Api } from '@jellyfin/sdk';
import { getSessionApi } from '@jellyfin/sdk/lib/utils/api/session-api';
import { getUserDataApi } from '@jellyfin/sdk/lib/utils/api/user-data-api';
import { PlayMethod } from '@jellyfin/sdk/lib/generated-client/models';
import { TICKS_PER_SECOND } from './types';

const ticks = (seconds: number) => Math.round(seconds * TICKS_PER_SECOND);

export async function reportStart(api: Api, itemId: string, position: number, local: boolean) {
  await getSessionApi(api).reportPlaybackStart({
    playbackStartInfo: {
      ItemId: itemId,
      PositionTicks: ticks(position),
      CanSeek: true,
      PlayMethod: local ? PlayMethod.DirectPlay : PlayMethod.DirectStream,
    },
  });
}

export async function reportProgress(api: Api, itemId: string, position: number, paused: boolean) {
  await getSessionApi(api).reportPlaybackProgress({
    playbackProgressInfo: { ItemId: itemId, PositionTicks: ticks(position), IsPaused: paused, CanSeek: true },
  });
}

export async function reportStopped(api: Api, itemId: string, position: number) {
  await getSessionApi(api).reportPlaybackStopped({
    playbackStopInfo: { ItemId: itemId, PositionTicks: ticks(position) },
  });
}

export async function markPlayed(api: Api, userId: string, itemId: string, datePlayed?: string) {
  await getUserDataApi(api).markPlayedItem({ itemId, userId, datePlayed });
}
