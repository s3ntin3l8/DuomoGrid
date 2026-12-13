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

    /// The outbox in the App Group container. One instance per process.
    public static let outbox: Outbox = {
        let container = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: identifier)
            ?? URL.applicationSupportDirectory
        return Outbox(directory: container.appendingPathComponent("outbox", isDirectory: true))
    }()
}
