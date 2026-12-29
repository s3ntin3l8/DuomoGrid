import SwiftUI
import UIKit

/// Turns the status bar's text light or dark without overriding the web view's colour scheme, which the desk's
/// "System" choice reads. `.default` follows the phone.
///
/// SwiftUI's root controller asks this child for the style, but does not notice when it changes, so the root is told.
struct StatusBarStyle: UIViewControllerRepresentable {
    let style: UIStatusBarStyle

    func makeUIViewController(context: Context) -> Controller { Controller() }

    func updateUIViewController(_ controller: Controller, context: Context) {
        controller.style = style
    }

    static func dismantleUIViewController(_ controller: Controller, coordinator: ()) {
        // The screens after the desk follow the phone again.
        controller.style = .default
    }

    final class Controller: UIViewController {
        var style = UIStatusBarStyle.default {
            didSet { if style != oldValue { refresh() } }
        }
        private weak var root: UIViewController?

        override var preferredStatusBarStyle: UIStatusBarStyle { style }

        override func viewDidAppear(_ animated: Bool) {
            super.viewDidAppear(animated)
            refresh()
        }

        private func refresh() {
            root = view.window?.rootViewController ?? root
            setNeedsStatusBarAppearanceUpdate()
            // Not during a view update.
            DispatchQueue.main.async { [weak root] in root?.setNeedsStatusBarAppearanceUpdate() }
        }
    }
}
