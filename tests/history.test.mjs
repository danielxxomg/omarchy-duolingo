import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import vm from "node:vm";

const source = fs.readFileSync(new URL("../Model.js", import.meta.url), "utf8").replace(".pragma library", "");
const model = vm.runInNewContext(`(() => { ${source}; return {
  dayKey, shiftDay, emptyHistory, normalizeHistory, recordDay, historyFor, practicedToday, xpToday, weekHistory, readableOn, fitHistory, parseUserData } })()`);
const plain = (value) => JSON.parse(JSON.stringify(value));

const TODAY = model.dayKey(new Date());
const YESTERDAY = model.dayKey(model.shiftDay(new Date(), -1));
const answer = (over = {}) => ({ valid: true, username: "emma", streak: 5, totalXp: 100, streakExtendedToday: false,
  courses: [{ title: "Japanese", learningLanguage: "ja", xp: 60, crowns: 2 }], ...over });
const historyOf = (days) => model.normalizeHistory({ rev: 3, days });

test("recordDay keeps the first XP of the day and the rest of the history", () => {
  const before = historyOf({ [YESTERDAY]: { streak: 4, totalXp: 90, account: "emma" } });
  const first = model.recordDay(before, answer(), TODAY, -1);
  const second = model.recordDay(first, answer({ totalXp: 130, streak: 6, streakExtendedToday: true }), TODAY, 1095);
  assert.deepEqual(plain(second.days[TODAY]), { account: "emma", streak: 6, totalXp: 130, firstTotalXp: 100,
    courses: { ja: { xp: 60, crowns: 2 } }, streakExtendedToday: true, practicedAt: 1095 });
  assert.equal(second.days[YESTERDAY].totalXp, 90);
  assert.equal(second.rev, 3);
  assert.equal(TODAY in before.days, false, "input untouched");
});

test("recordDay keeps the practice time once it is known", () => {
  const known = model.recordDay(model.emptyHistory(), answer(), TODAY, 600);
  assert.equal(model.recordDay(known, answer(), TODAY, -1).days[TODAY].practicedAt, 600);
  assert.equal("practicedAt" in model.recordDay(model.emptyHistory(), answer(), TODAY, -1).days[TODAY], false);
});

test("history saved before 2.0 belongs to the account in use", () => {
  const old = historyOf({ [YESTERDAY]: { streak: 4, totalXp: 90 } });
  const next = model.recordDay(old, answer(), TODAY, -1);
  assert.equal(next.days[YESTERDAY].account, "emma");
  assert.equal(model.xpToday(answer(), model.historyFor(next, "Emma")), 10);
});

test("another account does not change today's numbers", () => {
  const emma = model.recordDay(historyOf({ [YESTERDAY]: { streak: 4, totalXp: 90, account: "emma" } }),
    answer({ streakExtendedToday: true }), TODAY, 600);
  const bob = answer({ username: "bob", totalXp: 9000 });
  assert.equal(model.practicedToday(model.historyFor(emma, "bob"), TODAY), false);
  const next = model.recordDay(emma, bob, TODAY, -1);
  assert.equal(next.days[TODAY].firstTotalXp, 9000);
  assert.equal("practicedAt" in next.days[TODAY], false);
  assert.equal(model.xpToday(bob, model.historyFor(next, "bob")), 0);
  assert.equal(next.days[YESTERDAY].totalXp, 90, "emma's history is kept");
});

test("practicedToday reads the day given", () => {
  const history = model.recordDay(model.emptyHistory(), answer({ streakExtendedToday: true }), TODAY, -1);
  assert.equal(model.practicedToday(history, TODAY), true);
  assert.equal(model.practicedToday(history, YESTERDAY), false);
  assert.equal(model.practicedToday(null, TODAY), false);
});

test("historyFor without an account keeps everything", () => {
  const history = historyOf({ [YESTERDAY]: { totalXp: 90, account: "emma" } });
  assert.deepEqual(plain(model.historyFor(history, "").days), plain(history.days));
});

test("normalizeHistory keeps the new fields only when they are sound", () => {
  const read = (day, extra) => model.normalizeHistory({ days: { [TODAY]: { totalXp: 1, ...day } }, ...extra });
  assert.equal(read({ practicedAt: 0 }).days[TODAY].practicedAt, 0);
  for (const bad of [-1, 1440, "600", null, 1.5]) assert.equal("practicedAt" in read({ practicedAt: bad }).days[TODAY], false, String(bad));
  assert.equal(read({ account: "emma" }).days[TODAY].account, "emma");
  assert.equal("account" in read({ account: "<b>" }).days[TODAY], false);
  assert.deepEqual(plain(read({}, { coach: { day: TODAY, skipped: true } }).coach), { day: TODAY, skipped: true });
  assert.equal("coach" in read({}, { coach: "x" }), false);
});

test("the week marks the days with a lesson", () => {
  const dayBefore = model.dayKey(model.shiftDay(new Date(), -2));
  const week = model.weekHistory(historyOf({
    [dayBefore]: { totalXp: 90 },
    [YESTERDAY]: { totalXp: 100 }, // before 1.5.3 the lesson was never detected: XP tells
    [TODAY]: { totalXp: 100, streakExtendedToday: true },
  }));
  assert.deepEqual(plain(week.map((day) => day.done)), [false, false, false, false, false, true, true]);
});

test("text stays readable on any accent", () => {
  assert.equal(model.readableOn({ r: 0.1, g: 0.2, b: 0.5 }), "#ffffff");
  assert.equal(model.readableOn({ r: 0.6, g: 0.8, b: 0.9 }), "#1a1a1a");
});

test("a history too large to save drops the oldest course details first", () => {
  const courses = Object.fromEntries(Array.from({ length: 30 }, (_, i) => ["c" + i, { xp: 1000 + i, crowns: 3 }]));
  const days = Object.fromEntries(Array.from({ length: 300 }, (_, i) =>
    [model.dayKey(model.shiftDay(new Date(), -i)), { account: "emma", streak: i, totalXp: i, courses }]));
  const fitted = model.fitHistory({ rev: 1, days }, 262144);
  assert.ok(JSON.stringify(fitted).length <= 262144);
  assert.equal(Object.keys(fitted.days).length, 300, "every day is kept");
  assert.equal(Object.keys(fitted.days[TODAY].courses).length, 30);
  assert.equal(Object.keys(fitted.days[model.dayKey(model.shiftDay(new Date(), -299))].courses).length, 0);
  assert.equal(Object.keys(days[model.dayKey(model.shiftDay(new Date(), -299))].courses).length, 30, "input untouched");
  const small = { rev: 1, days: { [TODAY]: { courses } } };
  assert.deepEqual(plain(model.fitHistory(small, 262144)), plain(small));
});

test("a username nobody has is told apart from other failures", () => {
  const failure = (error) => model.parseUserData(JSON.stringify({ valid: false, error, username: "emma" })).notFound;
  assert.equal(failure("User not found on Duolingo"), true);
  assert.equal(failure("Network error fetching Duolingo data"), false);
});
