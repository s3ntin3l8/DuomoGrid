import SwiftUI
import UIKit

/// The principal class of the share extension: hosts the SwiftUI share screen.
final class ShareViewController: UIViewController {
    private lazy var model = ShareModel { [weak self] in
        self?.extensionContext?.completeRequest(returningItems: nil)
    }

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

    /// Also reached when the sheet is swiped away, which never calls Done.
    override func viewDidDisappear(_ animated: Bool) {
        super.viewDidDisappear(animated)
        model.close()
    }
}
