import DuomoShared
import SwiftUI

@main
struct DuomoGridApp: App {
    init() {
        TemporaryFiles.pdfs.removeAll()
        TemporaryFiles.exports.removeAll()
    }

    var body: some Scene {
        WindowGroup { RootView() }
    }
}

/// The desk when the app is paired, the setup screens when it is not. Coming to the front sends the outbox.
struct RootView: View {
    @Environment(\.scenePhase) private var scenePhase
    @State private var pairing = AppGroup.keychain.load()
    @State private var editingPairing = false
    @State private var outboxMessage: String?
    /// The listing the share sheet asked to open, until the desk has it.
    @State private var listingId: String?
    /// A `duomogrid://pair` link the app was opened with, until the setup screens have it.
    @State private var pairLink: String?

    var body: some View {
        Group {
            if let pairing, !editingPairing {
                DeskScreen(
                    pairing: pairing,
                    listingId: $listingId,
                    onPaired: { self.pairing = $0 },
                    editPairing: { editingPairing = true }
                )
            } else {
                SetupView(current: pairing, link: $pairLink) { paired in
                    if let paired { pairing = paired }
                    editingPairing = false
                }
            }
        }
        .onChange(of: scenePhase, initial: true) {
            if scenePhase == .active { flushOutbox() }
        }
        .onChange(of: pairing) { flushOutbox() }
        .onOpenURL { url in
            // Any website can open a pair link: it only brings up the server step, where nothing happens unasked.
            if PairLink.isAddressed(url) {
                pairLink = url.absoluteString
                editingPairing = true
            } else {
                listingId = DeskLink.listingId(from: url)
            }
        }
        .alert("Outbox", isPresented: Binding(get: { outboxMessage != nil }, set: { if !$0 { outboxMessage = nil } })) {
            Button("OK", role: .cancel) {}
        } message: {
            Text(outboxMessage ?? "")
        }
    }

    private func flushOutbox() {
        guard let pairing, !pairing.token.isEmpty else { return }
        Task {
            let report = await AppGroup.outbox.flush(through: ServerSink(pairing: pairing))
            if let summary = report.summary { outboxMessage = summary }
        }
    }
}
