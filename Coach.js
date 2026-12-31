// Decides what the plugin does about today's lesson: which phase of the day it
// is, whether a message is due, and what "in 30 minutes" and "not today" mean.
// Pure functions. Times are minutes since local midnight.
.pragma library

var NUDGE_LEAD = 60
var LAST_CALL_AT = 22 * 60
var LAST_CALL_GAP = 60
var SNOOZE = 30
var DAY_MINUTES = 24 * 60

// A lesson may have been done elsewhere since the last answer.
var MAX_ANSWER_AGE_MS = 2 * 60 * 1000

// Wi-Fi takes a moment after the computer starts or wakes up, so a shorter
// interruption is not worth a message.
var OFFLINE_NOTICE_MS = 10 * 60 * 1000
var RETRY_SOON_MS = 20 * 1000 // less than the clock's 30 s, so every tick asks
var RETRY_LATER_MS = 5 * 60 * 1000

var LEARN_MIN_DAYS = 7
var LEARN_WINDOW_DAYS = 28
// A longer gap since the lesson was last seen pending, such as when the
// computer was asleep, says little about when it was done. Asking Duolingo
// rarely explains a longer gap, up to a limit.
var LEARN_GAP = 60
var LEARN_MAX_GAP = 125

// ---------------------------------------------------------------------------
// Lesson status

// "loading", "setup" (no account), "done", "pending" or "unknown" (cannot tell).
// input: { userData, isStale, doneInHistory }
function lessonStatus(input) {
  var data = input.userData
  if (!data) return "loading"
  if (data.needsUsername || data.notFound) return "setup"
  if (data.valid && data.streakExtendedToday) return "done"
  if (data.valid && !input.isStale) return "pending"
  return input.doneInHistory ? "done" : "unknown"
}

// How long after a failed answer to ask again. `failingMs` is how long it has
// been failing. An error from Duolingo itself is not fixed by insisting.
function retryAfterMs(failingMs, unreachable) {
  return unreachable && failingMs < OFFLINE_NOTICE_MS ? RETRY_SOON_MS : RETRY_LATER_MS
}

function isMilestone(streak) {
  return [7, 14, 30, 50].indexOf(streak) >= 0 || (streak > 0 && (streak % 100 === 0 || streak % 365 === 0))
}

// ---------------------------------------------------------------------------
// State saved between restarts; it only means something on its own day

function stateFor(saved, day) {
  var today = !!saved && saved.day === day
  var snoozedUntil = today ? Number(saved.snoozedUntil) : 0
  return {
    day: day,
    skipped: today && saved.skipped === true,
    reminded: today && saved.reminded === true,
    lastCalled: today && saved.lastCalled === true,
    offlineTold: today && saved.offlineTold === true, // said that Duolingo cannot be reached
    prompted: today && saved.prompted === true, // some message went out today
    snoozedUntil: snoozedUntil > 0 && snoozedUntil < DAY_MINUTES ? Math.round(snoozedUntil) : 0
  }
}

function changed(state, values) {
  var next = {}
  for (var key in state) next[key] = state[key]
  for (var name in values) next[name] = values[name]
  return next
}

// The last call also covers a reminder that never went out. Being offline does
// not: the reminder is still due once Duolingo answers.
function markSent(state, message) {
  if (message === "offline") return changed(state, { offlineTold: true, prompted: true })
  return changed(state, { reminded: true, lastCalled: state.lastCalled || message === "lastCall", prompted: true })
}

// Close to midnight there may be no later: then nothing more is sent today,
// and snoozedUntil is 0.
function snooze(state, minute) {
  var until = Math.min(minute + SNOOZE, DAY_MINUTES - 10)
  var fits = until - minute >= 5
  return changed(state, { snoozedUntil: fits ? until : 0, reminded: !fits, lastCalled: !fits, offlineTold: !fits, skipped: false })
}

function skip(state) { return changed(state, { skipped: true }) }

// Buttons of an old notification name the day it was sent.
function isExpired(day, today) { return /^\d{4}-\d{2}-\d{2}$/.test(day || "") && day !== today }

function resume(state) { return changed(state, { skipped: false }) }

// ---------------------------------------------------------------------------
// The day

function lastCallMinute(remindAt) {
  return remindAt >= LAST_CALL_AT ? remindAt : Math.max(LAST_CALL_AT, remindAt + LAST_CALL_GAP)
}

function phaseOf(input) {
  if (input.status !== "pending" && input.status !== "unknown") return input.status
  if (input.state.skipped) return "rest"
  if (input.status === "unknown") return "unknown"
  if (input.minute >= lastCallMinute(input.remindAt)) return "lastCall"
  if (input.minute >= input.remindAt) return "remind"
  return input.minute >= input.remindAt - NUDGE_LEAD ? "nudge" : "quiet"
}

function dueMessage(input, phase) {
  var state = input.state
  if (input.minute < Math.max(input.remindAt, state.snoozedUntil)) return ""
  if (phase === "lastCall") return state.lastCalled ? "" : "lastCall"
  if (state.reminded) return ""
  if (phase === "remind") return "remind"
  var offline = phase === "unknown" && input.tracked && input.offlineMs >= OFFLINE_NOTICE_MS
  return offline && !state.offlineTold ? "offline" : ""
}

// { phase, send }. `phase` is the lesson status, or for a pending lesson
// "quiet", "nudge", "remind", "lastCall" or "rest". `send` is the message due
// now: "remind", "lastCall", "offline", "refresh" (ask Duolingo first) or "".
// input: { minute, status, remindAt, state, answerAgeMs, offlineMs (how long Duolingo has not answered),
//   tracked (this account has been seen before) }
function decide(input) {
  var phase = phaseOf(input)
  var send = dueMessage(input, phase)
  if (send !== "" && input.answerAgeMs > MAX_ANSWER_AGE_MS) send = "refresh"
  return { phase: phase, send: send }
}

// ---------------------------------------------------------------------------
// The usual practice hour

function daysBetween(fromKey, toKey) {
  return Math.round((Date.parse(toKey + "T00:00:00Z") - Date.parse(fromKey + "T00:00:00Z")) / 86400000)
}

function usualMinute(days, today) {
  var minutes = []
  for (var key in days) {
    var practicedAt = days[key] ? days[key].practicedAt : undefined
    var age = daysBetween(key, today)
    if (typeof practicedAt === "number" && age >= 0 && age <= LEARN_WINDOW_DAYS) minutes.push(practicedAt)
  }
  if (minutes.length < LEARN_MIN_DAYS) return -1
  minutes.sort(function(a, b) { return a - b })
  return minutes[Math.floor((minutes.length - 1) / 2)]
}

// input: { auto, hour, days, today }. `hour` is used when it was chosen, and
// until there is enough practice to know better.
function remindMinute(input) {
  var usual = input.auto ? usualMinute(input.days || {}, input.today) : -1
  return usual >= 0 ? usual : input.hour * 60
}

// When a lesson just detected was probably done, or -1 when unknown.
// A prompted lesson counts at the reminder hour at the latest: each reminder
// would otherwise push the usual hour, and so the next reminder, later.
// input: { minute, pendingMinute (last seen pending today, or -1), prompted, remindAt, refreshMinutes }
function practiceMinute(input) {
  var maxGap = Math.min(LEARN_MAX_GAP, Math.max(LEARN_GAP, input.refreshMinutes + 5))
  var gap = input.minute - input.pendingMinute // negative when the clock went back
  if (input.pendingMinute < 0 || gap < 0 || gap > maxGap) return -1
  var middle = Math.round((input.minute + input.pendingMinute) / 2)
  return input.prompted ? Math.min(middle, input.remindAt) : middle
}
