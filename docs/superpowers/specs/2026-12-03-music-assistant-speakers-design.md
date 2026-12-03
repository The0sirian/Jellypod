# Music Assistant speakers (iPod skin)

## Intent
Jellypod stays an iPhone music player. On top of that it can start music on a Music Assistant speaker and control
what a speaker is playing, from the same iPod screens. Music Assistant uses the same Jellyfin library.

## Behaviour
- **Playing normally, and "Play Now", always plays on the iPhone.** A speaker only gets music through **Play On**.
- **Play On** (quick menu on an album, next to **Play Now**) opens a device list; the album starts on the chosen
  speaker. Now Playing has no Play On: the iPhone's playback is never moved to a speaker (changed after trying it).
- **Device list order:** speakers that are playing, then most recently used, then the rest by name.
- **Now Playing's title** (top left) is the device being shown: **iPhone**, or the speaker's name.
  - Tapping it opens the device list, a popup (changed after trying it).
  - Holding **MENU** on Now Playing opens the device list (it no longer goes back; a MENU press does).
    Elsewhere holding MENU still opens Now Playing.
- **Switching device only changes what you look at and control.** Nothing starts, stops or moves.
- Each speaker shows its own song, cover and progress. Wheel and buttons (volume, seek, play/pause, skip) act on
  that speaker only. A speaker playing nothing says so.
- After Play On, Now Playing shows that speaker.
- **App Settings → Music Assistant:** server address and access token (kept in the phone's secure storage), and a
  connection check. Without them the app looks and behaves as it does today.
- **Unreachable server or Offline Mode:** Now Playing falls back to iPhone, Play On says why, and local playback is
  never affected.

## Not in this version
Lock screen, Control Centre and Siri control of speakers; grouping rooms; editing a speaker's queue; the Music
skin; use away from home.

## Anti-goal
Music starting in a room by accident, or the iPhone player behaving worse because the server is slow or gone.

## Approaches
- **A. Talk to Music Assistant directly (chosen).** Its HTTP API with a token; a first test on the user's phone
  listed speakers, controlled them and played a Jellyfin song by its Jellyfin ID.
- **B. Go through Home Assistant.** A second system in between and less access to the queue.

State is read by asking again every couple of seconds, only while a speaker is on screen (builder's call; a live
connection can come later if this feels slow).

## How it fits
- Core gets the Music Assistant client and the selected device; the iPod skin only draws and forwards input, so
  another skin can use it later.
- A song is sent as `jellyfin://track/<id>`.
- To confirm against the server's `/api-docs` before building: starting several songs at once, reading a speaker's
  current song and progress, and previous/seek.

## Delivery and checking
1. Settings, device list and Play On.
2. Now Playing per device: title, switching, controls, hold MENU.

Each stage: typecheck, lint, iOS export, then a try in Expo Go. The throwaway test screen is removed in stage 1.
No push until asked.
