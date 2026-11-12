import ExpoModulesCore
import Foundation
#if canImport(WidgetKit)
import WidgetKit
#endif

public final class SpineWidgetsModule: Module {
  private static let storageKey = "spine_widget_snapshot_v1"

  public func definition() -> ModuleDefinition {
    Name("SpineWidgets")

    Function("isSupported") {
      if #available(iOS 14.0, *) {
        return true
      }
      return false
    }

    AsyncFunction("updateSnapshot") { (snapshot: [String: Any?]) -> Bool in
      if let data = try? JSONSerialization.data(withJSONObject: snapshot.compactMapValues { $0 }) {
        UserDefaults.standard.set(data, forKey: Self.storageKey)
      }
      #if canImport(WidgetKit)
      if #available(iOS 14.0, *) {
        WidgetCenter.shared.reloadAllTimelines()
      }
      #endif
      return true
    }

    AsyncFunction("clearSnapshot") { () -> Bool in
      UserDefaults.standard.removeObject(forKey: Self.storageKey)
      #if canImport(WidgetKit)
      if #available(iOS 14.0, *) {
        WidgetCenter.shared.reloadAllTimelines()
      }
      #endif
      return true
    }
  }
}
