package dev.duomogrid.app

import kotlin.math.pow

/** The colour the desk names in `<meta name="theme-color">`: the `--sheet` of its theme. */
object ThemeColor {
    private val HEX = Regex("#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})")

    /** `#rgb` or `#rrggbb` as an opaque ARGB value, or null for anything else. */
    fun parse(css: String?): Int? {
        val digits = HEX.matchEntire(css?.trim().orEmpty())?.groupValues?.get(1) ?: return null
        val full = if (digits.length == 3) digits.map { "$it$it" }.joinToString("") else digits
        return 0xFF000000.toInt() or full.toInt(16)
    }

    /** Whether dark icons read better than light ones on [color]: the higher WCAG contrast, black against white. */
    fun needsDarkIcons(color: Int): Boolean {
        fun channel(shift: Int): Double {
            val value = ((color shr shift) and 0xFF) / 255.0
            return if (value <= 0.04045) value / 12.92 else ((value + 0.055) / 1.055).pow(2.4)
        }
        val luminance = 0.2126 * channel(16) + 0.7152 * channel(8) + 0.0722 * channel(0)
        return (luminance + 0.05) / 0.05 > 1.05 / (luminance + 0.05)
    }
}
