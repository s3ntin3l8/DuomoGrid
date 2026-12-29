import SwiftUI

/// The colours and shapes of `docs/design/DESIGN.md`. Each colour is an asset with a light and a dark variant, so it
/// follows the phone's setting.
public enum Theme {
    public static let sheet = color("sheet")
    public static let sunk = color("sunk")
    public static let ink = color("ink")
    public static let muted = color("muted")
    public static let good = color("good")
    public static let warn = color("warn")
    public static let bad = color("bad")
    public static let line = color("line")
    public static let lineStrong = color("line-strong")
    public static let lineSoft = color("line-soft")
    public static let lineField = color("line-field")
    public static let onSolid = color("on-solid")
    public static let track = color("track")
    public static let warnSoft = color("warn-soft")

    public static let controlRadius: CGFloat = 8
    public static let sheetRadius: CGFloat = 16
    public static let buttonHeight: CGFloat = 52
    public static let controlHeight: CGFloat = 44
    public static let thumbnail: CGFloat = 72

    static let bundle = Bundle.module

    private static func color(_ name: String) -> Color {
        Color(name, bundle: bundle)
    }
}

/// The buttons of the sheet: filled with ink, or a quiet outline. The text wraps and the button grows with it.
public struct DuomoButtonStyle: ButtonStyle {
    let solid: Bool
    let height: CGFloat
    let fill: Bool

    public init(solid: Bool = false, height: CGFloat = Theme.buttonHeight, fill: Bool = true) {
        self.solid = solid
        self.height = height
        self.fill = fill
    }

    public func makeBody(configuration: Configuration) -> some View {
        let shape = RoundedRectangle(cornerRadius: Theme.controlRadius)
        configuration.label
            .font(.body.weight(.medium))
            .multilineTextAlignment(.center)
            .padding(.horizontal, 16)
            .padding(.vertical, 8)
            .frame(maxWidth: fill ? .infinity : nil, minHeight: height)
            .foregroundStyle(solid ? Theme.onSolid : Theme.ink)
            .background(solid ? Theme.ink : .clear, in: shape)
            .overlay(shape.strokeBorder(solid ? Theme.ink : Theme.lineStrong))
            .contentShape(shape)
            .scaleEffect(configuration.isPressed ? 0.98 : 1)
    }
}
