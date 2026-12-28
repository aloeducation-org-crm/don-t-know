package com.alolabs.brahma

import android.app.Activity
import android.os.Bundle
import android.text.InputType
import android.view.Gravity
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.TextView
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec

/**
 * ALO BRAHMA — Android companion (framework APIs only, no AndroidX).
 *
 * What this app does: owner pairs the device once in the BRAHMA dashboard
 * (Ubuntu Servers -> Pair as "android"), pastes deviceId + secret here, and
 * each tap of "Send heartbeat" proves identity with the documented protocol:
 *
 *   proof = hex(HMAC-SHA256(key = UTF8(sha256_hex(secret)),
 *                           msg = "{deviceId}.{tsMs}"))
 *
 * then POSTs {deviceId, ts, proof, info} to
 * {server}/api/brahma/servers/heartbeat. The server accepts ±5 min skew and
 * rejects revoked devices (this UI then shows REVOKED and does not retry).
 *
 * What this app deliberately does NOT do: no remote shell/desktop, no file
 * access, no location/contacts/call-log/mic/camera, no covert anything.
 * Permissions in the manifest: INTERNET + ACCESS_NETWORK_STATE only.
 *
 * Known limitations (honest, see README): secret is kept in memory for the
 * session only (production build should use Android Keystore-backed storage);
 * heartbeat is foreground/manual — background periodic heartbeat needs a
 * reviewed WorkManager/foreground-service design and is NOT faked here.
 */
class MainActivity : Activity() {

    private lateinit var serverInput: EditText
    private lateinit var deviceInput: EditText
    private lateinit var secretInput: EditText
    private lateinit var statusView: TextView

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_HORIZONTAL
            setPadding(48, 64, 48, 64)
        }
        val title = TextView(this).apply {
            text = "ALO BRAHMA\nAndroid Companion"
            textSize = 20f
        }
        serverInput = EditText(this).apply { hint = "Server URL, e.g. https://brahma.example" }
        deviceInput = EditText(this).apply { hint = "Device ID (dev-...)" }
        secretInput = EditText(this).apply {
            hint = "Pairing secret (shown once by owner dashboard)"
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD
        }
        val send = Button(this).apply { text = "Send heartbeat" }
        statusView = TextView(this).apply { text = "Not paired / no heartbeat yet." }
        send.setOnClickListener { sendHeartbeat() }

        root.addView(title)
        root.addView(serverInput)
        root.addView(deviceInput)
        root.addView(secretInput)
        root.addView(send)
        root.addView(statusView)
        setContentView(root)
    }

    private fun setStatus(text: String) {
        runOnUiThread { statusView.text = text }
    }

    /** Exact server protocol — must stay byte-identical with serverAgent.expectedProof. */
    internal fun computeProof(deviceId: String, secret: String, tsMs: String): String {
        val secretHashHex = MessageDigest.getInstance("SHA-256")
            .digest(secret.toByteArray(Charsets.UTF_8))
            .joinToString("") { "%02x".format(it) }
        val mac = Mac.getInstance("HmacSHA256")
        mac.init(SecretKeySpec(secretHashHex.toByteArray(Charsets.UTF_8), "HmacSHA256"))
        return mac.doFinal("$deviceId.$tsMs".toByteArray(Charsets.UTF_8))
            .joinToString("") { "%02x".format(it) }
    }

    private fun sendHeartbeat() {
        val server = serverInput.text.toString().trim().trimEnd('/')
        val deviceId = deviceInput.text.toString().trim()
        val secret = secretInput.text.toString()
        if (server.isEmpty() || deviceId.isEmpty() || secret.isEmpty()) {
            setStatus("Fill server URL, device ID and secret first.")
            return
        }
        if (!server.startsWith("https://")) {
            setStatus("Refusing non-HTTPS server URL (production requires TLS).")
            return
        }
        setStatus("Sending heartbeat…")
        Thread {
            try {
                val ts = System.currentTimeMillis().toString()
                val proof = computeProof(deviceId, secret, ts)
                val body = JSONObject()
                    .put("deviceId", deviceId)
                    .put("ts", ts)
                    .put("proof", proof)
                    .put("info", JSONObject()
                        .put("platform", "android")
                        .put("model", android.os.Build.MODEL)
                        .put("androidVersion", android.os.Build.VERSION.RELEASE)
                        .put("agent", "brahma-android-companion/1.0 (framework-only)"))
                    .toString()
                val conn = (URL("$server/api/brahma/servers/heartbeat").openConnection() as HttpURLConnection).apply {
                    requestMethod = "POST"
                    connectTimeout = 15000
                    readTimeout = 15000
                    doOutput = true
                    setRequestProperty("Content-Type", "application/json")
                }
                conn.outputStream.use { it.write(body.toByteArray(Charsets.UTF_8)) }
                val code = conn.responseCode
                val stream = if (code in 200..299) conn.inputStream else conn.errorStream
                val resp = stream?.bufferedReader()?.readText()?.take(300) ?: ""
                setStatus(
                    when {
                        code == 200 -> "✓ Heartbeat accepted (HTTP 200): $resp"
                        resp.contains("revoked", ignoreCase = true) ->
                            "⊘ Device REVOKED by owner (HTTP $code). This companion will not retry — contact the owner to re-pair."
                        else -> "✗ Heartbeat rejected (HTTP $code): $resp"
                    }
                )
            } catch (e: Exception) {
                setStatus("✗ Network error: ${e.message}")
            }
        }.start()
    }
}
