package com.spine.blocker

import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.provider.MediaStore
import android.provider.Settings
import android.view.Gravity
import android.view.KeyEvent
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView

/**
 * Full-screen system-wide enforcement shield rendered directly via WindowManager
 * (`TYPE_ACCESSIBILITY_OVERLAY`, falling back to `TYPE_APPLICATION_OVERLAY`).
 * Never blocked by Android 12+ Background Activity Launch (BAL) restrictions.
 */
class SpineSystemOverlay {
  private val mainHandler = Handler(Looper.getMainLooper())

  @Volatile
  private var overlayView: View? = null

  @Volatile
  private var titleView: TextView? = null

  @Volatile
  private var xpHudView: TextView? = null

  @Volatile
  private var kickerView: TextView? = null

  @Volatile
  private var currentDeepLink: String = "spine://modules/focus?tab=shop"

  @Volatile
  private var currentFullLockdown: Boolean = false

  fun isShowing(): Boolean = overlayView != null

  fun show(
    context: Context,
    reason: String,
    deepLink: String,
    xpHudText: String,
    isFullLockdown: Boolean,
    onOpenSpine: (String) -> Unit,
    onGoHome: () -> Unit,
  ): Boolean {
    currentDeepLink = deepLink
    if (Looper.myLooper() == Looper.getMainLooper()) {
      return showOnMainThread(context, reason, xpHudText, isFullLockdown, onOpenSpine, onGoHome)
    }
    mainHandler.post {
      showOnMainThread(context, reason, xpHudText, isFullLockdown, onOpenSpine, onGoHome)
    }
    return true
  }

  fun dismiss() {
    if (Looper.myLooper() == Looper.getMainLooper()) {
      dismissOnMainThread()
    } else {
      mainHandler.post { dismissOnMainThread() }
    }
  }

  private fun showOnMainThread(
    context: Context,
    reason: String,
    xpHudText: String,
    isFullLockdown: Boolean,
    onOpenSpine: (String) -> Unit,
    onGoHome: () -> Unit,
  ): Boolean {
    val existing = overlayView
    if (existing != null && currentFullLockdown == isFullLockdown) {
      titleView?.text = reason
      xpHudView?.text = xpHudText
      kickerView?.text = if (isFullLockdown) "SPINE PHONE LOCKDOWN" else "SPINE ENFORCEMENT"
      return true
    }
    if (existing != null) {
      dismissOnMainThread()
    }

    val wm = context.getSystemService(Context.WINDOW_SERVICE) as? WindowManager ?: return false
    val windowType = resolveWindowType(context) ?: return false

    currentFullLockdown = isFullLockdown
    val view = buildShieldView(context, reason, xpHudText, isFullLockdown, onOpenSpine, onGoHome)
    val params = WindowManager.LayoutParams(
      WindowManager.LayoutParams.MATCH_PARENT,
      WindowManager.LayoutParams.MATCH_PARENT,
      windowType,
      WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN or
        WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS,
      PixelFormat.OPAQUE,
    ).apply {
      gravity = Gravity.CENTER
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
        layoutInDisplayCutoutMode =
          WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
      }
    }

    return try {
      wm.addView(view, params)
      overlayView = view
      view.requestFocus()
      true
    } catch (_: Throwable) {
      overlayView = null
      titleView = null
      xpHudView = null
      kickerView = null
      false
    }
  }

  private fun resolveWindowType(context: Context): Int? {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP_MR1) {
      return WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY
    }
    if (Settings.canDrawOverlays(context)) {
      @Suppress("DEPRECATION")
      return WindowManager.LayoutParams.TYPE_SYSTEM_ALERT
    }
    return null
  }

  private fun dismissOnMainThread() {
    val view = overlayView ?: return
    overlayView = null
    titleView = null
    xpHudView = null
    kickerView = null
    val wm = view.context.getSystemService(Context.WINDOW_SERVICE) as? WindowManager ?: return
    try {
      wm.removeViewImmediate(view)
    } catch (_: Throwable) {
      try {
        wm.removeView(view)
      } catch (_: Throwable) {
        // Already detached
      }
    }
  }

  private fun dp(context: Context, value: Int): Int =
    (value * context.resources.displayMetrics.density).toInt()

  private fun roundedBox(
    context: Context,
    fillHex: String,
    strokeHex: String? = null,
    radiusDp: Int,
  ): GradientDrawable {
    return GradientDrawable().apply {
      shape = GradientDrawable.RECTANGLE
      cornerRadius = dp(context, radiusDp).toFloat()
      setColor(Color.parseColor(fillHex))
      if (strokeHex != null) {
        setStroke(dp(context, 1), Color.parseColor(strokeHex))
      }
    }
  }

  private fun launchSafetyIntent(context: Context, intent: Intent) {
    dismiss()
    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    try {
      context.startActivity(intent)
    } catch (_: Throwable) {
      // Ignore if OEM lacks a handler
    }
  }

  private fun buildShieldView(
    context: Context,
    reason: String,
    xpHudText: String,
    isFullLockdown: Boolean,
    onOpenSpine: (String) -> Unit,
    onGoHome: () -> Unit,
  ): View {
    val root = LinearLayout(context).apply {
      orientation = LinearLayout.VERTICAL
      gravity = Gravity.CENTER
      setBackgroundColor(Color.parseColor("#FF09090B"))
      setPadding(dp(context, 20), dp(context, 24), dp(context, 20), dp(context, 24))
      isFocusableInTouchMode = true
      isClickable = true
      setOnKeyListener { _, keyCode, event ->
        if (keyCode == KeyEvent.KEYCODE_BACK && event.action == KeyEvent.ACTION_UP) {
          if (!isFullLockdown) {
            onGoHome()
          }
          true
        } else {
          false
        }
      }
    }

    val card = LinearLayout(context).apply {
      orientation = LinearLayout.VERTICAL
      gravity = Gravity.CENTER_HORIZONTAL
      background = roundedBox(context, "#FF141418", "#FF27272A", 22)
      setPadding(dp(context, 22), dp(context, 26), dp(context, 22), dp(context, 22))
      layoutParams = LinearLayout.LayoutParams(
        ViewGroup.LayoutParams.MATCH_PARENT,
        ViewGroup.LayoutParams.WRAP_CONTENT,
      )
    }

    val kicker = TextView(context).apply {
      text = if (isFullLockdown) "SPINE PHONE LOCKDOWN" else "SPINE ENFORCEMENT"
      textSize = 11f
      letterSpacing = 0.08f
      setTextColor(Color.parseColor("#FFF87171"))
      typeface = Typeface.create(Typeface.MONOSPACE, Typeface.BOLD)
      background = roundedBox(context, "#FF1F1215", "#FF7F1D1D", 999)
      setPadding(dp(context, 12), dp(context, 5), dp(context, 12), dp(context, 5))
    }
    kickerView = kicker

    val xpHud = TextView(context).apply {
      text = xpHudText
      textSize = 10.5f
      letterSpacing = 0.06f
      setTextColor(Color.parseColor("#FF34D399"))
      typeface = Typeface.create(Typeface.MONOSPACE, Typeface.BOLD)
      background = roundedBox(context, "#FF0F1F1A", "#FF065F46", 999)
      setPadding(dp(context, 12), dp(context, 5), dp(context, 12), dp(context, 5))
      layoutParams = LinearLayout.LayoutParams(
        ViewGroup.LayoutParams.WRAP_CONTENT,
        ViewGroup.LayoutParams.WRAP_CONTENT,
      ).apply {
        topMargin = dp(context, 10)
      }
    }
    xpHudView = xpHud

    val title = TextView(context).apply {
      text = reason
      textSize = 22f
      setTextColor(Color.parseColor("#FFFAFAFA"))
      typeface = Typeface.DEFAULT_BOLD
      gravity = Gravity.CENTER
      setPadding(0, dp(context, 18), 0, dp(context, 8))
    }
    titleView = title

    val subtitle = TextView(context).apply {
      text = if (isFullLockdown) {
        "Your phone is in Full Lockdown. Complete habits or spend XP in Spine to unlock an app pass."
      } else {
        "This app is paused under your Spine rules. Spend XP in Spine to buy a timed unlock pass."
      }
      textSize = 13f
      setTextColor(Color.parseColor("#FFA1A1AA"))
      gravity = Gravity.CENTER
      setPadding(0, 0, 0, dp(context, 18))
    }

    val divider = View(context).apply {
      setBackgroundColor(Color.parseColor("#FF27272A"))
      layoutParams = LinearLayout.LayoutParams(
        ViewGroup.LayoutParams.MATCH_PARENT,
        dp(context, 1),
      ).apply {
        bottomMargin = dp(context, 14)
      }
    }

    val openSpineBtn = Button(context).apply {
      text = "Open Spine · Earn / Spend XP"
      isAllCaps = false
      textSize = 15f
      typeface = Typeface.DEFAULT_BOLD
      background = roundedBox(context, "#FFFAFAFA", null, 14)
      setTextColor(Color.parseColor("#FF0A0A0A"))
      layoutParams = LinearLayout.LayoutParams(
        ViewGroup.LayoutParams.MATCH_PARENT,
        dp(context, 48),
      ).apply {
        bottomMargin = dp(context, 12)
      }
      setOnClickListener {
        onOpenSpine(currentDeepLink)
      }
    }

    card.addView(kicker)
    card.addView(xpHud)
    card.addView(title)
    card.addView(subtitle)
    card.addView(divider)
    card.addView(openSpineBtn)

    if (isFullLockdown) {
      val safetyLabel = TextView(context).apply {
        text = "EMERGENCY SAFETY DOCK"
        textSize = 10f
        letterSpacing = 0.08f
        setTextColor(Color.parseColor("#FF71717A"))
        typeface = Typeface.create(Typeface.MONOSPACE, Typeface.BOLD)
        gravity = Gravity.CENTER
        setPadding(0, dp(context, 2), 0, dp(context, 8))
      }
      card.addView(safetyLabel)

      val dockRow = LinearLayout(context).apply {
        orientation = LinearLayout.HORIZONTAL
        gravity = Gravity.CENTER
        layoutParams = LinearLayout.LayoutParams(
          ViewGroup.LayoutParams.MATCH_PARENT,
          ViewGroup.LayoutParams.WRAP_CONTENT,
        )
      }

      val safetyItems = listOf(
        "Dialer" to Intent(Intent.ACTION_DIAL),
        "Maps" to Intent(Intent.ACTION_VIEW, Uri.parse("geo:0,0")),
        "Camera" to Intent(MediaStore.INTENT_ACTION_STILL_IMAGE_CAMERA),
        "SOS" to Intent(Intent.ACTION_DIAL, Uri.parse("tel:112")),
      )

      safetyItems.forEachIndexed { idx, (label, intent) ->
        val btn = Button(context).apply {
          text = label
          isAllCaps = false
          textSize = 12f
          typeface = Typeface.DEFAULT_BOLD
          background = roundedBox(context, "#FF1C1C22", "#FF2E2E36", 12)
          setTextColor(Color.parseColor(if (label == "SOS") "#FFF87171" else "#FFE4E4E7"))
          layoutParams = LinearLayout.LayoutParams(0, dp(context, 42), 1f).apply {
            if (idx < safetyItems.size - 1) marginEnd = dp(context, 6)
          }
          setOnClickListener { launchSafetyIntent(context, intent) }
        }
        dockRow.addView(btn)
      }
      card.addView(dockRow)
    } else {
      val whitelistNote = TextView(context).apply {
        text = "Dialer · UPI/Banking · Maps · Camera · SOS remain accessible"
        textSize = 11.5f
        setTextColor(Color.parseColor("#FF71717A"))
        gravity = Gravity.CENTER
        setPadding(0, 0, 0, dp(context, 12))
      }
      val homeBtn = Button(context).apply {
        text = "Go Home"
        isAllCaps = false
        textSize = 15f
        typeface = Typeface.DEFAULT_BOLD
        background = roundedBox(context, "#FF1C1C20", "#FF2E2E34", 14)
        setTextColor(Color.parseColor("#FFFAFAFA"))
        layoutParams = LinearLayout.LayoutParams(
          ViewGroup.LayoutParams.MATCH_PARENT,
          dp(context, 46),
        )
        setOnClickListener { onGoHome() }
      }
      card.addView(whitelistNote)
      card.addView(homeBtn)
    }

    root.addView(card)
    return root
  }
}
