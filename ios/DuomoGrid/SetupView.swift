import DuomoShared
import SwiftUI
import WebKit

/// Connecting the app to a server: the welcome, server and token screens. `done` gets the new pairing, or nil on
/// Cancel.
struct SetupView: View {
    @StateObject private var setup: Setup

    init(current: Pairing?, done: @escaping (Pairing?) -> Void) {
        _setup = StateObject(wrappedValue: Setup(
            paired: current,
            store: { try AppGroup.keychain.save($0) },
            clearWebData: {
                await WKWebsiteDataStore.default().removeData(
                    ofTypes: WKWebsiteDataStore.allWebsiteDataTypes(), modifiedSince: .distantPast
                )
            },
            done: done
        ))
    }

    var body: some View {
        // One container, so that the task below runs once and not again for every step.
        ZStack {
            switch setup.step {
            case .welcome: WelcomeScreen(setup: setup)
            case .server: ServerScreen(setup: setup)
            case .token: TokenScreen(setup: setup)
            }
        }
        .task { await setup.askPairedServer() }
    }
}
