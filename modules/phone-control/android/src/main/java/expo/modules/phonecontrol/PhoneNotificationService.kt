package expo.modules.phonecontrol

import android.app.Notification
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification

/**
 * Keeps the last notifications in memory so the agent can summarise them when asked.
 * Off until she turns it on in Android's "Notification access" settings. Nothing is written to disk,
 * ongoing notifications (music, downloads) and SUPER AGENT's own are skipped.
 */
class PhoneNotificationService : NotificationListenerService() {
  override fun onNotificationPosted(sbn: StatusBarNotification) {
    if (sbn.packageName == packageName || sbn.isOngoing) return
    val extras = sbn.notification.extras
    val title = extras.getCharSequence(Notification.EXTRA_TITLE)?.toString() ?: ""
    val text = (extras.getCharSequence(Notification.EXTRA_BIG_TEXT) ?: extras.getCharSequence(Notification.EXTRA_TEXT))?.toString() ?: ""
    if (title.isBlank() && text.isBlank()) return
    val label = try { packageManager.getApplicationLabel(packageManager.getApplicationInfo(sbn.packageName, 0)).toString() } catch (e: Exception) { sbn.packageName }
    synchronized(items) {
      items.removeAll { it["key"] == sbn.key }
      items.add(0, mapOf("key" to sbn.key, "package" to sbn.packageName, "app" to label, "title" to title.take(200), "text" to text.take(500), "time" to sbn.postTime.toDouble()))
      while (items.size > MAX) items.removeAt(items.size - 1)
    }
  }

  companion object {
    private const val MAX = 60
    private val items = ArrayList<Map<String, Any>>()
    fun recent(max: Int): List<Map<String, Any>> = synchronized(items) { items.take(max.coerceIn(1, MAX)).toList() }
  }
}
