package com.spine.blocker

import android.app.Activity
import android.content.Intent
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.MediaStore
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
    const val EXTRA_XP_HUD = "spine_block_xp_hud"
    const val EXTRA_IS_LOCKDOWN = "spine_block_is_lockdown"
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

  private fun launchSafetyIntent(intent: Intent) {
    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    try {
      startActivity(intent)
    } catch (_: Throwable) {
      // Ignore if OEM lacks handler
    }
    finish()
  }

  @Deprecated("Deprecated in Java")
  override fun onBackPressed() {
    if (!intent.getBooleanExtra(EXTRA_IS_LOCKDOWN, false)) {
      goHome()
    }
  }

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    val isFullLockdown = intent?.getBooleanExtra(EXTRA_IS_LOCKDOWN, false) ?: false
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      onBackInvokedDispatcher.registerOnBackInvokedCallback(
        android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT,
      ) {
        if (!isFullLockdown) {
          goHome()
        }
      }
    }
    val reason = intent?.getStringExtra(EXTRA_REASON) ?: "Blocked by Spine"
    val deepLink = intent?.getStringExtra(EXTRA_DEEP_LINK) ?: "spine://modules/focus?tab=shop"
    val xpHudText = intent?.getStringExtra(EXTRA_XP_HUD) ?: "SPINE DISCIPLINE ENGINE"

    val root = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      gravity = Gravity.CENTER
      setBackgroundColor(Color.parseColor("#FF09090B"))
      setPadding(dp(20), dp(24), dp(20), dp(24))
    }

    val card = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      gravity = Gravity.CENTER_HORIZONTAL
      background = roundedBox("#FF141418", "#FF27272A", 22)
      setPadding(dp(22), dp(26), dp(22), dp(22))
      layoutParams = LinearLayout.LayoutParams(
        ViewGroup.LayoutParams.MATCH_PARENT,
        ViewGroup.LayoutParams.WRAP_CONTENT,
      )
    }

    val kicker = TextView(this).apply {
      text = if (isFullLockdown) "SPINE PHONE LOCKDOWN" else "SPINE ENFORCEMENT"
      textSize = 11f
      letterSpacing = 0.08f
      setTextColor(Color.parseColor("#FFF87171"))
      typeface = Typeface.create(Typeface.MONOSPACE, Typeface.BOLD)
      background = roundedBox("#FF1F1215", "#FF7F1D1D", 999)
      setPadding(dp(12), dp(5), dp(12), dp(5))
    }

    val xpHud = TextView(this).apply {
      text = xpHudText
      textSize = 10.5f
      letterSpacing = 0.06f
      setTextColor(Color.parseColor("#FF34D399"))
      typeface = Typeface.create(Typeface.MONOSPACE, Typeface.BOLD)
      background = roundedBox("#FF0F1F1A", "#FF065F46", 999)
      setPadding(dp(12), dp(5), dp(12), dp(5))
      layoutParams = LinearLayout.LayoutParams(
        ViewGroup.LayoutParams.WRAP_CONTENT,
        ViewGroup.LayoutParams.WRAP_CONTENT,
      ).apply {
        topMargin = dp(10)
      }
    }

    val title = TextView(this).apply {
      text = reason
      textSize = 22f
      setTextColor(Color.parseColor("#FFFAFAFA"))
      typeface = Typeface.DEFAULT_BOLD
      gravity = Gravity.CENTER
      setPadding(0, dp(18), 0, dp(8))
    }

    val subtitle = TextView(this).apply {
      text = if (isFullLockdown) {
        "Your phone is in Full Lockdown. Complete habits or spend XP in Spine to unlock an app pass."
      } else {
        "This app is paused under your Spine rules. Spend XP in Spine to buy a timed unlock pass."
      }
      textSize = 13f
      setTextColor(Color.parseColor("#FFA1A1AA"))
      gravity = Gravity.CENTER
      setPadding(0, 0, 0, dp(18))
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

    val openSpineBtn = Button(this).apply {
      text = "Open Spine · Earn / Spend XP"
      isAllCaps = false
      textSize = 15f
      typeface = Typeface.DEFAULT_BOLD
      background = roundedBox("#FFFAFAFA", null, 14)
      setTextColor(Color.parseColor("#FF0A0A0A"))
      layoutParams = LinearLayout.LayoutParams(
        ViewGroup.LayoutParams.MATCH_PARENT,
        dp(48),
      ).apply {
        bottomMargin = dp(12)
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

    card.addView(kicker)
    card.addView(xpHud)
    card.addView(title)
    card.addView(subtitle)
    card.addView(divider)
    card.addView(openSpineBtn)

    if (isFullLockdown) {
      val safetyLabel = TextView(this).apply {
        text = "EMERGENCY SAFETY DOCK"
        textSize = 10f
        letterSpacing = 0.08f
        setTextColor(Color.parseColor("#FF71717A"))
        typeface = Typeface.create(Typeface.MONOSPACE, Typeface.BOLD)
        gravity = Gravity.CENTER
        setPadding(0, dp(2), 0, dp(8))
      }
      card.addView(safetyLabel)

      val dockRow = LinearLayout(this).apply {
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
      safetyItems.forEachIndexed { idx, (label, safetyIntent) ->
        val btn = Button(this).apply {
          text = label
          isAllCaps = false
          textSize = 12f
          typeface = Typeface.DEFAULT_BOLD
          background = roundedBox("#FF1C1C22", "#FF2E2E36", 12)
          setTextColor(Color.parseColor(if (label == "SOS") "#FFF87171" else "#FFE4E4E7"))
          layoutParams = LinearLayout.LayoutParams(0, dp(42), 1f).apply {
            if (idx < safetyItems.size - 1) marginEnd = dp(6)
          }
          setOnClickListener { launchSafetyIntent(safetyIntent) }
        }
        dockRow.addView(btn)
      }
      card.addView(dockRow)
    } else {
      val whitelistNote = TextView(this).apply {
        text = "Dialer · UPI/Banking · Maps · Camera · SOS remain accessible"
        textSize = 11.5f
        setTextColor(Color.parseColor("#FF71717A"))
        gravity = Gravity.CENTER
        setPadding(0, 0, 0, dp(12))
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
          dp(46),
        )
        setOnClickListener { goHome() }
      }
      card.addView(whitelistNote)
      card.addView(homeBtn)
    }

    root.addView(card)
    setContentView(root)
  }
}
