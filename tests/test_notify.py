"""bin/notify.sh: the only place that talks to the notification tools."""
import json
import os
import subprocess
import tempfile
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ACTIONS = ["Practice", "In 30 min", "Not today"]


class TestNotify(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.addCleanup(self.dir.cleanup)
        self.tool("omarchy-shell", 'echo "off"')
        self.tool("omarchy-notification-send", "echo 7")
        self.tool("notify-send", "")

    def tool(self, name, body, code=0):
        path = os.path.join(self.dir.name, name)
        with open(path, "w") as f:
            f.write('#!/bin/bash\npython3 -c "import json,sys; print(json.dumps(sys.argv[1:]))" "$@" >> %s.log\n%s\nexit %d\n'
                    % (path, body, code))
        os.chmod(path, 0o755)

    def calls(self, name):
        path = os.path.join(self.dir.name, name + ".log")
        if not os.path.exists(path):
            return []
        with open(path) as f:
            return [json.loads(line) for line in f]

    def notify(self, *args):
        env = dict(os.environ, PATH=self.dir.name + ":/usr/bin:/bin")
        return subprocess.run([os.path.join(ROOT, "bin/notify.sh"), "/icon.png", "3", "2026-12-24", *args],
                              env=env, capture_output=True, text=True, timeout=10)

    def test_buttons_run_the_plugin_commands(self):
        done = self.notify("Title", "Body", *ACTIONS)
        self.assertEqual((done.returncode, done.stdout.strip()), (0, "7"))
        args = self.calls("omarchy-notification-send")[0]
        run = ["omarchy-shell", "user.duolingo", "run"]
        self.assertEqual(args[args.index("Title"):],
                         ["Title", "--action", ACTIONS[0], *run, "practice", "--action", ACTIONS[1], *run, "later 2026-12-24",
                          "--action", ACTIONS[2], *run, "skip 2026-12-24"])
        self.assertEqual(args[args.index("--body-text") + 1], "Body")
        self.assertEqual(args[args.index("-r") + 1], "3")
        self.assertEqual(self.calls("notify-send"), [])

    def test_without_buttons(self):
        self.notify("Title", "Body")
        self.assertNotIn("--action", self.calls("omarchy-notification-send")[0])

    def test_do_not_disturb_sends_nothing(self):
        self.tool("omarchy-shell", 'echo "on"')
        self.assertEqual(self.notify("Title", "Body", *ACTIONS).returncode, 10)
        self.assertEqual(self.calls("omarchy-notification-send") + self.calls("notify-send"), [])

    def test_shells_without_buttons_get_a_plain_notification(self):
        self.tool("omarchy-notification-send", "", code=1)
        self.assertEqual(self.notify("-5 Title", "-u Body", *ACTIONS).returncode, 0)
        self.assertEqual(self.calls("notify-send")[0][-3:], ["--", "-5 Title", "-u Body"])

    def test_unknown_do_not_disturb_state_still_notifies(self):
        self.tool("omarchy-shell", "", code=1)
        self.assertEqual(self.notify("Title", "Body").returncode, 0)
        self.assertEqual(len(self.calls("omarchy-notification-send")), 1)


if __name__ == "__main__":
    unittest.main()
