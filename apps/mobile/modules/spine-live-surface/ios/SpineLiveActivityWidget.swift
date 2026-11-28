import SwiftUI
import WidgetKit

#if canImport(ActivityKit)
import ActivityKit

@available(iOS 16.2, *)
struct SpineLiveActivityWidget: Widget {
  var body: some WidgetConfiguration {
    ActivityConfiguration(for: SpineLiveAttributes.self) { context in
      let isHardBlock = context.state.kind == "HARD_BLOCK"
      let accent = isHardBlock ? Color(red: 0.937, green: 0.267, blue: 0.267) : Color.white

      VStack(alignment: .leading, spacing: 10) {
        HStack {
          Circle()
            .fill(accent)
            .frame(width: 8, height: 8)
          Text(isHardBlock ? "ACTION GATE" : context.state.subtitle.uppercased())
            .font(.caption2.weight(.bold))
            .foregroundColor(accent)
          Spacer()
          if !isHardBlock, let endsAt = context.state.endsAtEpochSec, !context.state.isPaused {
            let endDate = Date(timeIntervalSince1970: endsAt)
            Text(timerInterval: Date()...max(Date(), endDate), countsDown: true)
              .font(.system(.title3, design: .monospaced).weight(.bold))
              .monospacedDigit()
              .foregroundColor(.white)
          }
        }
        Text(context.state.title)
          .font(.headline.weight(.semibold))
          .foregroundColor(.white)
          .lineLimit(1)

        HStack(spacing: 10) {
          if isHardBlock {
            Link(destination: URL(string: "spine://alert")!) {
              Text("Open Gate")
                .font(.caption.weight(.bold))
                .padding(.horizontal, 12)
                .padding(.vertical, 6)
                .background(accent)
                .foregroundColor(.white)
                .clipShape(Capsule())
            }
          } else {
            let toggleAction = context.state.isPaused ? "resume" : "pause"
            Link(destination: URL(string: "spine://live-action?action=\(toggleAction)&id=\(context.state.entityId)")!) {
              Text(context.state.isPaused ? "Resume" : "Pause")
                .font(.caption.weight(.semibold))
                .padding(.horizontal, 12)
                .padding(.vertical, 6)
                .background(Color.white.opacity(0.18))
                .foregroundColor(.white)
                .clipShape(Capsule())
            }
            Link(destination: URL(string: "spine://live-action?action=complete&id=\(context.state.entityId)")!) {
              Text("Complete")
                .font(.caption.weight(.bold))
                .padding(.horizontal, 12)
                .padding(.vertical, 6)
                .background(Color.white)
                .foregroundColor(.black)
                .clipShape(Capsule())
            }
          }
        }
      }
      .padding(16)
      .activityBackgroundTint(Color.black)
      .activitySystemActionForegroundColor(.white)
    } dynamicIsland: { context in
      let isHardBlock = context.state.kind == "HARD_BLOCK"
      let accent = isHardBlock ? Color(red: 0.937, green: 0.267, blue: 0.267) : Color.white

      return DynamicIsland {
        DynamicIslandExpandedRegion(.leading) {
          HStack(spacing: 6) {
            Circle().fill(accent).frame(width: 8, height: 8)
            Text(isHardBlock ? "GATE" : "FOCUS")
              .font(.caption2.weight(.bold))
              .foregroundColor(accent)
          }
        }
        DynamicIslandExpandedRegion(.trailing) {
          if !isHardBlock, let endsAt = context.state.endsAtEpochSec, !context.state.isPaused {
            let endDate = Date(timeIntervalSince1970: endsAt)
            Text(timerInterval: Date()...max(Date(), endDate), countsDown: true)
              .font(.system(.body, design: .monospaced).weight(.bold))
              .monospacedDigit()
              .foregroundColor(.white)
          } else if isHardBlock {
            Text("BLOCKED")
              .font(.caption2.weight(.bold))
              .foregroundColor(accent)
          }
        }
        DynamicIslandExpandedRegion(.bottom) {
          VStack(alignment: .leading, spacing: 8) {
            Text(context.state.title)
              .font(.subheadline.weight(.semibold))
              .foregroundColor(.white)
              .lineLimit(1)
            HStack(spacing: 8) {
              if isHardBlock {
                Link(destination: URL(string: "spine://alert")!) {
                  Text("Open Gate")
                    .font(.caption.weight(.bold))
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 6)
                    .background(accent)
                    .foregroundColor(.white)
                    .clipShape(Capsule())
                }
              } else {
                let toggleAction = context.state.isPaused ? "resume" : "pause"
                Link(destination: URL(string: "spine://live-action?action=\(toggleAction)&id=\(context.state.entityId)")!) {
                  Text(context.state.isPaused ? "Resume" : "Pause")
                    .font(.caption.weight(.semibold))
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 6)
                    .background(Color.white.opacity(0.18))
                    .foregroundColor(.white)
                    .clipShape(Capsule())
                }
                Link(destination: URL(string: "spine://live-action?action=complete&id=\(context.state.entityId)")!) {
                  Text("Complete")
                    .font(.caption.weight(.bold))
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 6)
                    .background(Color.white)
                    .foregroundColor(.black)
                    .clipShape(Capsule())
                }
              }
            }
          }
        }
      } compactLeading: {
        Circle()
          .fill(accent)
          .frame(width: 10, height: 10)
      } compactTrailing: {
        if isHardBlock {
          Text("GATE")
            .font(.caption2.weight(.bold))
            .foregroundColor(accent)
        } else if let endsAt = context.state.endsAtEpochSec, !context.state.isPaused {
          let endDate = Date(timeIntervalSince1970: endsAt)
          Text(timerInterval: Date()...max(Date(), endDate), countsDown: true)
            .font(.system(.caption2, design: .monospaced).weight(.bold))
            .monospacedDigit()
            .foregroundColor(.white)
        } else {
          Text("PAUSED")
            .font(.caption2.weight(.bold))
            .foregroundColor(.white.opacity(0.7))
        }
      } minimal: {
        Circle()
          .fill(accent)
          .frame(width: 10, height: 10)
      }
    }
  }
}
#endif
