// The plugin's settings: defaults, limits, and how a change is merged into the
// widget's entry in shell.json. Every reader and writer goes through here.
.pragma library

var DEFAULTS = {
  username: "",
  autoDetect: false,
  refreshMinutes: 15,
  showXp: false,
  remindersEnabled: true,
  remindHour: 20,
  goalXp: 50,
  reducedMotion: false
}

// shell.json is edited by hand too: "30m" reads as 30, and 0 means "not set"
// where it makes no sense.
function whole(value, fallback, min, max) {
  var number = typeof value === "string" ? parseInt(value, 10) : typeof value === "number" ? Math.round(value) : NaN
  if (!isFinite(number) || (number === 0 && min > 0)) return fallback
  return Math.max(min, Math.min(max, number))
}

function flag(value, fallback) { return typeof value === "boolean" ? value : fallback }

// Usable settings from a raw entry, whatever it holds.
function read(entry) {
  var raw = entry || {}
  var remindHour = whole(raw.remindHour, DEFAULTS.remindHour, 0, 23)
  return {
    username: raw.username === undefined || raw.username === null ? "" : String(raw.username).trim(),
    autoDetect: flag(raw.autoDetect, DEFAULTS.autoDetect),
    refreshMinutes: whole(raw.refreshMinutes, DEFAULTS.refreshMinutes, 5, 24 * 60),
    showXp: flag(raw.showXp, DEFAULTS.showXp),
    remindersEnabled: flag(raw.remindersEnabled, DEFAULTS.remindersEnabled),
    remindHour: remindHour,
    // Learn the usual hour, unless one was chosen: any hour but the default is
    // a choice, wherever it was made. "remindAuto": false makes 20 a choice too.
    remindAuto: raw.remindAuto !== false && remindHour === DEFAULTS.remindHour,
    goalXp: whole(raw.goalXp, DEFAULTS.goalXp, 10, 1000),
    reducedMotion: flag(raw.reducedMotion, DEFAULTS.reducedMotion)
  }
}

// The entry to save after a change. An undefined value removes the setting;
// keys this plugin does not know are kept.
function merge(entry, values) {
  var next = {}
  for (var key in entry) next[key] = entry[key]
  next.id = "user.duolingo"
  var clean = read(values)
  for (var name in values) {
    if (values[name] === undefined) delete next[name]
    else next[name] = name in clean ? clean[name] : values[name]
  }
  if (values.remindHour !== undefined) next.remindAuto = false
  if (values.remindAuto === true) {
    delete next.remindAuto
    delete next.remindHour
  }
  return next
}
