.pragma library

function pad2(n) { return (n < 10 ? "0" : "") + n }

function dayKey(date) {
  var d = date || new Date()
  return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate())
}

var FLAG_MAP = {
  "en": "🇬🇧",
  "es": "🇪🇸",
  "fr": "🇫🇷",
  "de": "🇩🇪",
  "it": "🇮🇹",
  "pt": "🇧🇷",
  "ja": "🇯🇵",
  "zh": "🇨🇳",
  "ko": "🇰🇷",
  "ru": "🇷🇺",
  "nl": "🇳🇱",
  "pl": "🇵🇱",
  "sv": "🇸🇪",
  "el": "🇬🇷",
  "tr": "🇹🇷",
  "uk": "🇺🇦",
  "vi": "🇻🇳",
  "ar": "🇸🇦",
  "hi": "🇮🇳",
  "eo": "🟢",
  "la": "🏛️",
  "he": "🇮🇱",
  "ga": "🇮🇪",
  "da": "🇩🇰",
  "no": "🇳🇴",
  "fi": "🇫🇮",
  "cs": "🇨🇿",
  "ro": "🇷🇴",
  "hu": "🇭🇺",
  "id": "🇮🇩",
  "th": "🇹🇭"
}

function getLanguageFlag(code) {
  if (!code) return "🌐"
  var clean = code.toLowerCase().trim()
  return FLAG_MAP[clean] || FLAG_MAP[clean.replace(/_/g, "-").split("-")[0]] || "🌐"
}

var USERNAME_RE = /^[A-Za-z0-9_.-]{2,25}$/
var ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/

// Reads the normalized document from bin/fetch-duo.py, the only parser of
// Duolingo's own answer.
function parseUserData(rawText) {
  if (!rawText || typeof rawText !== "string") return invalidUserData("Empty response from Duolingo")
  var parsed
  try {
    parsed = JSON.parse(rawText)
  } catch (err) {
    return invalidUserData("JSON parse failed: " + err.message)
  }
  if (!parsed || parsed.valid !== true || !Array.isArray(parsed.courses)) {
    var failure = invalidUserData(parsed && parsed.error ? String(parsed.error) : "User not found on Duolingo")
    failure.needsUsername = !!parsed && parsed.needsUsername === true
    failure.lastUsername = cleanUsername(parsed && parsed.lastUsername)
    failure.username = cleanUsername(parsed && parsed.username)
    failure.notFound = /not found/i.test(failure.error)
    failure.unreachable = !!parsed && parsed.unreachable === true
    return failure
  }

  var courses = parsed.courses.filter(isObject).map(parseCourse)
  var streak = parseInt(parsed.streak, 10) || 0
  var data = {
    valid: true,
    fromCache: parsed.fromCache === true,
    unreachable: parsed.fromCache === true, // the saved answer is only used without a connection
    username: parsed.username || "",
    fullname: parsed.fullname || parsed.username || "Duolingo Learner",
    streak: streak,
    streakStart: typeof parsed.streakStart === "string" ? parsed.streakStart : "",
    streakEndDate: ISO_DATE_RE.test(String(parsed.streakEndDate || "")) ? parsed.streakEndDate : "",
    hasPlus: parsed.hasPlus === true,
    creationDate: isNumber(parsed.creationDate) ? parsed.creationDate : null,
    longestStreak: isNumber(parsed.longestStreak) ? Math.max(0, Math.floor(parsed.longestStreak)) : streak,
    totalXp: parseInt(parsed.totalXp, 10) || 0,
    avatar: parsed.avatar || "",
    courses: courses,
    topCourse: courses.length > 0 ? courses[0] : { title: "Language", xp: 0, flag: "🌐" },
    coursesCount: courses.length,
    lastUpdated: parsed.lastUpdated || new Date().toISOString()
  }
  return withDay(data, dayKey(new Date()))
}

// The local copy of the profile picture, from fetch-duo.py --avatar. Empty unless
// it is the picture at `url`: the account may have changed meanwhile.
function avatarFile(raw, url) {
  var answer = null
  try { answer = JSON.parse(raw) } catch (err) { return "" }
  if (!answer || !url || answer.avatar !== url) return ""
  return typeof answer.file === "string" && answer.file.indexOf("file:///") === 0 ? answer.file : ""
}

function invalidUserData(error) {
  return { valid: false, error: error, needsUsername: false, lastUsername: "", username: "", notFound: false, unreachable: false }
}

function cleanUsername(value) { return USERNAME_RE.test(String(value || "")) ? String(value) : "" }

function isObject(value) { return !!value && typeof value === "object" }

function isNumber(value) { return typeof value === "number" && !isNaN(value) }

function parseCourse(course) {
  return {
    title: course.title || "Language",
    learningLanguage: course.learningLanguage || "",
    flag: course.flag || getLanguageFlag(course.learningLanguage),
    xp: parseInt(course.xp, 10) || 0,
    crowns: parseInt(course.crowns, 10) || 0,
    fraction: typeof course.fraction === "number" ? Math.max(0, Math.min(1, course.fraction)) : 0
  }
}

// ---------------------------------------------------------------------------
// Today's lesson and freshness

// Duolingo dates the streak in the account's time zone, which can already be in
// tomorrow for this computer, so a later date counts as done too.
function practicedOn(streakEndDate, day) {
  return ISO_DATE_RE.test(String(streakEndDate || "")) && streakEndDate >= day
}

// Copy of the data judged against the given day. "Done" must not outlive midnight.
function withDay(data, day) {
  var copy = {}
  for (var key in data) copy[key] = data[key]
  copy.streakExtendedToday = practicedOn(data.streakEndDate, day)
  return copy
}

// What the plugin should show after a fetch, and whether the answer is a real
// observation of today that belongs in the history. `account` is the configured
// username, empty when it is detected; a failure then names the one it asked for.
function applyFetch(previous, incoming, account) {
  if (incoming.valid && !incoming.fromCache)
    return { userData: incoming, isStale: false, lastError: "", record: true }
  if (incoming.valid)
    return { userData: incoming, isStale: true, lastError: "Duolingo is unreachable", record: false }
  var error = incoming.error || "Failed to fetch Duolingo data"
  var asked = account || incoming.username || ""
  if (previous && previous.valid && !incoming.needsUsername && (!asked || sameAccount(previous.username, asked)))
    return { userData: previous, isStale: true, lastError: error, record: false }
  return { userData: incoming, isStale: false, lastError: error, record: false }
}

// This widget's entry in the bar config, whichever section holds it.
function findWidgetEntry(barConfig) {
  var ids = ["user.duolingo", "duolingo"]
  function firstMatch(entries) {
    if (!Array.isArray(entries)) return null
    for (var i = 0; i < entries.length; i++)
      if (entries[i] && ids.indexOf(entries[i].id) !== -1) return entries[i]
    return null
  }
  if (!barConfig) return null
  for (var section in barConfig.layout || {}) {
    var placed = firstMatch(barConfig.layout[section])
    if (placed) return placed
  }
  var named = barConfig.entries || {}
  return named[ids[0]] || named[ids[1]] || firstMatch(barConfig.plugins)
}

function memberYear(creationDate) {
  if (creationDate === null || creationDate === undefined) return ""
  var num = Number(creationDate)
  if (isNaN(num) || !isFinite(num) || num <= 0) return ""
  var ts = num < 1e11 ? num * 1000 : num
  var date = new Date(ts)
  var year = date.getUTCFullYear()
  if (isNaN(year) || year < 2000 || year > 2100) return ""
  return String(year)
}

function formatNumber(num) {
  if (num === null || num === undefined || isNaN(num)) return "0"
  return num.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",")
}

// At most four characters: 999, 22k, 1.2M. Cut, not rounded, like a counter.
function formatShort(num) {
  var value = Math.floor(Number(num) || 0)
  if (value < 1000) return String(value)
  if (value < 1000000) return Math.floor(value / 1000) + "k"
  var millions = value / 1000000
  return (millions < 10 ? Math.floor(millions * 10) / 10 : Math.floor(millions)) + "M"
}

function statusSummary(data) {
  if (!data || !data.valid) return "Duolingo: Disconnected or user not configured."
  var state = data.streakExtendedToday ? "Completed" : "Pending"
  return "@" + data.username + " | Streak: " + data.streak + " days (" + state + ") | Total XP: " + formatNumber(data.totalXp) + " | Top Course: " + data.topCourse.title + " (" + formatNumber(data.topCourse.xp) + " XP)"
}

// ---------------------------------------------------------------------------
// History persistence (Service owns the file, Model owns the shape)
// Schema: {"rev": N, "days": {"YYYY-MM-DD": {"account": name, "streak": int, "totalXp": int, "firstTotalXp": int,
//   "courses": {"<lang>": {"xp": int, "crowns": int}}, "streakExtendedToday": bool, "practicedAt": minute of the day}},
//   "coach": see Coach.stateFor, "updatedAt": iso}
// "account" and "practicedAt" are absent when unknown.
// Pruned to last 366 entries on each commit.

var HISTORY_KEEP_DAYS = 366

function emptyHistory() {
  return { rev: 0, days: {}, updatedAt: new Date().toISOString() }
}

function keyToDate(key) {
  var p = String(key).split("-")
  return new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]))
}

function shiftDay(date, days) {
  var d = new Date(date.getFullYear(), date.getMonth(), date.getDate())
  d.setDate(d.getDate() + days)
  return d
}

function pruneHistory(days, todayKey) {
  var today = keyToDate(todayKey)
  var oldest = dayKey(shiftDay(today, -(HISTORY_KEEP_DAYS - 1)))
  var out = {}
  for (var k in days) {
    if (k < oldest) continue
    if (!/^\d{4}-\d{2}-\d{2}$/.test(k)) continue
    out[k] = days[k]
  }
  return out
}

function normalizeHistory(raw) {
  var out = emptyHistory()
  if (!raw || typeof raw !== "object") return out
  var revVal = Math.max(0, Math.round(Number(raw.rev)) || 0)
  out.rev = revVal
  if (raw.updatedAt && typeof raw.updatedAt === "string") out.updatedAt = raw.updatedAt
  if (raw.days && typeof raw.days === "object") {
    for (var key in raw.days) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) continue
      var day = raw.days[key]
      if (!day || typeof day !== "object") continue
      var streak = Math.max(0, Math.round(Number(day.streak)) || 0)
      var totalXp = Math.max(0, Math.round(Number(day.totalXp)) || 0)
      // firstTotalXp is optional; preserve if present to support mid-day-install delta
      var firstTotalXp = day.firstTotalXp !== undefined ? Math.max(0, Math.round(Number(day.firstTotalXp)) || 0) : totalXp
      var courses = {}
      if (day.courses && typeof day.courses === "object") {
        for (var lang in day.courses) {
          var c = day.courses[lang]
          if (!c || typeof c !== "object") continue
          var xp = Math.max(0, Math.round(Number(c.xp)) || 0)
          var crowns = Math.max(0, Math.round(Number(c.crowns)) || 0)
          courses[String(lang)] = { xp: xp, crowns: crowns }
        }
      }
      var streakExtendedToday = day.streakExtendedToday === true
      out.days[key] = { streak: streak, totalXp: totalXp, firstTotalXp: firstTotalXp, courses: courses, streakExtendedToday: streakExtendedToday }
      if (cleanUsername(day.account)) out.days[key].account = day.account
      if (isMinute(day.practicedAt)) out.days[key].practicedAt = day.practicedAt
    }
  }
  if (isObject(raw.coach)) out.coach = raw.coach
  // Prune on normalize as safety; uses todayKey from latest day or today
  var todayK = dayKey(new Date())
  out.days = pruneHistory(out.days, todayK)
  return out
}

function isMinute(value) { return typeof value === "number" && value % 1 === 0 && value >= 0 && value < 24 * 60 }

function sameAccount(a, b) { return String(a || "").toLowerCase() === String(b || "").toLowerCase() }

// The history with this live answer as the snapshot of `today`. `practicedAt`
// is the minute the lesson was done, or -1 when unknown.
function recordDay(history, data, today, practicedAt) {
  var days = {}
  for (var key in history.days) {
    days[key] = {}
    for (var field in history.days[key]) days[key][field] = history.days[key][field]
    // Days saved before 2.0 name no account; they belong to the one in use.
    if (!days[key].account) days[key].account = data.username
  }
  var earlier = days[today] && sameAccount(days[today].account, data.username) ? days[today] : null
  var courses = {}
  for (var i = 0; i < data.courses.length; i++) {
    var course = data.courses[i]
    courses[course.learningLanguage || course.title || String(i)] = { xp: course.xp || 0, crowns: course.crowns || 0 }
  }
  days[today] = {
    account: data.username,
    streak: data.streak,
    totalXp: data.totalXp,
    firstTotalXp: earlier ? (earlier.firstTotalXp !== undefined ? earlier.firstTotalXp : earlier.totalXp) : data.totalXp,
    courses: courses,
    streakExtendedToday: data.streakExtendedToday === true
  }
  if (practicedAt < 0 && earlier && earlier.practicedAt !== undefined) practicedAt = earlier.practicedAt
  if (practicedAt >= 0) days[today].practicedAt = practicedAt
  return { rev: history.rev || 0, days: pruneHistory(days, today), updatedAt: new Date().toISOString() }
}

// The history as it can be saved: when it is too large, the oldest days lose
// their course details, never their streak or XP.
function fitHistory(history, maxLength) {
  var fitted = JSON.parse(JSON.stringify(history))
  var excess = JSON.stringify(fitted).length - maxLength
  var keys = Object.keys(fitted.days).sort()
  for (var i = 0; i < keys.length && excess > 0; i++) {
    var day = fitted.days[keys[i]]
    excess -= JSON.stringify(day.courses || {}).length - 2
    day.courses = {}
  }
  return fitted
}

// The history without the days of other accounts.
function historyFor(history, username) {
  var days = {}
  for (var key in history.days) {
    var account = history.days[key].account
    if (!username || !account || sameAccount(account, username)) days[key] = history.days[key]
  }
  return { rev: history.rev, days: days, updatedAt: history.updatedAt }
}

function practicedToday(history, today) {
  var day = history && history.days ? history.days[today] : null
  return !!day && day.streakExtendedToday === true
}

// xpToday: current totalXp minus latest snapshot with dayKey < today;
// if none exists, minus today's first snapshot (preserved as firstTotalXp);
// if no history at all, 0.
// Limitation: if installed mid-day, xpToday shows XP since install, not since midnight,
// because there is no midnight baseline. Documented here for honesty.
function xpToday(userData, history) {
  if (!userData || !userData.valid) return 0
  var current = Math.max(0, Math.round(Number(userData.totalXp)) || 0)
  if (!history || !history.days || typeof history.days !== "object") return 0
  var today = dayKey(new Date())
  var yesterday = dayKey(shiftDay(new Date(), -1))

  // 1. If yesterday snapshot exists, baseline is yesterday totalXp.
  if (history.days[yesterday]) {
    var priorTotal = Number(history.days[yesterday].totalXp) || 0
    var diff = current - priorTotal
    return diff > 0 ? diff : 0
  }

  // 2. If yesterday snapshot is missing (multi-day gap / tracking was down / fresh install),
  // do NOT subtract a snapshot from weeks ago. Use today's initial snapshot baseline.
  if (history.days[today]) {
    var entry = history.days[today]
    var base = entry.firstTotalXp !== undefined ? Number(entry.firstTotalXp) : Number(entry.totalXp)
    if (!isFinite(base)) base = current
    var d = current - base
    return d > 0 ? d : 0
  }

  return 0
}

// weekHistory: last 7 days [{dayKey, letter (M/T/W/T/F/S/S), xpEarned, streakAtDay}]
// xpEarned uses same delta logic per day from snapshots (day total minus prior day total).
function weekHistory(history) {
  var out = []
  var today = new Date()
  var letters = ["S", "M", "T", "W", "T", "F", "S"]
  var daysMap = history && history.days ? history.days : {}
  for (var i = 6; i >= 0; i--) {
    var d = shiftDay(today, -i)
    var key = dayKey(d)
    var prevKey = dayKey(shiftDay(d, -1))
    var letter = letters[d.getDay()]
    var entry = daysMap[key]
    var xpEarned = 0
    var streakAtDay = entry ? (Number(entry.streak) || 0) : 0
    if (entry) {
      if (daysMap[prevKey]) {
        var curTotal = Number(entry.totalXp) || 0
        var priorTotal = Number(daysMap[prevKey].totalXp) || 0
        var diff = curTotal - priorTotal
        xpEarned = diff > 0 ? diff : 0
      } else if (entry.firstTotalXp !== undefined) {
        var curTotal = Number(entry.totalXp) || 0
        var firstTotal = Number(entry.firstTotalXp) || 0
        var diff = curTotal - firstTotal
        xpEarned = diff > 0 ? diff : 0
      } else {
        xpEarned = 0
      }
    }
    out.push({ dayKey: key, letter: letter, xpEarned: xpEarned, streakAtDay: streakAtDay, hasData: !!entry, today: i === 0,
      done: !!entry && (entry.streakExtendedToday === true || xpEarned > 0) })
  }
  return out
}

// Text color for a solid background of any theme.
function readableOn(color) {
  return 0.299 * color.r + 0.587 * color.g + 0.114 * color.b > 0.55 ? "#1a1a1a" : "#ffffff"
}

function fraction(n, d) {
  if (!d) return 0
  return Math.max(0, Math.min(1, (Number(n) || 0) / d))
}
