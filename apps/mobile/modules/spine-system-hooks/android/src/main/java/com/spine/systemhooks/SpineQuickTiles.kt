package com.spine.systemhooks

import android.annotation.SuppressLint
import android.app.PendingIntent
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.service.quicksettings.Tile
import android.service.quicksettings.TileService
import androidx.annotation.RequiresApi

@RequiresApi(Build.VERSION_CODES.N)
abstract class BaseSpineQuickTileService(private val actionKind: String) : TileService() {
  override fun onStartListening() {
    super.onStartListening()
    qsTile?.let { tile ->
      tile.state = Tile.STATE_INACTIVE
      tile.updateTile()
    }
  }

  @SuppressLint("StartActivityAndCollapseDeprecated")
  override fun onClick() {
    super.onClick()
    val deepLink = if (actionKind == "water") {
      "spine://quick-action?kind=water&ml=250"
    } else {
      "spine://quick-action?kind=$actionKind"
    }
    val intent = Intent(Intent.ACTION_VIEW, Uri.parse(deepLink)).apply {
      setPackage(packageName)
      flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
    }

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
      val pi = PendingIntent.getActivity(
        this,
        actionKind.hashCode(),
        intent,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
      )
      startActivityAndCollapse(pi)
    } else {
      @Suppress("DEPRECATION")
      startActivityAndCollapse(intent)
    }
  }
}

@RequiresApi(Build.VERSION_CODES.N)
class SpineFocusTileService : BaseSpineQuickTileService("focus")

@RequiresApi(Build.VERSION_CODES.N)
class SpineWaterTileService : BaseSpineQuickTileService("water")

@RequiresApi(Build.VERSION_CODES.N)
class SpineCaptureTileService : BaseSpineQuickTileService("capture")

@RequiresApi(Build.VERSION_CODES.N)
class SpineExpenseTileService : BaseSpineQuickTileService("cash-expense")

@RequiresApi(Build.VERSION_CODES.N)
class SpineJarvisTileService : BaseSpineQuickTileService("jarvis")
