import DuomoShared
import SwiftUI
import WebKit

/// One-time pairing: the server address and its ingest token. `done` gets the new pairing, or nil on Cancel.
struct PairingView: View {
    let current: Pairing?
    let done: (Pairing?) -> Void

    @State private var server: String
    @State private var token = ""
    @State private var message: String?
    /// The pairing attempt under way. Until it stores anything, Cancel stops it and keeps the current pairing.
    @State private var attempt: Task<Void, Never>?
    @State private var storing = false

    init(current: Pairing?, done: @escaping (Pairing?) -> Void) {
        self.current = current
        self.done = done
        _server = State(initialValue: current?.server ?? "")
    }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    TextField("https://duomogrid.example.org", text: $server)
                        .textContentType(.URL)
                        .keyboardType(.URL)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                    SecureField("Ingest token (optional)", text: $token)
                        // Keeps iOS from offering to save the token to Passwords: it belongs in our Keychain item only.
                        .textContentType(.oneTimeCode)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                } footer: {
                    Text("Your DuomoGrid server and its INGEST_TOKEN. The token is kept in the Keychain and is sent only to this server. Leave the token empty if you sign in to your DuomoGrid server (for example through Authentik). The app then fetches the token after you sign in.")
                }
                Section {
                    Button(attempt == nil ? "Pair" : "Connecting…") {
                        attempt = Task {
                            await pair()
                            attempt = nil
                        }
                    }
                    .disabled(attempt != nil)
                    if current != nil {
                        Button("Cancel") {
                            // A press held while the button was enabled still fires once storing has begun.
                            guard !storing else { return }
                            attempt?.cancel()
                            done(nil)
                        }
                        .disabled(storing)
                    }
                }
                if let message {
                    Section { Text(message) }
                }
            }
            .navigationTitle("Pair DuomoGrid")
        }
    }

    /// Nothing may `await` between the cancellation check and `storing = true`: Cancel could run at that suspension
    /// and both close the pairing screen and let this pairing be stored. The main actor isolates the state writes.
    @MainActor
    private func pair() async {
        guard let origin = Origins.pairable(server) else {
            message = String(localized: "Enter the server's https address without a path, for example https://duomogrid.example.org.")
            return
        }
        let trimmed = token.trimmingCharacters(in: .whitespacesAndNewlines)
        message = String(localized: "Connecting to the server. If iOS asks for access to your local network, allow it.")
        await ServerProbe.reach(origin)
        guard !Task.isCancelled else { return }
        storing = true
        defer { storing = false }
        let pairing = Pairing(server: origin, token: trimmed)
        do {
            try AppGroup.keychain.save(pairing)
        } catch {
            message = String(localized: "The pairing could not be stored in the Keychain.")
            return
        }
        // Emptied before this view goes away, or iOS offers to save what was typed to Passwords.
        token = ""
        // A new pairing: the old origin's desk must not keep the old token.
        await WKWebsiteDataStore.default().removeData(
            ofTypes: WKWebsiteDataStore.allWebsiteDataTypes(), modifiedSince: .distantPast
        )
        done(pairing)
    }
}
