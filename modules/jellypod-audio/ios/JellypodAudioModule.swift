import AVFoundation
import ExpoModulesCore
import MediaPlayer
import UIKit

/// JavaScript side of the gapless engine (see GaplessEngine.swift and src/player/nativeGapless.ts).
public class JellypodAudioModule: Module {
  private let engine = GaplessEngine()
  private var linkObserver: NSObjectProtocol?
  /// iOS only lets an app change the phone's volume through the slider of an MPVolumeView that is in a window.
  /// It sits off screen. While it is there iOS shows no volume popup, so it only stays while the wheel is turning
  /// (the app draws its own bar then); after that the side buttons show the popup again.
  private var volumeView: MPVolumeView?
  private var volumeViewRemoval: DispatchWorkItem?

  private func setSystemVolume(_ volume: Float) {
    volumeViewRemoval?.cancel()
    let removal = DispatchWorkItem { [weak self] in
      self?.volumeView?.removeFromSuperview()
      self?.volumeView = nil
    }
    volumeViewRemoval = removal
    DispatchQueue.main.asyncAfter(deadline: .now() + 1.5, execute: removal)
    if volumeView?.window == nil {
      let window = UIApplication.shared.connectedScenes
        .compactMap { $0 as? UIWindowScene }
        .flatMap { $0.windows }
        .first { $0.isKeyWindow }
      let view = MPVolumeView(frame: CGRect(x: -2000, y: -2000, width: 100, height: 40))
      window?.addSubview(view)
      volumeView = view
    }
    // The slider appears a moment after the view is added the first time.
    DispatchQueue.main.asyncAfter(deadline: .now() + 0.05) { [weak self] in
      let slider = self?.volumeView?.subviews.compactMap { $0 as? UISlider }.first
      slider?.value = max(0, min(1, volume))
    }
  }

  public func definition() -> ModuleDefinition {
    Name("JellypodAudio")

    Events("status", "trackChanged", "remote", "link")

    // The AirPlay button (RoutePickerView.swift).
    View(RoutePickerView.self) {}

    OnCreate {
      // A Siri action ran (plugins/JellypodIntents.swift): the link waits in UserDefaults until JavaScript takes it.
      self.linkObserver = NotificationCenter.default.addObserver(
        forName: Notification.Name("JellypodPendingLink"), object: nil, queue: .main
      ) { [weak self] _ in
        self?.sendEvent("link", [:])
      }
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

    Function("takePendingLink") { () -> String? in
      let link = UserDefaults.standard.string(forKey: "jellypodPendingLink")
      UserDefaults.standard.removeObject(forKey: "jellypodPendingLink")
      // A request left behind long ago (the offer to open the app was declined) must not start playing now.
      let age = Date().timeIntervalSince1970 - UserDefaults.standard.double(forKey: "jellypodPendingAt")
      return age < 120 ? link : nil
    }

    // What came of it, for Siri to say (plugins/JellypodIntents.swift waits for this).
    Function("reportLink") { (result: String) in
      UserDefaults.standard.set(result, forKey: "jellypodLinkResult")
    }

    // Leaves a folder (and everything in it) out of iCloud and computer backups.
    Function("excludeFromBackup") { (uri: String) throws in
      guard var url = URL(string: uri), url.isFileURL else { return }
      var values = URLResourceValues()
      values.isExcludedFromBackup = true
      try url.setResourceValues(values)
    }

    // The home screen quick actions (tapped ones: JellypodQuickActions.swift).
    AsyncFunction("setQuickActions") { (items: [[String: String]]) in
      UIApplication.shared.shortcutItems = items.map { item in
        UIApplicationShortcutItem(
          type: item["link"] ?? "",
          localizedTitle: item["title"] ?? "",
          localizedSubtitle: nil,
          icon: UIApplicationShortcutIcon(systemImageName: item["icon"] ?? "play"),
          userInfo: nil
        )
      }
    }.runOnQueue(.main)

    // Alternate app icons (added by plugins/withAlternateIcons.js).
    Function("iconNames") { () -> [String] in
      return Bundle.main.object(forInfoDictionaryKey: "JellypodAlternateIcons") as? [String] ?? []
    }

    AsyncFunction("getIcon") { () -> String? in
      return UIApplication.shared.alternateIconName
    }.runOnQueue(.main)

    AsyncFunction("setIcon") { (name: String?, promise: Promise) in
      UIApplication.shared.setAlternateIconName(name) { error in
        if let error = error {
          promise.reject("ERR_APP_ICON", error.localizedDescription)
        } else {
          promise.resolve(nil)
        }
      }
    }.runOnQueue(.main)

    Function("getSystemVolume") { () -> Double in
      return Double(AVAudioSession.sharedInstance().outputVolume)
    }

    AsyncFunction("setSystemVolume") { (volume: Double) in
      self.setSystemVolume(Float(volume))
    }.runOnQueue(.main)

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

    Function("setTuning") { (rate: Double, cents: Double, reverb: Bool) in
      self.engine.setTuning(rate: rate, cents: cents, reverb: reverb)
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
