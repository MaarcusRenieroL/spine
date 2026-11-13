package com.spine.blocker

import android.app.Activity
import android.content.Intent
import android.graphics.Color
import android.graphics.Typeface
import android.net.Uri
import android.os.Bundle
import android.view.Gravity
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView

class SpineBlockingOverlayActivity : Activity() {
  companion object {
    const val EXTRA_REASON = "spine_block_reason"
    const val EXTRA_DEEP_LINK = "spine_block_deep_link"
  }

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    val reason = intent?.getStringExtra(EXTRA_REASON) ?: "Blocked by Spine"
    val deepLink = intent?.getStringExtra(EXTRA_DEEP_LINK) ?: "spine://modules/focus"

    val root = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      gravity = Gravity.CENTER
      setBackgroundColor(Color.parseColor("#FF0A0A0A"))
      setPadding(64, 64, 64, 64)
    }

    val kicker = TextView(this).apply {
      text = "SPINE OS ENFORCEMENT"
      textSize = 12f
      setTextColor(Color.parseColor("#FFEF4444"))
      typeface = Typeface.DEFAULT_BOLD
      gravity = Gravity.CENTER
    }

    val title = TextView(this).apply {
      text = reason
      textSize = 22f
      setTextColor(Color.parseColor("#FFFAFAFA"))
      typeface = Typeface.DEFAULT_BOLD
      gravity = Gravity.CENTER
      setPadding(0, 24, 0, 16)
    }

    val subtitle = TextView(this).apply {
      text = "Dialer, UPI/Banking, Maps, Camera & Emergency SOS remain accessible."
      textSize = 14f
      setTextColor(Color.parseColor("#FFA1A1AA"))
      gravity = Gravity.CENTER
      setPadding(0, 0, 0, 48)
    }

    val openSpineBtn = Button(this).apply {
      text = "Open Spine"
      setBackgroundColor(Color.parseColor("#FFFAFAFA"))
      setTextColor(Color.parseColor("#FF0A0A0A"))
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
      setBackgroundColor(Color.parseColor("#FF27272A"))
      setTextColor(Color.parseColor("#FFFAFAFA"))
      setOnClickListener {
        val homeIntent = Intent(Intent.ACTION_MAIN).apply {
          addCategory(Intent.CATEGORY_HOME)
          flags = Intent.FLAG_ACTIVITY_NEW_TASK
        }
        startActivity(homeIntent)
        finish()
      }
    }

    root.addView(kicker)
    root.addView(title)
    root.addView(subtitle)
    root.addView(openSpineBtn)
    root.addView(homeBtn)
    setContentView(root)
  }
}
