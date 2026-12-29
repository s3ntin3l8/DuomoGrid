import DuomoShared
import SwiftUI

/// The server's address.
struct ServerScreen: View {
    @ObservedObject var setup: Setup

    var body: some View {
        SetupFrame(problem: setup.problem) {
            SetupTitle("Where is your DuomoGrid?")
            Text("The address you open in the browser.").foregroundStyle(Theme.muted)
            VStack(alignment: .leading, spacing: 4) {
                Text("Server address")
                    .font(.footnote)
                    .foregroundStyle(Theme.muted)
                    .accessibilityHidden(true)
                TextField("", text: $setup.address)
                    .textContentType(.URL)
                    .keyboardType(.URL)
                    .setupField()
                    .onSubmit { setup.submitAddress() }
                    .accessibilityLabel("Server address")
            }
            if setup.busy {
                Text("Connecting to the server. If iOS asks for access to your local network, allow it.")
                    .font(.footnote)
                    .foregroundStyle(Theme.muted)
            }
            if setup.offersTokenInstead {
                Button("Enter a token instead") { setup.enterTokenInstead() }
                    .buttonStyle(DuomoButtonStyle(height: Theme.controlHeight))
            }
            // Without a pairing there is nothing to cancel to, and iOS has no system Back.
            Button(setup.paired == nil ? "Back" : "Cancel") { setup.back() }
                .buttonStyle(DuomoButtonStyle(height: Theme.controlHeight))
        } action: {
            Button { setup.submitAddress() } label: {
                SetupButtonLabel(text: "Continue", busy: setup.busy)
            }
            .disabled(setup.busy)
        }
    }
}
