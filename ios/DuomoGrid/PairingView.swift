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
    @State private var connecting = false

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
                    SecureField("Ingest token", text: $token)
                        // Keeps iOS from offering to save the token to Passwords: it belongs in our Keychain item only.
                        .textContentType(.oneTimeCode)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                } footer: {
                    Text("Your DuomoGrid server and its INGEST_TOKEN. The token is kept in the Keychain and is sent only to this server.")
                }
                Section {
                    Button(connecting ? "Connecting…" : "Pair") { Task { await pair() } }
                        .disabled(connecting)
                    if current != nil {
                        Button("Cancel") { done(nil) }
                            .disabled(connecting)
                    }
                }
                if let message {
                    Section { Text(message) }
                }
            }
            .navigationTitle("Pair DuomoGrid")
        }
    }

    private func pair() async {
        guard let origin = Origins.pairable(server) else {
            message = "Enter the server's https address without a path, for example https://duomogrid.example.org."
            return
        }
        let trimmed = token.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else {
            message = "Enter the ingest token."
            return
        }
        let pairing = Pairing(server: origin, token: trimmed)
        do {
            try AppGroup.keychain.save(pairing)
        } catch {
            message = "The pairing could not be stored in the Keychain."
            return
        }
        // Emptied before this view goes away, or iOS offers to save what was typed to Passwords.
        token = ""
        connecting = true
        message = "Connecting to the server. If iOS asks for access to your local network, allow it."
        // A new pairing: the old origin's desk must not keep the old token.
        await WKWebsiteDataStore.default().removeData(
            ofTypes: WKWebsiteDataStore.allWebsiteDataTypes(), modifiedSince: .distantPast
        )
        await ServerProbe.reach(origin)
        connecting = false
        done(pairing)
    }
}

/// The first request to the server, without the token. For a server on the home network it makes iOS ask for the
/// Local Network permission now, in the app, and not on the first share. Requests fail until that is answered.
enum ServerProbe {
    static func reach(_ origin: String, attempts: Int = 15) async {
        guard let url = URL(string: origin + "/health") else { return }
        var request = URLRequest(url: url)
        request.timeoutInterval = 5
        for attempt in 1...attempts {
            if (try? await URLSession.shared.data(for: request)) != nil { return }
            if attempt < attempts { try? await Task.sleep(for: .seconds(1)) }
        }
    }
}
