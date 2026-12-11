import ExpoModulesCore
import UIKit

/// A tapped home screen quick action (set by setQuickActions in JellypodAudioModule.swift). Its type is a
/// jellypod://play?... link, handed to JavaScript the same way as a Siri action's (plugins/JellypodIntents.swift).
/// A tap that starts the app arrives here too: ExpoAppSceneDelegate forwards it.
public class JellypodQuickActions: ExpoAppDelegateSubscriber {
  public func application(
    _ application: UIApplication,
    performActionFor shortcutItem: UIApplicationShortcutItem,
    completionHandler: @escaping (Bool) -> Void
  ) {
    guard shortcutItem.type.hasPrefix("jellypod://") else {
      completionHandler(false)
      return
    }
    UserDefaults.standard.set(shortcutItem.type, forKey: "jellypodPendingLink")
    UserDefaults.standard.set(Date().timeIntervalSince1970, forKey: "jellypodPendingAt")
    NotificationCenter.default.post(name: Notification.Name("JellypodPendingLink"), object: nil)
    completionHandler(true)
  }
}
