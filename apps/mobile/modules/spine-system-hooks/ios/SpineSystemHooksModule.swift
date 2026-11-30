import AuthenticationServices
import ExpoModulesCore

public final class SpineSystemHooksModule: Module {
  private var pendingShare: [String: Any?]? = nil

  public func definition() -> ModuleDefinition {
    Name("SpineSystemHooks")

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
  }
}
