package dev.duomogrid.app

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class DeskNavigationTest {
    private val server = "https://duomo.example.org"

    @Test
    fun `keeps forward-auth redirect from server to sign-in site inside the WebView`() {
        assertFalse(
            DeskNavigation.opensOutside(
                server = server,
                current = "$server/",
                target = "https://auth.example.org/authorize?client_id=duomo&state=abc",
                isRedirect = true,
            ),
        )
    }

    @Test
    fun `keeps navigation within sign-in site inside the WebView`() {
        assertFalse(
            DeskNavigation.opensOutside(
                server = server,
                current = "https://auth.example.org/flow/default",
                target = "https://auth.example.org/other",
                isRedirect = false,
            ),
        )
    }

    @Test
    fun `keeps redirect from sign-in site back to server callback inside the WebView`() {
        assertFalse(
            DeskNavigation.opensOutside(
                server = server,
                current = "https://auth.example.org/flow/default",
                target = "$server/outpost.goauthentik.io/callback?code=xyz&state=abc",
                isRedirect = true,
            ),
        )
    }

    @Test
    fun `opens external portal link tapped on the desk outside`() {
        assertTrue(
            DeskNavigation.opensOutside(
                server = server,
                current = "$server/",
                target = "https://www.immobilienscout24.de/expose/1",
                isRedirect = false,
            ),
        )
    }

    @Test
    fun `keeps link to another path on the server inside the WebView`() {
        assertFalse(
            DeskNavigation.opensOutside(
                server = server,
                current = "$server/",
                target = "$server/listings/42",
                isRedirect = false,
            ),
        )
    }

    @Test
    fun `opens non-http schemes outside from anywhere`() {
        assertTrue(
            DeskNavigation.opensOutside(
                server = server,
                current = "$server/",
                target = "mailto:x@example.org",
                isRedirect = false,
            ),
        )
        assertTrue(
            DeskNavigation.opensOutside(
                server = server,
                current = "https://auth.example.org/flow/default",
                target = "mailto:x@example.org",
                isRedirect = false,
            ),
        )
        assertTrue(
            DeskNavigation.opensOutside(
                server = server,
                current = null,
                target = "mailto:x@example.org",
                isRedirect = true,
            ),
        )
    }

    @Test
    fun `keeps first-load redirect to sign-in site when current url is null`() {
        assertFalse(
            DeskNavigation.opensOutside(
                server = server,
                current = null,
                target = "https://auth.example.org/authorize?client_id=duomo",
                isRedirect = true,
            ),
        )
    }
}
