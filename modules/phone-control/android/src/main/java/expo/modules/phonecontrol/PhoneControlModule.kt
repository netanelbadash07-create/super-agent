package expo.modules.phonecontrol

import android.accessibilityservice.AccessibilityService
import android.accessibilityservice.GestureDescription
import android.app.AppOpsManager
import android.app.usage.UsageStatsManager
import android.content.Context
import android.content.Intent
import android.content.pm.ShortcutInfo
import android.content.pm.ShortcutManager
import android.graphics.drawable.Icon
import android.graphics.Path
import android.graphics.Rect
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Process
import android.provider.Settings
import android.view.accessibility.AccessibilityNodeInfo
import java.util.Calendar
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Reads the screen and acts in other apps through PhoneControlService.
 * Password fields are never read or filled. Every acting call is approved in the app before it gets here.
 */
class PhoneControlModule : Module() {
  private var lastNodes: List<AccessibilityNodeInfo> = emptyList()

  private val ctx: Context
    get() = appContext.reactContext ?: throw IllegalStateException("no context")
  private fun service(): PhoneControlService =
    PhoneControlService.instance ?: throw IllegalStateException("SERVICE_OFF")

  override fun definition() = ModuleDefinition {
    Name("PhoneControl")

    Function("isEnabled") { PhoneControlService.instance != null }

    Function("disable") {
      val svc = PhoneControlService.instance ?: return@Function false
      svc.disableSelf()
      PhoneControlService.instance = null
      true
    }

    Function("openAccessibilitySettings") {
      val i = Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      ctx.startActivity(i)
      true
    }

    AsyncFunction("readScreen") { max: Int ->
      val svc = service()
      val root = svc.rootInActiveWindow ?: throw IllegalStateException("NO_WINDOW")
      val nodes = ArrayList<AccessibilityNodeInfo>()
      val out = ArrayList<Map<String, Any?>>()
      val stack = ArrayDeque<AccessibilityNodeInfo>()
      stack.addLast(root)
      while (stack.isNotEmpty() && out.size < max) {
        val n = stack.removeFirst()
        for (i in 0 until n.childCount) n.getChild(i)?.let { stack.addLast(it) }
        if (!n.isVisibleToUser) continue
        val text = if (n.isPassword) "" else (n.text?.toString() ?: "")
        val desc = n.contentDescription?.toString() ?: ""
        val useful = text.isNotBlank() || desc.isNotBlank() || n.isClickable || n.isEditable || n.isScrollable
        if (!useful) continue
        val r = Rect()
        n.getBoundsInScreen(r)
        nodes.add(n)
        out.add(mapOf(
          "i" to (nodes.size - 1),
          "text" to text.take(200),
          "desc" to desc.take(200),
          "id" to (n.viewIdResourceName ?: ""),
          "cls" to (n.className?.toString()?.substringAfterLast('.') ?: ""),
          "clickable" to n.isClickable,
          "editable" to n.isEditable,
          "scrollable" to n.isScrollable,
          "password" to n.isPassword,
          "checked" to if (n.isCheckable) n.isChecked else null,
          "bounds" to listOf(r.left, r.top, r.right, r.bottom),
        ))
      }
      lastNodes = nodes
      mapOf("package" to (root.packageName?.toString() ?: ""), "nodes" to out)
    }

    AsyncFunction("tap") { index: Int ->
      service()
      val n = lastNodes.getOrNull(index) ?: throw IllegalArgumentException("NO_NODE")
      var c: AccessibilityNodeInfo? = n
      while (c != null && !c.isClickable) c = c.parent
      if (c != null && c.performAction(AccessibilityNodeInfo.ACTION_CLICK)) return@AsyncFunction "clicked"
      val r = Rect()
      n.getBoundsInScreen(r)
      if (gestureTap(r.exactCenterX(), r.exactCenterY())) "tapped" else throw IllegalStateException("TAP_FAILED")
    }

    AsyncFunction("tapAt") { x: Double, y: Double ->
      service()
      if (gestureTap(x.toFloat(), y.toFloat())) "tapped" else throw IllegalStateException("TAP_FAILED")
    }

    AsyncFunction("typeText") { index: Int, text: String ->
      service()
      val n = lastNodes.getOrNull(index) ?: throw IllegalArgumentException("NO_NODE")
      if (n.isPassword) throw IllegalStateException("PASSWORD_FIELD")
      if (!n.isEditable) throw IllegalStateException("NOT_EDITABLE")
      n.performAction(AccessibilityNodeInfo.ACTION_FOCUS)
      val args = Bundle()
      args.putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, text)
      if (!n.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, args)) throw IllegalStateException("TYPE_FAILED")
      n.refresh()
      n.text?.toString() ?: ""
    }

    AsyncFunction("scroll") { forward: Boolean ->
      val svc = service()
      val root = svc.rootInActiveWindow ?: throw IllegalStateException("NO_WINDOW")
      val stack = ArrayDeque<AccessibilityNodeInfo>()
      stack.addLast(root)
      while (stack.isNotEmpty()) {
        val n = stack.removeFirst()
        if (n.isScrollable && n.isVisibleToUser) {
          val a = if (forward) AccessibilityNodeInfo.ACTION_SCROLL_FORWARD else AccessibilityNodeInfo.ACTION_SCROLL_BACKWARD
          return@AsyncFunction n.performAction(a)
        }
        for (i in 0 until n.childCount) n.getChild(i)?.let { stack.addLast(it) }
      }
      false
    }

    AsyncFunction("globalAction") { name: String ->
      val svc = service()
      val action = when (name) {
        "back" -> AccessibilityService.GLOBAL_ACTION_BACK
        "home" -> AccessibilityService.GLOBAL_ACTION_HOME
        "recents" -> AccessibilityService.GLOBAL_ACTION_RECENTS
        "notifications" -> AccessibilityService.GLOBAL_ACTION_NOTIFICATIONS
        "quick_settings" -> AccessibilityService.GLOBAL_ACTION_QUICK_SETTINGS
        "lock" -> if (Build.VERSION.SDK_INT >= 28) AccessibilityService.GLOBAL_ACTION_LOCK_SCREEN else -1
        "screenshot" -> if (Build.VERSION.SDK_INT >= 28) AccessibilityService.GLOBAL_ACTION_TAKE_SCREENSHOT else -1
        else -> -1
      }
      if (action < 0) throw IllegalArgumentException("UNSUPPORTED")
      svc.performGlobalAction(action)
    }

    Function("listApps") {
      val pm = ctx.packageManager
      val i = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
      pm.queryIntentActivities(i, 0)
        .map { mapOf("package" to it.activityInfo.packageName, "label" to it.loadLabel(pm).toString()) }
        .distinctBy { it["package"] }
        .sortedBy { it["label"] as String }
    }

    Function("launchApp") { pkg: String ->
      val i = ctx.packageManager.getLaunchIntentForPackage(pkg) ?: return@Function false
      i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      ctx.startActivity(i)
      true
    }

    // ---- Workarounds for what Android keeps from ordinary apps. Each one needs her own switch in Android settings. ----

    // Screen time: Android allows it only with "Usage access", which she turns on herself.
    Function("hasUsageAccess") {
      val ops = ctx.getSystemService(Context.APP_OPS_SERVICE) as AppOpsManager
      val mode = if (Build.VERSION.SDK_INT >= 29)
        ops.unsafeCheckOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), ctx.packageName)
      else @Suppress("DEPRECATION") ops.checkOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), ctx.packageName)
      mode == AppOpsManager.MODE_ALLOWED
    }

    Function("openUsageAccessSettings") {
      ctx.startActivity(Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
      true
    }

    // Minutes in the foreground per app since local midnight, most used first.
    AsyncFunction("usageToday") {
      val usm = ctx.getSystemService(Context.USAGE_STATS_SERVICE) as UsageStatsManager
      val cal = Calendar.getInstance()
      cal.set(Calendar.HOUR_OF_DAY, 0); cal.set(Calendar.MINUTE, 0); cal.set(Calendar.SECOND, 0); cal.set(Calendar.MILLISECOND, 0)
      val stats = usm.queryAndAggregateUsageStats(cal.timeInMillis, System.currentTimeMillis())
      val pm = ctx.packageManager
      stats.values
        .filter { it.totalTimeInForeground >= 60_000 && it.packageName != ctx.packageName }
        .sortedByDescending { it.totalTimeInForeground }
        .take(40)
        .map {
          val label = try { pm.getApplicationLabel(pm.getApplicationInfo(it.packageName, 0)).toString() } catch (e: Exception) { it.packageName }
          mapOf("package" to it.packageName, "label" to label, "minutes" to (it.totalTimeInForeground / 60_000).toInt())
        }
    }

    // Notifications: Android allows reading them only with "Notification access", which she turns on herself.
    Function("hasNotificationAccess") {
      val list = Settings.Secure.getString(ctx.contentResolver, "enabled_notification_listeners") ?: ""
      list.contains(ctx.packageName)
    }

    Function("openNotificationAccessSettings") {
      ctx.startActivity(Intent("android.settings.ACTION_NOTIFICATION_LISTENER_SETTINGS").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
      true
    }

    // The notifications that arrived since the listener started, newest first. Kept in memory only, never saved.
    Function("recentNotifications") { max: Int ->
      PhoneNotificationService.recent(max)
    }

    // Installing, removing or changing an app's permissions is hers to press: these open the page for it.
    Function("openAppInfo") { pkg: String ->
      val i = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:$pkg")).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      ctx.startActivity(i)
      true
    }

    // A home-screen icon for an app built in the studio. Android asks her to confirm before adding it.
    Function("canPinShortcut") {
      Build.VERSION.SDK_INT >= 26 && (ctx.getSystemService(ShortcutManager::class.java)?.isRequestPinShortcutSupported == true)
    }

    Function("pinShortcut") { id: String, label: String, url: String ->
      if (Build.VERSION.SDK_INT < 26) return@Function false
      if (!url.startsWith("superagent://")) throw IllegalArgumentException("BAD_URL")
      val sm = ctx.getSystemService(ShortcutManager::class.java) ?: return@Function false
      if (!sm.isRequestPinShortcutSupported) return@Function false
      val intent = Intent(Intent.ACTION_VIEW, Uri.parse(url)).setPackage(ctx.packageName)
      val info = ShortcutInfo.Builder(ctx, id)
        .setShortLabel(label.take(25))
        .setLongLabel(label.take(60))
        .setIcon(Icon.createWithResource(ctx, ctx.applicationInfo.icon))
        .setIntent(intent)
        .build()
      sm.requestPinShortcut(info, null)
    }

    Function("openStorePage") { pkg: String ->
      val market = Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=$pkg")).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      try { ctx.startActivity(market) } catch (e: Exception) {
        ctx.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("https://play.google.com/store/apps/details?id=$pkg")).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
      }
      true
    }
  }

  private fun gestureTap(x: Float, y: Float): Boolean {
    val svc = PhoneControlService.instance ?: return false
    val path = Path().apply { moveTo(x, y) }
    val g = GestureDescription.Builder().addStroke(GestureDescription.StrokeDescription(path, 0, 80)).build()
    return svc.dispatchGesture(g, null, null)
  }
}
