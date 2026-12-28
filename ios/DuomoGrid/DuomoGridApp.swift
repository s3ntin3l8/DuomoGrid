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

/// The desk when the app is paired, the pairing screen when it is not. Coming to the front sends the outbox.
struct RootView: View {
    @Environment(\.scenePhase) private var scenePhase
    @State private var pairing = AppGroup.keychain.load()
    @State private var editingPairing = false
    @State private var outboxMessage: String?
    /// The listing the share sheet asked to open, until the desk has it.
    @State private var listingId: String?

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
                PairingView(current: pairing) { paired in
                    if let paired { pairing = paired }
                    editingPairing = false
                }
            }
        }
        .onChange(of: scenePhase, initial: true) {
            if scenePhase == .active { flushOutbox() }
        }
        .onChange(of: pairing) { flushOutbox() }
        .onOpenURL { listingId = DeskLink.listingId(from: $0) }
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
