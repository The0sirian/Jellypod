# Skin Separation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the iPod Classic one skin on top of a skin-independent app, with a separate iOS-style App Settings screen.

**Architecture:** `src/core/` owns app settings, menu contents and the navigation model; `src/skins/ipod/` draws and operates them; App Settings is a set of Expo Router screens under `app/settings/`.

**Tech Stack:** Expo SDK 58, Expo Router, TypeScript, React Native core components.

**Spec:** `docs/superpowers/specs/2026-12-03-skin-separation-design.md`

## Global Constraints
- No new dependencies. Read the SDK 58 docs before using any Expo Router option (AGENTS.md).
- No `git push`. Commit after each task.
- Every task ends with `npx tsc --noEmit` and `npx expo lint` printing nothing.
- Only the Settings layout and the new Now Playing theme may change behaviour.
- Existing settings, downloads and sign-in survive the update.
- Move files with `git mv`; no logic changes in the same commit as a move.

## Review Focus
- Update over an old install: colour, clicker and themes must be unchanged, also after a second restart.
- A Siri action while App Settings is open: music starts, and Done shows a working skin.
- Offline Mode toggled in App Settings while a skin menu is open: the menu underneath shows the right content.
- Sign Out from App Settings: lands on login with no leftover modal, queue or lock screen entry.
- Left-edge swipe inside App Settings: goes back one iOS screen and does not also press MENU in the skin.

---

### Task 1: Move into core and skins

**Files:**
- Move to `src/core/`: `src/ipod/{nav.ts,pages.ts,sorting.ts,favorites.ts,quizFilter.ts,settings.ts}`
- Move to `src/skins/ipod/`: every other file in `src/ipod/`
- Modify: all importers (`app/index.tsx`, `src/{downloads,player,shortcuts,sync}`)

- [ ] `git mv` the files and fix import paths only.
- [ ] Typecheck and lint; `npx expo export --platform ios --output-dir dist` ends with "Exported".
- [ ] Commit `refactor: split src/ipod into core and skins/ipod`.

### Task 2: Split the settings

**Files:**
- Create: `src/skins/ipod/settings.ts`, `src/skins/ipod/migrate.ts`, `scripts/test-skin-migration.mjs`
- Modify: `src/core/settings.ts`, `theme.ts`, `ClickWheel.tsx`, `ColorPickerView.tsx`, `CoverFlowView.tsx`, `drawn.tsx`, `ArtPane.tsx`, `IPod.tsx`, `NowPlayingView.tsx`, `src/core/pages.ts`

**Interfaces — Produces:**
- `interface IpodSettings { bodyColor: string; clicker: ClickerMode; uiTheme: ThemeChoice; nowPlayingTheme: ThemeChoice; coverFlowTheme: ThemeChoice }`
- `migrate(legacy: Record<string, unknown> | null): Partial<IpodSettings>` (pure, no imports at runtime)
- `ipodSettingsStore`, `loadIpodSettings(): Promise<void>`, `updateIpodSettings(patch: Partial<IpodSettings>): void`
- SecureStore key `jellypod.skin.ipod`; app key stays `jellypod.settings`.

- [ ] Write the failing test:
```js
assert.deepEqual(migrate(null), {});
assert.deepEqual(migrate({ bodyColor: '#111111', clicker: 'sound', uiTheme: 'dark', coverFlowTheme: 'light' }),
  { bodyColor: '#111111', clicker: 'sound', uiTheme: 'dark', nowPlayingTheme: 'dark', coverFlowTheme: 'light' });
assert.equal(migrate({ haptics: false }).clicker, 'off');
assert.equal(migrate({ theme: 'silver' }).bodyColor, presets.find((p) => p.name === 'Silver').color);
```
- [ ] Run `node --experimental-strip-types scripts/test-skin-migration.mjs`; expect failure (module missing).
- [ ] Implement. Move the `theme` and `haptics` legacy handling out of `loadSettings`. `loadIpodSettings` reads its own key; when absent it migrates from the app key's raw JSON and saves at once.
- [ ] `usePalette()` keeps following `uiTheme`; `NowPlayingView` and what it renders follow `nowPlayingTheme`. Add "Now Playing" to the Theme menu.
- [ ] Test passes; typecheck, lint. Commit `refactor: iPod settings stored per skin, Now Playing theme`.

### Task 3: Cut core's dependencies on the iPod

**Files:**
- Create: `src/skins/types.ts`, `src/skins/index.ts`, `src/skins/ipod/index.ts`, `src/skins/ipod/pages.ts`
- Modify: `src/core/{nav.ts,pages.ts}`, `QuickMenu.tsx`, `app/index.tsx`, `eslint.config.js`

**Interfaces — Produces:**
- `interface Skin { id: string; name: string; Root: ComponentType; settingsRows(): MenuItem[]; features: { coverFlow?: () => Page }; feedback: { tick(): void; click(): void } }`
- `activeSkin(): Skin`, `registerSkin(skin: Skin): void` in `src/skins/index.ts`
- In core: `setSkinHooks(hooks: Pick<Skin, 'settingsRows' | 'features' | 'feedback'>): void` in `src/core/skinHooks.ts`, so core never imports `src/skins`.

- [ ] Add the lint rule (`no-restricted-imports`, pattern `**/skins/**`) for `src/{core,api,auth,db,downloads,player,sync,lyrics,shortcuts}/**`; `npx expo lint` now reports the violations.
- [ ] Move `themeMenu`, `colourMenu`, `colourPickerPage`, `coverFlowPage`, clicker and colour cycling into `src/skins/ipod/pages.ts`; haptics and click sound into the skin's `feedback`.
- [ ] Core's music menu lists "Cover Flow" only when `features.coverFlow` exists.
- [ ] Typecheck, lint (clean), export. Commit `refactor: core no longer imports the skin`.

### Task 4: App Settings screen

**Files:**
- Create: `app/settings/{_layout,index,about,app-icon}.tsx`, `src/appSettings/List.tsx` (grouped iOS list: `Section`, `SwitchRow`, `ValueRow`, `LinkRow`, light/dark)
- Modify: `app/_layout.tsx` (`settings` as a modal inside the signed-in group), `src/core/pages.ts`

**Interfaces — Consumes:** `updateSettings`, `setShuffle`, `setRepeat`, `syncOfflineData`, `lastSyncStore`, `appIconNames`, `setAppIcon`, `sessionActions.signOut`, `clearPageData`.

- [ ] Sections and rows exactly: PLAYBACK Shuffle, Repeat, Gapless Engine · LIBRARY Offline Mode, Sync Offline Data · DOWNLOADS (Task 5) · APPEARANCE App Icon · ACCOUNT About, Sign Out. Header button "Done".
- [ ] The skin's Settings menu becomes: `...settingsRows()`, then core's own last row `App Settings` → `router.push('/settings')`. Remove the moved rows.
- [ ] Sign Out asks with `Alert.alert('Sign Out?')`, dismisses the modal, then does what the old row did.
- [ ] While `/settings` is open the iPod's edge swipe does nothing.
- [ ] Typecheck, lint, export. Commit `feat: iOS-style App Settings screen`.

### Task 5: Downloads in App Settings

**Files:**
- Create: `app/settings/{download-all,download-queue}.tsx`
- Modify: `app/settings/index.tsx`, `src/core/pages.ts`

**Interfaces — Consumes:** `loadAlbumGroups`, `startDownloadAll`, `stopDownloadAll`, `downloadAllStore`, `downloadStore`, `pauseDownload`, `resumeDownload`, `removeDownload`, `removeAllDownloads`, `formatBytes`.

- [ ] DOWNLOADS rows: Download All (disabled offline), Download Queue (count, or the Wi-Fi wait label), Wi-Fi Only, Delete All (shows size, confirms).
- [ ] Download All screen: Stop while running, All Music (confirms), one row per letter with the same progress / Queued / started counts.
- [ ] Queue screen: one row per pending song; tap pauses or resumes; Cancel All confirms.
- [ ] Remove `downloadsMenu`, `downloadAllPage`, `queuePage`, `appIconMenu`, `aboutPage` and the Downloads row from core pages.
- [ ] Typecheck, lint, export. Commit `feat: manage downloads in App Settings`.

### Task 6: Verify and document

- [ ] Update `README.md`: structure, settings layout, how to add a skin.
- [ ] Run the migration test, typecheck, lint, `npx expo-doctor`, iOS export.
- [ ] Give the user a phone checklist: every main menu, playback, offline mode, a Siri action, settings carry-over, and the Review Focus lines.
- [ ] Commit `docs: skins and App Settings`.
