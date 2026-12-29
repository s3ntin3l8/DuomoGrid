import DuomoShared
import SwiftUI
import WebKit

/// Connecting the app to a server: the welcome, server and token screens. `done` gets the new pairing, or nil on
/// Cancel. `link` is a pair link the app was opened with; it is taken from the binding.
struct SetupView: View {
    @StateObject private var setup: Setup
    @Binding private var link: String?

    init(current: Pairing?, link: Binding<String?>, done: @escaping (Pairing?) -> Void) {
        _link = link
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
        .onChange(of: link, initial: true) {
            guard let text = link else { return }
            link = nil
            setup.scanned(text)
        }
        .task { await setup.askPairedServer() }
    }
}
