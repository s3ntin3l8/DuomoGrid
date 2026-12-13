import Foundation

/// What the host app and the share extension share. The group id comes from each target's Info.plist
/// (`DuomoAppGroup`), so it follows the bundle id set in `Config.xcconfig`.
public enum AppGroup {
    public static var identifier: String {
        Bundle.main.object(forInfoDictionaryKey: "DuomoAppGroup") as? String ?? "group.dev.duomogrid.app"
    }

    public static var keychain: KeychainStore {
        KeychainStore(accessGroup: identifier)
    }

    /// The outbox in the App Group container. One instance per process. Without the container there is no fallback:
    /// a directory of the extension's own would hold listings the host app never sees.
    public static let outbox = Outbox(
        directory: FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: identifier)?
            .appendingPathComponent("outbox", isDirectory: true)
    )
}
