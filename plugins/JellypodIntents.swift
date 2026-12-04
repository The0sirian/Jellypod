import AppIntents
import Foundation

// Siri / Shortcuts actions for Jellypod. Each action leaves a jellypod://play?... link for the JS side
// (src/shortcuts/shortcuts.ts) and plays without bringing the app to the screen. (OpenURLIntent only takes web links,
// not an app's own scheme.) Copied into the app target by plugins/withSiriIntents.js.
//
// React Native only starts when the app gets a screen (SceneDelegate). So this works in the background while Jellypod is
// still in memory; when it was closed, nothing takes the link and iOS is asked to continue in the app.

@available(iOS 17.0, *)
extension ForegroundContinuableIntent {
  func play(_ url: URL) async throws -> some IntentResult & ProvidesDialog {
    let store = UserDefaults.standard
    await MainActor.run {
      store.removeObject(forKey: "jellypodLinkResult")
      store.set(Date().timeIntervalSince1970, forKey: "jellypodPendingAt")
      store.set(url.absoluteString, forKey: "jellypodPendingLink")
      NotificationCenter.default.post(name: Notification.Name("JellypodPendingLink"), object: nil)
    }
    // Waits up to 20 s for the answer; a link nobody has taken after 4 s means the app's code is not running.
    for tick in 1...80 {
      try await Task.sleep(nanoseconds: 250_000_000)
      if let result = store.string(forKey: "jellypodLinkResult") {
        // iOS may suspend the app once the action returns, so the music gets a moment to be heard first.
        if result == "Playing" { try await Task.sleep(nanoseconds: 2_000_000_000) }
        return .result(dialog: "\(result)")
      }
      // The link stays behind, and the app plays it once it is on screen.
      if tick == 16 && store.string(forKey: "jellypodPendingLink") != nil { throw needsToContinueInForegroundError() }
    }
    return .result(dialog: "Jellypod didn't answer")
  }
}

private func jellypodLink(_ query: [String: String]) -> URL {
  var c = URLComponents()
  c.scheme = "jellypod"
  c.host = "play"
  c.queryItems = query.map { URLQueryItem(name: $0.key, value: $0.value) }
  return c.url ?? URL(string: "jellypod://play")!
}

@available(iOS 17.0, *)
struct PlayAlbumIntent: AudioPlaybackIntent, ForegroundContinuableIntent {
  static var title: LocalizedStringResource = "Play Album"
  static var description = IntentDescription("Plays an album in Jellypod.")
  static var openAppWhenRun: Bool = false
  static var authenticationPolicy: IntentAuthenticationPolicy = .requiresAuthentication

  @Parameter(title: "Album", requestValueDialog: "Which album?")
  var album: String

  @Parameter(title: "Shuffle", default: false)
  var shuffle: Bool

  static var parameterSummary: some ParameterSummary {
    Summary("Play \(\.$album) in Jellypod") { \.$shuffle }
  }

  func perform() async throws -> some IntentResult & ProvidesDialog {
    var q = ["album": album]
    if shuffle { q["shuffle"] = "1" }
    return try await play(jellypodLink(q))
  }
}

@available(iOS 17.0, *)
struct PlayPlaylistIntent: AudioPlaybackIntent, ForegroundContinuableIntent {
  static var title: LocalizedStringResource = "Play Playlist"
  static var description = IntentDescription("Plays a playlist in Jellypod.")
  static var openAppWhenRun: Bool = false
  static var authenticationPolicy: IntentAuthenticationPolicy = .requiresAuthentication

  @Parameter(title: "Playlist", requestValueDialog: "Which playlist?")
  var playlist: String

  @Parameter(title: "Shuffle", default: false)
  var shuffle: Bool

  static var parameterSummary: some ParameterSummary {
    Summary("Play playlist \(\.$playlist) in Jellypod") { \.$shuffle }
  }

  func perform() async throws -> some IntentResult & ProvidesDialog {
    var q = ["playlist": playlist]
    if shuffle { q["shuffle"] = "1" }
    return try await play(jellypodLink(q))
  }
}

@available(iOS 17.0, *)
struct PlayArtistIntent: AudioPlaybackIntent, ForegroundContinuableIntent {
  static var title: LocalizedStringResource = "Play Artist"
  static var description = IntentDescription("Plays songs by an artist in Jellypod, shuffled.")
  static var openAppWhenRun: Bool = false
  static var authenticationPolicy: IntentAuthenticationPolicy = .requiresAuthentication

  @Parameter(title: "Artist", requestValueDialog: "Which artist?")
  var artist: String

  static var parameterSummary: some ParameterSummary {
    Summary("Play \(\.$artist) in Jellypod")
  }

  func perform() async throws -> some IntentResult & ProvidesDialog {
    return try await play(jellypodLink(["artist": artist]))
  }
}

@available(iOS 17.0, *)
struct PlaySongIntent: AudioPlaybackIntent, ForegroundContinuableIntent {
  static var title: LocalizedStringResource = "Play Song"
  static var description = IntentDescription("Plays a song in Jellypod.")
  static var openAppWhenRun: Bool = false
  static var authenticationPolicy: IntentAuthenticationPolicy = .requiresAuthentication

  @Parameter(title: "Song", requestValueDialog: "Which song?")
  var song: String

  static var parameterSummary: some ParameterSummary {
    Summary("Play song \(\.$song) in Jellypod")
  }

  func perform() async throws -> some IntentResult & ProvidesDialog {
    return try await play(jellypodLink(["song": song]))
  }
}

@available(iOS 17.0, *)
struct PlayFavoritesIntent: AudioPlaybackIntent, ForegroundContinuableIntent {
  static var title: LocalizedStringResource = "Play Favorites"
  static var description = IntentDescription("Plays your favorite songs in Jellypod, shuffled.")
  static var openAppWhenRun: Bool = false
  static var authenticationPolicy: IntentAuthenticationPolicy = .requiresAuthentication

  func perform() async throws -> some IntentResult & ProvidesDialog {
    return try await play(jellypodLink(["favorites": "1"]))
  }
}

@available(iOS 17.0, *)
struct PlayRandomAlbumIntent: AudioPlaybackIntent, ForegroundContinuableIntent {
  static var title: LocalizedStringResource = "Play Random Album"
  static var description = IntentDescription("Plays a random album in Jellypod.")
  static var openAppWhenRun: Bool = false
  static var authenticationPolicy: IntentAuthenticationPolicy = .requiresAuthentication

  func perform() async throws -> some IntentResult & ProvidesDialog {
    return try await play(jellypodLink(["random": "album"]))
  }
}

@available(iOS 17.0, *)
struct ShuffleLibraryIntent: AudioPlaybackIntent, ForegroundContinuableIntent {
  static var title: LocalizedStringResource = "Shuffle My Music"
  static var description = IntentDescription("Shuffles your whole library in Jellypod.")
  static var openAppWhenRun: Bool = false
  static var authenticationPolicy: IntentAuthenticationPolicy = .requiresAuthentication

  func perform() async throws -> some IntentResult & ProvidesDialog {
    return try await play(jellypodLink(["all": "1"]))
  }
}

// Phrases Siri understands without setting anything up. Phrases cannot contain free text, so the album/playlist/artist
// shortcuts ask "Which album?" after the phrase. Fixed names can be set up in the Shortcuts app with these same actions.
@available(iOS 17.0, *)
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
