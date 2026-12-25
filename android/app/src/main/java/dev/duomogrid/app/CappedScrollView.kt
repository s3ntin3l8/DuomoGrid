package dev.duomogrid.app

import android.content.Context
import android.util.AttributeSet
import android.widget.ScrollView

/** The share sheet: as high as its content, but it leaves the page above it usable (large text, landscape). */
class CappedScrollView(context: Context, attrs: AttributeSet?) : ScrollView(context, attrs) {
    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
        val cap = (MeasureSpec.getSize(heightMeasureSpec) * MAX_SHARE).toInt()
        super.onMeasure(widthMeasureSpec, MeasureSpec.makeMeasureSpec(cap, MeasureSpec.AT_MOST))
    }

    private companion object {
        const val MAX_SHARE = 0.65f
    }
}
