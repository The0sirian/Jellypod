import AVKit
import ExpoModulesCore
import UIKit

/// The system's AirPlay button (AVRoutePickerView), white for the Music skin's Now Playing.
class RoutePickerView: ExpoView {
  private let picker = AVRoutePickerView()

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    picker.tintColor = UIColor.white.withAlphaComponent(0.65)
    picker.activeTintColor = .white
    addSubview(picker)
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    picker.frame = bounds
  }
}
