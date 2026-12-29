import AVFoundation
import DuomoShared
import SwiftUI
import VisionKit

/// The server's address.
struct ServerScreen: View {
    @ObservedObject var setup: Setup
    @Environment(\.openURL) private var openURL
    @State private var scanning = false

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
            if let host = setup.scannedHost {
                Text("Scanned: \(host). Tap “Continue” to connect to this server.")
            }
            // False on the Simulator and on phones too old for the scanner.
            if DataScannerViewController.isSupported {
                Button("Scan a QR code") { Task { await scan() } }
                    .buttonStyle(DuomoButtonStyle(height: Theme.controlHeight))
                    .disabled(setup.busy)
            }
            if setup.problem == .cameraRefused, let settings = URL(string: UIApplication.openSettingsURLString) {
                Button("Open Settings") { openURL(settings) }
                    .buttonStyle(DuomoButtonStyle(height: Theme.controlHeight))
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
        .fullScreenCover(isPresented: $scanning) {
            CodeScannerScreen(
                read: { text in
                    scanning = false
                    setup.scanned(text)
                },
                failed: {
                    scanning = false
                    setup.scannerFailed()
                },
                cancel: { scanning = false }
            )
        }
    }

    /// Asks for the camera the first time.
    private func scan() async {
        guard await AVCaptureDevice.requestAccess(for: .video) else { return setup.cameraRefused() }
        // Restricted by Screen Time, for example.
        guard DataScannerViewController.isAvailable else { return setup.scannerFailed() }
        scanning = true
    }
}
