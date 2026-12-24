import QtQuick
import Quickshell
import Quickshell.Io
import qs.Commons as Commons
import "Model.js" as Model
import "Coach.js" as Coach
import "Settings.js" as Settings
import "Strings.js" as Strings
import "Commands.js" as Commands

// Owns the data, the history and the day's plan. Coach.js decides; this runs it.
Item {
  id: root
  visible: false

  property var shell: null
  property var manifest: null
  property var widgetSettings: ({})

  readonly property var prefs: Settings.read(root.widgetSettings)
  readonly property string configuredUsername: prefs.username
  readonly property bool autoDetect: prefs.autoDetect
  readonly property int refreshMinutes: prefs.refreshMinutes
  readonly property bool remindersEnabled: prefs.remindersEnabled
  readonly property int remindHour: prefs.remindHour
  readonly property int goalXp: prefs.goalXp
  readonly property bool reducedMotion: prefs.reducedMotion
  readonly property bool showXp: prefs.showXp

  // Shells before I18n: follow the system locale.
  readonly property string language: Strings.pickLanguage(Commons.I18n ? Commons.I18n.language : Qt.locale().name)
  readonly property bool twelveHour: /ap/i.test(Qt.locale().timeFormat(Locale.ShortFormat))

  readonly property string pluginDir: decodeURIComponent(Qt.resolvedUrl(".").toString().replace(/^file:\/\//, "").replace(/\/$/, ""))
  readonly property string iconPath: pluginDir + "/assets/duo.png"
  readonly property int maxStateBytes: 262144

  property var userData: null
  property string lastError: ""
  property bool fetching: false
  property bool isStale: false
  property string fetchedAccount: ""
  property bool refreshQueued: false
  property double answeredAt: 0

  property string currentDay: Model.dayKey(new Date())
  property int currentMinute: root.minuteOfDay()

  property var history: Model.emptyHistory()
  property bool historyLoaded: false
  property bool saveQueued: false
  property int diskRev: 0
  property int writingRev: 0
  property bool dead: false

  // This account's days only: switching accounts must not change today.
  readonly property var accountHistory: Model.historyFor(root.history,
    root.userData && root.userData.valid ? root.userData.username : root.configuredUsername)
  readonly property int xpToday: Model.xpToday(root.userData, root.accountHistory)
  readonly property var weekHistory: {
    root.currentDay // a new day moves the strip even when the history did not change
    return Model.weekHistory(root.accountHistory)
  }
  readonly property real goalFraction: Model.fraction(root.xpToday, root.goalXp)
  readonly property bool goalMet: root.xpToday >= root.goalXp

  // ---------------------------------------------------------------- the day's plan

  property var coachState: Coach.stateFor(null, root.currentDay)
  readonly property int remindAt: Coach.remindMinute({
    auto: root.prefs.remindAuto, hour: root.remindHour, days: root.history.days, today: root.currentDay })
  readonly property string lessonStatus: Coach.lessonStatus({
    userData: root.userData, isStale: root.isStale,
    doneInHistory: Model.practicedToday(root.accountHistory, root.currentDay) })
  // Coach.decide phases: what the bar and the panel show.
  readonly property string phase: root.plan(0).phase

  // When the lesson was last seen pending today, or -1.
  property int pendingMinute: -1
  // The message being sent, and until when Do Not Disturb holds the next try.
  property string sending: ""
  property int heldUntil: 0
  property string notificationId: "0"

  signal lessonCompleted(int streak, bool milestone)

  function minuteOfDay() {
    var now = new Date()
    return now.getHours() * 60 + now.getMinutes()
  }

  function plan(answerAgeMs) {
    return Coach.decide({ minute: root.currentMinute, status: root.lessonStatus, remindAt: root.remindAt,
      state: root.coachState, answerAgeMs: answerAgeMs })
  }

  function setCoachState(next) {
    root.coachState = next
    root.saveHistory()
  }

  function checkCoach() {
    // While a request runs, its answer decides; it calls this again.
    if (!root.remindersEnabled || !root.historyLoaded || root.fetching) return
    if (root.practicing || root.sending !== "" || root.currentMinute < root.heldUntil) return
    var send = root.plan(Date.now() - root.answeredAt).send
    if (send === "refresh") root.refresh()
    else if (send !== "") root.remind(send)
  }

  function say(key) { return Strings.t(root.language, key) }

  function remind(message) {
    root.sending = message
    var streak = root.userData && root.userData.valid ? root.userData.streak : 0
    reminderProc.command = [root.pluginDir + "/bin/notify.sh", root.iconPath, root.notificationId,
      root.say(message + ".title"), Strings.tn(root.language, message + ".body", streak),
      root.say("action.practice"), root.say("action.later"), root.say("action.skip")]
    reminderProc.running = true
  }

  // A later message replaces an earlier one that is still on screen.
  function keepNotificationId(output) {
    var id = output.trim()
    if (/^\d+$/.test(id)) root.notificationId = id
  }

  function reminderFinished(code) {
    var message = root.sending
    root.sending = ""
    if (code === 10) root.heldUntil = root.currentMinute + 15 // Do Not Disturb: the bar still shows it
    else root.setCoachState(Coach.markSent(root.coachState, message))
  }

  function remindLater() {
    if (root.lessonStatus === "done") return root.say("reply.done")
    root.setCoachState(Coach.snooze(root.coachState, root.minuteOfDay()))
    root.heldUntil = 0
    return Strings.t(root.language, "reply.later",
      Strings.formatMinute(Math.max(root.coachState.snoozedUntil, root.remindAt), root.twelveHour))
  }

  function skipToday() {
    if (root.lessonStatus === "done") return root.say("reply.done")
    root.setCoachState(Coach.skip(root.coachState))
    return root.say("reply.skip")
  }

  function resumeToday() {
    root.setCoachState(Coach.resume(root.coachState))
    return root.say("reply.resume")
  }

  // ---------------------------------------------------------------- practice session

  // Duolingo is asked every minute until the lesson shows up or time runs out.
  readonly property int sessionMinutes: 45
  readonly property bool practicing: sessionTimer.running
  property double sessionEndsAt: 0

  function launchDuolingo() {
    launchProc.command = [root.pluginDir + "/bin/launch-duo.sh"]
    launchProc.running = true
    if (root.lessonStatus === "done" || root.lessonStatus === "setup") return
    root.sessionEndsAt = Date.now() + root.sessionMinutes * 60 * 1000
    sessionTimer.restart()
  }

  Timer {
    id: sessionTimer
    interval: 60 * 1000
    repeat: true
    onTriggered: {
      if (Date.now() < root.sessionEndsAt) {
        root.refresh()
        return
      }
      sessionTimer.stop()
      root.checkCoach()
    }
  }

  // A live answer: save it, and notice the lesson being completed.
  function recordAnswer(data) {
    var minute = root.minuteOfDay()
    var completed = data.streakExtendedToday && root.pendingMinute >= 0
    var practicedAt = !completed ? -1 : Coach.practiceMinute({ minute: minute, pendingMinute: root.pendingMinute,
      prompted: root.coachState.reminded, remindAt: root.remindAt })
    root.pendingMinute = data.streakExtendedToday ? -1 : minute
    root.history = Model.recordDay(root.history, data, root.currentDay, practicedAt)
    root.saveHistory()
    if (completed) root.celebrate(data.streak)
    else if (data.streakExtendedToday) sessionTimer.stop()
  }

  function celebrate(streak) {
    var expected = root.practicing || root.remindersEnabled
    var milestone = Coach.isMilestone(streak)
    sessionTimer.stop()
    root.lessonCompleted(streak, milestone)
    if (!expected) return
    var title = milestone ? Strings.t(root.language, "milestone.title", streak) : root.say("done.title")
    var body = milestone ? root.say("milestone.body") : Strings.tn(root.language, "done.body", streak)
    celebrationProc.command = [root.pluginDir + "/bin/notify.sh", root.iconPath, root.notificationId, title, body]
    celebrationProc.running = true
  }

  // ---------------------------------------------------------------- asking Duolingo

  // The host sets `shell`, and the bar its settings, after this service is
  // built. Asking before then would ask about no account at all.
  onShellChanged: loadInitialBarConfig()
  onConfiguredUsernameChanged: Qt.callLater(root.refreshIfAccountChanged)
  onAutoDetectChanged: Qt.callLater(root.refreshIfAccountChanged)

  function accountKey() {
    return root.configuredUsername + "|" + root.autoDetect
  }

  function refreshIfAccountChanged() {
    if (root.accountKey() !== root.fetchedAccount) root.refresh()
  }

  function refresh() {
    if (fetchProc.running) {
      root.refreshQueued = root.refreshQueued || root.accountKey() !== root.fetchedAccount
      return
    }
    if (root.accountKey() !== root.fetchedAccount) root.pendingMinute = -1
    root.fetching = true
    root.fetchedAccount = root.accountKey()
    var command = [root.pluginDir + "/bin/fetch-duo.py"]
    if (root.configuredUsername !== "") command.push(root.configuredUsername)
    else if (!root.autoDetect) command.push("--no-detect")
    fetchProc.command = command
    fetchProc.running = true
  }

  function handleAnswer(raw) {
    root.fetching = false
    root.answeredAt = Date.now()
    root.updateClock()
    var result = Model.applyFetch(root.userData, Model.parseUserData(raw), root.configuredUsername)
    root.userData = result.userData
    root.isStale = result.isStale
    root.lastError = result.lastError
    if (result.record) root.recordAnswer(result.userData)
    root.checkCoach()
  }

  // A lesson done yesterday must not still read as done after midnight.
  // Returns whether the day changed.
  function updateClock() {
    var today = Model.dayKey(new Date())
    root.currentMinute = root.minuteOfDay()
    if (today === root.currentDay) return false
    root.currentDay = today
    root.coachState = Coach.stateFor(root.coachState, today)
    root.pendingMinute = -1
    root.heldUntil = 0
    if (root.userData && root.userData.valid) root.userData = Model.withDay(root.userData, today)
    return true
  }

  // ---------------------------------------------------------------- settings and commands

  function setSettings(values) {
    var entry = Settings.merge(root.widgetSettings, values)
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

  function setGoal(n) { setSetting("goalXp", n) }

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
    interval: root.refreshMinutes * 60 * 1000
    running: true
    repeat: true
    onTriggered: root.refresh()
  }

  Timer {
    id: clock
    interval: 30 * 1000
    running: true
    repeat: true
    onTriggered: {
      if (root.updateClock()) root.refresh()
      root.checkCoach()
    }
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
    id: reminderProc
    stdout: StdioCollector { onStreamFinished: root.keepNotificationId(text) }
    onExited: function(code) { root.reminderFinished(code) }
  }

  Process {
    id: celebrationProc
    stdout: StdioCollector { onStreamFinished: root.keepNotificationId(text) }
  }

  Process { id: launchProc }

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
        root.coachState = Coach.stateFor(root.history.coach, root.currentDay)
        if (root.saveQueued) { root.saveQueued = false; root.saveHistory() }
        root.checkCoach()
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
      coach: root.coachState,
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
