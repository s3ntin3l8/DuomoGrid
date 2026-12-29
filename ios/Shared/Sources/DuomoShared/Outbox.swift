import CryptoKit
import Foundation

/// Listings not yet confirmed by the server, one JSON file each in the App Group container. A file holds the listing
/// body and when it was queued: no server URL and no token, which are read from the pairing at send time.
///
/// One file per (source, externalId), so a newer capture of the same exposé replaces the older one. The host app and
/// the share extension are two processes; a file is written atomically, and removed only while it still holds what
/// was sent.
public actor Outbox {
    /// Posted after every change this process makes, on the thread that made it. The object is the outbox.
    public static let didChange = Notification.Name("duomoOutboxDidChange")

    struct Entry: Codable, Equatable {
        let body: Data
        let queuedAt: Date
    }

    public struct Report: Equatable, Sendable {
        public var sent = 0
        public var waiting = 0
        public var rejected: [Rejection] = []

        /// One line per thing worth saying, or nil when there is nothing.
        public var summary: String? {
            var lines: [String] = []
            if sent > 0 { lines.append(String(localized: "Sent \(sent) saved listings from the outbox.")) }
            if waiting > 0 { lines.append(String(localized: "\(waiting) listings still waiting to be sent.")) }
            lines += rejected.map { String(localized: "Not saved: \($0.title). \($0.message)") }
            return lines.isEmpty ? nil : lines.joined(separator: "\n")
        }
    }

    /// What one `submitAll` did with its listings.
    public struct RunReport: Equatable, Sendable {
        public var saved = 0
        public var updated = 0
        public var waiting = 0
        public var refused = 0
        /// Not sent because the server refused the token. A rejected token is never queued.
        public var notSent = 0
        /// Neither sent nor written to the outbox, so nothing will resend them.
        public var notStored = 0
        /// The first refusal's message.
        public var message: String?
    }

    public struct Rejection: Equatable, Sendable {
        public let title: String
        public let message: String
    }

    /// nil when the App Group container is unavailable: then nothing can be kept for later.
    private let directory: URL?
    /// The last operation queued. Operations run one after another, so a flush never sends an older body after a
    /// newer save of the same exposé from this process.
    private var last: Task<Void, Never>?

    public init(directory: URL?) {
        self.directory = directory
    }

    /// Save a fresh capture through `sink`. It is written to the outbox first, so closing the share sheet while the
    /// request runs does not lose it. It stays there on `.retry` and is removed on a 2xx or a rejection. When it
    /// could not be written it is still sent, and a retryable failure comes back as `.notStored`; an older capture
    /// still queued then survives a rejection, so that a flush sends or reports it.
    public func submit(_ listing: Listing, through sink: ListingSink) async -> SaveResult {
        // Written before waiting for a running flush, which may sit in a request timeout.
        let entry = Entry(body: listing.body, queuedAt: Date())
        let file = self.file(for: listing.key)
        // What a 2xx makes obsolete: this capture, or the older one still there when writing it failed.
        var queued = file.flatMap { read($0) }
        var stored = false
        if let file, (try? write(entry, to: file)) != nil {
            queued = entry
            stored = true
        }
        return await inOrder {
            let result = await sink.save(listing.body)
            if case .retry(let reason) = result { return stored ? result : .notStored(reason: reason) }
            if case .rejected = result, !stored { return result }
            if let file, let queued { self.remove(file, holding: queued) }
            return result
        }
    }

    /// Save several listings, one after another. All are written to the outbox before the first request, and each
    /// answer takes its own entry out again, so a process killed at any point loses none. A `.retry` stays queued and,
    /// unlike in `flush`, the run goes on, as in the Android app. A
    /// rejection is dropped as in `submit`; a 401 also ends the run and drops the rest. Once `leaving` answers true,
    /// no further request is made and the unsent listings wait in the outbox.
    public func submitAll(
        _ listings: [Listing],
        through sink: ListingSink,
        leaving: @escaping @Sendable () async -> Bool = { false },
        progress: @escaping @Sendable (Int) async -> Void = { _ in }
    ) async -> RunReport {
        // Written before waiting for a running flush, as in `submit`.
        let batch = listings.map { listing -> Queued in
            let entry = Entry(body: listing.body, queuedAt: Date())
            let file = self.file(for: listing.key)
            let older = file.flatMap { read($0) }
            let stored = file.map { (try? write(entry, to: $0)) != nil } ?? false
            return Queued(entry: entry, file: file, older: older, stored: stored)
        }
        return await inOrder {
            var report = RunReport()
            for (index, item) in batch.enumerated() {
                if await leaving() {
                    self.keep(batch[index...], in: &report)
                    return report
                }
                await progress(index + 1)
                switch await sink.save(item.entry.body) {
                case .saved(let created, _):
                    if created { report.saved += 1 } else { report.updated += 1 }
                    if let file = item.file, let held = item.stored ? item.entry : item.older {
                        self.remove(file, holding: held)
                    }
                case .retry, .notStored:
                    self.keep([item], in: &report)
                case .rejected(let status, let message):
                    report.message = report.message ?? message
                    if status != 401 {
                        report.refused += 1
                        self.withdraw(item)
                        continue
                    }
                    // The sheet is gone: keep what was never sent, for after a new pairing.
                    if await leaving() {
                        report.notSent += 1
                        self.withdraw(item)
                        self.keep(batch[(index + 1)...], in: &report)
                        return report
                    }
                    for unsent in batch[index...] { self.withdraw(unsent) }
                    report.notSent += batch.count - index
                    return report
                }
            }
            return report
        }
    }

    /// Send everything waiting, oldest first. A 2xx drops the entry, a rejection drops it and reports it, a retryable
    /// failure keeps it and ends the run: the rest would only wait for their own timeouts.
    public func flush(through sink: ListingSink) async -> Report {
        // Taken now: a capture submitted from here on is sent by `submit`, not by this run.
        let waiting = entries()
        return await inOrder {
            var report = Report()
            for (index, item) in waiting.enumerated() {
                // Sent or replaced by a newer capture since the run began.
                guard self.read(item.file) == item.entry else { continue }
                switch await sink.save(item.entry.body) {
                case .saved:
                    report.sent += 1
                    self.remove(item.file, holding: item.entry)
                case .rejected(_, let message):
                    let title = Listing(body: item.entry.body)?.title ?? String(localized: "Listing")
                    report.rejected.append(Rejection(title: title, message: message))
                    self.remove(item.file, holding: item.entry)
                case .retry, .notStored:
                    report.waiting = waiting.count - index
                    return report
                }
            }
            return report
        }
    }

    /// How many listings are waiting.
    public func count() -> Int {
        entries().count
    }

    /// The bodies waiting, oldest first.
    public func pending() -> [Data] {
        entries().map(\.entry.body)
    }

    /// One listing of a `submitAll` run.
    private struct Queued {
        let entry: Entry
        let file: URL?
        /// What the file held before this run.
        let older: Entry?
        let stored: Bool
    }

    private func keep(_ items: some Sequence<Queued>, in report: inout RunReport) {
        for item in items {
            if item.stored { report.waiting += 1 } else { report.notStored += 1 }
        }
    }

    /// Take a rejected or unsendable capture out again. An older queued capture comes back, as with `submit`.
    private func withdraw(_ item: Queued) {
        guard item.stored, let file = item.file, read(file) == item.entry else { return }
        if let older = item.older {
            try? write(older, to: file)
        } else {
            remove(file, holding: item.entry)
        }
    }

    private func inOrder<T: Sendable>(_ work: @escaping () async -> T) async -> T {
        let previous = last
        let task = Task { () -> T in
            await previous?.value
            return await work()
        }
        last = Task { _ = await task.value }
        return await task.value
    }

    private func file(for key: String) -> URL? {
        let hash = SHA256.hash(data: Data(key.utf8)).map { String(format: "%02x", $0) }.joined()
        return directory?.appendingPathComponent("\(hash).json")
    }

    private func entries() -> [(file: URL, entry: Entry)] {
        guard let directory else { return [] }
        let files = (try? FileManager.default.contentsOfDirectory(at: directory, includingPropertiesForKeys: nil)) ?? []
        return files
            .filter { $0.pathExtension == "json" }
            .compactMap { file in read(file).map { (file, $0) } }
            .sorted { $0.entry.queuedAt < $1.entry.queuedAt }
    }

    private func read(_ file: URL) -> Entry? {
        guard let data = try? Data(contentsOf: file) else { return nil }
        return try? JSONDecoder().decode(Entry.self, from: data)
    }

    private func write(_ entry: Entry, to file: URL) throws {
        try FileManager.default.createDirectory(
            at: file.deletingLastPathComponent(), withIntermediateDirectories: true
        )
        let data = try JSONEncoder().encode(entry)
        try data.write(to: file, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
        NotificationCenter.default.post(name: Self.didChange, object: self)
    }

    /// Remove `file` unless a newer capture replaced it since it was read.
    private func remove(_ file: URL, holding entry: Entry) {
        guard read(file) == entry else { return }
        try? FileManager.default.removeItem(at: file)
        NotificationCenter.default.post(name: Self.didChange, object: self)
    }
}
