import AuthenticationServices
import AVFoundation
import ExpoModulesCore

public final class SpineSystemHooksModule: Module {
  private var pendingShare: [String: Any?]? = nil
  private let synthesizer = AVSpeechSynthesizer()

  public func definition() -> ModuleDefinition {
    Name("SpineSystemHooks")

    Events(
      "onVoicePartial",
      "onVoiceResult",
      "onVoiceRms",
      "onVoiceError",
      "onVoiceEnd",
      "onTtsStart",
      "onTtsDone"
    )

    Function("isSupported") {
      if #available(iOS 12.0, *) {
        return true
      }
      return false
    }

    Function("isAutofillServiceEnabled") {
      return false
    }

    AsyncFunction("openAutofillSettings") { () -> Bool in
      return false
    }

    AsyncFunction("syncAutofillEntries") { (entries: [[String: Any?]]) -> Bool in
      guard #available(iOS 12.0, *) else { return false }
      var identities: [ASPasswordCredentialIdentity] = []
      for row in entries {
        guard let type = row["type"] as? String, type == "LOGIN" else { continue }
        guard let id = row["id"] as? String,
              let user = (row["username"] as? String) ?? (row["title"] as? String),
              let domains = row["domains"] as? [String],
              let firstDomain = domains.first, !firstDomain.isEmpty else { continue }
        let serviceId = ASCredentialServiceIdentifier(identifier: firstDomain, type: .domain)
        let identity = ASPasswordCredentialIdentity(
          serviceIdentifier: serviceId,
          user: user,
          recordIdentifier: id
        )
        identities.append(identity)
      }
      let store = ASCredentialIdentityStore.shared
      store.replaceCredentialIdentities(with: identities) { _, _ in }
      return true
    }

    AsyncFunction("clearAutofillEntries") { () -> Bool in
      guard #available(iOS 12.0, *) else { return false }
      ASCredentialIdentityStore.shared.removeAllCredentialIdentities { _, _ in }
      return true
    }

    AsyncFunction("consumePendingShare") { () -> [String: Any?]? in
      let current = self.pendingShare
      self.pendingShare = nil
      return current
    }

    Function("canRequestPackageInstalls") {
      return false
    }

    AsyncFunction("openUnknownSourcesSettings") { () -> Bool in
      return false
    }

    AsyncFunction("installApk") { (_ contentUri: String) -> Bool in
      return false
    }

    Function("isVoiceRecognitionAvailable") {
      return false
    }

    AsyncFunction("startVoiceListening") { () -> Bool in
      return false
    }

    AsyncFunction("stopVoiceListening") { () -> Bool in
      return false
    }

    AsyncFunction("getAvailableVoices") { () -> [[String: String]] in
      return AVSpeechSynthesisVoice.speechVoices()
        .filter { $0.language.hasPrefix("en") }
        .prefix(30)
        .map { v in
          [
            "id": v.identifier,
            "name": "\(v.name) (\(v.language))",
            "language": v.language,
          ]
        }
    }

    AsyncFunction("speakText") { (text: String, voiceId: String?) -> Bool in
      let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
      guard !trimmed.isEmpty else { return false }
      let utterance = AVSpeechUtterance(string: trimmed)
      if let voiceId = voiceId, !voiceId.isEmpty, let voice = AVSpeechSynthesisVoice(identifier: voiceId) {
        utterance.voice = voice
      }
      self.synthesizer.stopSpeaking(at: .immediate)
      self.synthesizer.speak(utterance)
      return true
    }

    AsyncFunction("stopSpeaking") { () -> Bool in
      self.synthesizer.stopSpeaking(at: .immediate)
      return true
    }
  }
}
