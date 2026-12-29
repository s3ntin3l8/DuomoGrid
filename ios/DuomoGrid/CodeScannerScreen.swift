import SwiftUI
import VisionKit

/// The camera, looking for one QR code. `read` gets the text of the first one found.
struct CodeScannerScreen: View {
    let read: (String) -> Void
    let failed: () -> Void
    let cancel: () -> Void

    var body: some View {
        NavigationStack {
            Scanner(read: read, failed: failed)
                .ignoresSafeArea(edges: .bottom)
                .navigationTitle("Scan a QR code")
                .navigationBarTitleDisplayMode(.inline)
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) {
                        Button("Cancel", action: cancel)
                    }
                }
        }
    }
}

private struct Scanner: UIViewControllerRepresentable {
    let read: (String) -> Void
    let failed: () -> Void

    func makeUIViewController(context: Context) -> ScannerHost {
        ScannerHost(read: read, failed: failed)
    }

    func updateUIViewController(_ host: ScannerHost, context: Context) {}
}

/// Holds the system's scanner: scanning can only start once it is on screen.
private final class ScannerHost: UIViewController, DataScannerViewControllerDelegate {
    private let scanner = DataScannerViewController(
        recognizedDataTypes: [.barcode(symbologies: [.qr])], isHighlightingEnabled: true
    )
    private let read: (String) -> Void
    private let failed: () -> Void
    /// One of the two callbacks has been called.
    private var done = false

    init(read: @escaping (String) -> Void, failed: @escaping () -> Void) {
        self.read = read
        self.failed = failed
        super.init(nibName: nil, bundle: nil)
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) { fatalError("not used") }

    override func viewDidLoad() {
        super.viewDidLoad()
        scanner.delegate = self
        addChild(scanner)
        scanner.view.frame = view.bounds
        scanner.view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        view.addSubview(scanner.view)
        scanner.didMove(toParent: self)
    }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        do {
            try scanner.startScanning()
        } catch {
            finish(failed)
        }
    }

    override func viewWillDisappear(_ animated: Bool) {
        super.viewWillDisappear(animated)
        scanner.stopScanning()
    }

    func dataScanner(
        _ dataScanner: DataScannerViewController, didAdd addedItems: [RecognizedItem], allItems: [RecognizedItem]
    ) {
        for item in addedItems {
            if case .barcode(let code) = item, let text = code.payloadStringValue {
                return finish { read(text) }
            }
        }
    }

    func dataScanner(
        _ dataScanner: DataScannerViewController,
        becameUnavailableWithError error: DataScannerViewController.ScanningUnavailable
    ) {
        finish(failed)
    }

    private func finish(_ report: () -> Void) {
        guard !done else { return }
        done = true
        scanner.stopScanning()
        report()
    }
}
