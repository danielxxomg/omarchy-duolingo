import QtQuick
import Quickshell
import Quickshell.Io
import qs.Commons
import "Model.js" as Model
import "Commands.js" as Commands

Item {
  id: root
  visible: false

  property var shell: null
  property var manifest: null
  property var widgetSettings: ({})

  function widgetSetting(name, fallback) {
    var value = widgetSettings ? widgetSettings[name] : undefined
    return value === undefined || value === null ? fallback : value
  }

  readonly property string configuredUsername: String(widgetSetting("username", ""))
  readonly property bool autoDetect: widgetSetting("autoDetect", false) === true
  readonly property int refreshMinutes: Math.max(5, parseInt(widgetSetting("refreshMinutes", 15), 10) || 15)
  readonly property bool remindersEnabled: widgetSetting("remindersEnabled", true) !== false
  readonly property int remindHour: Util.clamp(parseInt(widgetSetting("remindHour", 20), 10) || 20, 0, 23)
  readonly property int goalXp: Util.clamp(Math.round(Number(widgetSetting("goalXp", 50))) || 50, 10, 1000)
  readonly property bool reducedMotion: widgetSetting("reducedMotion", false) === true
  readonly property bool showXp: widgetSetting("showXp", false) === true

  readonly property string pluginDir: decodeURIComponent(Qt.resolvedUrl(".").toString().replace(/^file:\/\//, "").replace(/\/$/, ""))
  readonly property string iconPath: pluginDir + "/assets/duo.png"

  readonly property string stateDir: Quickshell.env("HOME") + "/.local/state/duolingo"
  readonly property string stateFilePath: stateDir + "/history.json"
  readonly property int maxStateBytes: 262144

  property var userData: null
  property string lastError: ""
  property bool fetching: false
  property bool isStale: false
  property bool notifiedToday: false
  property string lastNotifiedDate: ""
  property string currentDay: Model.dayKey(new Date())
  property string fetchedAccount: ""
  property bool refreshQueued: false
  property double answeredAt: 0

  property var history: Model.emptyHistory()
  property bool historyLoaded: false
  property bool saveQueued: false
  property int diskRev: 0
  property int writingRev: 0
  property bool dead: false

  readonly property int xpToday: Model.xpToday(root.userData, root.history)
  readonly property var weekHistory: {
    root.currentDay // a new day moves the strip even when the history did not change
    return Model.weekHistory(root.history)
  }
  readonly property real goalFraction: Model.fraction(root.xpToday, root.goalXp)
  readonly property bool goalMet: root.xpToday >= root.goalXp

  onWidgetSettingsChanged: {
    // Timer interval binding is declarative but may not restart; update explicitly
    refreshTimer.interval = root.refreshMinutes * 60 * 1000
  }

  // The host sets `shell`, and the bar its settings, after this service is
  // built. Asking before then would ask about no account at all.
  onShellChanged: loadInitialBarConfig()
  onConfiguredUsernameChanged: Qt.callLater(root.refreshIfAccountChanged)
  onAutoDetectChanged: Qt.callLater(root.refreshIfAccountChanged)

  function accountKey() {
    return root.configuredUsername.trim() + "|" + root.autoDetect
  }

  function refreshIfAccountChanged() {
    if (root.accountKey() !== root.fetchedAccount) root.refresh()
  }

  function refresh() {
    if (fetchProc.running) {
      root.refreshQueued = root.refreshQueued || root.accountKey() !== root.fetchedAccount
      return
    }
    root.fetching = true
    root.fetchedAccount = root.accountKey()
    var user = (root.configuredUsername || "").trim()
    if (user !== "") {
      fetchProc.command = [root.pluginDir + "/bin/fetch-duo.py", user]
    } else if (!root.autoDetect) {
      fetchProc.command = [root.pluginDir + "/bin/fetch-duo.py", "--no-detect"]
    } else {
      fetchProc.command = [root.pluginDir + "/bin/fetch-duo.py"]
    }
    fetchProc.running = true
    fetchWatch.restart()
  }

  function handleAnswer(raw) {
    root.fetching = false
    root.answeredAt = Date.now()
    var result = Model.applyFetch(root.userData, Model.parseUserData(raw), root.configuredUsername.trim())
    root.userData = result.userData
    root.isStale = result.isStale
    root.lastError = result.lastError
    if (result.record) root.updateHistory(result.userData)
    root.checkReminder()
  }

  function launchDuolingo() {
    launchProc.command = [root.pluginDir + "/bin/launch-duo.sh"]
    launchProc.running = true
  }

  // ---------------------------------------------------------------- settings IPC

  function setSettings(values) {
    var entry = { id: "user.duolingo" }
    for (var k in root.widgetSettings) if (k !== "id") entry[k] = root.widgetSettings[k]
    for (var key in values) {
      if (values[key] === undefined) delete entry[key]
      else entry[key] = values[key]
    }
    if (entry.username !== undefined) entry.username = String(entry.username).trim()
    root.widgetSettings = entry
    if (root.shell && typeof root.shell.updateEntryInline === "function")
      root.shell.updateEntryInline("user.duolingo", entry)
    if (values.username !== undefined) root.refresh()
  }

  function setSetting(key, value) { var v = {}; v[key] = value; setSettings(v) }

  function setUsername(name) {
    var w = String(name || "").trim()
    if (!/^[A-Za-z0-9_.-]{2,25}$/.test(w)) return
    setSetting("username", w)
  }

  function persistUsername(name) { setUsername(name) }

  function setGoal(n) {
    var v = Util.clamp(Math.round(Number(n)) || 50, 10, 1000)
    setSetting("goalXp", v)
  }

  signal requestPanelToggle()
  signal requestPanelOpen()
  signal requestOverlayClose()

  function runCommand(text) {
    var parsed = Commands.parse(text, Commands.contextOf(root))
    if (!parsed.ok) return parsed.error || "Nothing to do"
    if (parsed.ui === "close") { root.requestOverlayClose(); return parsed.preview }
    if (parsed.ui === "open") { root.requestPanelOpen(); return parsed.preview }
    if (parsed.ui) return parsed.preview
    return Commands.execute(root, parsed)
  }

  function openOverlay() {
    if (root.shell && typeof root.shell.toggle === "function") root.shell.toggle("user.duolingo", "{}")
  }

  function checkReminder() {
    // While a request runs, its answer decides; it calls this again.
    if (!root.remindersEnabled || !root.historyLoaded || root.fetching) return
    var today = Model.dayKey(new Date())
    if (root.lastNotifiedDate !== today) {
      root.notifiedToday = false
      root.lastNotifiedDate = today
    }
    if (root.notifiedToday) return

    var days = root.history && root.history.days ? root.history.days : {}
    var due = Model.reminderDue({
      userData: root.userData,
      isStale: root.isStale,
      failed: root.lastError !== "",
      hasHistory: Object.keys(days).length > 0,
      practicedToday: !!days[today] && days[today].streakExtendedToday === true,
      answerAgeMs: Date.now() - root.answeredAt
    }, new Date().getHours(), root.remindHour)
    if (due === "") return
    if (due === "refresh") {
      root.refresh()
      return
    }

    root.notifiedToday = true
    if (due === "offline")
      root.notify("Duolingo streak pending — offline",
        "Your streak may be at risk. Complete a lesson soon to keep your streak alive.")
    else
      root.notify("Duolingo streak reminder",
        "You haven't completed your daily lesson today. Keep your " + root.userData.streak + "-day streak alive!")
  }

  function notify(title, body) {
    notifyProc.command = ["notify-send", "-a", "Duolingo", "-u", "normal", "-i", root.iconPath,
      "-h", "string:x-canonical-private-synchronous:duolingo", title, body]
    notifyProc.running = true
  }

  // A lesson done yesterday must not still read as done after midnight.
  function checkNewDay() {
    var today = Model.dayKey(new Date())
    if (today === root.currentDay) return
    root.currentDay = today
    if (root.userData && root.userData.valid) root.userData = Model.withDay(root.userData, today)
    root.refresh()
  }

  function updateHistory(data) {
    if (!data || !data.valid) return
    var todayKey = Model.dayKey(new Date())
    var h = root.history
    if (!h || !h.days) h = Model.emptyHistory()
    // Deep copy days to avoid mutating binding directly
    var days = {}
    for (var k in h.days) days[k] = h.days[k]
    var coursesMap = {}
    if (data.courses && data.courses.length) {
      for (var i = 0; i < data.courses.length; i++) {
        var c = data.courses[i]
        var lang = c.learningLanguage || c.title || String(i)
        coursesMap[lang] = { xp: c.xp || 0, crowns: c.crowns || 0 }
      }
    }
    var existing = days[todayKey]
    if (!existing) {
      days[todayKey] = { streak: data.streak, totalXp: data.totalXp, firstTotalXp: data.totalXp, courses: coursesMap, streakExtendedToday: data.streakExtendedToday === true }
    } else {
      var first = existing.firstTotalXp !== undefined ? existing.firstTotalXp : existing.totalXp
      days[todayKey] = { streak: data.streak, totalXp: data.totalXp, firstTotalXp: first, courses: coursesMap, streakExtendedToday: data.streakExtendedToday === true }
    }
    days = Model.pruneHistory(days, todayKey)
    var next = { rev: h.rev || 0, days: days, updatedAt: new Date().toISOString() }
    root.history = JSON.parse(JSON.stringify(next))
    saveHistory()
  }

  function loadInitialBarConfig() {
    if (!root.shell) return
    var entry = Model.findWidgetEntry(root.shell.barConfig)
    if (entry) root.widgetSettings = entry
    Qt.callLater(root.refreshIfAccountChanged)
  }

  Component.onCompleted: {
    loadHistory()
    loadInitialBarConfig()
  }
  Component.onDestruction: root.dead = true

  Timer {
    id: refreshTimer
    interval: root.refreshMinutes * 60 * 1000
    running: true
    repeat: true
    onTriggered: {
      root.refresh()
      root.checkReminder()
    }
  }

  Timer {
    id: reminderTick
    interval: 5 * 60 * 1000
    running: true
    repeat: true
    onTriggered: {
      root.checkNewDay()
      root.checkReminder()
    }
  }

  // A helper that cannot start reports nothing, not even that it ended.
  Timer {
    id: fetchWatch
    interval: 5000
    onTriggered: if (root.fetching && !fetchProc.running) root.handleAnswer("")
  }

  Process {
    id: fetchProc
    stdout: StdioCollector {
      waitForEnd: true
      onStreamFinished: {
        // The account changed meanwhile: this answer is about the previous one.
        if (!root.refreshQueued) root.handleAnswer(String(text || "").trim())
      }
    }
    onExited: {
      if (!root.refreshQueued) return
      root.refreshQueued = false
      Qt.callLater(root.refresh)
    }
  }

  Process {
    id: notifyProc
  }

  Process {
    id: launchProc
  }

  // ---------------------------------------------------------------- persistence
  // History I/O is delegated to bin/state-io.py: the payload travels on
  // stdin (never argv), reads are no-follow/capped, writes are exclusive
  // 0600 atomic renames with rev revalidation and fsync (see duoio.py).

  Process {
    id: historyReader
    running: false
    stdout: StdioCollector {
      waitForEnd: true
      onStreamFinished: {
        var parsed = null
        var raw = String(text || "").trim()
        // Refusals exit non-zero with empty output; treat both as no state.
        try { parsed = raw === "" ? null : JSON.parse(raw) } catch (e) { parsed = null }
        root.diskRev = parsed && isFinite(Number(parsed.rev)) ? Math.max(0, Math.round(Number(parsed.rev))) : 0
        root.history = Model.normalizeHistory(parsed)
        root.historyLoaded = true
        if (root.saveQueued) { root.saveQueued = false; root.saveHistory() }
        root.checkReminder()
      }
    }
  }

  function loadHistory() {
    if (historyReader.running) return
    historyReader.command = [root.pluginDir + "/bin/state-io.py", "read"]
    historyReader.running = true
  }

  Process {
    id: historyWriter
    running: false
    stdinEnabled: false
    onStarted: {
      historyWriter.stdinEnabled = true
      historyWriter.write(root.pendingWritePayload)
      historyWriter.stdinEnabled = false
    }
    onExited: function(code, status) {
      if (code === 3) {
        // Equal or newer revision already on disk: reload and drop ours.
        root.diskRevUnchanged = true
        root.loadHistory()
        return
      }
      if (code === 0) {
        root.diskRev = root.writingRev
      }
      if (root.saveQueued) { root.saveQueued = false; root.saveHistory() }
    }
  }

  property string pendingWritePayload: ""
  property bool diskRevUnchanged: false

  function saveHistory() {
    if (!root.historyLoaded || root.dead) return
    if (historyWriter.running || historyReader.running) { root.saveQueued = true; return }
    root.writingRev = root.diskRev + 1
    // Construct clean payload object with rev as first key, eliminating duplicate "rev" keys.
    var payload = {
      rev: root.writingRev,
      days: (root.history && root.history.days) ? root.history.days : {},
      updatedAt: (root.history && root.history.updatedAt) ? root.history.updatedAt : new Date().toISOString()
    }
    root.pendingWritePayload = JSON.stringify(payload)
    if (root.pendingWritePayload.length > root.maxStateBytes) return
    historyWriter.command = [root.pluginDir + "/bin/state-io.py", "write", String(root.writingRev)]
    historyWriter.running = true
  }

  IpcHandler {
    target: "user.duolingo"

    function status(): string {
      return Model.statusSummary(root.userData)
    }

    function refresh(): string {
      root.refresh()
      return "Refreshing Duolingo stats…"
    }

    function launch(): string {
      root.launchDuolingo()
      return "Launching Duolingo…"
    }

    function streak(): string {
      return root.userData && root.userData.valid ? String(root.userData.streak) : "0"
    }

    function toggle(): string {
      root.requestPanelToggle()
      return "Toggling panel…"
    }

    function overlay(): string {
      root.openOverlay()
      return "Opening overlay…"
    }

    function run(line: string): string {
      return root.runCommand(line)
    }
  }
}
