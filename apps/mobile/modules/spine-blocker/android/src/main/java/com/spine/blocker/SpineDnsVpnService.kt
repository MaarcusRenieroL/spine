package com.spine.blocker

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Intent
import android.content.pm.ServiceInfo
import android.net.VpnService
import android.os.Build
import android.os.ParcelFileDescriptor
import java.io.FileInputStream
import java.io.FileOutputStream
import java.net.DatagramPacket
import java.net.DatagramSocket
import java.net.InetAddress
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors

class SpineDnsVpnService : VpnService() {
  companion object {
    const val ACTION_STOP = "com.spine.blocker.STOP_DNS_VPN"
    private const val CHANNEL_ID = "spine_dns_vpn"
    private const val NOTIFICATION_ID = 41099
    private const val POLICY_CACHE_TTL_MS = 5_000L

    @Volatile
    var isRunning: Boolean = false
      private set
  }

  private var tunInterface: ParcelFileDescriptor? = null
  private var workerThread: Thread? = null
  private var dnsPool: ExecutorService? = null
  private val writeLock = Any()

  @Volatile
  private var cachedPolicy: NativeBlockerPolicy = NativeBlockerPolicy()

  @Volatile
  private var cachedPolicyAtMs: Long = 0L

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    if (intent?.action == ACTION_STOP) {
      stopVpn()
      stopSelf()
      return START_NOT_STICKY
    }

    if (!isRunning) {
      startVpn()
    }
    return START_STICKY
  }

  private fun startVpn() {
    try {
      promoteToForeground()
      val builder = Builder()
        .setSession("Spine NSFW DNS Guard")
        .addAddress("10.8.0.2", 32)
        .addDnsServer("10.8.0.1")
        .addRoute("10.8.0.1", 32)
        .setMtu(1500)

      tunInterface = builder.establish() ?: run {
        stopVpn()
        return
      }
      isRunning = true
      dnsPool = Executors.newFixedThreadPool(4)

      workerThread = Thread {
        runDnsLoop()
      }.apply {
        name = "SpineDnsVpnLoop"
        start()
      }
    } catch (_: Throwable) {
      stopVpn()
    }
  }

  private fun promoteToForeground() {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      val manager = getSystemService(NotificationManager::class.java)
      if (manager != null && manager.getNotificationChannel(CHANNEL_ID) == null) {
        val channel = NotificationChannel(
          CHANNEL_ID,
          "Spine DNS Guard",
          NotificationManager.IMPORTANCE_LOW,
        ).apply {
          description = "Keeps on-device adult-domain DNS filtering active"
          setShowBadge(false)
        }
        manager.createNotificationChannel(channel)
      }
    }

    val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      Notification.Builder(this, CHANNEL_ID)
    } else {
      @Suppress("DEPRECATION")
      Notification.Builder(this)
    }

    val notification = builder
      .setContentTitle("Spine DNS Guard Active")
      .setContentText("Filtering blocked adult domains on-device")
      .setSmallIcon(android.R.drawable.ic_lock_lock)
      .setOngoing(true)
      .build()

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
      startForeground(
        NOTIFICATION_ID,
        notification,
        ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE,
      )
    } else {
      startForeground(NOTIFICATION_ID, notification)
    }
  }

  private fun getPolicyCached(): NativeBlockerPolicy {
    val now = System.currentTimeMillis()
    if (now - cachedPolicyAtMs >= POLICY_CACHE_TTL_MS) {
      cachedPolicy = BlockerPolicyStore.loadPolicy(this)
      cachedPolicyAtMs = now
    }
    return cachedPolicy
  }

  private fun runDnsLoop() {
    val fd = tunInterface ?: return
    val input = FileInputStream(fd.fileDescriptor)
    val output = FileOutputStream(fd.fileDescriptor)
    val packet = ByteArray(2048)

    while (isRunning) {
      try {
        val len = input.read(packet)
        if (len < 28) continue

        val version = (packet[0].toInt() ushr 4) and 0x0F
        val protocol = packet[9].toInt() and 0xFF
        if (version != 4 || protocol != 17) continue

        val ipHeaderLen = (packet[0].toInt() and 0x0F) * 4
        if (len < ipHeaderLen + 8) continue
        val destPort = ((packet[ipHeaderLen + 2].toInt() and 0xFF) shl 8) or
          (packet[ipHeaderLen + 3].toInt() and 0xFF)
        if (destPort != 53) continue

        val dnsOffset = ipHeaderLen + 8
        val dnsLen = len - dnsOffset
        if (dnsLen < 12) continue

        val parsed = parseQnameAndEnd(packet, dnsOffset + 12, len)
        val qname = parsed?.first
        val qEndOffset = parsed?.second ?: len
        val policy = getPolicyCached()

        if (qname != null && BlockerPolicyStore.matchesBlockedDomain(policy, qname)) {
          val nxLen = (qEndOffset - dnsOffset + 4).coerceAtMost(dnsLen)
          val dnsResponse = buildNxDomainResponse(packet, dnsOffset, nxLen)
          val ipReply = wrapUdpIpv4Reply(packet, ipHeaderLen, dnsResponse)
          synchronized(writeLock) {
            output.write(ipReply)
          }
        } else {
          val reqCopy = packet.copyOfRange(0, len)
          dnsPool?.execute {
            if (!isRunning) return@execute
            val dnsResponse = forwardDnsQuery(reqCopy, dnsOffset, dnsLen) ?: return@execute
            val ipReply = wrapUdpIpv4Reply(reqCopy, ipHeaderLen, dnsResponse)
            try {
              synchronized(writeLock) {
                output.write(ipReply)
              }
            } catch (_: Throwable) {
              // TUN closed during shutdown
            }
          }
        }
      } catch (_: Throwable) {
        if (!isRunning) break
      }
    }
  }

  private fun parseQnameAndEnd(buf: ByteArray, start: Int, limit: Int): Pair<String, Int>? {
    val sb = StringBuilder()
    var idx = start
    while (idx < limit) {
      val labelLen = buf[idx].toInt() and 0xFF
      if (labelLen == 0) {
        return if (sb.isEmpty()) null else Pair(sb.toString(), idx + 1)
      }
      if ((labelLen and 0xC0) != 0 || idx + 1 + labelLen > limit) return null
      if (sb.isNotEmpty()) sb.append('.')
      sb.append(String(buf, idx + 1, labelLen, Charsets.US_ASCII))
      idx += 1 + labelLen
    }
    return null
  }

  private fun buildNxDomainResponse(packet: ByteArray, dnsOffset: Int, dnsLen: Int): ByteArray {
    val resp = packet.copyOfRange(dnsOffset, dnsOffset + dnsLen)
    // Set QR=1 (response) and RCODE=3 (NXDOMAIN), zero ANCOUNT/NSCOUNT/ARCOUNT
    resp[2] = (resp[2].toInt() or 0x80).toByte()
    resp[3] = ((resp[3].toInt() and 0xF0) or 0x03).toByte()
    for (i in 6 until 12.coerceAtMost(resp.size)) {
      resp[i] = 0
    }
    return resp
  }

  private fun forwardDnsQuery(packet: ByteArray, dnsOffset: Int, dnsLen: Int): ByteArray? {
    val socket = DatagramSocket()
    return try {
      protect(socket)
      socket.soTimeout = 2500
      val query = packet.copyOfRange(dnsOffset, dnsOffset + dnsLen)
      val upstream = InetAddress.getByName("1.1.1.1")
      socket.send(DatagramPacket(query, query.size, upstream, 53))
      val buf = ByteArray(1500)
      val reply = DatagramPacket(buf, buf.size)
      socket.receive(reply)
      buf.copyOfRange(0, reply.length)
    } catch (_: Throwable) {
      null
    } finally {
      socket.close()
    }
  }

  private fun wrapUdpIpv4Reply(req: ByteArray, reqIpHeaderLen: Int, dnsPayload: ByteArray): ByteArray {
    val totalLen = 20 + 8 + dnsPayload.size
    val out = ByteArray(totalLen)
    out[0] = 0x45.toByte()
    out[1] = 0
    out[2] = ((totalLen ushr 8) and 0xFF).toByte()
    out[3] = (totalLen and 0xFF).toByte()
    out[6] = 0x40.toByte()
    out[8] = 64
    out[9] = 17
    System.arraycopy(req, 16, out, 12, 4)
    System.arraycopy(req, 12, out, 16, 4)
    val ipChecksum = onesComplementChecksum(out, 0, 20)
    out[10] = ((ipChecksum ushr 8) and 0xFF).toByte()
    out[11] = (ipChecksum and 0xFF).toByte()

    out[20] = req[reqIpHeaderLen + 2]
    out[21] = req[reqIpHeaderLen + 3]
    out[22] = req[reqIpHeaderLen]
    out[23] = req[reqIpHeaderLen + 1]
    val udpLen = 8 + dnsPayload.size
    out[24] = ((udpLen ushr 8) and 0xFF).toByte()
    out[25] = (udpLen and 0xFF).toByte()
    System.arraycopy(dnsPayload, 0, out, 28, dnsPayload.size)
    return out
  }

  private fun onesComplementChecksum(buf: ByteArray, offset: Int, len: Int): Int {
    var sum = 0
    var i = offset
    while (i < offset + len) {
      val word = ((buf[i].toInt() and 0xFF) shl 8) or (buf[i + 1].toInt() and 0xFF)
      sum += word
      while ((sum ushr 16) != 0) {
        sum = (sum and 0xFFFF) + (sum ushr 16)
      }
      i += 2
    }
    return sum.inv() and 0xFFFF
  }

  private fun stopVpn() {
    isRunning = false
    dnsPool?.shutdownNow()
    dnsPool = null
    try {
      tunInterface?.close()
    } catch (_: Throwable) {
    }
    tunInterface = null
    workerThread?.interrupt()
    workerThread = null
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
      stopForeground(STOP_FOREGROUND_REMOVE)
    } else {
      @Suppress("DEPRECATION")
      stopForeground(true)
    }
  }

  override fun onRevoke() {
    stopVpn()
    stopSelf()
    super.onRevoke()
  }

  override fun onDestroy() {
    stopVpn()
    super.onDestroy()
  }
}
