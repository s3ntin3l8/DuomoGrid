import DuomoShared
import SwiftUI

/// The access token, for a server without a sign-in page or one that does not hand out its token.
struct TokenScreen: View {
    @ObservedObject var setup: Setup
    @State private var shown = false
    @Environment(\.dynamicTypeSize) private var typeSize

    var body: some View {
        SetupFrame(problem: setup.problem) {
            SetupTitle("Enter the access token")
            Text(explanation).foregroundStyle(Theme.muted)
            VStack(alignment: .leading, spacing: 4) {
                Text("Access token")
                    .font(.footnote)
                    .foregroundStyle(Theme.muted)
                    .accessibilityHidden(true)
                // Large text puts the button under the field, where its word does not break.
                let row = typeSize.isAccessibilitySize
                    ? AnyLayout(VStackLayout(alignment: .leading, spacing: 8))
                    : AnyLayout(HStackLayout(spacing: 8))
                row {
                    field
                        // Keeps iOS from offering to save the token to Passwords: it belongs in our Keychain only.
                        .textContentType(.oneTimeCode)
                        .setupField()
                        .onSubmit { setup.submitToken() }
                        .accessibilityLabel("Access token")
                        .disabled(setup.busy)
                    Button(shown ? "Hide" : "Show") { shown.toggle() }
                        .buttonStyle(DuomoButtonStyle(height: Theme.controlHeight, fill: false))
                }
            }
            Button("Back") { setup.back() }
                .buttonStyle(DuomoButtonStyle(height: Theme.controlHeight))
        } action: {
            Button { setup.submitToken() } label: {
                SetupButtonLabel(text: "Connect", busy: setup.busy)
            }
            .disabled(setup.busy || setup.token.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
        }
    }

    private var explanation: LocalizedStringKey {
        setup.tokenInstead
            ? "The access token is this server's INGEST_TOKEN."
            : "This server has no sign-in page; the access token is its INGEST_TOKEN."
    }

    @ViewBuilder private var field: some View {
        if shown {
            TextField("", text: $setup.token)
        } else {
            SecureField("", text: $setup.token)
        }
    }
}
