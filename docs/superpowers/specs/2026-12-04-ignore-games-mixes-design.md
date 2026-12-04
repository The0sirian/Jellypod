# Ignore, Games, mixes and resume

Status: approved.

## Features

1. **Heart on Now Playing** next to the title of a favourited song. Menus already show hearts.
2. **Ignore** (quick setting on songs, albums, artists, genres, and on Now Playing; on Now Playing it also skips).
   - Skipped by Shuffle All Songs, Random Album, artist and genre Shuffle All, Instant Mix and the Music Quiz.
   - Still plays when picked directly, or inside its album or a playlist.
   - Shown dimmed with an icon; listed under Settings > Ignored for undoing.
3. **Games** menu on the main menu, in place of Music Quiz; holds Music Quiz and Brick.
4. **Quiz clip** row: Random Part (default) or Start of Song, with separate best scores. Existing scores count as Random Part.
5. **Brick:** wheel moves the paddle, centre launches and pauses, MENU leaves; music keeps playing; best score saved.
6. **Instant Mix:** quick setting on a song, album or artist and on Now Playing, using Jellyfin's instant mix. Online only.
7. **Recently Added** and **Most Played** in the Music menu. Online only. Most Played lists songs.
8. **Resume album:** a "Resume" row under Play Album and Play Shuffled when an album was left part-way. Play Album stays the first, default row and starts from the beginning. Kept on the phone.

## Not doing

Sleep timer (iOS has one), smart downloads, volume levelling.

## Approaches (saving Ignore)

- **Jellyfin per-user dislike (chosen):** survives reinstall; the app must filter random picks itself.
- **On the phone only:** simpler, lost on reinstall.

First step is to confirm on the real server that a dislike sticks on songs, albums, artists and genres. If it does not, come back before choosing another way.

Found in testing: Jellyfin 10.11's `filters=Dislikes` returns the liked items, so the flag is read from each item's own data. Settings > Ignored and filtering need to use that flag too.

## Left to the builder

Icons, wording of empty lists, list lengths, Brick layout and speed.
