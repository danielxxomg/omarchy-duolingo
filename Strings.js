// What the plugin says, in every language it speaks. A value is a string, or an
// object of forms picked by a count: "zero", "one" and "other". %1, %2... are
// replaced by the arguments; in counted strings %1 is the count.
//
// Kept in one file instead of the shell's Translations, which older shells do
// not have. To add a language, copy "en" and translate it: the tests check that
// no string or placeholder is missing.
//
// Tone: playful and never guilty. Duo invites; Duo does not scold.
.pragma library

var CATALOGS = {
  en: {
    "action.practice": "Practice",
    "action.later": "In 30 min",
    "action.skip": "Not today",
    "remind.title": "Time for one lesson",
    "remind.body": {
      zero: "A new streak starts today. Five minutes are enough.",
      one: "%1 day down. One lesson makes it two.",
      other: "%1 days and counting. One lesson keeps it going."
    },
    "lastCall.title": "Last call for today",
    "lastCall.body": {
      zero: "There is still time to start a streak today.",
      one: "%1 day is waiting for company. Duo is already in pajamas.",
      other: "%1 days are waiting for one short lesson. Duo is already in pajamas."
    },
    "offline.title": "Did you practice today?",
    "offline.body": "Duolingo cannot be reached, so the bar may be out of date.",
    "done.title": "Lesson done!",
    "done.body": {
      zero: "Enjoy the rest of your day.",
      one: "Day %1 of a brand new streak.",
      other: "%1 days in a row. Duo is doing a little dance."
    },
    "milestone.title": "%1 days in a row!",
    "milestone.body": "That deserves cake. Duo has already started on it.",
    "days": { one: "%1 day", other: "%1 days" },
    "phase.loading": "Connecting to Duolingo",
    "phase.setup": "Set your Duolingo username",
    "phase.unknown": "Duolingo cannot be reached",
    "phase.quiet": "One lesson to go today",
    "phase.nudge": "Almost time for your lesson",
    "phase.remind": "Time for one lesson",
    "phase.lastCall": "Last call for today",
    "phase.rest": "Taking today off",
    "phase.done": "Done for today",
    "phase.practicing": "Watching for your lesson",
    "bar.hint": "Right click to practice",
    "reply.practice": "Opening Duolingo. I will watch for your lesson.",
    "reply.later": "Next reminder: %1.",
    "reply.skip": "No more reminders today. See you tomorrow!",
    "reply.expired": "That reminder was from another day.",
    "reply.resume": "Reminders are back on for today.",
    "reply.done": "Today's lesson is already done.",
    "panel.reconnect": "Reconnect @%1",
    "action.resume": "Remind me today",
    "action.more": "Practice more",
    "action.retry": "Try again",
    "action.connect": "Connect",
    "today.loading": "One moment.",
    "today.setup": "Enter your public username. No password needed.",
    "today.notFound": "No Duolingo account has that username. Check the spelling.",
    "today.unknown": "This is the last saved data. It may be out of date.",
    "today.quiet": "Any moment is a good moment. Five minutes are enough.",
    "today.nudge": "Your lesson time is %1.",
    "today.rest": "No reminders until tomorrow. Duo approves of naps.",
    "today.practicing": "Duolingo is open. This updates by itself when you finish.",
    "panel.username": "Duolingo username",
    "panel.memberSince": "since %1",
    "panel.week": "This week",
    "panel.courses": "Courses",
    "panel.moreCourses": { one: "and %1 more", other: "and %1 more" },
    "panel.xpToday": "%1 of %2 XP today",
    "panel.reminderAt": "Reminder at %1",
    "panel.reminderTomorrow": "Tomorrow at %1",
    "panel.remindersOff": "Reminders are off",
    "panel.settings": "Settings",
    "panel.back": "Back",
    "panel.refresh": "Refresh",
    "panel.keys": "Enter practice · N not today · S settings",
    "panel.keysReminded": "Enter practice · M in 30 min · N not today · S settings",
    "settings.reminders": "Remind me about my lesson",
    "settings.auto": "Remind me at my usual hour",
    "settings.autoHint": "Learned on this computer after a week of practice. Now: %1.",
    "settings.hour": "Reminder hour (0 to 23)",
    "settings.goal": "Daily XP goal",
    "settings.refresh": "Check Duolingo every (minutes)",
    "settings.showXp": "Show total XP on the bar",
    "settings.motion": "Reduce motion",
    "settings.detect": "Find my username on this computer",
    "settings.detectHint": "Reads only the username that Duolingo saved in Chrome, Chromium, Brave or its desktop app."
  },
  es: {
    "action.practice": "Practicar",
    "action.later": "En 30 min",
    "action.skip": "Hoy no",
    "remind.title": "Hora de una lección",
    "remind.body": {
      zero: "Hoy empieza una racha nueva. Bastan cinco minutos.",
      one: "Llevas %1 día. Con una lección ya son dos.",
      other: "Llevas %1 días. Una lección y sigue la racha."
    },
    "lastCall.title": "Última llamada de hoy",
    "lastCall.body": {
      zero: "Todavía hay tiempo de empezar una racha hoy.",
      one: "Tu racha de %1 día quiere compañía. Duo ya está en pijama.",
      other: "%1 días esperan una lección corta. Duo ya está en pijama."
    },
    "offline.title": "¿Practicaste hoy?",
    "offline.body": "No se puede conectar con Duolingo, así que la barra puede estar desactualizada.",
    "done.title": "¡Lección completada!",
    "done.body": {
      zero: "Disfruta el resto del día.",
      one: "Día %1 de una racha nueva.",
      other: "%1 días seguidos. Duo está bailando un poquito."
    },
    "milestone.title": "¡%1 días seguidos!",
    "milestone.body": "Esto merece pastel. Duo ya empezó a comérselo.",
    "days": { one: "%1 día", other: "%1 días" },
    "phase.loading": "Conectando con Duolingo",
    "phase.setup": "Configura tu usuario de Duolingo",
    "phase.unknown": "No se puede conectar con Duolingo",
    "phase.quiet": "Falta la lección de hoy",
    "phase.nudge": "Ya casi es hora de tu lección",
    "phase.remind": "Hora de una lección",
    "phase.lastCall": "Última llamada de hoy",
    "phase.rest": "Hoy toca descanso",
    "phase.done": "Listo por hoy",
    "phase.practicing": "Esperando tu lección",
    "bar.hint": "Clic derecho para practicar",
    "reply.practice": "Abriendo Duolingo. Estaré atento a tu lección.",
    "reply.later": "Próximo aviso: %1.",
    "reply.skip": "No habrá más recordatorios hoy. ¡Hasta mañana!",
    "reply.expired": "Ese recordatorio era de otro día.",
    "reply.resume": "Los recordatorios de hoy vuelven a estar activos.",
    "reply.done": "La lección de hoy ya está hecha.",
    "panel.reconnect": "Reconectar @%1",
    "action.resume": "Recordarme hoy",
    "action.more": "Practicar más",
    "action.retry": "Reintentar",
    "action.connect": "Conectar",
    "today.loading": "Un momento.",
    "today.setup": "Escribe tu usuario público. No hace falta contraseña.",
    "today.notFound": "Ninguna cuenta de Duolingo tiene ese usuario. Revisa cómo está escrito.",
    "today.unknown": "Estos son los últimos datos guardados. Pueden estar desactualizados.",
    "today.quiet": "Cualquier momento es bueno. Bastan cinco minutos.",
    "today.nudge": "Tu hora de lección es a las %1.",
    "today.rest": "Sin recordatorios hasta mañana. Duo aprueba las siestas.",
    "today.practicing": "Duolingo está abierto. Esto se actualiza solo cuando termines.",
    "panel.username": "Usuario de Duolingo",
    "panel.memberSince": "desde %1",
    "panel.week": "Esta semana",
    "panel.courses": "Cursos",
    "panel.moreCourses": { one: "y %1 más", other: "y %1 más" },
    "panel.xpToday": "%1 de %2 XP hoy",
    "panel.reminderAt": "Recordatorio: %1",
    "panel.reminderTomorrow": "Mañana: %1",
    "panel.remindersOff": "Recordatorios desactivados",
    "panel.settings": "Ajustes",
    "panel.back": "Volver",
    "panel.refresh": "Actualizar",
    "panel.keys": "Enter practicar · N hoy no · S ajustes",
    "panel.keysReminded": "Enter practicar · M en 30 min · N hoy no · S ajustes",
    "settings.reminders": "Recordarme la lección",
    "settings.auto": "Recordarme a mi hora habitual",
    "settings.autoHint": "Se aprende en este equipo tras una semana de práctica. Ahora: %1.",
    "settings.hour": "Hora del recordatorio (0 a 23)",
    "settings.goal": "Meta diaria de XP",
    "settings.refresh": "Consultar Duolingo cada (minutos)",
    "settings.showXp": "Mostrar el XP total en la barra",
    "settings.motion": "Reducir movimiento",
    "settings.detect": "Buscar mi usuario en este equipo",
    "settings.detectHint": "Solo lee el usuario que Duolingo guardó en Chrome, Chromium, Brave o su app de escritorio."
  }
}

// The catalog for a locale such as "es-MX" or "es_CO.UTF-8"; English otherwise.
function pickLanguage(locale) {
  var base = String(locale || "").toLowerCase().split(/[-_.]/)[0]
  return CATALOGS.hasOwnProperty(base) ? base : "en"
}

function lookup(language, key) {
  var value = CATALOGS[pickLanguage(language)][key]
  return value === undefined ? CATALOGS.en[key] : value
}

function fill(text, args) {
  return text.replace(/%(\d)/g, function(mark, index) {
    var value = args[Number(index) - 1]
    return value === undefined ? mark : String(value)
  })
}

function t(language, key) {
  var value = lookup(language, key)
  if (value === undefined) return key
  return fill(typeof value === "string" ? value : value.other, Array.prototype.slice.call(arguments, 2))
}

function tn(language, key, count) {
  var value = lookup(language, key)
  if (value === undefined) return key
  var form = count === 0 ? "zero" : count === 1 ? "one" : "other"
  return fill(typeof value === "string" ? value : value[form] || value.other, Array.prototype.slice.call(arguments, 2))
}

function formatMinute(minute, twelveHour) {
  var hour = Math.floor(minute / 60) % 24
  var rest = ("0" + minute % 60).slice(-2)
  if (!twelveHour) return ("0" + hour).slice(-2) + ":" + rest
  return (hour % 12 || 12) + ":" + rest + (hour < 12 ? " AM" : " PM")
}
