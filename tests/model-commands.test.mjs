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
  new Function("__exports", "__model", src + "\n;Object.assign(__exports, { dayKey, pad2, FLAG_MAP, getLanguageFlag, parseUserData, formatMemberSince, formatNumber, barText, tooltipText, statusSummary, emptyHistory, pruneHistory, normalizeHistory, xpToday, weekHistory, fraction })")(exports, model);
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
      formatMemberSince, formatNumber, barText, tooltipText, statusSummary, emptyHistory, keyToDate,
      shiftDay, pruneHistory, normalizeHistory, xpToday, weekHistory, fraction,
      practicedOn, withDay, applyFetch, reminderDue, findWidgetEntry })`);
  fn(exports);
}

// Commands.js needs Model injected; provide via the same Function trick.
function loadCommands() {
  let src = readFileSync(join(ROOT, "Commands.js"), "utf8");
  src = src.replace(/^\.pragma library.*$/m, "");
  src = src.replace(/^\.import\s+"Model\.js"\s+as\s+Model.*$/m, "const Model = __model;");
  const fn = new Function("__exports", "__model", src + `
    ;Object.assign(__exports, { USERNAME_RE, clampGoal, isBareNumber, parseGoalNumber,
      VERBS, verbNamed, score, verbScore, split, args, suggest, row, parse,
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

test("formatMemberSince formats timestamps into year string and rejects invalid values", () => {
  // Seconds timestamp (2021)
  assert.equal(model.formatMemberSince(1612345678), "Member since 2021");
  // Milliseconds timestamp (2021)
  assert.equal(model.formatMemberSince(1612345678000), "Member since 2021");
  // Earlier year (2018)
  assert.equal(model.formatMemberSince(1546300800), "Member since 2019");

  // Invalid / null / empty
  assert.equal(model.formatMemberSince(null), "");
  assert.equal(model.formatMemberSince(undefined), "");
  assert.equal(model.formatMemberSince(0), "");
  assert.equal(model.formatMemberSince(-100), "");
  assert.equal(model.formatMemberSince("invalid"), "");
  assert.equal(model.formatMemberSince(NaN), "");
  assert.equal(model.formatMemberSince({}), "");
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

test("tooltipText does not claim a pending lesson while offline", () => {
  const data = model.parseUserData(JSON.stringify({ ...NORMALIZED, streakEndDate: YESTERDAY }));
  assert.match(model.tooltipText(data, false), /Daily lesson pending/);
  assert.match(model.tooltipText(data, true), /Offline, showing last saved data/);
  assert.doesNotMatch(model.tooltipText(data, true), /pending/);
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

test("reminderDue speaks only when the lesson is really pending", () => {
  const pending = { valid: true, streakExtendedToday: false };
  const done = { valid: true, streakExtendedToday: true };
  const base = { isStale: false, failed: false, hasHistory: true, practicedToday: false, answerAgeMs: 1000 };
  assert.equal(model.reminderDue({ ...base, userData: pending }, 20, 20), "pending");
  assert.equal(model.reminderDue({ ...base, userData: pending }, 19, 20), "");
  assert.equal(model.reminderDue({ ...base, userData: done }, 23, 20), "");
  assert.equal(model.reminderDue({ ...base, userData: null }, 23, 20), "", "first fetch still running");
  assert.equal(model.reminderDue({ ...base, userData: pending, practicedToday: true }, 20, 20), "pending",
    "live data wins over a history that may belong to another account");
});

test("reminderDue asks again before trusting an old answer", () => {
  const base = { isStale: false, failed: false, hasHistory: true, practicedToday: false, answerAgeMs: 15 * 60 * 1000 };
  assert.equal(model.reminderDue({ ...base, userData: { valid: true, streakExtendedToday: false } }, 20, 20), "refresh");
  assert.equal(model.reminderDue({ ...base, userData: { valid: true, streakExtendedToday: true } }, 20, 20), "");
  assert.equal(model.reminderDue({ ...base, userData: { valid: true, streakExtendedToday: false } }, 19, 20), "");
});

test("reminderDue retries an old failure before the offline reminder", () => {
  const stale = { valid: true, streakExtendedToday: false };
  const base = { isStale: true, failed: true, hasHistory: true, practicedToday: false, userData: stale };
  assert.equal(model.reminderDue({ ...base, answerAgeMs: 15 * 60 * 1000 }, 20, 20), "refresh");
  assert.equal(model.reminderDue({ ...base, answerAgeMs: 0 }, 20, 20), "offline", "the retry failed too");
  assert.equal(model.reminderDue({ ...base, answerAgeMs: 15 * 60 * 1000, practicedToday: true }, 20, 20), "");
  assert.equal(model.reminderDue({ ...base, answerAgeMs: 15 * 60 * 1000 }, 19, 20), "");
});

test("reminderDue while offline", () => {
  const stale = { valid: true, streakExtendedToday: false };
  const base = { isStale: true, failed: true, hasHistory: true, practicedToday: false };
  assert.equal(model.reminderDue({ ...base, userData: stale }, 20, 20), "offline");
  assert.equal(model.reminderDue({ ...base, userData: stale, practicedToday: true }, 20, 20), "");
  assert.equal(model.reminderDue({ ...base, isStale: false, userData: { valid: false } }, 20, 20), "offline");
  assert.equal(model.reminderDue({ ...base, isStale: false, hasHistory: false, userData: { valid: false } }, 20, 20), "");
  assert.equal(model.reminderDue({ ...base, isStale: false, userData: { valid: false, needsUsername: true } }, 20, 20), "");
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

test("barText shows streak or xp", () => {
  assert.equal(model.barText({ valid: true, streak: 7, totalXp: 1234 }, false), "7");
  assert.equal(model.barText({ valid: true, streak: 7, totalXp: 1234 }, true), "1,234 XP");
  assert.equal(model.barText({ valid: false }, false), "Duo");
});

test("formatNumber adds thousands separators", () => {
  assert.equal(model.formatNumber(1234567), "1,234,567");
  assert.equal(model.formatNumber(999), "999");
});

test("tooltipText formats streak, best streak, xp, and status", () => {
  const withRecord = {
    valid: true,
    username: "emma_learn",
    streak: 12,
    longestStreak: 45,
    streakExtendedToday: true,
    totalXp: 5000,
  };
  const textRecord = model.tooltipText(withRecord);
  assert.match(textRecord, /12 day streak \(best: 45d\)/);
  assert.match(textRecord, /5,000 XP/);
  assert.match(textRecord, /Streak completed for today/);

  const withoutRecord = {
    valid: true,
    username: "emma_learn",
    streak: 12,
    longestStreak: 12,
    streakExtendedToday: false,
    totalXp: 5000,
  };
  const textNoRecord = model.tooltipText(withoutRecord);
  assert.match(textNoRecord, /12 day streak ·/);
  assert.doesNotMatch(textNoRecord, /\(best:/);

  assert.equal(model.tooltipText(null), "Duolingo: Set your username in settings.");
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

test("suggest ranks exact match above fuzzy", () => {
  const rows = commands.suggest("streak", ctx);
  assert.equal(rows[0].verb, "streak");
});

test("suggest empty input returns starters", () => {
  const rows = commands.suggest("", ctx);
  assert.ok(rows.length > 0);
  assert.equal(rows[0].verb, "practice");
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