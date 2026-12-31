#!/usr/bin/env python3
"""Contract tests: helper output must satisfy the QML consumer contract.

Regression for the v1.5.0 break: fetch-duo.py emits normalized JSON but
Model.parseUserData expected the raw {users: [...]} shape, so every fetch
was reported invalid ("User not found") even with a configured username.

RED phase: these tests encode the agreed contract before the fix.
Run: python3 -m unittest tests.test_contract -v
"""
import importlib.util
import json
import unittest
import os
import sys

BIN_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "bin")


def load(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


fetch_mod = load("fetch_duo", os.path.join(BIN_DIR, "fetch-duo.py"))

UPSTREAM = json.dumps({"users": [{
    "username": "emma_learn",
    "streak": 12,
    "streakData": {"currentStreak": {
        "length": 12, "startDate": "2026-08-22", "endDate": "2026-09-02"}},
    "totalXp": 5000,
    "name": "Emma Learns",
    "picture": "//simg-ssl.duolingo.com/avatar/u",
    "courses": [
        {"title": "Spanish", "learningLanguage": "es", "xp": 4000, "crowns": 20},
        {"title": "Japanese", "learningLanguage": "ja", "xp": 1000, "crowns": 5},
    ],
}]}).encode()


class TestQmlContract(unittest.TestCase):
    def setUp(self):
        self.doc = fetch_mod.normalize(UPSTREAM)
        self.assertIsNotNone(self.doc)

    # Fields the QML reads and must never lose again.
    def test_has_fullname(self):
        # Privacy: display name is never projected; username doubles as title.
        self.assertEqual(self.doc["fullname"], "emma_learn")

    def test_legal_name_never_projected(self):
        self.assertNotIn("Emma Learns", json.dumps(self.doc))
        self.assertNotIn("name", self.doc)

    def test_has_avatar_https_url(self):
        self.assertEqual(self.doc["avatar"], "https://simg-ssl.duolingo.com/avatar/u/xlarge")

    def test_course_has_flag(self):
        self.assertEqual(self.doc["courses"][0]["flag"], "\U0001F1EA\U0001F1F8")  # 🇪🇸

    def test_course_fraction_computed(self):
        es = self.doc["courses"][0]
        ja = self.doc["courses"][1]
        self.assertEqual(es["fraction"], 1.0)
        self.assertAlmostEqual(ja["fraction"], 0.25)

    def test_courses_sorted_desc(self):
        self.assertEqual(self.doc["courses"][0]["learningLanguage"], "es")

    def test_top_course_is_first(self):
        self.assertEqual(self.doc["topCourse"]["learningLanguage"], "es")

    def test_rich_profile_fields_present(self):
        self.assertIn("hasPlus", self.doc)
        self.assertIn("creationDate", self.doc)
        self.assertIn("longestStreak", self.doc)
        self.assertIsInstance(self.doc["hasPlus"], bool)
        self.assertEqual(self.doc["longestStreak"], 12)  # fallback to streak (12)

    def test_last_practice_day_present(self):
        self.assertEqual(self.doc["streakEndDate"], "2026-09-02")

    def test_output_bytes_are_bounded(self):
        self.assertLess(len(json.dumps(self.doc)), 4096)

    def test_avatar_missing_becomes_empty(self):
        raw = json.loads(UPSTREAM.decode())
        raw["users"][0]["picture"] = ""
        doc = fetch_mod.normalize(json.dumps(raw).encode())
        self.assertEqual(doc["avatar"], "")

    def test_fullname_is_username_regardless_of_upstream(self):
        raw = json.loads(UPSTREAM.decode())
        del raw["users"][0]["name"]
        doc = fetch_mod.normalize(json.dumps(raw).encode())
        self.assertEqual(doc["fullname"], "emma_learn")

    def test_malicious_name_never_leaks(self):
        raw = json.loads(UPSTREAM.decode())
        raw["users"][0]["name"] = "x" * 500
        doc = fetch_mod.normalize(json.dumps(raw).encode())
        self.assertNotIn("x" * 100, json.dumps(doc))


if __name__ == "__main__":
    unittest.main()


class TestStreakData(unittest.TestCase):
    """The helper must project streakData.currentStreak.startDate (privacy-safe:
    a public start date, not personal data)."""

    def setUp(self):
        raw = json.loads(UPSTREAM.decode())
        raw["users"][0]["streakData"] = {
            "currentStreak": {"length": 12, "startDate": "2026-08-22", "endDate": "2026-09-02"}
        }
        self.doc = fetch_mod.normalize(json.dumps(raw).encode())

    def test_streak_start_date_projected(self):
        self.assertEqual(self.doc["streakStart"], "2026-08-22")

    def test_missing_streak_data_defaults_empty(self):
        raw = json.loads(UPSTREAM.decode())
        # An account that lost its streak answers {"currentStreak": null}.
        for streak_data in [{}, {"currentStreak": None}]:
            raw["users"][0]["streakData"] = streak_data
            doc = fetch_mod.normalize(json.dumps(raw).encode())
            self.assertEqual(doc["streakStart"], "")
            self.assertEqual(doc["streakEndDate"], "")

    def test_invalid_start_date_rejected(self):
        raw = json.loads(UPSTREAM.decode())
        raw["users"][0]["streakData"] = {"currentStreak": {"startDate": "not-a-date"}}
        doc = fetch_mod.normalize(json.dumps(raw).encode())
        self.assertEqual(doc["streakStart"], "")

    def test_start_date_not_a_string_rejected(self):
        raw = json.loads(UPSTREAM.decode())
        raw["users"][0]["streakData"] = {"currentStreak": {"startDate": 12345}}
        doc = fetch_mod.normalize(json.dumps(raw).encode())
        self.assertEqual(doc["streakStart"], "")
