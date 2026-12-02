import ExpoModulesCore

/// JavaScript side of the gapless engine (see GaplessEngine.swift and src/player/nativeGapless.ts).
public class JellypodAudioModule: Module {
  private let engine = GaplessEngine()

  public func definition() -> ModuleDefinition {
    Name("JellypodAudio")

    Events("status", "trackChanged", "remote")

    OnCreate {
      self.engine.onStatus = { [weak self] body in
        self?.sendEvent("status", body)
      }
      self.engine.onTrackChanged = { [weak self] previous, current in
        self?.sendEvent("trackChanged", ["previousIndex": previous, "currentIndex": current])
      }
      self.engine.onRemote = { [weak self] command, position in
        self?.sendEvent("remote", ["command": command, "position": position])
      }
    }

    Function("add") { (path: String) in
      self.engine.add(path)
    }

    Function("remove") { (index: Int) in
      self.engine.remove(index)
    }

    Function("clear") {
      self.engine.clear()
    }

    Function("play") {
      self.engine.play()
    }

    Function("pause") {
      self.engine.pause()
    }

    Function("next") {
      self.engine.next()
    }

    Function("skipTo") { (index: Int) in
      self.engine.skipTo(index)
    }

    Function("seekTo") { (seconds: Double) in
      self.engine.seek(seconds)
    }

    Function("setLoop") { (mode: String) in
      self.engine.setLoop(mode)
    }

    Function("setVolume") { (volume: Double) in
      self.engine.setVolume(volume)
    }

    Function("getCurrentTime") { () -> Double in
      return self.engine.currentTime()
    }

    Function("isPlaying") { () -> Bool in
      return self.engine.isPlaying()
    }

    Function("setActive") { (active: Bool) in
      self.engine.setNowPlayingActive(active)
    }

    Function("setNowPlaying") { (title: String, artist: String, album: String, artworkUrl: String?) in
      self.engine.setNowPlaying(title: title, artist: artist, album: album, artworkUrl: artworkUrl)
    }
  }
}
