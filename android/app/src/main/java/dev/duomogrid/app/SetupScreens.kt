package dev.duomogrid.app

import android.app.Activity
import android.graphics.Rect
import android.text.Editable
import android.text.TextWatcher
import android.text.method.PasswordTransformationMethod
import android.view.View
import android.view.inputmethod.EditorInfo
import android.view.inputmethod.InputMethodManager
import android.widget.Button
import android.widget.EditText
import android.widget.TextView
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat

/** Draws a [Setup] into `activity_welcome.xml`, `activity_server.xml` and `activity_token.xml`. */
class SetupScreens(private val activity: Activity) {
    private var shown: SetupStep? = null

    fun render(setup: Setup) {
        if (shown != setup.step) {
            shown = setup.step
            open(setup)
        }
        if (setup.step == SetupStep.WELCOME) return
        val busy = setup.busy
        view<Button>(R.id.submit).isEnabled = !busy
        view<View>(R.id.progress).visibility = if (busy) View.VISIBLE else View.INVISIBLE
        if (setup.step == SetupStep.SERVER) {
            val field = view<EditText>(R.id.field)
            // A scan fills the field. Setting the address it already shows would move the cursor.
            if (field.text.toString() != setup.address) field.setText(setup.address)
            view<Button>(R.id.scan).isEnabled = !busy
            showScanned(setup.scannedHost)
            view<View>(R.id.token_instead).visibility = visibleIf(setup.offersTokenInstead)
        }
        showProblem(setup.problem)
    }

    private fun <T : View> view(id: Int): T = activity.findViewById(id)

    private fun visibleIf(condition: Boolean) = if (condition) View.VISIBLE else View.GONE

    private fun open(setup: Setup) {
        hideKeyboard()
        activity.setContentView(
            when (setup.step) {
                SetupStep.WELCOME -> R.layout.activity_welcome
                SetupStep.SERVER -> R.layout.activity_server
                SetupStep.TOKEN -> R.layout.activity_token
            },
        )
        padForInsets(view(R.id.setup_root))
        when (setup.step) {
            SetupStep.WELCOME -> view<Button>(R.id.submit).setOnClickListener { setup.start() }
            SetupStep.SERVER -> openServer(setup)
            SetupStep.TOKEN -> openToken(setup)
        }
    }

    private fun openServer(setup: Setup) {
        val field = view<EditText>(R.id.field)
        field.setText(setup.address)
        field.addTextChangedListener(object : TextWatcher {
            override fun beforeTextChanged(s: CharSequence?, start: Int, count: Int, after: Int) = Unit
            override fun onTextChanged(s: CharSequence?, start: Int, before: Int, count: Int) = Unit
            override fun afterTextChanged(s: Editable) = setup.typed(s.toString())
        })
        onSubmit(field) { setup.submitAddress() }
        view<Button>(R.id.cancel).apply {
            visibility = visibleIf(setup.canCancel)
            setOnClickListener { setup.cancel() }
        }
        view<Button>(R.id.scan).setOnClickListener {
            hideKeyboard()
            scanCode(activity, setup)
        }
        view<Button>(R.id.token_instead).setOnClickListener { setup.enterTokenInstead() }
    }

    private fun openToken(setup: Setup) {
        val field = view<EditText>(R.id.field)
        view<TextView>(R.id.explanation).setText(
            if (setup.tokenInstead) R.string.setup_token_text_instead else R.string.setup_token_text,
        )
        onSubmit(field) { setup.submitToken(field.text.toString()) }
        val reveal = view<Button>(R.id.reveal)
        reveal.setOnClickListener {
            val hidden = field.transformationMethod != null
            val cursor = field.selectionEnd
            field.transformationMethod = if (hidden) null else PasswordTransformationMethod.getInstance()
            field.setSelection(cursor.coerceAtLeast(0))
            reveal.setText(if (hidden) R.string.setup_hide else R.string.setup_show)
        }
        view<Button>(R.id.back).setOnClickListener { setup.back() }
    }

    private fun onSubmit(field: EditText, action: () -> Unit) {
        view<Button>(R.id.submit).setOnClickListener { action() }
        field.setOnEditorActionListener { _, id, _ ->
            (id == EditorInfo.IME_ACTION_GO).also { if (it) action() }
        }
    }

    private fun showScanned(host: String?) {
        val scanned = view<TextView>(R.id.scanned)
        val text = host?.let { activity.getString(R.string.setup_scanned, it) }.orEmpty()
        if (scanned.text.toString() == text) return
        scanned.text = text
        scanned.visibility = visibleIf(text.isNotEmpty())
    }

    private fun showProblem(problem: SetupProblem?) {
        val status = view<TextView>(R.id.status)
        val text = problem?.let {
            activity.getString(
                when (it) {
                    SetupProblem.BAD_ADDRESS -> R.string.pair_bad_address
                    SetupProblem.NOT_DUOMOGRID -> R.string.setup_not_duomogrid
                    SetupProblem.NO_ANSWER -> R.string.setup_no_answer
                    SetupProblem.TOKEN_REFUSED -> R.string.setup_token_refused
                    SetupProblem.NOT_CONFIGURED -> R.string.setup_not_configured
                    SetupProblem.SIGN_IN_PAGE -> R.string.setup_token_sign_in_page
                    SetupProblem.NOT_A_CODE -> R.string.setup_not_a_code
                    SetupProblem.CODE_EXPIRED -> R.string.setup_code_expired
                    SetupProblem.CODE_SIGN_IN_PAGE -> R.string.setup_code_sign_in_page
                    SetupProblem.NO_SCANNER -> R.string.setup_no_scanner
                    SetupProblem.NO_TOKEN -> R.string.setup_no_token
                },
            )
        }.orEmpty()
        // Setting the same text again would make a screen reader announce it again.
        if (status.text.toString() == text) return
        status.text = text
        status.visibility = visibleIf(text.isNotEmpty())
        // With the keyboard open or a large font the sentence can be below the fold.
        if (text.isNotEmpty()) status.post { status.requestRectangleOnScreen(Rect(0, 0, status.width, status.height)) }
    }

    private fun hideKeyboard() {
        val focused = activity.currentFocus ?: return
        activity.getSystemService(InputMethodManager::class.java)?.hideSoftInputFromWindow(focused.windowToken, 0)
    }
}

/** The bars and the keyboard: the button at the bottom stays above both. */
internal fun padForInsets(root: View) {
    ViewCompat.setOnApplyWindowInsetsListener(root) { view, insets ->
        val space = insets.getInsets(
            WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout() or
                WindowInsetsCompat.Type.ime(),
        )
        view.setPadding(space.left, space.top, space.right, space.bottom)
        WindowInsetsCompat.CONSUMED
    }
    ViewCompat.requestApplyInsets(root)
}
