#!/usr/bin/env node
// Tests for Model.js and Commands.js (the QML-side contracts).
// Guards against the v1.5.0 class of break: helper output changed while the
// QML consumer kept the old contract.
// Run: node --test tests/model-commands.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

// Load a .pragma library file into a sandbox and return its exports object.
function loadLibrary(name) {
  const exports = {};
  let src = readFileSync(join(ROOT, name), "utf8");
  src = src.replace(/^\.pragma library.*$/m, "");
  if (/^\.import\s+"Model\.js"\s+as\s+Model/m.test(src)) {
    src = src.replace(/^\.import\s+"Model\.js"\s+as\s+Model.*$/m, "const Model = __model;");
  }
  new Function("__exports", "__model", src + "\n;Object.assign(__exports, { dayKey, pad2, FLAG_MAP, getLanguageFlag, parseUserData, memberYear, formatNumber, statusSummary, emptyHistory, pruneHistory, normalizeHistory, xpToday, weekHistory, fraction })")(exports, model);
  return exports;
}

const model = (() => {
  const exports = {};
  loadLibraryInto(exports, "Model.js");
  return exports;
})();

function loadLibraryInto(exports, name) {
  let src = readFileSync(join(ROOT, name), "utf8");
  src = src.replace(/^\.pragma library.*$/m, "");
  const fn = new Function("__exports", src + `
    ;Object.assign(__exports, { pad2, dayKey, FLAG_MAP, getLanguageFlag, parseUserData,
      memberYear, formatNumber, statusSummary, emptyHistory, keyToDate,
      shiftDay, pruneHistory, normalizeHistory, xpToday, weekHistory, fraction,
      practicedOn, withDay, applyFetch, avatarFile, formatShort, findWidgetEntry })`);
  fn(exports);
}

// Commands.js needs Model injected; provide via the same Function trick.
function loadCommands() {
  let src = readFileSync(join(ROOT, "Commands.js"), "utf8");
  src = src.replace(/^\.pragma library.*$/m, "");
  src = src.replace(/^\.import\s+"Model\.js"\s+as\s+Model.*$/m, "const Model = __model;");
  const fn = new Function("__exports", "__model", src + `
    ;Object.assign(__exports, { USERNAME_RE, clampGoal, isBareNumber, parseGoalNumber,
      VERBS, verbNamed, score, verbScore, split, args, parse,
      execute, contextOf, helpRows })`);
  const exports = {};
  fn(exports, model);
  return exports;
}

const commands = loadCommands();

const TODAY = model.dayKey(new Date());
const YESTERDAY = model.dayKey(model.shiftDay(new Date(), -1));
const TOMORROW = model.dayKey(model.shiftDay(new Date(), 1));

const NORMALIZED = {
  valid: true,
  username: "emma_learn",
  fullname: "emma_learn",
  avatar: "",
  streak: 12,
  streakEndDate: TODAY,
  fromCache: false,
  hasPlus: true,
  creationDate: 1612345678,
  longestStreak: 45,
  totalXp: 5000,
  courses: [
    { title: "Spanish", learningLanguage: "es", xp: 4000, crowns: 20, flag: "🇪🇸", fraction: 1.0 },
    { title: "Japanese", learningLanguage: "ja", xp: 1000, crowns: 5, flag: "🇯🇵", fraction: 0.25 },
  ],
  topCourse: { title: "Spanish", learningLanguage: "es", xp: 4000, crowns: 20, flag: "🇪🇸", fraction: 1.0 },
  coursesCount: 2,
  lastUpdated: "2026-09-02T20:00:00Z",
};

// --- Model.parseUserData: normalized contract -------------------------------

test("parseUserData accepts the normalized helper document", () => {
  const r = model.parseUserData(JSON.stringify(NORMALIZED));
  assert.equal(r.valid, true);
  assert.equal(r.username, "emma_learn");
  assert.equal(r.streak, 12);
  assert.equal(r.streakExtendedToday, true);
  assert.equal(r.hasPlus, true);
  assert.equal(r.creationDate, 1612345678);
  assert.equal(r.longestStreak, 45);
  assert.equal(r.courses[0].flag, "🇪🇸");
  assert.equal(r.courses[1].fraction, 0.25);
});

test("formatShort fits a narrow bar and never rounds up", () => {
  const cases = { 0: "0", 7: "7", 999: "999", 1000: "1k", 22431: "22k", 99999: "99k", 123456: "123k",
    999999: "999k", 1000000: "1M", 1290000: "1.2M", 12900000: "12M" };
  for (const [number, text] of Object.entries(cases)) assert.equal(model.formatShort(Number(number)), text);
  for (const bad of [null, undefined, NaN]) assert.equal(model.formatShort(bad), "0");
});

test("a failure tells whether Duolingo could not be reached", () => {
  const failure = (fields) => model.parseUserData(JSON.stringify({ valid: false, error: "x", ...fields }));
  assert.equal(failure({ unreachable: true }).unreachable, true);
  assert.equal(failure({}).unreachable, false);
  assert.equal(failure({ unreachable: "yes" }).unreachable, false);
  assert.equal(model.parseUserData("").unreachable, false);
  assert.equal(model.parseUserData(JSON.stringify({ ...NORMALIZED, fromCache: true })).unreachable, true);
  assert.equal(model.parseUserData(JSON.stringify(NORMALIZED)).unreachable, false);
});

test("avatarFile accepts only the local copy of the picture in use", () => {
  const url = "https://simg-ssl.duolingo.com/avatars/1/abc/xlarge";
  const file = "file:///home/emma/.local/state/duolingo/avatar-1";
  assert.equal(model.avatarFile(JSON.stringify({ avatar: url, file }), url), file);
  // The account changed while the picture was on its way.
  assert.equal(model.avatarFile(JSON.stringify({ avatar: url, file }), url + "2"), "");
  assert.equal(model.avatarFile(JSON.stringify({ avatar: "", file }), ""), "");
  for (const bad of ["https://img.example/a", "//img.example/a", "file://img.example/a", 7, null])
    assert.equal(model.avatarFile(JSON.stringify({ avatar: url, file: bad }), url), "");
  for (const raw of ["", "null", "not json", "[]"])
    assert.equal(model.avatarFile(raw, url), "");
});

test("parseUserData fills in missing profile fields", () => {
  // Normalized without longestStreak falls back to streak
  const noLongest = {
    valid: true,
    username: "u1",
    streak: 8,
    courses: []
  };
  const rNoLongest = model.parseUserData(JSON.stringify(noLongest));
  assert.equal(rNoLongest.valid, true);
  assert.equal(rNoLongest.hasPlus, false);
  assert.equal(rNoLongest.creationDate, null);
  assert.equal(rNoLongest.longestStreak, 8);
});

test("memberYear formats timestamps into year string and rejects invalid values", () => {
  // Seconds timestamp (2021)
  assert.equal(model.memberYear(1612345678), "2021");
  // Milliseconds timestamp (2021)
  assert.equal(model.memberYear(1612345678000), "2021");
  // Earlier year (2018)
  assert.equal(model.memberYear(1546300800), "2019");

  // Invalid / null / empty
  assert.equal(model.memberYear(null), "");
  assert.equal(model.memberYear(undefined), "");
  assert.equal(model.memberYear(0), "");
  assert.equal(model.memberYear(-100), "");
  assert.equal(model.memberYear("invalid"), "");
  assert.equal(model.memberYear(NaN), "");
  assert.equal(model.memberYear({}), "");
});

test("parseUserData surfaces helper error strings", () => {
  const r = model.parseUserData(JSON.stringify({ valid: false, error: "Network error fetching Duolingo data" }));
  assert.equal(r.valid, false);
  assert.equal(r.error, "Network error fetching Duolingo data");
});

test("parseUserData rejects the raw upstream shape", () => {
  assert.equal(model.parseUserData(JSON.stringify({ users: [{ username: "x", streak: 3 }] })).valid, false);
});

test("parseUserData reports a missing username and the last known one", () => {
  const r = model.parseUserData(JSON.stringify({ valid: false, error: "No username", needsUsername: true, lastUsername: "emma_learn" }));
  assert.equal(r.needsUsername, true);
  assert.equal(r.lastUsername, "emma_learn");
});

test("parseUserData drops an unsafe last username", () => {
  const r = model.parseUserData(JSON.stringify({ valid: false, error: "x", needsUsername: true, lastUsername: "<img src=x>" }));
  assert.equal(r.lastUsername, "");
});

// --- Today's lesson and freshness -------------------------------------------

test("practicedOn follows the streak end date", () => {
  assert.equal(model.practicedOn(TODAY, TODAY), true);
  assert.equal(model.practicedOn(YESTERDAY, TODAY), false);
  assert.equal(model.practicedOn("", TODAY), false);
  assert.equal(model.practicedOn(undefined, TODAY), false);
});

test("practicedOn accepts an account whose time zone is already in tomorrow", () => {
  assert.equal(model.practicedOn(TOMORROW, TODAY), true);
});

test("withDay reopens the lesson when the date changes", () => {
  const done = model.parseUserData(JSON.stringify(NORMALIZED));
  assert.equal(done.streakExtendedToday, true);
  assert.equal(model.withDay(done, TOMORROW).streakExtendedToday, false);
  assert.equal(done.streakExtendedToday, true, "input is not mutated");
});

test("applyFetch records live data only", () => {
  const live = model.parseUserData(JSON.stringify(NORMALIZED));
  const cached = model.parseUserData(JSON.stringify({ ...NORMALIZED, fromCache: true }));
  assert.deepEqual(model.applyFetch(null, live), { userData: live, isStale: false, lastError: "", record: true });
  const offline = model.applyFetch(null, cached);
  assert.equal(offline.userData, cached);
  assert.equal(offline.isStale, true);
  assert.equal(offline.record, false);
  assert.notEqual(offline.lastError, "");
});

test("applyFetch keeps the previous data as stale after an error", () => {
  const live = model.parseUserData(JSON.stringify(NORMALIZED));
  const r = model.applyFetch(live, { valid: false, error: "HTTP 500" });
  assert.deepEqual(r, { userData: live, isStale: true, lastError: "HTTP 500", record: false });
  assert.equal(model.applyFetch(live, { valid: false, error: "HTTP 500" }, "Emma_Learn").userData, live);
});

test("applyFetch drops the previous account when the new one fails", () => {
  const live = model.parseUserData(JSON.stringify(NORMALIZED));
  const failure = { valid: false, error: "User not found on Duolingo" };
  assert.deepEqual(model.applyFetch(live, failure, "someone_else"),
    { userData: failure, isStale: false, lastError: "User not found on Duolingo", record: false });
});

test("applyFetch drops the previous account when a newly detected one fails", () => {
  const live = model.parseUserData(JSON.stringify(NORMALIZED));
  const failureOf = (username) => model.parseUserData(JSON.stringify({ valid: false, error: "HTTP 500", username }));
  assert.equal(model.applyFetch(live, failureOf("someone_else"), "").userData.valid, false);
  assert.equal(model.applyFetch(live, failureOf("EMMA_learn"), "").userData, live);
  assert.equal(model.applyFetch(live, failureOf(undefined), "").userData, live, "helper gave no account");
  assert.equal(failureOf("<b>x</b>").username, "");
});

test("parseUserData skips malformed courses", () => {
  const r = model.parseUserData(JSON.stringify({ ...NORMALIZED, courses: [null, 3, NORMALIZED.courses[1]] }));
  assert.equal(r.valid, true);
  assert.deepEqual(r.courses.map((c) => c.title), ["Japanese"]);
});

test("applyFetch clears old data when no username is set", () => {
  const live = model.parseUserData(JSON.stringify(NORMALIZED));
  const none = { valid: false, error: "No username", needsUsername: true, lastUsername: "" };
  const r = model.applyFetch(live, none);
  assert.equal(r.userData, none);
  assert.equal(r.isStale, false);
});

test("findWidgetEntry looks in every bar section", () => {
  for (const section of ["left", "centerBegin", "center", "centerEnd", "right", "tray"]) {
    const cfg = { layout: { left: [{ id: "omarchy.menu" }], [section]: [{ id: "user.duolingo", goalXp: 30 }] } };
    assert.equal(model.findWidgetEntry(cfg).goalXp, 30, section);
  }
});

test("findWidgetEntry still reads the older shapes", () => {
  assert.equal(model.findWidgetEntry({ layout: { right: [{ id: "duolingo", goalXp: 1 }] } }).goalXp, 1);
  assert.equal(model.findWidgetEntry({ entries: { "user.duolingo": { goalXp: 2 } } }).goalXp, 2);
  assert.equal(model.findWidgetEntry({ plugins: [{ id: "user.duolingo", goalXp: 3 }] }).goalXp, 3);
  assert.equal(model.findWidgetEntry({ layout: { right: ["omarchy.tray", null] } }), null);
  assert.equal(model.findWidgetEntry(null), null);
});

test("parseUserData rejects empty input", () => {
  assert.equal(model.parseUserData("").valid, false);
  assert.equal(model.parseUserData(null).valid, false);
  assert.equal(model.parseUserData("not json").valid, false);
});

test("getLanguageFlag supports base codes and regional tags", () => {
  assert.equal(model.getLanguageFlag("es"), "🇪🇸");
  assert.equal(model.getLanguageFlag("nl-NL"), "🇳🇱");
  assert.equal(model.getLanguageFlag("zh-CN"), "🇨🇳");
  assert.equal(model.getLanguageFlag("es-419"), "🇪🇸");
  assert.equal(model.getLanguageFlag("nl_NL"), "🇳🇱");
  assert.equal(model.getLanguageFlag("zh_CN"), "🇨🇳");
  assert.equal(model.getLanguageFlag("es_419"), "🇪🇸");
  assert.equal(model.getLanguageFlag("unknown-XX"), "🌐");
  assert.equal(model.getLanguageFlag(""), "🌐");
});

test("parseUserData maps regional course language tags", () => {
  const payload = {
    valid: true,
    username: "polyglot",
    courses: [
      { title: "Dutch", learningLanguage: "nl-NL", xp: 100, crowns: 1 },
      { title: "Chinese", learningLanguage: "zh-CN", xp: 50, crowns: 1 },
      { title: "Dutch (Alt)", learningLanguage: "nl_NL", xp: 30, crowns: 1 },
      { title: "Chinese (Alt)", learningLanguage: "zh_CN", xp: 20, crowns: 1 },
    ],
  };
  const r = model.parseUserData(JSON.stringify(payload));
  assert.equal(r.valid, true);
  assert.equal(r.courses[0].flag, "🇳🇱");
  assert.equal(r.courses[1].flag, "🇨🇳");
  assert.equal(r.courses[2].flag, "🇳🇱");
  assert.equal(r.courses[3].flag, "🇨🇳");
});

// --- Model history math ------------------------------------------------------

test("xpToday uses latest prior day baseline", () => {
  const today = model.dayKey(new Date());
  const yesterday = model.dayKey(model.shiftDay(new Date(), -1));
  const h = model.normalizeHistory({
    rev: 3,
    days: {
      [yesterday]: { streak: 5, totalXp: 1000, courses: {} },
      [today]: { streak: 6, totalXp: 1050, courses: {} },
    },
  });
  const userData = { valid: true, totalXp: 1100 };
  assert.equal(model.xpToday(userData, h), 100);
});

test("xpToday ignores multi-day gaps and uses today firstTotalXp baseline", () => {
  const today = model.dayKey(new Date());
  const monthAgo = model.dayKey(model.shiftDay(new Date(), -25));
  const h = model.normalizeHistory({
    rev: 3,
    days: {
      [monthAgo]: { streak: 0, totalXp: 19324, courses: {} },
      [today]: { streak: 0, totalXp: 19843, firstTotalXp: 19843, courses: {} },
    },
  });
  const userData = { valid: true, totalXp: 19843 };
  assert.equal(model.xpToday(userData, h), 0);
});

test("xpToday is zero without history", () => {
  assert.equal(model.xpToday({ valid: true, totalXp: 999 }, model.emptyHistory()), 0);
});

test("normalizeHistory clamps negative and malformed values", () => {
  const h = model.normalizeHistory({ rev: -5, days: { "2026-09-01": { streak: -3, totalXp: "abc", courses: { en: { xp: -1, crowns: 2 } } } } });
  assert.equal(h.rev, 0);
  const day = h.days["2026-09-01"];
  assert.equal(day.streak, 0);
  assert.equal(day.totalXp, 0);
  assert.equal(day.courses.en.xp, 0);
  assert.equal(day.courses.en.crowns, 2);
});

test("pruneHistory drops keys older than 366 days", () => {
  const today = model.dayKey(new Date());
  const ancient = model.dayKey(model.shiftDay(new Date(), -400));
  const out = model.pruneHistory({ [ancient]: {}, [today]: {} }, today);
  assert.deepEqual(Object.keys(out), [today]);
});

// --- Model presentation ------------------------------------------------------

test("formatNumber adds thousands separators", () => {
  assert.equal(model.formatNumber(1234567), "1,234,567");
  assert.equal(model.formatNumber(999), "999");
});

// --- Commands grammar ---------------------------------------------------------

const ctx = {
  hasData: true,
  username: "emma_learn",
  streak: 12,
  totalXp: 5000,
  xpToday: 30,
  goalXp: 50,
  goalFraction: 1.0,
  goalMet: false,
  streakExtendedToday: false,
  topCourse: { title: "Spanish", xp: 4000 },
};

test("parse recognizes verbs and aliases", () => {
  assert.equal(commands.parse("practice", ctx).ok, true);
  assert.equal(commands.parse("p", ctx).verb, "practice");
  assert.equal(commands.parse("refresh stats", ctx).verb, "refresh");
  assert.equal(commands.parse("t", ctx).verb, "today");
});

test("parse treats prefix typos as completion, rejects unknown verbs", () => {
  // "practic" is a prefix of "practice" -> fuzzy matching executes it (by design)
  assert.equal(commands.parse("practic", ctx).verb, "practice");
  // A genuinely unknown verb is rejected
  const r = commands.parse("xyzzy", ctx);
  assert.equal(r.ok, false);
  assert.match(r.error, /No command called "xyzzy"/);
});

test("bare number maps to goal verb", () => {
  const r = commands.parse("100", ctx);
  assert.equal(r.ok, true);
  assert.equal(r.verb, "goal");
  const bad = commands.parse("9999", ctx);
  assert.equal(bad.ok, false);
  assert.equal(typeof bad.error, "string");
});

test("goal validates range", () => {
  assert.equal(commands.parse("goal 5", ctx).ok, false);
  assert.equal(commands.parse("goal 2000", ctx).ok, false);
  assert.equal(commands.parse("goal 250", ctx).ok, true);
  assert.equal(commands.parse("goal", ctx).ok, false);
});

test("username validates format", () => {
  assert.equal(commands.parse("username emma!", ctx).ok, false);
  assert.equal(commands.parse("username", ctx).ok, false);
  assert.equal(commands.parse("username Emma_Learns", ctx).ok, true);
});

test("contextOf handles missing service", () => {
  const c = commands.contextOf(null);
  assert.equal(c.hasData, false);
  assert.equal(c.goalXp, 50);
});

test("helpRows include every verb with arg hints", () => {
  const rows = commands.helpRows();
  const names = rows.map((r) => r.name);
  assert.ok(names.some((n) => n.startsWith("goal <number>")));
  assert.ok(names.some((n) => n.startsWith("username <name>")));
});
test("coach commands reach the service and return its words", () => {
  const asked = [];
  const service = Object.fromEntries(["remindLater", "skipToday", "resumeToday"].map((name) =>
    [name, () => { asked.push(name); return name + " reply"; }]));
  for (const [line, name] of [["later", "remindLater"], ["snooze", "remindLater"], ["skip", "skipToday"],
    ["not-today", "skipToday"], ["resume", "resumeToday"]]) {
    const parsed = commands.parse(line, {});
    assert.equal(parsed.ok, true, line);
    assert.equal(commands.execute(service, parsed), name + " reply");
    assert.equal(asked.pop(), name);
  }
});

test("abbreviations never reach the commands that change reminders", () => {
  assert.equal(commands.parse("s", {}).verb, "refresh");
  assert.equal(commands.parse("re", {}).verb, "refresh");
  for (const short of ["sk", "res", "lat"]) assert.notEqual(commands.parse(short, {}).ok && commands.parse(short, {}).verb, "skip");
  assert.equal(commands.parse("ski", {}).ok, false);
});

test("help lists every command in the terminal", () => {
  const help = commands.execute({}, commands.parse("help", {}));
  for (const verb of ["practice", "username <name>", "goal <number>", "later", "skip", "resume", "history", "help"])
    assert.ok(help.split("\n").some((line) => line.startsWith(verb + " ")), verb);
});

test("history prints the last seven days in the terminal", () => {
  const weekHistory = Array.from({ length: 7 }, (_, i) =>
    ({ dayKey: `2026-12-${18 + i}`, xpEarned: i * 10, streakAtDay: i, hasData: i !== 2 }));
  const service = { userData: { valid: true, username: "emma", streak: 6 }, weekHistory };
  const lines = commands.execute(service, commands.parse("history", {})).split("\n");
  assert.equal(lines.length, 7);
  assert.equal(lines[6], "2026-12-24  60 XP  streak 6");
  assert.equal(lines[2], "2026-12-20  no data");
  assert.equal(commands.execute({ userData: null, weekHistory }, commands.parse("history", {})), "No Duolingo data yet");
});

test("the manifest leaves the overlay to the shell, which opens the panel instead", () => {
  const manifest = JSON.parse(readFileSync(join(ROOT, "manifest.json"), "utf8"));
  assert.deepEqual(manifest.kinds, ["bar-widget", "service"]);
  assert.deepEqual(manifest.entryPoints, { barWidget: "BarWidget.qml", service: "Service.qml" });
});

test("a notification button carries the day it was sent", () => {
  const asked = [];
  const service = { remindLater: (day) => asked.push(["later", day]), skipToday: (day) => asked.push(["skip", day]) };
  for (const line of ["skip 2026-12-24", "later 2026-12-24", "skip"]) commands.execute(service, commands.parse(line, {}));
  assert.deepEqual(asked, [["skip", "2026-12-24"], ["later", "2026-12-24"], ["skip", ""]]);
});
