import SwiftUI
import UIKit

/// The principal class of the share extension: hosts the SwiftUI share screen.
final class ShareViewController: UIViewController {
    private lazy var model = ShareModel(
        openApp: { [weak self] url, opened in self?.open(url, opened: opened) },
        completeRequest: { [weak self] in self?.extensionContext?.completeRequest(returningItems: nil) }
    )

    override func viewDidLoad() {
        super.viewDidLoad()
        let host = UIHostingController(rootView: ShareView(model: model))
        addChild(host)
        host.view.frame = view.bounds
        host.view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        view.addSubview(host.view)
        host.didMove(toParent: self)
        let providers = (extensionContext?.inputItems as? [NSExtensionItem] ?? []).flatMap { $0.attachments ?? [] }
        model.start(providers)
    }

    /// A share extension has no `open` of its own (`NSExtensionContext.open` answers false there), so the link goes
    /// to the application object further up the responder chain.
    private func open(_ url: URL, opened: @escaping (Bool) -> Void) {
        var responder: UIResponder? = self
        while let current = responder {
            if let application = current as? UIApplication {
                application.open(url, options: [:]) { opened($0) }
                return
            }
            responder = current.next
        }
        opened(false)
    }

    /// Also reached when the sheet is swiped away, which never calls Done.
    override func viewDidDisappear(_ animated: Bool) {
        super.viewDidDisappear(animated)
        model.close()
    }
}
