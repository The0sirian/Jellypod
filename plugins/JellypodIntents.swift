import AppIntents
import Foundation

// Siri / Shortcuts actions for Jellypod. Each action opens the app and leaves a jellypod://play?... link for the JS side
// (src/shortcuts/shortcuts.ts). (OpenURLIntent only takes web links, not an app's own scheme.) Copied into the app target by plugins/withSiriIntents.js.

private func send(_ url: URL) {
  UserDefaults.standard.set(url.absoluteString, forKey: "jellypodPendingLink")
  NotificationCenter.default.post(name: Notification.Name("JellypodPendingLink"), object: nil)
}

@available(iOS 16.0, *)
private func jellypodLink(_ query: [String: String]) -> URL {
  var c = URLComponents()
  c.scheme = "jellypod"
  c.host = "play"
  c.queryItems = query.map { URLQueryItem(name: $0.key, value: $0.value) }
  return c.url ?? URL(string: "jellypod://play")!
}

@available(iOS 16.0, *)
struct PlayAlbumIntent: AppIntent {
  static var title: LocalizedStringResource = "Play Album"
  static var description = IntentDescription("Plays an album in Jellypod.")
  static var openAppWhenRun: Bool = true

  @Parameter(title: "Album", requestValueDialog: "Which album?")
  var album: String

  @Parameter(title: "Shuffle", default: false)
  var shuffle: Bool

  static var parameterSummary: some ParameterSummary {
    Summary("Play \(\.$album) in Jellypod") { \.$shuffle }
  }

  func perform() async throws -> some IntentResult {
    var q = ["album": album]
    if shuffle { q["shuffle"] = "1" }
    send(jellypodLink(q))
    return .result()
  }
}

@available(iOS 16.0, *)
struct PlayPlaylistIntent: AppIntent {
  static var title: LocalizedStringResource = "Play Playlist"
  static var description = IntentDescription("Plays a playlist in Jellypod.")
  static var openAppWhenRun: Bool = true

  @Parameter(title: "Playlist", requestValueDialog: "Which playlist?")
  var playlist: String

  @Parameter(title: "Shuffle", default: false)
  var shuffle: Bool

  static var parameterSummary: some ParameterSummary {
    Summary("Play playlist \(\.$playlist) in Jellypod") { \.$shuffle }
  }

  func perform() async throws -> some IntentResult {
    var q = ["playlist": playlist]
    if shuffle { q["shuffle"] = "1" }
    send(jellypodLink(q))
    return .result()
  }
}

@available(iOS 16.0, *)
struct PlayArtistIntent: AppIntent {
  static var title: LocalizedStringResource = "Play Artist"
  static var description = IntentDescription("Plays songs by an artist in Jellypod, shuffled.")
  static var openAppWhenRun: Bool = true

  @Parameter(title: "Artist", requestValueDialog: "Which artist?")
  var artist: String

  static var parameterSummary: some ParameterSummary {
    Summary("Play \(\.$artist) in Jellypod")
  }

  func perform() async throws -> some IntentResult {
    send(jellypodLink(["artist": artist]))
    return .result()
  }
}

@available(iOS 16.0, *)
struct PlaySongIntent: AppIntent {
  static var title: LocalizedStringResource = "Play Song"
  static var description = IntentDescription("Plays a song in Jellypod.")
  static var openAppWhenRun: Bool = true

  @Parameter(title: "Song", requestValueDialog: "Which song?")
  var song: String

  static var parameterSummary: some ParameterSummary {
    Summary("Play song \(\.$song) in Jellypod")
  }

  func perform() async throws -> some IntentResult {
    send(jellypodLink(["song": song]))
    return .result()
  }
}

@available(iOS 16.0, *)
struct PlayFavoritesIntent: AppIntent {
  static var title: LocalizedStringResource = "Play Favorites"
  static var description = IntentDescription("Plays your favorite songs in Jellypod, shuffled.")
  static var openAppWhenRun: Bool = true

  func perform() async throws -> some IntentResult {
    send(jellypodLink(["favorites": "1"]))
    return .result()
  }
}

@available(iOS 16.0, *)
struct PlayRandomAlbumIntent: AppIntent {
  static var title: LocalizedStringResource = "Play Random Album"
  static var description = IntentDescription("Plays a random album in Jellypod.")
  static var openAppWhenRun: Bool = true

  func perform() async throws -> some IntentResult {
    send(jellypodLink(["random": "album"]))
    return .result()
  }
}

@available(iOS 16.0, *)
struct ShuffleLibraryIntent: AppIntent {
  static var title: LocalizedStringResource = "Shuffle My Music"
  static var description = IntentDescription("Shuffles your whole library in Jellypod.")
  static var openAppWhenRun: Bool = true

  func perform() async throws -> some IntentResult {
    send(jellypodLink(["all": "1"]))
    return .result()
  }
}

// Phrases Siri understands without setting anything up. Phrases cannot contain free text, so the album/playlist/artist
// shortcuts ask "Which album?" after the phrase. Fixed names can be set up in the Shortcuts app with these same actions.
@available(iOS 16.0, *)
struct JellypodShortcuts: AppShortcutsProvider {
  static var appShortcuts: [AppShortcut] {
    AppShortcut(
      intent: PlayAlbumIntent(),
      phrases: ["Play an album in \(.applicationName)", "Play album in \(.applicationName)"],
      shortTitle: "Play Album", systemImageName: "opticaldisc")
    AppShortcut(
      intent: PlayPlaylistIntent(),
      phrases: ["Play a playlist in \(.applicationName)", "Play playlist in \(.applicationName)"],
      shortTitle: "Play Playlist", systemImageName: "music.note.list")
    AppShortcut(
      intent: PlayArtistIntent(),
      phrases: ["Play an artist in \(.applicationName)", "Play artist in \(.applicationName)"],
      shortTitle: "Play Artist", systemImageName: "music.mic")
    AppShortcut(
      intent: PlaySongIntent(),
      phrases: ["Play a song in \(.applicationName)", "Play song in \(.applicationName)"],
      shortTitle: "Play Song", systemImageName: "music.note")
    AppShortcut(
      intent: PlayFavoritesIntent(),
      phrases: ["Play my favorites in \(.applicationName)", "Play favorites in \(.applicationName)"],
      shortTitle: "Play Favorites", systemImageName: "heart")
    AppShortcut(
      intent: PlayRandomAlbumIntent(),
      phrases: ["Play a random album in \(.applicationName)", "Surprise me in \(.applicationName)"],
      shortTitle: "Random Album", systemImageName: "dice")
    AppShortcut(
      intent: PlayOnSpeakerIntent(),
      phrases: ["Play on a speaker with \(.applicationName)", "Play on speaker in \(.applicationName)"],
      shortTitle: "Play on Speaker", systemImageName: "hifispeaker")
    AppShortcut(
      intent: ShuffleLibraryIntent(),
      phrases: ["Shuffle my music in \(.applicationName)", "Shuffle all in \(.applicationName)"],
      shortTitle: "Shuffle Music", systemImageName: "shuffle")
  }
}
