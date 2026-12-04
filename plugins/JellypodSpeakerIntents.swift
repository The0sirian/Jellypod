import AppIntents
import Foundation
import Security

// "Play on Speaker": runs without opening the app. It reads the sign-in details the app saved, finds the songs on
// Jellyfin and hands them to Music Assistant. Mirrors src/core/musicAssistant.ts and src/shortcuts/shortcuts.ts.
// The iPhone's own player is not touched.

private let maxQueue = 200

private struct SpeakerError: Error, CustomLocalizedStringResourceConvertible {
  let message: String
  init(_ message: String) { self.message = message }
  var localizedStringResource: LocalizedStringResource { "\(message)" }
}

/// A value saved with expo-secure-store (its service and account naming).
private func stored(_ key: String) -> [String: Any]? {
  let name = Data(key.utf8)
  let query: [String: Any] = [
    kSecClass as String: kSecClassGenericPassword,
    kSecAttrService as String: "app:no-auth",
    kSecAttrGeneric as String: name,
    kSecAttrAccount as String: name,
    kSecMatchLimit as String: kSecMatchLimitOne,
    kSecReturnData as String: true,
  ]
  var item: CFTypeRef?
  guard SecItemCopyMatching(query as CFDictionary, &item) == errSecSuccess, let data = item as? Data else { return nil }
  return (try? JSONSerialization.jsonObject(with: data)) as? [String: Any]
}

private func fetchJson(_ request: URLRequest, from service: String) async throws -> Any? {
  var request = request
  request.timeoutInterval = 8
  let data: Data
  let response: URLResponse
  do {
    (data, response) = try await URLSession.shared.data(for: request)
  } catch {
    throw SpeakerError("Can't reach \(service)")
  }
  let status = (response as? HTTPURLResponse)?.statusCode ?? 0
  guard (200..<300).contains(status) else { throw SpeakerError("\(service) answered with error \(status)") }
  return data.isEmpty ? nil : try? JSONSerialization.jsonObject(with: data, options: [.fragmentsAllowed])
}

// MARK: Music Assistant

@discardableResult
private func musicAssistant(_ command: String, _ args: [String: Any] = [:]) async throws -> Any? {
  if stored("jellypod.settings")?["offlineMode"] as? Bool == true { throw SpeakerError("Offline Mode is on") }
  let saved = stored("music-assistant")
  guard let server = saved?["server"] as? String, let token = saved?["token"] as? String, !server.isEmpty, !token.isEmpty
  else { throw SpeakerError("Music Assistant is not set up in Jellypod") }
  var base = server.hasPrefix("http://") || server.hasPrefix("https://") ? server : "http://\(server)"
  while base.hasSuffix("/") { base.removeLast() }
  guard let url = URL(string: "\(base)/api") else { throw SpeakerError("The Music Assistant address is not valid") }
  var request = URLRequest(url: url)
  request.httpMethod = "POST"
  request.setValue("application/json", forHTTPHeaderField: "Content-Type")
  request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
  request.httpBody = try JSONSerialization.data(withJSONObject: ["message_id": "1", "command": command, "args": args])
  return try await fetchJson(request, from: "Music Assistant")
}

/// The speakers the app offers too: usable ones that aren't switched off in App Settings.
private func speakers() async throws -> [(id: String, name: String)] {
  let all = try await musicAssistant("players/all") as? [[String: Any]] ?? []
  let hidden = stored("music-assistant")?["hidden"] as? [String] ?? []
  return all.compactMap { player in
    guard let id = player["player_id"] as? String, let name = player["name"] as? String,
          player["available"] as? Bool == true, player["enabled"] as? Bool != false,
          player["hide_in_ui"] as? Bool != true, !hidden.contains(id) else { return nil }
    return (id: id, name: name)
  }.sorted { $0.name.localizedCaseInsensitiveCompare($1.name) == .orderedAscending }
}

// MARK: Jellyfin

private func jellyfin(_ path: String, _ query: [String: String]) async throws -> [[String: Any]] {
  guard let session = stored("jellypod.session"), let server = session["serverUrl"] as? String,
        let token = session["token"] as? String, let user = session["userId"] as? String
  else { throw SpeakerError("Sign in to Jellypod first") }
  var base = server
  while base.hasSuffix("/") { base.removeLast() }
  var components = URLComponents(string: base + path)
  components?.queryItems = query.merging(["userId": user]) { a, _ in a }.map { URLQueryItem(name: $0.key, value: $0.value) }
  // A "+" in a name would otherwise arrive as a space.
  let encoded = components?.percentEncodedQuery?.replacingOccurrences(of: "+", with: "%2B")
  components?.percentEncodedQuery = encoded
  guard let url = components?.url else { throw SpeakerError("The Jellyfin address is not valid") }
  var request = URLRequest(url: url)
  let device = session["deviceId"] as? String ?? "jellypod-siri"
  request.setValue("MediaBrowser Client=\"Jellypod\", Device=\"iPhone\", DeviceId=\"\(device)\", Version=\"1.0.0\", Token=\"\(token)\"",
                   forHTTPHeaderField: "Authorization")
  let json = try await fetchJson(request, from: "Jellyfin") as? [String: Any]
  return json?["Items"] as? [[String: Any]] ?? []
}

/// The exact match for a spoken name, otherwise the first one that contains it. Ignores accents and capitals.
private func best(_ items: [[String: Any]], _ wanted: String) -> String? {
  func plain(_ s: String) -> String {
    s.folding(options: [.diacriticInsensitive, .caseInsensitive], locale: nil).trimmingCharacters(in: .whitespacesAndNewlines)
  }
  let w = plain(wanted)
  let match = items.first { plain($0["Name"] as? String ?? "") == w }
    ?? items.first { plain($0["Name"] as? String ?? "").contains(w) }
  return match?["Id"] as? String
}

private func songs(_ extra: [String: String], random: Bool) async throws -> [[String: Any]] {
  var query = ["IncludeItemTypes": "Audio", "Recursive": "true", "Limit": String(maxQueue),
               "SortBy": random ? "Random" : "SortName"]
  query.merge(extra) { _, new in new }
  return try await jellyfin("/Items", query)
}

private func tracks(_ what: SpeakerContent, _ name: String, shuffle: Bool) async throws -> [String] {
  var found: [[String: Any]] = []
  switch what {
  case .album:
    let albums = try await jellyfin("/Items", ["searchTerm": name, "IncludeItemTypes": "MusicAlbum", "Recursive": "true", "Limit": "30"])
    if let id = best(albums, name) {
      found = try await songs(["parentId": id, "SortBy": "ParentIndexNumber,IndexNumber,SortName"], random: false)
    }
  case .playlist:
    let lists = try await jellyfin("/Items", ["IncludeItemTypes": "Playlist", "MediaTypes": "Audio", "Recursive": "true"])
    if let id = best(lists, name) { found = try await jellyfin("/Playlists/\(id)/Items", [:]) }
  case .artist:
    let artists = try await jellyfin("/Artists/AlbumArtists", ["searchTerm": name, "Limit": "20"])
    if let id = best(artists, name) { found = try await songs(["artistIds": id], random: shuffle) }
  case .genre:
    let genres = try await jellyfin("/Genres", ["IncludeItemTypes": "MusicAlbum"])
    if let id = best(genres, name) { found = try await songs(["genreIds": id], random: shuffle) }
  case .song:
    let matches = try await jellyfin("/Items", ["searchTerm": name, "IncludeItemTypes": "Audio", "Recursive": "true", "Limit": "50"])
    if let id = best(matches, name) { return [id] }
  case .favorites:
    found = try await songs(["isFavorite": "true"], random: shuffle)
  }
  let ids = found.compactMap { $0["Id"] as? String }
  return Array((shuffle ? ids.shuffled() : ids).prefix(maxQueue))
}

// MARK: The action

@available(iOS 16.0, *)
enum SpeakerContent: String, AppEnum {
  case album, playlist, artist, genre, song, favorites

  static var typeDisplayRepresentation: TypeDisplayRepresentation = "Music Type"
  static var caseDisplayRepresentations: [SpeakerContent: DisplayRepresentation] = [
    .album: "Album", .playlist: "Playlist", .artist: "Artist", .genre: "Genre", .song: "Song", .favorites: "Favorites",
  ]
}

@available(iOS 16.0, *)
enum SpeakerRepeat: String, AppEnum {
  case off, all, one

  static var typeDisplayRepresentation: TypeDisplayRepresentation = "Repeat"
  static var caseDisplayRepresentations: [SpeakerRepeat: DisplayRepresentation] = [.off: "Off", .all: "All", .one: "One"]
}

@available(iOS 16.0, *)
struct SpeakerNames: DynamicOptionsProvider {
  func results() async throws -> [String] {
    try await speakers().map { $0.name }
  }
}

@available(iOS 16.0, *)
struct PlayOnSpeakerIntent: AppIntent {
  static var title: LocalizedStringResource = "Play on Speaker"
  static var description = IntentDescription("Plays music from Jellypod on a Music Assistant speaker, without opening the app.")
  static var openAppWhenRun: Bool = false
  // The saved sign-in details can only be read while the iPhone is unlocked.
  static var authenticationPolicy: IntentAuthenticationPolicy = .requiresAuthentication

  @Parameter(title: "Speaker", requestValueDialog: "Which speaker?", optionsProvider: SpeakerNames())
  var speaker: String

  @Parameter(title: "Type", default: .album)
  var what: SpeakerContent

  @Parameter(title: "Name")
  var name: String?

  @Parameter(title: "Shuffle", default: false)
  var shuffle: Bool

  @Parameter(title: "Repeat", default: .off)
  var repeatMode: SpeakerRepeat

  static var parameterSummary: some ParameterSummary {
    Summary("Play \(\.$what) \(\.$name) on \(\.$speaker)") {
      \.$shuffle
      \.$repeatMode
    }
  }

  func perform() async throws -> some IntentResult & ProvidesDialog {
    let wanted = name?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
    if what != .favorites && wanted.isEmpty { throw $name.needsValueError("Which one?") }
    guard let target = try await speakers().first(where: { $0.name.caseInsensitiveCompare(speaker) == .orderedSame })
    else { throw SpeakerError("\(speaker) is not available") }
    let ids = try await tracks(what, wanted, shuffle: shuffle)
    if ids.isEmpty { throw SpeakerError("Nothing found") }
    try await musicAssistant("player_queues/play_media", [
      "queue_id": target.id, "media": ids.map { "jellyfin://track/\($0)" }, "option": "replace",
    ])
    try await musicAssistant("player_queues/shuffle", ["queue_id": target.id, "shuffle_enabled": shuffle])
    try await musicAssistant("player_queues/repeat", ["queue_id": target.id, "repeat_mode": repeatMode.rawValue])
    return .result(dialog: "Playing on \(target.name)")
  }
}

// MARK: Experiment

// Can the iPhone's own player start without the app on screen? Wakes the app in the background and leaves it the same
// link as "Play Favorites"; the wait keeps iOS from suspending it before the music has started.
@available(iOS 17.0, *)
struct PlayFavoritesBackgroundIntent: AudioPlaybackIntent {
  static var title: LocalizedStringResource = "Play Favorites in Background (test)"
  static var description = IntentDescription("Test: plays your favorite songs on the iPhone without opening Jellypod.")
  static var openAppWhenRun: Bool = false
  static var authenticationPolicy: IntentAuthenticationPolicy = .requiresAuthentication

  func perform() async throws -> some IntentResult {
    await MainActor.run {
      UserDefaults.standard.set("jellypod://play?favorites=1", forKey: "jellypodPendingLink")
      NotificationCenter.default.post(name: Notification.Name("JellypodPendingLink"), object: nil)
    }
    try await Task.sleep(nanoseconds: 20_000_000_000)
    return .result()
  }
}
