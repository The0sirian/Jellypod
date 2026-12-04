# Ignore, Games, mixes and resume: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans (or subagent-driven-development).

**Goal and spec:** `docs/superpowers/specs/2026-12-04-ignore-games-mixes-design.md`.
**Architecture:** data and rules in `src/api` and `src/core` (no skin imports); drawing in `src/skins/ipod`.

## Global constraints

- No new dependencies. Everything must run in Expo Go.
- Commit per task. **Never push unless the user says so.**
- Per task: `npx tsc --noEmit`, `npx expo lint`, all `scripts/test-*.mjs`.
- Play Album is always the first, default row.
- iPod skin only.

## Review focus

- Everything ignored: shuffle and quiz say there is nothing to play, with no endless refetching.
- Offline: the ignored list from the last time online still applies.
- A dislike that fails to save: the row shows the old value.
- The prefetched Random Album was ignored after it was fetched: it is dropped.
- Siri and Shortcuts shuffles skip ignored items too.

## Tasks (in order)

### 1. Check dislikes on the real server (gate)
- Create `src/api/ignore.ts`: `setIgnored(api, userId, itemId, on): Promise<void>` (`updateUserItemRating` likes=false / `deleteUserItemRating`), `getIgnoredIds(api, userId)` returning `{ songs, albums, artists, genres: string[] }` (`filters: Dislikes`; artists and genres through their own endpoints).
- Add the quick setting `Ignore` (Off/On) next to Favorite in `QuickMenu.tsx`.
- **User check in Expo Go:** set it on one song, album, artist and genre, restart the app, all four still On. Stop here if any is lost.

### 2. Ignore takes effect
- `src/core/ignored.ts`: `ignoredStore` (saved on the phone, refreshed when online), `toggleIgnored(id)`.
- `src/core/ignoreFilter.ts`: `withoutIgnored(tracks, ignored): Track[]`, matching song, album, artist and genre. `Track` gains `artistIds` and `genreIds` in `toTrack` if missing; older downloads without them match on song and album only.
- Test `scripts/test-ignore.mjs`: one case per match kind, a track with no ids, everything ignored.
- Apply in: Shuffle All Songs, Random Album, artist and genre Shuffle All (`pages.ts`), quiz pool (`QuizView.tsx`), `shortcuts.ts` shuffles. Ignoring the playing song calls `next()`.
- Dimmed rows with an icon; `Settings > Ignored` page, select to un-ignore.

### 3. Heart on Now Playing
- `NowPlayingView.tsx`: heart beside the title from `effectiveFavorite(track.id, track.favorite)`; iPhone playback only.

### 4. Quiz clip choice
- `Settings.quizClip: 'random' | 'start'`; **Clip** row first in the quiz menu.
- `quizFilter.ts`: `bestKey(filter, clip)`: random gives `filterKey(filter)` (keeps old scores), start adds `:start`. Test it.
- `startClip` skips the seek for `start`.

### 5. Games menu and Brick
- Main menu: `Games` replaces `Music Quiz`; it lists Music Quiz and Brick.
- `src/core/brick.ts`: `newGame()`, `movePaddle(game, delta)`, `step(game, dt)` (pure). Test `scripts/test-brick.mjs`: wall, paddle and brick bounces, lost ball, cleared board.
- Page kind `brick`, `BrickView.tsx` (react-native-svg, already installed). Wheel moves, centre launches/pauses, MENU leaves; holding MENU or play/pause does nothing else mid-game. `Settings.brickBest`.

### 6. Recently Added and Most Played
- Music menu rows, online only. Recently Added reuses `recent()` from `core/library.ts`.
- `getMostPlayed(api, userId, limit = 50): Track[]` (sort by PlayCount descending, played only), shown with the usual Play / Play Shuffled rows.

### 7. Instant Mix
- `getInstantMix(api, userId, itemId): Track[]` (Jellyfin InstantMix endpoint), ignored removed.
- Quick setting on song, album, artist and Now Playing; online only; plays and opens Now Playing; "Failed" or empty leaves the current music alone.

### 8. Resume album
- `src/core/resume.ts`: per album `{ trackId, position }`, saved on the phone while its album plays in order; cleared when the last song finishes or shuffle is on.
- Album page: `Resume` row below Play Shuffled, only when saved. Check how `startAt` already applies saved positions so Play Album still starts at 0:00.

### 9. README and a pass in Expo Go
