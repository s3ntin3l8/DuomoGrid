package dev.duomogrid.app

import java.util.concurrent.Executor

enum class SetupStep { WELCOME, SERVER, TOKEN }

/** Why the current step did not go on. */
enum class SetupProblem {
    BAD_ADDRESS, NOT_DUOMOGRID, NO_ANSWER, TOKEN_REFUSED, NOT_CONFIGURED, SIGN_IN_PAGE,
    NOT_A_CODE, CODE_EXPIRED, CODE_SIGN_IN_PAGE, NO_SCANNER, NO_TOKEN,
}

/**
 * What survives a recreation of the activity. It deliberately has no place for the token, nor for a scanned one-time
 * code, which is worth the token.
 */
data class SavedSetup(val step: SetupStep, val address: String, val tokenOrigin: String, val tokenInstead: Boolean)

/**
 * The steps of connecting the app to a server: welcome, address, and the token when the server asks for one.
 * [onPaired] is only called after a check passed, with `clearWebData` when the new origin differs from the paired one.
 * Going back, [close] or a newer request drops the answer that is still on its way.
 *
 * Everything but the checks themselves runs on [main].
 */
class Setup(
    private val paired: Pairing?,
    restored: SavedSetup?,
    private val check: ServerCheck,
    private val background: Executor,
    private val main: Executor,
    private val onChange: () -> Unit,
    private val onPaired: (pairing: Pairing, clearWebData: Boolean) -> Unit,
    private val onCancel: () -> Unit,
) {
    var step: SetupStep = restored?.step ?: if (paired == null) SetupStep.WELCOME else SetupStep.SERVER
        private set
    var address: String = restored?.address ?: paired?.server.orEmpty()
        private set

    /** The last scanned code, only as long as the address is the one it named. */
    private var scanned: PairLink? = null

    /** The host of the scanned server, with its port when it has one, to be read before "Continue". */
    val scannedHost: String? get() = scanned?.server?.substringAfter("://")

    /** The origin the token step is for. */
    private var tokenOrigin: String = restored?.tokenOrigin.orEmpty()

    /** The token step was reached through "Enter a token instead", so the server does have a sign-in page. */
    var tokenInstead: Boolean = restored?.tokenInstead ?: false
        private set
    var busy = false
        private set
    var problem: SetupProblem? = null
        private set
    val canCancel: Boolean get() = paired != null

    private var pairedHasSignIn = false
    private var request = 0
    private var closed = false

    /** "Enter a token instead": only when connecting again, for the paired server and only if it has a sign-in page. */
    val offersTokenInstead: Boolean
        get() = step == SetupStep.SERVER && pairedHasSignIn &&
            ServerCheck.origin(address) == Origins.of(paired?.server)

    init {
        val server = paired?.server
        if (server != null) {
            background.execute {
                val answer = check.address(server)
                main.execute {
                    if (!closed && answer == AddressCheck.SIGN_IN_PAGE) {
                        pairedHasSignIn = true
                        onChange()
                    }
                }
            }
        }
    }

    fun saved() = SavedSetup(step, address, tokenOrigin, tokenInstead)

    fun start() {
        if (step == SetupStep.WELCOME) go(SetupStep.SERVER)
    }

    fun typed(input: String) {
        if (input == address) return
        address = input
        // The code is for the server it came with and no other.
        scanned = null
        // An answer about the address as it was must not pair with it.
        drop()
        problem = null
        onChange()
    }

    /** What the scanner read. Nothing is sent anywhere until "Continue". */
    fun scanned(text: String) {
        if (closed || step != SetupStep.SERVER) return
        drop()
        // A new scan replaces the one before, also when it is refused.
        scanned = null
        val link = PairLink.parse(text) ?: return fail(SetupProblem.NOT_A_CODE)
        scanned = link
        address = link.server
        problem = null
        onChange()
    }

    fun noScanner() {
        if (closed || step != SetupStep.SERVER) return
        fail(SetupProblem.NO_SCANNER)
    }

    fun submitAddress() {
        if (step != SetupStep.SERVER || busy) return
        val origin = ServerCheck.origin(address) ?: return fail(SetupProblem.BAD_ADDRESS)
        val code = scanned?.code
        if (code != null) return claim(origin, code)
        ask({ check.address(origin) }) { answer ->
            when (answer) {
                AddressCheck.TOKEN_NEEDED -> {
                    tokenOrigin = origin
                    tokenInstead = false
                    go(SetupStep.TOKEN)
                }
                AddressCheck.SIGN_IN_PAGE -> pair(Pairing(origin, ""))
                AddressCheck.NOT_DUOMOGRID -> fail(SetupProblem.NOT_DUOMOGRID)
                AddressCheck.NO_ANSWER -> fail(SetupProblem.NO_ANSWER)
            }
        }
    }

    private fun claim(origin: String, code: String) {
        ask({ check.claim(origin, code) }) { answer ->
            when (answer) {
                is ClaimAnswer.Token -> pair(Pairing(origin, answer.token))
                ClaimAnswer.Expired -> {
                    scanned = null
                    fail(SetupProblem.CODE_EXPIRED)
                }
                ClaimAnswer.SignInPage -> fail(SetupProblem.CODE_SIGN_IN_PAGE)
                ClaimAnswer.NotDuomoGrid -> fail(SetupProblem.NOT_DUOMOGRID)
                ClaimAnswer.NoAnswer -> fail(SetupProblem.NO_ANSWER)
            }
        }
    }

    fun enterTokenInstead() {
        if (!offersTokenInstead) return
        tokenOrigin = ServerCheck.origin(address) ?: return
        tokenInstead = true
        drop()
        go(SetupStep.TOKEN)
    }

    fun submitToken(input: String) {
        val token = input.trim()
        if (step != SetupStep.TOKEN || busy) return
        if (token.isEmpty()) return fail(SetupProblem.NO_TOKEN)
        val origin = tokenOrigin
        ask({ check.token(origin, token) }) { answer ->
            when (answer) {
                TokenCheck.ACCEPTED -> pair(Pairing(origin, token))
                TokenCheck.REFUSED -> fail(SetupProblem.TOKEN_REFUSED)
                TokenCheck.NOT_CONFIGURED -> fail(SetupProblem.NOT_CONFIGURED)
                TokenCheck.SIGN_IN_PAGE -> fail(SetupProblem.SIGN_IN_PAGE)
                TokenCheck.NOT_DUOMOGRID -> fail(SetupProblem.NOT_DUOMOGRID)
                TokenCheck.NO_ANSWER -> fail(SetupProblem.NO_ANSWER)
            }
        }
    }

    /** One step back. False when there is none, so the system's back applies. */
    fun back(): Boolean {
        when {
            step == SetupStep.TOKEN -> {
                drop()
                go(SetupStep.SERVER)
            }
            step == SetupStep.SERVER && paired != null -> cancel()
            step == SetupStep.SERVER -> {
                drop()
                go(SetupStep.WELCOME)
            }
            else -> return false
        }
        return true
    }

    /** Back to the desk with the pairing as it was. */
    fun cancel() {
        if (paired == null) return
        close()
        onCancel()
    }

    /** The screens are gone: nothing that still arrives may change or store anything. */
    fun close() {
        closed = true
        drop()
    }

    private fun drop() {
        request++
        busy = false
    }

    private fun go(next: SetupStep) {
        step = next
        problem = null
        onChange()
    }

    private fun fail(why: SetupProblem) {
        problem = why
        onChange()
    }

    private fun pair(pairing: Pairing) {
        close()
        onPaired(pairing, paired != null && !Origins.same(paired.server, pairing.server))
    }

    private fun <T> ask(question: () -> T, answered: (T) -> Unit) {
        val mine = ++request
        busy = true
        problem = null
        onChange()
        background.execute {
            val answer = question()
            main.execute {
                if (!closed && mine == request) {
                    busy = false
                    answered(answer)
                }
            }
        }
    }
}
