# Visualiser test (added 2026-12-30)

A trial of the PC visualiser inside the app. Open it from Settings > Visualiser (test) while a song plays.

## Everything that changed (one commit: "feat: visualiser test screen")

| File | Change |
|---|---|
| `package.json`, `package-lock.json` | added `react-native-webview` |
| `app/visualiser.tsx` | new screen |
| `app/_layout.tsx` | one `Stack.Screen` line for `visualiser` |
| `app/settings/index.tsx` | one row, "Visualiser (test)" |
| `src/visualiser/page.json` | generated copy of `prototypes/visualiser.html` |
| `scripts/build-visualiser-page.mjs` | makes `page.json` |
| `scripts/test-visualiser.mjs` | checks the page's sound analysis |
| `docs/visualiser-test-notes.md` | this file |

`prototypes/` is not committed, so removing the test leaves the PC version untouched.
No existing player, download or skin code was changed.

## Remove it

    git revert <the "feat: visualiser test screen" commit>
    npm install

Or by hand: delete the new files above, drop the two added lines and run `npm uninstall react-native-webview`.

## How it works

The app plays the music as always. The screen hands the page a copy of the current song (the download, or a
temporary one from the server that is deleted right after) and tells it the playback position. The page reads
the sound from that copy; it never plays anything.

## Limits

- A streamed song is fetched a second time for the visualiser.
- The visualiser starts a few seconds after a song begins.
- Files over 80 MB are refused.
- The look settings on the phone are separate from those on the PC.
