# Separating the app from the iPod skin

## Intent
The app (technology) becomes one core, and the iPod Classic becomes the first **skin** on top of it, so that more
skins can be added later. A skin owns the whole experience: browsing, Now Playing, controls and its own settings.

## Goals
- Core: Jellyfin, sign-in, downloads, offline data, playback, search, Siri, and *what* the menus contain.
- iPod Classic skin: how it all looks and how it is operated.
- A new Settings layout (below).

## Non-goals
- No second skin in this round.
- No other backlog items (icon previews, battery charging, minigames).

## Anti-goal
Anything behaving differently apart from the Settings layout and the new Now Playing theme. Existing settings,
downloads and sign-in must survive the update.

## Approaches
1. **Move folders and split settings only.** Quick, but the menu contents stay inside the iPod, so every new skin
   would rewrite them.
2. **Core owns menu contents and navigation as data; skins draw and operate them.** (Chosen.) Builds on the
   existing `Page` / `MenuItem` model.
3. **Core offers only data; each skin builds its own menus and navigation.** Most freedom, far more work per skin.

## Structure
- `src/core/`: app settings, menu contents (from today's `pages.ts`), navigation and page model, sorting,
  favorites, quiz themes. Never imports from `src/skins/`.
- `src/skins/ipod/`: click wheel, screen views, drawn artwork, colours, themes, click sound, iPod settings.
- `src/skins/index.ts`: the list of skins and the active one. A skin provides an id, a name, its root screen and its
  settings rows.
- `src/api`, `auth`, `db`, `downloads`, `player`, `sync`, `lyrics`, `shortcuts` stay, and stop importing iPod files.
- A lint rule blocks imports from core and services into skins.

Things core needs from a skin (for example the click on a menu change) are passed in by the skin, not imported.
Cover Flow and the colour picker are iPod screens: core lists "Cover Flow" only when the skin offers it.

## Settings
Each skin's Settings screen is drawn by the skin and ends with **App Settings**. That row opens a separate
**iOS-style screen** that belongs to the app, not to any skin: touch controls, grouped rows and switches, following
the phone's light or dark mode. "Done" or swiping it away returns to the skin where you left it.

```
Skin (iPod Classic)            App Settings (iOS style)           Done
  Theme                          PLAYBACK   Shuffle, Repeat, Gapless Engine
  Clicker                        LIBRARY    Offline Mode, Sync Offline Data
  App Settings  ->               DOWNLOADS  Download All, Download Queue, Wi-Fi Only, Delete All
                                 APPEARANCE App Icon
                                 ACCOUNT    About, Sign Out
```
- It is an Expo Router screen outside `src/skins/`, built with React Native's own components (no new library).
- The wheel and skin are not involved while it is open.
- Downloads belong to the app and are shared by all skins, so managing them (including storage used) happens only
  here. Playing downloaded music stays in each skin's browsing (offline menus).
- A "Skin" chooser goes under APPEARANCE once there is a second skin.

## Stored settings
- App: offline mode, Wi-Fi only, gapless, app icon, repeat, sorts, lyrics on/off and timing, quiz bests, last cover.
- iPod skin, stored per skin: colour, clicker, menu theme, Cover Flow theme, and the new Now Playing theme.
- On first start, existing values are copied over; Now Playing starts with the current menu theme.
- Shuffle keeps working as now (set by how playback is started, not remembered).

## Delivery and checking
- Small local commits, each passing typecheck and lint. Nothing is pushed until asked.
- Move first, change behaviour second, so moves are easy to review.
- There is no automated test suite: check with typecheck, lint, an Expo bundle export, and a phone checklist
  covering every menu, playback, offline mode, Siri and settings carry-over.
