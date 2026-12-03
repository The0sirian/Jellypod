# Music Skin Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A second, touch-driven skin that looks and behaves about like Apple's Music app.

**Architecture:** Expo Router native tabs and stacks, with thin route files in `app/(music)/` and all views in
`src/skins/music/`. A new `src/core/library.ts` gives screens their data online or offline.

**Tech Stack:** Expo SDK 58, `expo-router/native-tabs`, React Native core components, `expo-image`.

**Spec:** `docs/superpowers/specs/2026-12-03-music-skin-design.md`

## Global Constraints
- Read the SDK 58 docs before using a navigation or Expo API (AGENTS.md); check option names against the installed
  types (large title is documented under two names).
- Install packages only with `npx expo install`.
- The iPod skin behaves as before; stored data survives; iPod stays the default skin.
- Accent `#FA233B`; follows the phone's light or dark mode; English text; no Apple name, logo or artwork.
- Core and services never import from `src/skins/` (existing lint rule).
- Local commits only. **No `git push`.**
- Every task ends with `npx tsc --noEmit`, `npx expo lint` (no output) and
  `npx expo export --platform ios --output-dir dist` ("Exported").

## Review Focus
- Switch skin while music plays: playback continues, the other skin shows the same song.
- A Siri link opening the app from scratch with the Music skin chosen: it plays and shows Now Playing.
- Offline with nothing downloaded: every screen shows an empty message, no error or endless spinner.
- A library of thousands of songs: lists scroll smoothly and the A–Z strip jumps to the right letter.
- Sign out and back in as another user: no previous user's lists remain.

---

## Stage 1: browsing

### Task 1: Skins can be switched
**Files:** Modify `src/skins/{types,index}.ts`, `src/skins/ipod/index.ts`, `src/core/{settings,skinHooks,pages}.ts`,
`src/shortcuts/shortcuts.ts`, `src/skins/ipod/IPod.tsx`, `app/{index,_layout}.tsx`, `app/settings/index.tsx`.
Create `src/shortcuts/useShortcuts.ts`, `app/settings/skin.tsx`.

**Produces:**
- `Settings.skin: 'ipod' | 'music'` (default `'ipod'`).
- `Skin { id; name; hooks: SkinHooks; Root: ComponentType }`; `activeSkin(): Skin` reads the setting (unknown id → iPod).
- `SkinHooks.showNowPlaying(): void`; `playAndShow` calls it instead of `push(nowPlayingPage)`.
- `useShortcuts(): void`: the Siri listener and runner moved out of `IPod.tsx`, called once from the root layout.

- [ ] Hooks are set when the skin becomes active (not on import).
- [ ] The root layout waits for `loadSettings()` before showing a skin, so the iPod does not flash first.
- [ ] App Settings, APPEARANCE: row "Skin" opening a checked list. Choosing calls `router.dismissTo('/')`.
- [ ] Checks; commit `feat: skins can be switched`.

### Task 2: Library data
**Files:** Create `src/core/library.ts`, `src/core/offlineFilter.ts`, `scripts/test-library.mjs`.

**Produces:**
- `offlineFilter.ts` (type imports only): `albumsWithSongs(albums, tracks)`, `artistsOf(albums, favorites: Set<string>): Artist[]`,
  `recentlyAdded(albums, n)`, `matches(name, term)` (ignores accents and capitals).
- `library.ts`, all `Promise`, online or offline by `networkStore`:
  `albums(q?: {artistId?, genreId?, favorite?})`, `artists(favorite?)`, `songs(favorite?)`, `genres()`, `playlists()`,
  `album(id): {album, tracks}`, `playlistTracks(id)`, `recent()` (30), `search(term): SearchResults`,
  `artUri(item, size): string | null` (saved cover offline). All music libraries together.
- `iPod`'s `pages.ts` is not changed.

- [ ] Failing test first:
```js
assert.deepEqual(albumsWithSongs([{ id: 'a' }, { id: 'b' }], [{ albumId: 'b' }]).map((a) => a.id), ['b']);
assert.deepEqual(recentlyAdded([{ id: 'x', added: 1 }, { id: 'y', added: 2 }], 1).map((a) => a.id), ['y']);
assert.equal(matches('Beyoncé', 'beyonce'), true);
assert.deepEqual(artistsOf([{ artist: 'Q' }, { artist: 'Q' }], new Set(['Q'])).map((a) => [a.name, a.favorite]), [['Q', true]]);
```
- [ ] `node --experimental-strip-types scripts/test-library.mjs`: fails, then passes after implementing.
- [ ] Checks; commit `feat: library data for touch skins`.

### Task 3: Tabs, Music home, mini player
**Files:** Create `app/(music)/_layout.tsx`, `app/(music)/music/{_layout,index}.tsx`, `app/(music)/search/{_layout,index}.tsx`,
`app/now-playing.tsx`, `src/skins/music/{index.ts,theme.ts,MusicHome.tsx,MiniPlayer.tsx,useLoad.ts,AlbumGrid.tsx}`.
Modify `app/_layout.tsx`, `src/skins/index.ts`.

**Consumes:** `library`, `playerStore`, `togglePlay`, `next`.
**Produces:** `useLoad<T>(load: () => Promise<T>, deps): {data?: T; error?: string; reload()}` (reloads on offline and
user change); `AlbumGrid({albums, header?})`; `useMusicColors()`; `musicSkin: Skin`.

- [ ] `musicSkin.Root` is `<Redirect href="/music" />`; `showNowPlaying` opens `/now-playing` (modal, swipe down).
  `now-playing.tsx` is a placeholder with title, artist and play/pause until Task 6.
- [ ] `NativeTabs`: "Music" and "Search" (`role="search"`), `BottomAccessory` with the mini player only when a track
  is loaded; its state comes from `playerStore`.
- [ ] Home rows: Playlists, Artists, Albums, Songs, Genres, Downloaded (hidden offline); "Recently Added" grid;
  header button opens `/settings`.
- [ ] Check in the installed types and docs that tabs and accessory run in Expo Go; note the answer in the README.
- [ ] Checks; commit `feat: Music skin tabs and home`.

### Task 4: Lists and grids
**Files:** Create `app/(music)/music/{songs,albums,artists,genres,playlists,favorites,downloaded,artist/[id],genre/[id]}.tsx`,
`src/skins/music/{IndexedList.tsx,sections.ts,PlayButtons.tsx,SortButton.tsx,rows.tsx}`, `scripts/test-sections.mjs`.

**Produces:** `sections<T>(items: T[], letter: (t: T) => string): {title: string; data: T[]}[]` (keeps input order);
`IndexedList` (sticky letter headers, A–Z strip, virtualised).

- [ ] Failing test: `sections(['Abba','Air','Beck'], (s) => s[0])` gives titles `['A','B']`, A holding both in order.
- [ ] Sorting through `sortBy`, `indexChar`, the existing sort configs and `updateSort`; headers and strip only when
  sorted by name.
- [ ] Play and Shuffle call `playQueue(list, start, shuffled)` with the shown order.
- [ ] Playlists starts with a "Favourites" row (songs, albums, artists).
- [ ] Empty and error states with Retry. Checks; commit `feat: Music skin lists and grids`.

### Task 5: Album and playlist pages, Search
**Files:** Create `app/(music)/music/{album/[id],playlist/[id]}.tsx`, `src/skins/music/{TrackPage.tsx,SearchResults.tsx}`;
modify `app/(music)/search/index.tsx`.

**Consumes:** `library.album`, `library.playlistTracks`, `library.search`, `downloadTracks`, `removeDownload`, `downloadStore`.

- [ ] Large cover, title, artist, genre · year, shuffle / Play / download (progress, then tick; tap again asks to
  remove), tracks with the playing one marked, then "N songs, M minutes".
- [ ] Album and search routes also reachable inside the Search tab's stack.
- [ ] Search field via `Stack.SearchBar`; 300 ms debounce; stale answers ignored.
- [ ] Checks; commit `feat: Music skin album pages and search`.
- [ ] **Stop: ask the user to try stage 1** (Expo Go or a push of their choosing).

## Stage 2: Now Playing

### Task 6: Now Playing
**Files:** Create `src/skins/music/{NowPlaying.tsx,Slider.tsx,Backdrop.tsx}`; modify `app/now-playing.tsx`.

**Produces:** `Slider({value, onChange?, onDone})`, `value` 0..1, drag and tap.

- [ ] Cover, title, artist, star (`toggleFavorite`), progress (`seek` on release), previous / play / next, volume
  (`setVolume`, `refreshVolume` on open and while visible).
- [ ] Backdrop: the cover, heavily blurred (`expo-image` `blurRadius`) under a dark layer; text always white.
- [ ] Nothing playing: close the sheet. Checks; commit `feat: Music skin Now Playing`.

## Stage 3: menus, lyrics, queue, AirPlay

### Task 7: Song and album menu
**Files:** Create `src/skins/music/itemMenu.ts`; use it from rows, grid, track page and Now Playing's ⋯.

**Produces:** `showItemMenu(item: {track: Track} | {album: Album}): void` using `ActionSheetIOS`: Play Next, Add to
Queue, Favourite / Unfavourite, Download / Remove Download. Download is hidden offline.

- [ ] Albums queue their tracks in order (Play Next keeps album order: add last to first).
- [ ] Checks; commit `feat: song and album menu`.

### Task 8: Lyrics and queue
**Files:** Create `src/skins/music/{Lyrics.tsx,Queue.tsx}`; modify `NowPlaying.tsx`.

**Consumes:** `lyricsStore`, `loadLyricsFor`, `lyricsOffset`, `playQueueIndex`, `moveInQueue`, `removeFromQueue`,
`setShuffle`, `setRepeat`.

- [ ] Lyrics button is dimmed without lyrics; the current line follows playback; tapping a synced line seeks to it.
- [ ] Queue: Up Next with up / down and remove buttons, shuffle and repeat. Checks; commit `feat: lyrics and queue`.

### Task 9: AirPlay and wrap-up
**Files:** Create `modules/jellypod-audio/ios/RoutePickerView.swift`, `src/skins/music/AirPlayButton.tsx`; modify
`JellypodAudioModule.swift`, `README.md`.

- [ ] Native view around `AVRoutePickerView`; the button is absent in Expo Go. Swift cannot be compiled here: say so.
- [ ] README: the Music skin and how skins are switched. Run all test scripts and `npx expo-doctor`.
- [ ] Phone checklist covering the Review Focus lines. Commit `feat: AirPlay button; docs`.
