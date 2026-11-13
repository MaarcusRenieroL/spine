import ExpoModulesCore
import Foundation
#if canImport(FamilyControls)
import FamilyControls
#endif

public final class SpineBlockerModule: Module {
  private static let policyKey = "spine_blocker_policy_v1"

  public func definition() -> ModuleDefinition {
    Name("SpineBlocker")

    Function("isSupported") {
      #if canImport(FamilyControls)
      if #available(iOS 16.0, *) {
        return true
      }
      #endif
      return false
    }

    Function("getPermissionsStatus") { () -> [String: Any] in
      var supported = false
      var authorized = false
      #if canImport(FamilyControls)
      if #available(iOS 16.0, *) {
        supported = true
        authorized = AuthorizationCenter.shared.authorizationStatus == .approved
      }
      #endif
      return [
        "supported": supported,
        "accessibilityEnabled": authorized,
        "overlayEnabled": authorized,
        "usageStatsEnabled": authorized,
        "deviceAdminEnabled": authorized,
        "dnsVpnActive": false,
      ]
    }

    AsyncFunction("openAccessibilitySettings") { () -> Bool in false }
    AsyncFunction("openOverlaySettings") { () -> Bool in false }
    AsyncFunction("openUsageAccessSettings") { () -> Bool in false }
    AsyncFunction("requestDeviceAdmin") { () -> Bool in false }
    AsyncFunction("startDnsVpn") { () -> Bool in false }
    AsyncFunction("stopDnsVpn") { () -> Bool in false }

    AsyncFunction("syncPolicy") { (policy: [String: Any?]) -> Bool in
      if let data = try? JSONSerialization.data(withJSONObject: policy.compactMapValues { $0 }) {
        UserDefaults.standard.set(data, forKey: Self.policyKey)
      }
      return true
    }

    Function("getNativeReelsBlockedCount") { () -> Int in 0 }
    Function("getAppUsageTodayMins") { (_: String) -> Int in 0 }
  }
}
