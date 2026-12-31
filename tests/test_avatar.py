#!/usr/bin/env python3
"""The profile picture: only Duolingo's hosts, within limits, shown from disk.

Run: python3 -m unittest tests.test_avatar -v
"""
import http.client
import http.server
import io
import json
import os
import signal
import stat
import struct
import subprocess
import sys
import threading
import urllib.error
from pathlib import Path
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from test_fetch_duo import BIN_DIR, VALID_USERS, FetchDuoTestBase  # noqa: E402

URL = "https://simg-ssl.duolingo.com/avatars/1/abc/xlarge"
OTHER_URL = "https://d3gq3s1iyyx31w.cloudfront.net/static/render/Body-5/xlarge"


PNG_END = b"\0\0\0\0IEND\xaeB`\x82"
JPEG_END = b"\xff\xd9"


def png(width=200, height=200):
    return b"\x89PNG\r\n\x1a\n" + struct.pack(">I4sII", 13, b"IHDR", width, height) + b"\0" * 64 + PNG_END


def jpeg(width=200, height=200):
    app = b"\xff\xe1" + struct.pack(">H", 24) + b"\0" * 22
    frame = b"\xff\xc0" + struct.pack(">HBHH", 17, 8, height, width) + b"\0" * 10
    return b"\xff\xd8" + app + frame + b"\0" * 64 + JPEG_END


class Answer(io.BytesIO):
    """A complete answer: nothing is missing after what was read."""
    length = 0


class TestAvatarAddress(FetchDuoTestBase):
    def normalized(self, picture):
        return self.mod.normalize(self.body([dict(VALID_USERS[0], picture=picture)]))["avatar"]

    def test_duolingo_hosts_are_accepted(self):
        self.assertEqual(self.normalized("//simg-ssl.duolingo.com/avatars/1/abc"), URL)
        self.assertEqual(self.normalized(OTHER_URL), OTHER_URL)

    def test_anything_else_is_dropped(self):
        for bad in [
            "https://img.example/avatar",
            "http://simg-ssl.duolingo.com/avatar",
            "https://simg-ssl.duolingo.com.example.net/avatar",
            "https://simg-ssl.duolingo.com@example.net/avatar",
            "https://user@simg-ssl.duolingo.com/avatar",
            "https://simg-ssl.duolingo.com:8443/avatar",
            "https://simg-ssl.duolingo.com\\@example.net/avatar",
            "https://other.cloudfront.net/avatar",
            "https://simg-ssl.duolingo.com/avatar?next=https://example.net",
            "https://simg-ssl.duolingo.com/avatar#x",
            "https://simg-ssl.duolingo.com/ava\ntar",
            "https://simg-ssl.duolingo.com",
            "file:///etc/passwd",
            42,
        ]:
            with self.subTest(bad=bad):
                self.assertEqual(self.normalized(bad), "")

    def test_an_accepted_address_is_still_accepted_when_read_back(self):
        host = "https://simg-ssl.duolingo.com/"
        for length in range(1000, 1030):
            address = self.normalized(host + "a" * (length - len(host)))
            self.assertEqual(self.mod.avatar_url(address), address, length)
        self.assertNotEqual(self.normalized(host + "a" * (1000 - len(host))), "")

    def test_an_address_saved_by_an_older_version_is_checked_again(self):
        os.makedirs(self.cache_dir)
        with open(self.cache_file, "w") as fh:
            json.dump({"valid": True, "username": "emma_learn", "avatar": "https://img.example/a/xlarge"}, fh)
        with mock.patch.object(self.mod.urllib.request, "urlopen", side_effect=OSError("offline")):
            out, code = self.mod.fetch("emma_learn")
        self.assertEqual(code, 0)
        self.assertEqual(json.loads(out)["avatar"], "")


class TestAvatarDownload(FetchDuoTestBase):
    def setUp(self):
        super().setUp()
        os.makedirs(self.cache_dir)
        self.save_account(URL)

    def save_account(self, avatar):
        with open(self.cache_file, "w") as fh:
            json.dump({"valid": True, "username": "emma_learn", "avatar": avatar}, fh)

    def fetch(self, answer):
        """Returns the reply, the exit code and how often the network was used."""
        effect = {"side_effect": answer} if isinstance(answer, Exception) else {"return_value": Answer(answer)}
        with mock.patch.object(self.mod.AVATAR_OPENER, "open", **effect) as opened:
            out, code = self.mod.fetch_avatar()
        return out, code, opened.call_count

    def pictures(self):
        return [name for name in os.listdir(self.cache_dir) if name.startswith("avatar-")]

    def assert_refused(self, answer):
        out, code, _ = self.fetch(answer)
        self.assertEqual((out, code), ("", 1))
        self.assertEqual(self.pictures(), [])

    def test_the_picture_is_kept_on_disk_and_named_as_a_local_file(self):
        for data in [png(), jpeg()]:
            out, code, _ = self.fetch(data)
            self.assertEqual(code, 0)
            reply = json.loads(out)
            self.assertEqual(reply["avatar"], URL)
            path = os.path.join(self.cache_dir, self.pictures()[0])
            self.assertEqual(reply["file"], Path(path).as_uri())
            with open(path, "rb") as fh:
                self.assertEqual(fh.read(), data)
            self.assertEqual(stat.S_IMODE(os.stat(path).st_mode), 0o600)
            os.unlink(path)

    def test_a_saved_picture_is_not_downloaded_again(self):
        first, _, _ = self.fetch(png())
        out, code, requests = self.fetch(OSError("offline"))
        self.assertEqual((out, code, requests), (first, 0, 0))

    def test_a_damaged_copy_is_downloaded_again(self):
        self.fetch(png())
        with open(os.path.join(self.cache_dir, self.pictures()[0]), "wb") as fh:
            fh.write(b"damaged")
        _, code, requests = self.fetch(png())
        self.assertEqual((code, requests), (0, 1))

    def test_a_new_picture_replaces_the_old_one(self):
        self.fetch(png())
        old = self.pictures()
        self.save_account(OTHER_URL)
        out, _, _ = self.fetch(png())
        self.assertEqual(json.loads(out)["avatar"], OTHER_URL)
        self.assertEqual(len(self.pictures()), 1)
        self.assertNotEqual(self.pictures(), old)

    def test_an_answer_over_the_byte_limit_is_refused(self):
        limit = self.mod.MAX_AVATAR_BYTES
        padding = b"\0" * (limit - len(png()) - len(PNG_END))
        self.assert_refused(png() + padding + b"\0" + PNG_END)
        _, code, _ = self.fetch(png() + padding + PNG_END)
        self.assertEqual(code, 0)

    def test_no_more_than_the_limit_is_read(self):
        answer = Answer(png() + b"\0" * (4 * self.mod.MAX_AVATAR_BYTES))
        with mock.patch.object(self.mod.AVATAR_OPENER, "open", return_value=answer), \
                mock.patch.object(answer, "close"):
            self.mod.fetch_avatar()
            self.assertLessEqual(answer.tell(), self.mod.MAX_AVATAR_BYTES + 1)

    def test_what_is_not_a_picture_is_refused(self):
        for data in [b"", b"<svg xmlns='http://www.w3.org/2000/svg'/>", b"<html>", b"GIF89a" + b"\0" * 64,
                     b"\xff\xd8" + b"\xff" * 64 + JPEG_END, b"\xff\xd8" + b"\0" * 64 + JPEG_END,
                     b"<html>" + PNG_END, PNG_END, JPEG_END]:
            with self.subTest(data=data[:12]):
                self.assert_refused(data)

    def test_a_picture_too_large_to_decode_is_refused(self):
        side = self.mod.MAX_AVATAR_SIDE
        for data in [png(side + 1, 1), png(1, side + 1), png(0, 0), jpeg(side + 1, 1), jpeg(1, side + 1)]:
            with self.subTest(data=data[:32]):
                self.assert_refused(data)

    def test_a_small_frame_header_cannot_hide_a_large_picture(self):
        def segment(marker, body):
            return bytes([0xFF, marker]) + struct.pack(">H", len(body) + 2) + body

        def frame(side):
            return segment(0xC2, struct.pack(">BHHB", 8, side, side, 1) + b"\x01\x11\0")

        # No length follows these, so reading one jumps to a place of the
        # sender's choice, where a small header waits before the real one.
        for name, prefix in {"TEM": b"\xff\x01", "RST": b"\xff\xd0", "stuffed zero": b"\xff\0",
                             "fill byte": b"\xff"}.items():
            head = b"\xff\xd8" + prefix
            start = len(head) + 4
            landing = 4 + int.from_bytes((head + b"\xff\xe1\xff\xff")[4:6], "big")
            body = bytearray(65533)
            body[landing - start:landing - start + len(frame(64))] = frame(64)
            with self.subTest(name=name):
                self.assert_refused(head + segment(0xE1, bytes(body)) + frame(4096) + JPEG_END)

    def test_a_download_cut_short_is_not_kept(self):
        for data in [png(), jpeg()]:
            for headers in [b"Content-Length: %d\r\n" % len(data), b""]:
                with self.subTest(data=data[:4], headers=headers):
                    connection = mock.Mock()
                    connection.makefile.return_value = io.BytesIO(
                        b"HTTP/1.1 200 OK\r\n" + headers + b"\r\n" + data[:-1])
                    answer = http.client.HTTPResponse(connection)
                    answer.begin()
                    with mock.patch.object(self.mod.AVATAR_OPENER, "open", return_value=answer):
                        self.assertEqual(self.mod.fetch_avatar(), ("", 1))
                    self.assertEqual(self.pictures(), [])

    def test_a_saved_copy_that_was_cut_short_is_downloaded_again(self):
        self.fetch(png())
        with open(os.path.join(self.cache_dir, self.pictures()[0]), "wb") as fh:
            fh.write(png()[:-1])
        _, code, requests = self.fetch(png())
        self.assertEqual((code, requests), (0, 1))

    def test_network_errors_leave_no_picture(self):
        for error in [OSError("offline"), ValueError("Invalid IPv6 URL"), http.client.BadStatusLine("x"), urllib.error.HTTPError(URL, 403, "Forbidden", {}, io.BytesIO())]:
            self.assert_refused(error)

    def test_without_an_account_or_a_picture_nothing_is_asked(self):
        self.save_account("")
        self.assertEqual(self.fetch(png()), ("", 1, 0))
        os.unlink(self.cache_file)
        self.assertEqual(self.fetch(png()), ("", 1, 0))

    def test_a_link_in_place_of_the_picture_is_not_followed(self):
        self.fetch(png())
        path = os.path.join(self.cache_dir, self.pictures()[0])
        target = os.path.join(self.dir, "target")
        os.rename(path, target)
        os.symlink(target, path)
        _, code, requests = self.fetch(png(50, 50))
        self.assertEqual((code, requests), (0, 1))
        self.assertFalse(os.path.islink(path))
        with open(target, "rb") as fh:
            self.assertEqual(fh.read(), png())


class TestAvatarTransport(FetchDuoTestBase):
    def test_redirects_are_not_followed(self):
        asked = []

        class Redirect(http.server.BaseHTTPRequestHandler):
            def do_GET(self):
                asked.append(self.path)
                self.send_response(302)
                self.send_header("Location", "/elsewhere")
                self.end_headers()

            def log_message(self, *args):
                pass

        server = http.server.HTTPServer(("127.0.0.1", 0), Redirect)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            with self.assertRaises(urllib.error.HTTPError) as caught:
                self.mod.AVATAR_OPENER.open("http://127.0.0.1:%d/picture" % server.server_port, timeout=5)
            caught.exception.close()
        finally:
            server.shutdown()
            server.server_close()
        self.assertEqual(asked, ["/picture"])

    def test_the_whole_download_has_a_deadline(self):
        # Even a call that never returns, such as a stuck name lookup, ends.
        script = (
            "import importlib.util, sys, time\n"
            "spec = importlib.util.spec_from_file_location('fetch_duo', sys.argv.pop(1))\n"
            "mod = importlib.util.module_from_spec(spec)\n"
            "spec.loader.exec_module(mod)\n"
            "mod.AVATAR_SECONDS = 1\n"
            "mod.fetch_avatar = lambda: time.sleep(30)\n"
            "mod.main()\n")
        done = subprocess.run([sys.executable, "-c", script, os.path.join(BIN_DIR, "fetch-duo.py"), "--avatar"],
                              capture_output=True, timeout=10)
        self.assertEqual(done.returncode, -signal.SIGALRM)
        self.assertEqual(done.stdout, b"")


if __name__ == "__main__":
    import unittest
    unittest.main()
