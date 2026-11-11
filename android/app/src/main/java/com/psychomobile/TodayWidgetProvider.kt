package com.psychomobile

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.widget.RemoteViews
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Locale

/**
 * Widget d'écran d'accueil : série en cours, archétype du jour et état du bilan.
 * Il n'affiche aucune note du carnet, et un appui ouvre le bilan.
 */
class TodayWidgetProvider : AppWidgetProvider() {

  override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
    val views = render(context)
    ids.forEach { manager.updateAppWidget(it, views) }
  }

  companion object {
    const val PREFS_NAME = "today_widget"
    const val KEY_DATE = "date"
    const val KEY_STREAK = "streak"
    const val KEY_FOCUS = "focus"
    const val KEY_MORNING_DONE = "morningDone"
    const val KEY_EVENING_DONE = "eveningDone"
    const val CHECKIN_URL = "psycho://checkin"

    /** À appeler quand l'app a enregistré de nouvelles valeurs. */
    fun refresh(context: Context) {
      val manager = AppWidgetManager.getInstance(context)
      val ids = manager.getAppWidgetIds(ComponentName(context, TodayWidgetProvider::class.java))
      if (ids.isNotEmpty()) manager.updateAppWidget(ids, render(context))
    }

    private fun dayKey(calendar: Calendar) =
      SimpleDateFormat("yyyy-MM-dd", Locale.US).format(calendar.time)

    private fun streakLabel(streak: Int) =
      when {
        streak <= 0 -> "Nouvelle série"
        streak == 1 -> "🔥 1 jour"
        else -> "🔥 $streak jours"
      }

    private fun render(context: Context): RemoteViews {
      val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
      val today = dayKey(Calendar.getInstance())
      val yesterday = dayKey(Calendar.getInstance().apply { add(Calendar.DAY_OF_YEAR, -1) })
      val date = prefs.getString(KEY_DATE, null)
      val streak = prefs.getInt(KEY_STREAK, 0)
      val morningDone = prefs.getBoolean(KEY_MORNING_DONE, false)
      val eveningDone = prefs.getBoolean(KEY_EVENING_DONE, false)

      val waiting = "Ton programme du jour t'attend"
      val todo = "Bilan du jour à faire"
      val (streakText, focusText, statusText) =
        when {
          date == today ->
            Triple(
              streakLabel(streak),
              prefs.getString(KEY_FOCUS, null)?.takeIf { it.isNotBlank() } ?: waiting,
              when {
                eveningDone -> "Bilan du soir validé ✓"
                morningDone -> "Bilan du soir à faire"
                else -> todo
              },
            )
          // L'app n'a pas été ouverte aujourd'hui : la série tient encore si hier comptait.
          date == yesterday && (morningDone || eveningDone) -> Triple(streakLabel(streak), waiting, todo)
          else -> Triple(streakLabel(0), waiting, todo)
        }

      val open =
        Intent(Intent.ACTION_VIEW, Uri.parse(CHECKIN_URL), context, MainActivity::class.java)
          .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      val pending =
        PendingIntent.getActivity(
          context,
          0,
          open,
          PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )

      return RemoteViews(context.packageName, R.layout.widget_today).apply {
        setTextViewText(R.id.widget_streak, streakText)
        setTextViewText(R.id.widget_focus, focusText)
        setTextViewText(R.id.widget_status, statusText)
        setOnClickPendingIntent(R.id.widget_root, pending)
      }
    }
  }
}
