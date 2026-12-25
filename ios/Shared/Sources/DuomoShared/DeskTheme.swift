import UIKit

/// The area around the desk takes the desk's theme from the page's `theme-color`.
public enum DeskTheme {
    /// The colour to use, nil when the page has none or is not on the paired server's origin.
    public static func color(_ themeColor: UIColor?, pageURL: URL?, server: String) -> UIColor? {
        Origins.origin(of: pageURL) == server ? themeColor : nil
    }

    /// Whether dark text and icons read better than light ones on [color]: the higher WCAG contrast, black against
    /// white.
    public static func needsDarkContent(on color: UIColor) -> Bool {
        var red: CGFloat = 0, green: CGFloat = 0, blue: CGFloat = 0, alpha: CGFloat = 0
        color.getRed(&red, green: &green, blue: &blue, alpha: &alpha)
        func linear(_ value: CGFloat) -> CGFloat {
            value <= 0.04045 ? value / 12.92 : pow((value + 0.055) / 1.055, 2.4)
        }
        let luminance = 0.2126 * linear(red) + 0.7152 * linear(green) + 0.0722 * linear(blue)
        return (luminance + 0.05) / 0.05 > 1.05 / (luminance + 0.05)
    }
}
