# The Music skin

## Intent
A second skin that looks and behaves about like the Music app already on the user's iPhone, as an everyday touch
player next to the iPod Classic. References: user screenshots of Now Playing, Songs, Albums and a single's album page.

## Goals
- Two tabs, **Music** and **Search**, a mini player above them, full Now Playing.
- Touch only, native iOS feel (Liquid Glass on iOS 26+).
- A **Skin** chooser in App Settings. iPod Classic stays the default.

## Non-goals
Radio, Home or Mixes tab; music quiz; Cover Flow; Apple's name, logo or artwork.

## Anti-goal
The iPod skin behaving differently, or anything stored being lost, because of this skin.

## Approaches
- **A. Apple's own components (chosen by the user):** Expo Router native tabs, bottom accessory and native stack.
  Real glass, large titles, search tab and swipe back. Screen files must live in `app/`.
- **B. Drawn by us** inside the skin's folder: self-contained, but only imitates iOS and is more work.

## Screens
```
Music                         [settings]
  Playlists / Artists / Albums / Songs / Genres / Downloaded
  Recently Added   (2-column grid)
[ mini player: cover, title, artist, play/pause, next ]
[ Music ]                         ( Search )
```
- **Lists** (Songs, Artists, Genres, Playlists): artwork rows, letter headers, A–Z strip, **Play** and **Shuffle**
  on top, sort button top right (the same sort choices as now).
- **Albums:** 2-column grid with the same headers, strip and buttons.
- **Album / playlist page:** large cover, title, artist, genre and year, shuffle, **Play**, download, track list,
  then song count and length.
- **Artist and genre:** their albums as a grid.
- **Favourites:** an entry at the top of Playlists, with favourite songs, albums and artists.
- **Recently Added:** the 30 newest albums.
- **Several music libraries:** shown together (builder's call).
- **Downloaded:** downloaded albums.
- **Now Playing** (sheet, swipe down to close): large cover, background coloured from the cover, title and artist,
  star, ⋯, progress with scrubbing, previous / play / next, volume (the phone's), lyrics, AirPlay, queue
  (reorder, remove, shuffle, repeat).
- **Search:** search field; artists, albums and songs.
- **Long-press or ⋯** on a song or album: Play Next, Add to Queue, Favourite, Download / Remove Download.
- **Offline mode:** same screens with downloaded music only; the Downloaded row is hidden.

## How it fits
- Skin code in `src/skins/music/`; thin route files in `app/(music)/`. The root route shows the chosen skin.
- Switching skin takes effect at once; music keeps playing. The choice is an app setting.
- Data: a new `src/core/library.ts` returns albums, artists, songs, genres, playlists and search results, online or
  offline. Screens never ask which. The iPod's menus move onto its offline helpers only where behaviour is identical.
- Playback, downloads, favourites, sorting, lyrics and Siri are reused. "Show Now Playing" (used by Siri actions)
  becomes something each skin provides, instead of pushing an iPod page.
- AirPlay button: the system route picker, added to `modules/jellypod-audio` (standalone build only).
- Mini player state comes from the player store (the accessory is mounted twice).
- The build must use Xcode 26 or later (the workflow takes the latest stable).

## Builder's calls (please check)
- Follows the phone's light or dark mode, accent #FA233B. No skin options yet, so the top-right button opens
  App Settings directly.
- App icon does not change with the skin.
- English text, like the rest of the app.
- A–Z strip, letter headers and cover colours are ours to draw; exact match with Apple is not promised.
- Cover-derived background may start as a blurred cover if reading its colours needs a new native piece.

## Delivery and checking
1. Skin chooser, tabs, browsing and album pages, with a simple mini player.
2. Now Playing.
3. Long-press menus, lyrics, queue, AirPlay.

Each stage: typecheck, lint, iOS export, a try in Expo Go where possible (to save builds), then a phone checklist.
Local commits only; nothing is pushed until asked.
