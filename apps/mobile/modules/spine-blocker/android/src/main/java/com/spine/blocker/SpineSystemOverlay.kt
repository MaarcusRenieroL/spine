package com.spine.blocker

import android.content.Context
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.os.Handler
import android.os.Looper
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
  private var currentDeepLink: String = "spine://modules/focus"

  fun isShowing(): Boolean = overlayView != null

  fun show(
    context: Context,
    reason: String,
    deepLink: String,
    onOpenSpine: (String) -> Unit,
    onGoHome: () -> Unit,
  ): Boolean {
    currentDeepLink = deepLink
    if (Looper.myLooper() == Looper.getMainLooper()) {
      return showOnMainThread(context, reason, onOpenSpine, onGoHome)
    }
    mainHandler.post {
      showOnMainThread(context, reason, onOpenSpine, onGoHome)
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
    onOpenSpine: (String) -> Unit,
    onGoHome: () -> Unit,
  ): Boolean {
    val existing = overlayView
    if (existing != null) {
      titleView?.text = reason
      return true
    }

    val wm = context.getSystemService(Context.WINDOW_SERVICE) as? WindowManager ?: return false
    val windowType = resolveWindowType(context) ?: return false

    val view = buildShieldView(context, reason, onOpenSpine, onGoHome)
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

  private fun buildShieldView(
    context: Context,
    reason: String,
    onOpenSpine: (String) -> Unit,
    onGoHome: () -> Unit,
  ): View {
    val root = LinearLayout(context).apply {
      orientation = LinearLayout.VERTICAL
      gravity = Gravity.CENTER
      setBackgroundColor(Color.parseColor("#FF0A0A0A"))
      setPadding(dp(context, 24), dp(context, 24), dp(context, 24), dp(context, 24))
      isFocusableInTouchMode = true
      isClickable = true
      setOnKeyListener { _, keyCode, event ->
        if (keyCode == KeyEvent.KEYCODE_BACK && event.action == KeyEvent.ACTION_UP) {
          onGoHome()
          true
        } else {
          false
        }
      }
    }

    val card = LinearLayout(context).apply {
      orientation = LinearLayout.VERTICAL
      gravity = Gravity.CENTER_HORIZONTAL
      background = roundedBox(context, "#FF141414", "#FF27272A", 20)
      setPadding(dp(context, 24), dp(context, 28), dp(context, 24), dp(context, 24))
      layoutParams = LinearLayout.LayoutParams(
        ViewGroup.LayoutParams.MATCH_PARENT,
        ViewGroup.LayoutParams.WRAP_CONTENT,
      )
    }

    val kicker = TextView(context).apply {
      text = "SPINE ENFORCEMENT"
      textSize = 11f
      letterSpacing = 0.08f
      setTextColor(Color.parseColor("#FFEF4444"))
      typeface = Typeface.create(Typeface.MONOSPACE, Typeface.BOLD)
      background = roundedBox(context, "#FF1F1215", "#FF7F1D1D", 999)
      setPadding(dp(context, 12), dp(context, 5), dp(context, 12), dp(context, 5))
    }

    val title = TextView(context).apply {
      text = reason
      textSize = 22f
      setTextColor(Color.parseColor("#FFFAFAFA"))
      typeface = Typeface.DEFAULT_BOLD
      gravity = Gravity.CENTER
      setPadding(0, dp(context, 20), 0, dp(context, 8))
    }
    titleView = title

    val subtitle = TextView(context).apply {
      text = "This app is paused under your active Spine discipline rules."
      textSize = 13f
      setTextColor(Color.parseColor("#FFA1A1AA"))
      gravity = Gravity.CENTER
      setPadding(0, 0, 0, dp(context, 20))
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

    val whitelistNote = TextView(context).apply {
      text = "Dialer · UPI/Banking · Maps · Camera · SOS remain accessible"
      textSize = 12f
      setTextColor(Color.parseColor("#FF71717A"))
      gravity = Gravity.CENTER
      setPadding(0, 0, 0, dp(context, 24))
    }

    val openSpineBtn = Button(context).apply {
      text = "Open Spine"
      isAllCaps = false
      textSize = 15f
      typeface = Typeface.DEFAULT_BOLD
      background = roundedBox(context, "#FFFAFAFA", null, 14)
      setTextColor(Color.parseColor("#FF0A0A0A"))
      layoutParams = LinearLayout.LayoutParams(
        ViewGroup.LayoutParams.MATCH_PARENT,
        dp(context, 48),
      ).apply {
        bottomMargin = dp(context, 10)
      }
      setOnClickListener {
        onOpenSpine(currentDeepLink)
      }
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
        dp(context, 48),
      )
      setOnClickListener {
        onGoHome()
      }
    }

    card.addView(kicker)
    card.addView(title)
    card.addView(subtitle)
    card.addView(divider)
    card.addView(whitelistNote)
    card.addView(openSpineBtn)
    card.addView(homeBtn)
    root.addView(card)
    return root
  }
}
