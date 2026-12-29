import Combine
import Foundation

public enum SetupStep: Equatable, Sendable {
    case welcome, server, token
}

/// Why the current step did not go on.
public enum SetupProblem: Equatable, Sendable {
    case badAddress, notDuomoGrid, noAnswer, tokenRefused, notConfigured, signInPage, notStored
    case notACode, codeExpired, codeSignInPage, cameraRefused, noScanner
}

/// The steps of connecting the app to a server: welcome, address, and the token when the server asks for one. A
/// scanned code fills in the address and, on a server without a sign-in page, stands in for the token. A pairing is
/// stored only after a check passed. Going back, Cancel or a changed address stops the request under way and drops
/// its answer.
@MainActor
public final class Setup: ObservableObject {
    @Published public private(set) var step: SetupStep
    @Published public var address: String {
        didSet {
            guard address != oldValue else { return }
            // The code is for the server it came with and no other.
            link = nil
            // An answer about the address as it was must not pair with it.
            drop()
            problem = nil
        }
    }
    /// The typed token. Emptied before its field goes away, or iOS may offer to save it to Passwords.
    @Published public var token = ""
    @Published public private(set) var busy = false
    @Published public private(set) var problem: SetupProblem?
    /// The token step was reached through "Enter a token instead", so the server does have a sign-in page.
    @Published public private(set) var tokenInstead = false
    @Published private var pairedHasSignIn = false
    /// The last scanned code, only as long as the address is the one it named.
    @Published private var link: PairLink?

    public let paired: Pairing?
    private let check: ServerCheck
    private let store: (Pairing) throws -> Void
    private let clearWebData: () async -> Void
    private let settle: () async -> Void
    private let done: (Pairing?) -> Void
    /// The origin the token step is for.
    private var tokenOrigin = ""
    /// The request under way.
    private(set) var pending: Task<Void, Never>?
    /// A pairing was stored or Cancel was pressed: nothing may change any more.
    private var closed = false

    /// `done` gets the new pairing, or nil on Cancel. `settle` waits until the screen has drawn an emptied field.
    public init(
        paired: Pairing?,
        check: ServerCheck = ServerCheck(),
        store: @escaping (Pairing) throws -> Void,
        clearWebData: @escaping () async -> Void,
        settle: @escaping () async -> Void = { try? await Task.sleep(for: .milliseconds(50)) },
        done: @escaping (Pairing?) -> Void
    ) {
        self.paired = paired
        self.check = check
        self.store = store
        self.clearWebData = clearWebData
        self.settle = settle
        self.done = done
        step = paired == nil ? .welcome : .server
        address = paired?.server ?? ""
    }

    /// Whether the desk's web data has to go: only when the app moves to another origin, so that connecting to the
    /// same server again keeps the name, language, theme and filters.
    public nonisolated static func clearsWebData(paired: Pairing?, new: Pairing) -> Bool {
        guard let paired else { return false }
        return Origins.origin(of: URL(string: paired.server)) != Origins.origin(of: URL(string: new.server))
    }

    /// "Enter a token instead": only when connecting again, for the paired server and only if it has a sign-in page.
    public var offersTokenInstead: Bool {
        guard step == .server, pairedHasSignIn, let paired else { return false }
        return ServerCheck.origin(typed: address) == Origins.origin(of: URL(string: paired.server))
    }

    /// The host of the scanned server, with its port when it has one, to be read before "Continue".
    public var scannedHost: String? {
        link.flatMap { $0.server.components(separatedBy: "://").last }
    }

    /// What the scanner read, or the pair link the app was opened with. It leads to the server step; nothing is sent
    /// anywhere until "Continue".
    public func scanned(_ text: String) {
        guard !closed else { return }
        drop()
        // A new scan replaces the one before, also when it is refused.
        link = nil
        let read = PairLink(text)
        if let read {
            address = read.server
            link = read
        }
        afterEmptyingToken { [weak self] in
            guard let self, !self.busy else { return }
            self.go(.server)
            if read == nil { self.problem = .notACode }
        }
    }

    public func cameraRefused() {
        fail(.cameraRefused)
    }

    public func scannerFailed() {
        fail(.noScanner)
    }

    private func fail(_ why: SetupProblem) {
        guard step == .server, !closed else { return }
        problem = why
    }

    /// Finds out whether the paired server has a sign-in page.
    public func askPairedServer() async {
        guard let paired else { return }
        let answer = await check.address(paired.server)
        if !Task.isCancelled, answer == .signInPage { pairedHasSignIn = true }
    }

    public func start() {
        if step == .welcome { go(.server) }
    }

    public func submitAddress() {
        guard step == .server, !busy, !closed else { return }
        guard let origin = ServerCheck.origin(typed: address) else {
            problem = .badAddress
            return
        }
        if let link, let code = link.code, link.server == origin { return claim(origin, code) }
        ask { [check] in await check.address(origin) } answered: { setup, answer in
            switch answer {
            case .tokenNeeded:
                setup.tokenOrigin = origin
                setup.tokenInstead = false
                setup.go(.token)
            case .signInPage: await setup.pair(Pairing(server: origin, token: ""))
            case .notDuomoGrid: setup.problem = .notDuomoGrid
            case .noAnswer: setup.problem = .noAnswer
            }
        }
    }

    private func claim(_ origin: String, _ code: String) {
        ask { [check] in await check.claim(origin, code) } answered: { setup, answer in
            switch answer {
            case .token(let token): await setup.pair(Pairing(server: origin, token: token))
            case .expired:
                setup.link = nil
                setup.problem = .codeExpired
            case .signInPage: setup.problem = .codeSignInPage
            case .notDuomoGrid: setup.problem = .notDuomoGrid
            case .noAnswer: setup.problem = .noAnswer
            }
        }
    }

    public func enterTokenInstead() {
        guard offersTokenInstead, !closed, let origin = ServerCheck.origin(typed: address) else { return }
        drop()
        tokenOrigin = origin
        tokenInstead = true
        go(.token)
    }

    public func submitToken() {
        let typed = token.trimmingCharacters(in: .whitespacesAndNewlines)
        guard step == .token, !busy, !closed, !typed.isEmpty else { return }
        let origin = tokenOrigin
        ask { [check] in await check.token(origin, typed) } answered: { setup, answer in
            switch answer {
            case .accepted: await setup.pair(Pairing(server: origin, token: typed))
            case .refused: setup.problem = .tokenRefused
            case .notConfigured: setup.problem = .notConfigured
            case .signInPage: setup.problem = .signInPage
            case .notDuomoGrid: setup.problem = .notDuomoGrid
            case .noAnswer: setup.problem = .noAnswer
            }
        }
    }

    /// One step back.
    public func back() {
        guard !closed else { return }
        switch step {
        case .welcome: return
        case .server where paired != nil: cancel()
        case .server:
            drop()
            go(.welcome)
        case .token:
            drop()
            afterEmptyingToken { [weak self] in
                // A token submitted while the field was settling keeps its screen.
                guard let self, self.step == .token, !self.busy else { return }
                self.go(.server)
            }
        }
    }

    /// Back to the desk with the pairing as it was.
    public func cancel() {
        guard paired != nil, !closed else { return }
        drop()
        closed = true
        afterEmptyingToken { [done] in done(nil) }
    }

    private func afterEmptyingToken(_ then: @escaping () -> Void) {
        guard !token.isEmpty else { return then() }
        token = ""
        Task { [settle] in
            await settle()
            then()
        }
    }

    private func go(_ next: SetupStep) {
        step = next
        problem = nil
    }

    private func drop() {
        guard !closed else { return }
        pending?.cancel()
        busy = false
    }

    private func ask<Answer: Sendable>(
        _ question: @escaping @Sendable () async -> Answer,
        answered: @escaping @MainActor (Setup, Answer) async -> Void
    ) {
        busy = true
        problem = nil
        pending = Task { [weak self] in
            let answer = await question()
            // `drop` cancels on the main actor, so no late answer gets past this.
            guard let self, !Task.isCancelled, !self.closed else { return }
            self.busy = false
            await answered(self, answer)
        }
    }

    /// Nothing may `await` before the pairing is stored: Cancel could run at that suspension and both close the
    /// screens and let this pairing be stored.
    private func pair(_ pairing: Pairing) async {
        do {
            try store(pairing)
        } catch {
            problem = .notStored
            return
        }
        closed = true
        busy = true
        token = ""
        await settle()
        // Another server: its desk must not find the old one's token or sign-in cookies.
        if Self.clearsWebData(paired: paired, new: pairing) { await clearWebData() }
        done(pairing)
    }
}
