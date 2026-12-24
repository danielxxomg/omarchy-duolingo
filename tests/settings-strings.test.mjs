import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import vm from "node:vm";

const load = (file, names) => vm.runInNewContext(`(() => { ${
  fs.readFileSync(new URL(`../${file}`, import.meta.url), "utf8").replace(".pragma library", "")
}; return { ${names} } })()`);
const plain = (value) => JSON.parse(JSON.stringify(value));
const settings = load("Settings.js", "read, merge, DEFAULTS");
const strings = load("Strings.js", "t, tn, pickLanguage, formatMinute, CATALOGS");
const manifest = JSON.parse(fs.readFileSync(new URL("../manifest.json", import.meta.url), "utf8"));

// --- Settings

test("defaults match the ones the manifest declares", () => {
  const declared = manifest.barWidget.defaults;
  for (const key of Object.keys(declared)) assert.deepEqual(plain(settings.DEFAULTS)[key], declared[key], key);
  for (const item of manifest.barWidget.schema)
    assert.deepEqual(plain(settings.DEFAULTS)[item.key], item.defaultValue, item.key);
});

test("missing or damaged settings read as defaults", () => {
  const defaults = plain(settings.read({ id: "user.duolingo" }));
  assert.deepEqual(plain(settings.read(null)), defaults);
  assert.deepEqual(plain(settings.read({ refreshMinutes: "abc", goalXp: null, remindHour: {}, showXp: "yes" })), defaults);
  assert.equal(defaults.remindHour, 20);
  assert.equal(defaults.remindAuto, true);
});

test("values from 1.5 keep their meaning", () => {
  const read = plain(settings.read({ id: "user.duolingo", username: " emma ", refreshMinutes: 1, goalXp: 5000,
    remindHour: 18, remindersEnabled: false, reducedMotion: true, showXp: true, autoDetect: true }));
  assert.deepEqual(read, { username: "emma", autoDetect: true, refreshMinutes: 5, showXp: true,
    remindersEnabled: false, remindHour: 18, remindAuto: false, goalXp: 1000, reducedMotion: true });
});

test("hand-written values read as they did in 1.5", () => {
  const read = (key, value) => settings.read({ [key]: value })[key];
  assert.equal(read("refreshMinutes", 0), 15);
  assert.equal(read("refreshMinutes", "30m"), 30);
  assert.equal(read("refreshMinutes", -5), 5);
  assert.equal(read("goalXp", 0), 50);
  assert.equal(read("goalXp", "80"), 80);
  assert.equal(read("remindHour", "18h"), 18);
  assert.equal(read("remindHour", "0"), 0);
});

test("midnight is a valid reminder hour", () => {
  assert.equal(settings.read({ remindHour: 0 }).remindHour, 0);
  assert.equal(settings.read({ remindHour: 0 }).remindAuto, false);
});

test("the hour is learned unless one was chosen", () => {
  assert.equal(settings.read({ remindHour: 20 }).remindAuto, true, "1.5 default");
  assert.equal(settings.read({ remindHour: 20, remindAuto: false }).remindAuto, false);
  assert.equal(settings.read({ remindHour: 18, remindAuto: true }).remindAuto, false, "an hour chosen elsewhere wins");
});

test("merge changes only what was asked and keeps foreign keys", () => {
  const entry = { id: "duolingo", username: "emma", custom: 1 };
  assert.deepEqual(plain(settings.merge(entry, { goalXp: 100 })),
    { id: "user.duolingo", username: "emma", custom: 1, goalXp: 100 });
  assert.deepEqual(entry, { id: "duolingo", username: "emma", custom: 1 }, "input untouched");
  assert.deepEqual(plain(settings.merge(entry, { username: undefined })), { id: "user.duolingo", custom: 1 });
  assert.equal(settings.merge(entry, { username: "  bob " }).username, "bob");
});

test("choosing an hour stops learning it", () => {
  assert.equal(settings.merge({}, { remindHour: 20 }).remindAuto, false);
  const learning = settings.merge({ remindHour: 18, remindAuto: false }, { remindAuto: true });
  assert.equal(settings.read(learning).remindAuto, true);
  assert.deepEqual(plain(learning), { id: "user.duolingo" }, "nothing left that a later choice would fight");
  assert.equal("remindAuto" in settings.merge({}, { goalXp: 50 }), false);
});

// --- Strings

const placeholders = (text) => (text.match(/%\d/g) || []).sort().join();
const forms = (value) => typeof value === "string" ? { other: value } : value;

test("every language has the same strings and placeholders", () => {
  const { en, ...others } = plain(strings.CATALOGS);
  assert.ok(others.es);
  for (const [language, catalog] of Object.entries(others)) {
    assert.deepEqual(Object.keys(catalog).sort(), Object.keys(en).sort(), language);
    for (const key of Object.keys(en)) {
      assert.equal(typeof catalog[key], typeof en[key], `${language} ${key}`);
      assert.equal(placeholders(forms(catalog[key]).other), placeholders(forms(en[key]).other), `${language} ${key}`);
    }
  }
});

test("a streak of zero is never something to keep", () => {
  for (const language of ["en", "es"])
    for (const key of ["remind.body", "lastCall.body"]) {
      const text = strings.tn(language, key, 0);
      assert.doesNotMatch(text, /0/, `${language} ${key}`);
      assert.notEqual(text, strings.tn(language, key, 5));
    }
});

test("counts pick the right form", () => {
  assert.match(strings.tn("en", "days", 1), /^1 day$/);
  assert.match(strings.tn("en", "days", 12), /^12 days$/);
  assert.match(strings.tn("es", "days", 1), /^1 día$/);
  assert.match(strings.tn("es", "days", 12), /^12 días$/);
});

test("arguments are inserted as plain values", () => {
  assert.equal(strings.t("en", "panel.reconnect", "a%1$&b"), "Reconnect @a%1$&b");
});

test("unknown languages and keys fall back", () => {
  assert.equal(strings.pickLanguage("es-MX"), "es");
  assert.equal(strings.pickLanguage("es_CO.UTF-8"), "es");
  assert.equal(strings.pickLanguage("ja"), "en");
  assert.equal(strings.pickLanguage(undefined), "en");
  assert.equal(strings.t("ja", "action.practice"), strings.t("en", "action.practice"));
  assert.equal(strings.t("en", "no.such.key"), "no.such.key");
});

test("times follow the 12 or 24 hour clock", () => {
  assert.equal(strings.formatMinute(20 * 60 + 5, false), "20:05");
  assert.equal(strings.formatMinute(20 * 60 + 5, true), "8:05 PM");
  assert.equal(strings.formatMinute(0, true), "12:00 AM");
  assert.equal(strings.formatMinute(12 * 60, true), "12:00 PM");
});
