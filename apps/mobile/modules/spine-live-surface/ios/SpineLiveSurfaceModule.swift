import ExpoModulesCore
import Foundation

#if canImport(ActivityKit)
import ActivityKit

@available(iOS 16.2, *)
public struct SpineLiveAttributes: ActivityAttributes {
  public struct ContentState: Codable, Hashable {
    public var kind: String
    public var entityId: String
    public var title: String
    public var subtitle: String
    public var isPaused: Bool
    public var endsAtEpochSec: Double?
    public var progress: Double
    public var accentHex: String
    public var deepLink: String
  }

  public var sessionKey: String
  public init(sessionKey: String) {
    self.sessionKey = sessionKey
  }
}
#endif

public class SpineLiveSurfaceModule: Module {
  public func definition() -> ModuleDefinition {
    Name("SpineLiveSurface")

    Function("isSupported") { () -> Bool in
      #if canImport(ActivityKit)
      if #available(iOS 16.2, *) {
        return ActivityAuthorizationInfo().areActivitiesEnabled
      }
      #endif
      return false
    }

    AsyncFunction("startOrUpdate") { (payload: [String: Any]) -> Bool in
      #if canImport(ActivityKit)
      if #available(iOS 16.2, *) {
        guard ActivityAuthorizationInfo().areActivitiesEnabled else {
          return false
        }
        let kind = payload["kind"] as? String ?? "FOCUS"
        let entityId = payload["id"] as? String ?? ""
        let title = payload["title"] as? String ?? "Spine"
        let subtitle = payload["subtitle"] as? String ?? ""
        let isPaused = payload["isPaused"] as? Bool ?? false
        let endsAtMs = payload["endsAtMs"] as? Double
        let progress = payload["progress"] as? Double ?? 0.0
        let accentHex = payload["accentHex"] as? String ?? "#000000"
        let deepLink = payload["deepLink"] as? String ?? "spine://focus"

        let state = SpineLiveAttributes.ContentState(
          kind: kind,
          entityId: entityId,
          title: title,
          subtitle: subtitle,
          isPaused: isPaused,
          endsAtEpochSec: endsAtMs.map { $0 / 1000.0 },
          progress: progress,
          accentHex: accentHex,
          deepLink: deepLink
        )

        if let existing = Activity<SpineLiveAttributes>.activities.first {
          await existing.update(ActivityContent(state: state, staleDate: nil))
          return true
        }

        let attrs = SpineLiveAttributes(sessionKey: "spine-primary-live-surface")
        _ = try Activity<SpineLiveAttributes>.request(
          attributes: attrs,
          content: ActivityContent(state: state, staleDate: nil),
          pushType: nil
        )
        return true
      }
      #endif
      return false
    }

    AsyncFunction("end") { () in
      #if canImport(ActivityKit)
      if #available(iOS 16.2, *) {
        for activity in Activity<SpineLiveAttributes>.activities {
          await activity.end(nil, dismissalPolicy: .immediate)
        }
      }
      #endif
    }
  }
}
