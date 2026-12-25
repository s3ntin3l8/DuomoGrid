package dev.duomogrid.app

import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.ByteArrayOutputStream
import java.io.OutputStream
import java.net.ConnectException
import java.net.HttpURLConnection
import java.net.InetAddress
import java.net.ServerSocket
import java.net.URL
import kotlin.concurrent.thread

/** Runs [ServerSink] against a minimal HTTP/1.1 server on a loopback socket and records each request. */
class ServerSinkTest {
    private val socket = ServerSocket(0, 50, InetAddress.getByName("127.0.0.1"))
    @Volatile private var status = 201
    @Volatile private var answer = """{"created":true,"id":7}"""
    private val requests = java.util.Collections.synchronizedList(mutableListOf<Map<String, String>>())

    init {
        thread(isDaemon = true) {
            while (!socket.isClosed) {
                val client = try { socket.accept() } catch (e: Exception) { break }
                client.use { conn ->
                    val input = conn.getInputStream()
                    val head = ByteArrayOutputStream()
                    while (!head.toString(Charsets.ISO_8859_1.name()).endsWith("\r\n\r\n")) {
                        val b = input.read()
                        if (b < 0) break
                        head.write(b)
                    }
                    val lines = head.toString(Charsets.ISO_8859_1.name()).split("\r\n")
                    val (method, path) = lines.first().split(" ").let { it[0] to it[1] }
                    val headers = lines.drop(1).filter { it.contains(":") }
                        .associate { it.substringBefore(":").trim().lowercase() to it.substringAfter(":").trim() }
                    val length = headers["content-length"]?.toInt() ?: 0
                    val body = ByteArray(length)
                    var read = 0
                    while (read < length) {
                        val n = input.read(body, read, length - read)
                        if (n < 0) break
                        read += n
                    }
                    requests += mapOf(
                        "method" to method,
                        "path" to path,
                        "authorization" to headers["authorization"].orEmpty(),
                        "contentType" to headers["content-type"].orEmpty(),
                        "body" to String(body, Charsets.UTF_8),
                    )
                    val bytes = answer.toByteArray()
                    val out = conn.getOutputStream()
                    out.write("HTTP/1.1 $status X\r\nContent-Type: application/json\r\nContent-Length: ${bytes.size}\r\nConnection: close\r\n\r\n".toByteArray())
                    out.write(bytes)
                    out.flush()
                }
            }
        }
    }

    private val base = "http://127.0.0.1:${socket.localPort}"
    private val listing = JSONObject()
        .put("v", 1)
        .put("source", "immobilienscout24")
        .put("externalId", "999001")
        .put("listingKind", "sale")
        .put("priceEur", 465000)
        .put("hausgeldEur", JSONObject.NULL)
        .toString()

    @After
    fun stop() {
        socket.close()
    }

    @Test
    fun `POSTs the listing as JSON with the bearer token, and the token only in the header`() {
        val result = ServerSink("$base/", { "tok-123" }).save(listing)
        assertEquals(SaveResult.Saved(created = true), result)
        val request = requests.single()
        assertEquals("POST", request["method"])
        assertEquals("/listings", request["path"])
        assertEquals("Bearer tok-123", request["authorization"])
        assertTrue(request["contentType"]!!.startsWith("application/json"))
        val body = JSONObject(request["body"]!!)
        assertEquals("999001", body.getString("externalId"))
        assertEquals("sale", body.getString("listingKind"))
        assertTrue(body.isNull("hausgeldEur"))
        assertFalse(request["path"]!!.contains("tok-123"))
        assertFalse(request["body"]!!.contains("tok-123"))
    }

    @Test
    fun `an update reads created false`() {
        status = 200
        answer = """{"created":false}"""
        assertEquals(SaveResult.Saved(created = false), ServerSink(base, { "t" }).save(listing))
    }

    @Test
    fun `401 and 400 are rejections, a 5xx is retryable`() {
        status = 401
        answer = """{"error":"Unauthorized"}"""
        val unauthorized = ServerSink(base, { "t" }).save(listing)
        assertTrue(unauthorized is SaveResult.Rejected)
        assertEquals(401, (unauthorized as SaveResult.Rejected).status)

        status = 400
        answer = """{"message":"body/title must be string"}"""
        val bad = ServerSink(base, { "t" }).save(listing) as SaveResult.Rejected
        assertEquals(400, bad.status)
        assertTrue(bad.message.detail.contains("body/title must be string"))

        status = 502
        answer = ""
        assertTrue(ServerSink(base, { "t" }).save(listing) is SaveResult.Retry)
    }

    @Test
    fun `an unreachable server is retryable`() {
        // Refused by a stub: a just-closed loopback port is not reliably unreachable.
        val refused = { url: URL ->
            object : HttpURLConnection(url) {
                override fun connect() = throw ConnectException("Connection refused")
                override fun getOutputStream(): OutputStream = throw ConnectException("Connection refused")
                override fun disconnect() = Unit
                override fun usingProxy() = false
            }
        }
        val result = ServerSink(base, { "t" }, refused).save(listing)
        assertTrue("was $result", result is SaveResult.Retry)
    }

    @Test
    fun `an answer with no readable status is retryable`() {
        val result = ServerSink.classify(-1, "")
        assertTrue("was $result", result is SaveResult.Retry)
    }

    @Test
    fun `an empty token never sends a request`() {
        val result = ServerSink(base, { "" }).save(listing)
        assertTrue(result is SaveResult.Rejected)
        assertEquals(401, (result as SaveResult.Rejected).status)
        assertTrue(requests.isEmpty())
    }
}
