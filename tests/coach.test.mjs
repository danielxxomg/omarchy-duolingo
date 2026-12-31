import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import vm from "node:vm";

const source = fs.readFileSync(new URL("../Coach.js", import.meta.url), "utf8").replace(".pragma library", "");
const coach = vm.runInNewContext(`(() => { ${source}; return {
  lessonStatus, isExpired, isMilestone, stateFor, decide, retriesSoon, markSent, snooze, skip, resume, remindMinute, practiceMinute } })()`);
const same = (actual, expected, message) => assert.deepEqual(JSON.parse(JSON.stringify(actual)), expected, message);

const DAY = "2026-12-24";
const at = (time) => { const [h, m] = time.split(":").map(Number); return h * 60 + m; };
const MINUTE = 60 * 1000;
const fresh = () => coach.stateFor(null, DAY);
const decide = (time, over = {}) => coach.decide({
  minute: at(time), status: "pending", remindAt: at("20:00"), state: fresh(), tracked: true, answerAgeMs: 1000, offlineMs: 0, ...over });

// --- Phases

test("the day escalates: quiet, nudge, remind, last call", () => {
  const phaseAt = (time) => decide(time).phase;
  assert.deepEqual(["00:00", "18:59", "19:00", "19:59", "20:00", "21:59", "22:00", "23:59"].map(phaseAt),
    ["quiet", "quiet", "nudge", "nudge", "remind", "remind", "lastCall", "lastCall"]);
});

test("a finished lesson, a rest day or missing data end the escalation", () => {
  assert.equal(decide("23:00", { status: "done" }).phase, "done");
  assert.equal(decide("23:00", { status: "setup" }).phase, "setup");
  assert.equal(decide("23:00", { status: "unknown" }).phase, "unknown");
  assert.equal(decide("23:00", { state: coach.skip(fresh()) }).phase, "rest");
  assert.equal(decide("23:00", { status: "done", state: coach.skip(fresh()) }).phase, "done");
});

test("a late reminder hour is itself the last call", () => {
  const late = { remindAt: at("23:00") };
  assert.equal(decide("22:30", late).phase, "nudge");
  assert.equal(decide("22:30", late).send, "");
  assert.equal(decide("23:00", late).phase, "lastCall");
  assert.equal(decide("23:00", late).send, "lastCall");
});

test("the last call leaves an hour after a reminder close to it", () => {
  const close = { remindAt: at("21:45"), state: coach.markSent(fresh(), "remind") };
  assert.equal(decide("22:44", close).phase, "remind");
  assert.equal(decide("22:45", close).send, "lastCall");
});

test("an early reminder hour has no nudge the day before", () => {
  assert.equal(decide("00:10", { remindAt: at("00:30") }).phase, "nudge");
});

// --- Messages

test("each message is due once", () => {
  assert.equal(decide("19:30").send, "");
  assert.equal(decide("20:00").send, "remind");
  const reminded = coach.markSent(fresh(), "remind");
  assert.equal(decide("20:05", { state: reminded }).send, "");
  assert.equal(decide("22:00", { state: reminded }).send, "lastCall");
  assert.equal(decide("22:05", { state: coach.markSent(reminded, "lastCall") }).send, "");
});

test("a computer turned on late gets the last call only", () => {
  assert.equal(decide("22:30").send, "lastCall");
  assert.equal(decide("22:35", { state: coach.markSent(fresh(), "lastCall") }).send, "");
});

test("an old answer is refreshed before any message", () => {
  assert.equal(decide("20:00", { answerAgeMs: 10 * 60 * 1000 }).send, "refresh");
  assert.equal(decide("19:30", { answerAgeMs: 10 * 60 * 1000 }).send, "");
  assert.equal(decide("20:00", { status: "unknown", answerAgeMs: 10 * MINUTE, offlineMs: 10 * MINUTE }).send, "refresh");
});

test("one soft message at most while the state is unknown", () => {
  const unknown = { status: "unknown", offlineMs: 10 * MINUTE };
  assert.equal(decide("19:59", unknown).send, "");
  assert.equal(decide("20:00", unknown).send, "offline");
  const sent = coach.markSent(fresh(), "offline");
  assert.equal(decide("22:30", { ...unknown, state: sent }).send, "");
  assert.equal(decide("22:30", { state: sent }).send, "lastCall", "back online and still pending");
  assert.equal(decide("20:30", { ...unknown, state: coach.markSent(fresh(), "remind") }).send, "", "already reminded");
});

test("a short interruption is never announced", () => {
  // Wi-Fi takes a moment after the computer starts or wakes up.
  for (const offlineMs of [0, MINUTE, 10 * MINUTE - 1])
    assert.equal(decide("20:30", { status: "unknown", offlineMs }).send, "", String(offlineMs));
});

test("saying that Duolingo cannot be reached does not use up the reminder", () => {
  const told = coach.markSent(fresh(), "offline");
  assert.equal(told.reminded, false);
  assert.equal(told.prompted, true);
  assert.equal(decide("20:30", { state: told }).send, "remind", "back online and still pending");
  assert.equal(decide("20:35", { state: coach.markSent(told, "remind") }).send, "");
  assert.equal(coach.stateFor(JSON.parse(JSON.stringify(told)), DAY).offlineTold, true, "also after a restart");
});

test("in 30 minutes also repeats the message sent while offline", () => {
  const offline = { status: "unknown", offlineMs: 60 * MINUTE };
  const snoozed = coach.snooze(coach.markSent(fresh(), "offline"), at("20:10"));
  assert.equal(decide("20:39", { ...offline, state: snoozed }).send, "");
  assert.equal(decide("20:40", { ...offline, state: snoozed }).send, "offline");
  const late = coach.snooze(coach.markSent(fresh(), "offline"), at("23:58"));
  assert.equal(decide("23:59", { ...offline, state: late }).send, "");
});

test("without a connection it insists for ten minutes, never longer", () => {
  assert.equal(coach.retriesSoon(0, true), true);
  assert.equal(coach.retriesSoon(10 * MINUTE - 1, true), true);
  for (const failingMs of [10 * MINUTE, 60 * MINUTE, 24 * 60 * MINUTE])
    assert.equal(coach.retriesSoon(failingMs, true), false, String(failingMs));
  assert.equal(coach.retriesSoon(0, false), false, "Duolingo answered with an error: insisting does not help");
});

test("nothing is sent without an account, when done, or on a rest day", () => {
  for (const time of ["20:00", "22:00"]) {
    assert.equal(decide(time, { status: "setup" }).send, "");
    assert.equal(decide(time, { status: "done" }).send, "");
    assert.equal(decide(time, { state: coach.skip(fresh()) }).send, "");
  }
});

// --- Snooze, skip and the saved state

test("in 30 minutes repeats the reminder once", () => {
  const snoozed = coach.snooze(coach.markSent(fresh(), "remind"), at("20:10"));
  assert.equal(decide("20:39", { state: snoozed }).send, "");
  assert.equal(decide("20:40", { state: snoozed }).send, "remind");
  assert.equal(decide("20:45", { state: coach.markSent(snoozed, "remind") }).send, "");
});

test("a snooze also holds back the last call, then repeats it", () => {
  const beforeCall = coach.snooze(coach.markSent(fresh(), "remind"), at("21:45"));
  assert.equal(decide("22:00", { state: beforeCall }).send, "");
  assert.equal(decide("22:15", { state: beforeCall }).send, "lastCall");
  const afterCall = coach.snooze(coach.markSent(fresh(), "lastCall"), at("22:05"));
  assert.equal(decide("22:34", { state: afterCall }).send, "");
  assert.equal(decide("22:35", { state: afterCall }).send, "lastCall");
});

test("a snooze close to midnight still fits in the day", () => {
  const snoozed = coach.snooze(coach.markSent(fresh(), "lastCall"), at("23:40"));
  assert.equal(decide("23:49", { state: snoozed }).send, "");
  assert.equal(decide("23:50", { state: snoozed }).send, "lastCall");
});

test("resume undoes not today", () => {
  assert.equal(decide("20:00", { state: coach.resume(coach.skip(fresh())) }).send, "remind");
});

test("the saved state survives a restart and expires with the day", () => {
  const saved = JSON.parse(JSON.stringify(coach.skip(coach.markSent(fresh(), "remind"))));
  same(coach.stateFor(saved, DAY), saved);
  same(coach.stateFor(saved, "2026-12-25"),
    { day: "2026-12-25", skipped: false, reminded: false, lastCalled: false, offlineTold: false, prompted: false, snoozedUntil: 0 });
});

test("a damaged saved state is ignored", () => {
  for (const bad of [undefined, "x", 3, [], { day: 5 }])
    same(coach.stateFor(bad, DAY), JSON.parse(JSON.stringify(fresh())));
  same(coach.stateFor({ day: DAY, skipped: "yes", snoozedUntil: "soon", reminded: true }, DAY),
    { day: DAY, skipped: false, reminded: true, lastCalled: false, offlineTold: false, prompted: false, snoozedUntil: 0 });
});

// --- Reminder hour

const practised = (times) => Object.fromEntries(times.map((time, i) =>
  [`2026-12-${String(10 + i).padStart(2, "0")}`, { practicedAt: at(time) }]));

test("the usual hour takes over after seven days of practice", () => {
  const six = practised(["08:00", "08:10", "08:20", "08:30", "08:40", "08:50"]);
  const base = { auto: true, hour: 20, today: DAY };
  assert.equal(coach.remindMinute({ ...base, days: six }), at("20:00"));
  assert.equal(coach.remindMinute({ ...base, days: { ...six, "2026-12-20": { practicedAt: at("23:00") } } }), at("08:30"));
  assert.equal(coach.remindMinute({ ...base, days: {} }), at("20:00"));
});

test("a chosen hour is never replaced", () => {
  const days = practised(Array(10).fill("08:00"));
  assert.equal(coach.remindMinute({ auto: false, hour: 18, days, today: DAY }), at("18:00"));
  assert.equal(coach.remindMinute({ auto: false, hour: 0, days, today: DAY }), 0);
});

test("the usual hour follows recent weeks and skips unknown days", () => {
  const old = Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`2026-10-0${i + 1}`, { practicedAt: at("06:00") }]));
  assert.equal(coach.remindMinute({ auto: true, hour: 20, days: old, today: DAY }), at("20:00"));
  const unknown = Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`2026-12-1${i}`, { streak: i }]));
  assert.equal(coach.remindMinute({ auto: true, hour: 20, days: unknown, today: DAY }), at("20:00"));
});

test("the practice time is only learned when the lesson was seen pending shortly before", () => {
  const seen = { minute: at("18:20"), pendingMinute: at("18:10"), prompted: false, remindAt: at("20:00"), refreshMinutes: 15 };
  assert.equal(coach.practiceMinute(seen), at("18:15"));
  assert.equal(coach.practiceMinute({ ...seen, pendingMinute: -1 }), -1);
  assert.equal(coach.practiceMinute({ ...seen, pendingMinute: at("16:00") }), -1);
  assert.equal(coach.practiceMinute({ ...seen, pendingMinute: at("16:20"), refreshMinutes: 120 }), at("17:20"),
    "a long refresh interval explains a long gap");
  assert.equal(coach.practiceMinute({ ...seen, pendingMinute: at("08:20"), refreshMinutes: 1440 }), -1);
  assert.equal(coach.practiceMinute({ ...seen, minute: at("01:10"), pendingMinute: at("01:55") }), -1, "the clock went back");
});

test("a prompted lesson does not push the usual hour later", () => {
  assert.equal(coach.practiceMinute({ minute: at("20:25"), pendingMinute: at("20:15"), prompted: true, remindAt: at("20:00"), refreshMinutes: 15 }), at("20:00"));
});

// --- Lesson status

test("lessonStatus tells apart done, pending, unknown and setup", () => {
  const data = { valid: true, streakExtendedToday: false };
  const status = (userData, isStale = false, doneInHistory = false) => coach.lessonStatus({ userData, isStale, doneInHistory });
  assert.equal(status(null), "loading");
  assert.equal(status({ valid: false, needsUsername: true }), "setup");
  assert.equal(status({ valid: false }), "unknown");
  assert.equal(status({ valid: false, notFound: true }), "setup", "a mistyped username needs setup, not a reminder");
  assert.equal(status(data), "pending");
  assert.equal(status(data, true), "unknown");
  assert.equal(status(data, true, true), "done", "seen done earlier today");
  assert.equal(status(data, false, true), "pending", "live data wins");
  assert.equal(status({ ...data, streakExtendedToday: true }, true), "done");
});

test("milestones are rare enough to stay special", () => {
  const upTo = Array.from({ length: 1000 }, (_, i) => i).filter(coach.isMilestone);
  assert.deepEqual(upTo, [7, 14, 30, 50, 100, 200, 300, 365, 400, 500, 600, 700, 730, 800, 900]);
});

test("nothing is sent about an account never seen", () => {
  assert.equal(decide("20:00", { status: "unknown", tracked: false }).send, "");
  assert.equal(decide("20:00", { status: "unknown", tracked: false, answerAgeMs: 10 * MINUTE, offlineMs: 10 * MINUTE }).send, "");
});

test("a snoozed lesson still counts as prompted", () => {
  const snoozed = coach.snooze(coach.markSent(fresh(), "remind"), at("20:10"));
  assert.equal(snoozed.prompted, true);
  assert.equal(coach.stateFor(JSON.parse(JSON.stringify(snoozed)), DAY).prompted, true);
});

test("too late to snooze means nothing more today", () => {
  const late = coach.snooze(coach.markSent(fresh(), "lastCall"), at("23:58"));
  assert.equal(late.snoozedUntil, 0);
  assert.equal(decide("23:59", { state: late }).send, "");
});

test("only a button from another day is expired", () => {
  assert.equal(coach.isExpired("2026-12-23", DAY), true);
  for (const fine of [DAY, "", undefined, "today", "30"]) assert.equal(coach.isExpired(fine, DAY), false, String(fine));
});
