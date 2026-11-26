package com.spine.blocker

import android.app.Activity
import android.content.Intent
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView

class SpineBlockingOverlayActivity : Activity() {
  companion object {
    const val EXTRA_REASON = "spine_block_reason"
    const val EXTRA_DEEP_LINK = "spine_block_deep_link"
  }

  private fun dp(value: Int): Int =
    (value * resources.displayMetrics.density).toInt()

  private fun roundedBox(fillHex: String, strokeHex: String? = null, radiusDp: Int): GradientDrawable {
    return GradientDrawable().apply {
      shape = GradientDrawable.RECTANGLE
      cornerRadius = dp(radiusDp).toFloat()
      setColor(Color.parseColor(fillHex))
      if (strokeHex != null) {
        setStroke(dp(1), Color.parseColor(strokeHex))
      }
    }
  }

  private fun goHome() {
    val homeIntent = Intent(Intent.ACTION_MAIN).apply {
      addCategory(Intent.CATEGORY_HOME)
      flags = Intent.FLAG_ACTIVITY_NEW_TASK
    }
    startActivity(homeIntent)
    finish()
  }

  @Deprecated("Deprecated in Java")
  override fun onBackPressed() {
    goHome()
  }

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      onBackInvokedDispatcher.registerOnBackInvokedCallback(
        android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT,
      ) {
        goHome()
      }
    }
    val reason = intent?.getStringExtra(EXTRA_REASON) ?: "Blocked by Spine"
    val deepLink = intent?.getStringExtra(EXTRA_DEEP_LINK) ?: "spine://modules/focus"

    val root = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      gravity = Gravity.CENTER
      setBackgroundColor(Color.parseColor("#FF0A0A0A"))
      setPadding(dp(24), dp(24), dp(24), dp(24))
    }

    val card = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      gravity = Gravity.CENTER_HORIZONTAL
      background = roundedBox("#FF141414", "#FF27272A", 20)
      setPadding(dp(24), dp(28), dp(24), dp(24))
      layoutParams = LinearLayout.LayoutParams(
        ViewGroup.LayoutParams.MATCH_PARENT,
        ViewGroup.LayoutParams.WRAP_CONTENT,
      )
    }

    val kicker = TextView(this).apply {
      text = "SPINE ENFORCEMENT"
      textSize = 11f
      letterSpacing = 0.08f
      setTextColor(Color.parseColor("#FFEF4444"))
      typeface = Typeface.create(Typeface.MONOSPACE, Typeface.BOLD)
      background = roundedBox("#FF1F1215", "#FF7F1D1D", 999)
      setPadding(dp(12), dp(5), dp(12), dp(5))
    }

    val title = TextView(this).apply {
      text = reason
      textSize = 22f
      setTextColor(Color.parseColor("#FFFAFAFA"))
      typeface = Typeface.DEFAULT_BOLD
      gravity = Gravity.CENTER
      setPadding(0, dp(20), 0, dp(8))
    }

    val subtitle = TextView(this).apply {
      text = "This app is paused under your active Spine discipline rules."
      textSize = 13f
      setTextColor(Color.parseColor("#FFA1A1AA"))
      gravity = Gravity.CENTER
      setPadding(0, 0, 0, dp(20))
    }

    val divider = View(this).apply {
      setBackgroundColor(Color.parseColor("#FF27272A"))
      layoutParams = LinearLayout.LayoutParams(
        ViewGroup.LayoutParams.MATCH_PARENT,
        dp(1),
      ).apply {
        bottomMargin = dp(14)
      }
    }

    val whitelistNote = TextView(this).apply {
      text = "Dialer · UPI/Banking · Maps · Camera · SOS remain accessible"
      textSize = 12f
      setTextColor(Color.parseColor("#FF71717A"))
      gravity = Gravity.CENTER
      setPadding(0, 0, 0, dp(24))
    }

    val openSpineBtn = Button(this).apply {
      text = "Open Spine"
      isAllCaps = false
      textSize = 15f
      typeface = Typeface.DEFAULT_BOLD
      background = roundedBox("#FFFAFAFA", null, 14)
      setTextColor(Color.parseColor("#FF0A0A0A"))
      layoutParams = LinearLayout.LayoutParams(
        ViewGroup.LayoutParams.MATCH_PARENT,
        dp(48),
      ).apply {
        bottomMargin = dp(10)
      }
      setOnClickListener {
        val launchIntent = Intent(Intent.ACTION_VIEW, Uri.parse(deepLink)).apply {
          setPackage(packageName)
          flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        startActivity(launchIntent)
        finish()
      }
    }

    val homeBtn = Button(this).apply {
      text = "Go Home"
      isAllCaps = false
      textSize = 15f
      typeface = Typeface.DEFAULT_BOLD
      background = roundedBox("#FF1C1C20", "#FF2E2E34", 14)
      setTextColor(Color.parseColor("#FFFAFAFA"))
      layoutParams = LinearLayout.LayoutParams(
        ViewGroup.LayoutParams.MATCH_PARENT,
        dp(48),
      )
      setOnClickListener {
        goHome()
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
    setContentView(root)
  }
}
