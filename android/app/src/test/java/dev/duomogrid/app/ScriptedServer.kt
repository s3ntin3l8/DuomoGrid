package dev.duomogrid.app

import java.io.ByteArrayOutputStream
import java.net.InetAddress
import java.net.ServerSocket
import java.util.Collections
import kotlin.concurrent.thread

/** A minimal HTTP/1.1 server on a loopback socket: one scripted answer, and every request's head recorded. */
class ScriptedServer : AutoCloseable {
    data class Request(val line: String, val headers: Map<String, String>, val body: String)

    private val socket = ServerSocket(0, 50, InetAddress.getByName("127.0.0.1"))
    @Volatile var status = 200
    @Volatile var body = ""
    @Volatile var location: String? = null
    val requests: MutableList<Request> = Collections.synchronizedList(mutableListOf())
    val origin = "http://127.0.0.1:${socket.localPort}"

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
                    val headers = lines.drop(1).filter { ":" in it }
                        .associate { it.substringBefore(":").trim().lowercase() to it.substringAfter(":").trim() }
                    // Read before answering: closing on unread bytes would reset the connection.
                    val sent = ByteArray(headers["content-length"]?.toInt() ?: 0)
                    var read = 0
                    while (read < sent.size) {
                        val n = input.read(sent, read, sent.size - read)
                        if (n < 0) break
                        read += n
                    }
                    requests += Request(lines.first().substringBeforeLast(" "), headers, String(sent))
                    val bytes = body.toByteArray()
                    val to = location?.let { "Location: $it\r\n" }.orEmpty()
                    val out = conn.getOutputStream()
                    out.write("HTTP/1.1 $status X\r\n${to}Content-Length: ${bytes.size}\r\nConnection: close\r\n\r\n".toByteArray())
                    out.write(bytes)
                    out.flush()
                }
            }
        }
    }

    override fun close() = socket.close()
}
