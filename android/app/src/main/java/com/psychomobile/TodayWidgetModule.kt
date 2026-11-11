package com.psychomobile

import android.content.Context
import com.facebook.react.bridge.ReactApplicationContext

/** Transmet au widget ce que l'app vient de calculer : il ne lit jamais le carnet lui-même. */
class TodayWidgetModule(reactContext: ReactApplicationContext) :
  NativeTodayWidgetSpec(reactContext) {

  override fun getName() = NAME

  override fun update(
    date: String,
    streak: Double,
    focus: String,
    morningDone: Boolean,
    eveningDone: Boolean,
  ) {
    val context = reactApplicationContext
    context
      .getSharedPreferences(TodayWidgetProvider.PREFS_NAME, Context.MODE_PRIVATE)
      .edit()
      .putString(TodayWidgetProvider.KEY_DATE, date)
      .putInt(TodayWidgetProvider.KEY_STREAK, streak.toInt())
      .putString(TodayWidgetProvider.KEY_FOCUS, focus)
      .putBoolean(TodayWidgetProvider.KEY_MORNING_DONE, morningDone)
      .putBoolean(TodayWidgetProvider.KEY_EVENING_DONE, eveningDone)
      .apply()
    TodayWidgetProvider.refresh(context)
  }

  companion object {
    const val NAME = "TodayWidget"
  }
}
