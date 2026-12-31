#!/usr/bin/env python3
"""Fetch Duolingo user stats and emit a normalized, bounded JSON document.

Security contract (marketplace review #4297, finding #3):
- The HTTP response is streamed under a hard byte ceiling (no unbounded
  resp.read()) with a producer deadline.
- The response is schema-validated (object, users[0] dict, field types,
  string length and course cardinality caps) before emission.
- Only a small normalized document is emitted and cached — never the raw
  upstream blob — so the QML side never buffers attacker-sized stdout.
- Cache writes are exclusive 0600 atomic renames anchored to a pinned
  directory fd (duoio); cache reads are descriptor-bound, no-follow, and
  size-capped.

With --avatar it downloads the profile picture of the last answer instead
(marketplace review #19662):
- Only from Duolingo's own hosts, over https, without following redirects.
- Under a byte ceiling and a deadline for the whole operation, and only a PNG
  or JPEG of bounded dimensions is kept.
- The shell loads that local copy, never the remote address.
"""
import hashlib
import http.client
import io
import json
import os
import re
import signal
import socket
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from duoio import (  # noqa: E402
    DuoIOError,
    atomic_write_dirfd,
    open_regular_nofollow,
    parse_json,
    read_bounded,
)

CACHE_DIR = os.path.expanduser("~/.local/state/duolingo")
CACHE_NAME = "duolingo-cache.json"
MAX_RESPONSE_BYTES = 1 * 1024 * 1024
MAX_READ_CHUNK = 65536
HTTP_TIMEOUT = 7.0
MAX_MATCHES = 1
MAX_COURSES = 50
MAX_STR = 120
MAX_STR_LONG = 80
MAX_AVATAR_STR = 1024
AVATAR_SIZES = ("/small", "/medium", "/large", "/xlarge", "/xxlarge")
# The hosts Duolingo serves profile pictures from, and a plain path: no
# credentials, port, query or fragment.
AVATAR_URL_RE = re.compile(
    r"https://(?:simg-ssl\.duolingo\.com|d3gq3s1iyyx31w\.cloudfront\.net)"
    r"/[A-Za-z0-9._~%!$&'()*+,;=:@/-]+")
AVATAR_PREFIX = "avatar-"
AVATAR_SECONDS = 10
MAX_AVATAR_BYTES = 256 * 1024
MAX_AVATAR_SIDE = 1024
USER_AGENT = ("Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 "
              "(KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36")

USERNAME_RE = re.compile(r"^[A-Za-z0-9_.-]{2,25}$")
ISO_DATE_RE = re.compile(r"\d{4}-\d{2}-\d{2}")

# Same emoji table as Model.js FLAG_MAP, kept in sync for helper-side flags.
FLAG_MAP = {
    "en": "🇬🇧", "es": "🇪🇸", "fr": "🇫🇷", "de": "🇩🇪", "it": "🇮🇹",
    "pt": "🇧🇷", "ja": "🇯🇵", "zh": "🇨🇳", "ko": "🇰🇷", "ru": "🇷🇺",
    "nl": "🇳🇱", "pl": "🇵🇱", "sv": "🇸🇪", "el": "🇬🇷", "tr": "🇹🇷",
    "uk": "🇺🇦", "vi": "🇻🇳", "ar": "🇸🇦", "hi": "🇮🇳", "eo": "🟢",
    "la": "🏛️", "he": "🇮🇱", "ga": "🇮🇪", "da": "🇩🇰", "no": "🇳🇴",
    "fi": "🇫🇮", "cs": "🇨🇿", "ro": "🇷🇴", "hu": "🇭🇺", "id": "🇮🇩",
    "th": "🇹🇭",
}


def fetch(username, deadline=None):
    """Return (stdout_text, exit_code). Normalized JSON only.

    "fromCache" tells the reader whether the document is what Duolingo says now
    or the last answer saved on this machine.
    """
    if deadline is None:
        deadline = time.monotonic() + HTTP_TIMEOUT + 1.0
    if username:
        if not USERNAME_RE.match(username):
            return json.dumps({"valid": False,
                               "error": "Invalid username format"}), 1
        try:
            body = _http_fetch(username, deadline)
        except UpstreamError as exc:
            return _failure(username, str(exc))
        if body is not None:
            try:
                data = normalize(body)
            except UserNotFoundError as exc:
                return _failure(username, str(exc))
            if data is not None:
                _cache_write(json.dumps(data))
                return json.dumps(data), 0
            # Unparseable/oversized response from upstream: hard error.
            return _failure(username, "Invalid Duolingo response")
        # Transport failure: the last saved answer for this same account.
        cached = _cache_read()
        if cached is not None and cached["username"].lower() == username.lower():
            return _emit_cached(cached)
        return _failure(username, "Network error fetching Duolingo data", unreachable=True)
    return _needs_username(_cache_read())


def fetch_undetected(deadline=None):
    """Answer when the user opted into detection but it found no account.

    Detection can miss an account it found before, so keep asking about that one.
    """
    cached = _cache_read()
    return fetch(cached["username"] if cached else "", deadline)


def _failure(username, error, **details):
    # Names the account, so the reader never keeps showing a different one.
    return json.dumps({"valid": False, "error": error, "username": username, **details}), 1


def _emit_cached(cached):
    return json.dumps(dict(cached, fromCache=True)), 0


def _needs_username(cached):
    # The last account is only a suggestion: its numbers are never shown as
    # current, because nothing would refresh them.
    return json.dumps({"valid": False,
                       "error": "Set your Duolingo username to start tracking",
                       "needsUsername": True,
                       "lastUsername": cached["username"] if cached else ""}), 1


def _http_fetch(username, deadline):
    url = ("https://www.duolingo.com/2017-06-30/users?username="
           + urllib.parse.quote(username, safe=""))
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    try:
        with urllib.request.urlopen(req, timeout=HTTP_TIMEOUT) as resp:
            chunks = []
            got = 0
            while True:
                if time.monotonic() > deadline:
                    return None
                chunk = resp.read(MAX_READ_CHUNK)
                if not chunk:
                    break
                got += len(chunk)
                if got > MAX_RESPONSE_BYTES:
                    raise UpstreamError("Invalid Duolingo response")
                chunks.append(chunk)
            return b"".join(chunks)
    except urllib.error.HTTPError as e:
        if e.code == 404:
            raise UpstreamError("User not found on Duolingo")
        raise UpstreamError("Failed to fetch: HTTP %d %s" % (e.code, e.reason))
    except (urllib.error.URLError, socket.timeout, TimeoutError, OSError):
        return None


class UpstreamError(Exception):
    """Upstream refused the request (definitive HTTP error, no cache fallback)."""


class UserNotFoundError(Exception):
    """User not found in Duolingo directory."""


def _clean_str(value, limit):
    if not isinstance(value, str):
        return ""
    value = value.strip()
    return value if 0 < len(value) <= limit else ""


def _clean_iso_date(value):
    return value if isinstance(value, str) and ISO_DATE_RE.fullmatch(value) else ""


def _truncated_str(value, limit):
    """Trim to limit; over-long values are cut, not discarded."""
    if not isinstance(value, str):
        return ""
    return value.strip()[:limit]


def avatar_url(value):
    """The picture's address, or "" when Duolingo does not serve it itself."""
    url = _clean_str(value, MAX_AVATAR_STR)
    if url.startswith("//"):
        url = "https:" + url
    if not AVATAR_URL_RE.fullmatch(url):
        return ""
    if not url.endswith(AVATAR_SIZES):
        url += "/xlarge"  # Duolingo answers 400 to a picture without a size
    return url if len(url) <= MAX_AVATAR_STR else ""


def normalize(body):
    """Validate schema and project the upstream user into the plugin shape.

    Returns a dict or None when the response violates the schema.
    """
    try:
        parsed = parse_json(body.decode("utf-8"))
    except (ValueError, UnicodeDecodeError):
        return None
    if not isinstance(parsed, dict):
        return None
    users = parsed.get("users")
    if not isinstance(users, list):
        return None
    if len(users) == 0:
        raise UserNotFoundError("User not found on Duolingo")
    if len(users) != MAX_MATCHES:
        return None
    user = users[0]
    if not isinstance(user, dict):
        return None
    username = _clean_str(user.get("username"), 25)
    if not username or not USERNAME_RE.match(username):
        return None
    # QML consumer contract fields (Panel hero + course rows).
    # Privacy: the upstream display name (often the legal name) is never
    # projected or persisted; the public username doubles as the title.
    fullname = username
    avatar = avatar_url(user.get("picture"))
    streak = user.get("streak", 0)
    if not isinstance(streak, int) or isinstance(streak, bool) or not 0 <= streak <= 100000:
        return None
    total_xp = user.get("totalXp", 0)
    if not isinstance(total_xp, int) or isinstance(total_xp, bool) or not 0 <= total_xp <= 100_000_000:
        return None
    # The endpoint has no "done today" flag. The current streak's end date is the
    # last day with a lesson, so the reader compares it with its own local date.
    streak_start = ""
    streak_end = ""
    streak_data = user.get("streakData")
    if isinstance(streak_data, dict):
        current = streak_data.get("currentStreak")
        if isinstance(current, dict):
            streak_start = _clean_iso_date(current.get("startDate"))
            streak_end = _clean_iso_date(current.get("endDate"))

    has_plus = bool(user.get("hasPlus", False))

    raw_creation = user.get("creationDate")
    creation_date = (
        raw_creation
        if isinstance(raw_creation, int) and not isinstance(raw_creation, bool) and raw_creation > 0
        else None
    )

    longest_streak = None
    if isinstance(streak_data, dict):
        raw_longest = streak_data.get("longestStreak")
        if isinstance(raw_longest, dict):
            ls_len = raw_longest.get("length")
            if isinstance(ls_len, int) and not isinstance(ls_len, bool) and 0 <= ls_len <= 100000:
                longest_streak = ls_len
    if longest_streak is None:
        raw_streak = user.get("streak")
        if isinstance(raw_streak, int) and not isinstance(raw_streak, bool) and 0 <= raw_streak <= 100000:
            longest_streak = raw_streak
        else:
            longest_streak = streak

    raw_courses = user.get("courses", [])
    if not isinstance(raw_courses, list):
        return None
    raw_courses = raw_courses[:MAX_COURSES]
    courses = []
    for course in raw_courses:
        if not isinstance(course, dict):
            return None
        title = _clean_str(course.get("title"), MAX_STR_LONG)
        lang = _clean_str(course.get("learningLanguage"), 16)
        if not lang or not re.match(r"^[a-zA-Z0-9_-]{2,16}$", lang):
            return None
        xp = course.get("xp", 0)
        crowns = course.get("crowns", 0)
        if not isinstance(xp, int) or isinstance(xp, bool) or not 0 <= xp <= 100_000_000:
            return None
        if not isinstance(crowns, int) or isinstance(crowns, bool) or not 0 <= crowns <= 100000:
            return None
        courses.append({"title": title or lang, "learningLanguage": lang,
                        "xp": xp, "crowns": crowns})
    courses.sort(key=lambda c: c["xp"], reverse=True)
    max_course_xp = max((c["xp"] for c in courses), default=1) or 1
    for c in courses:
        base_lang = re.split(r"[-_]", c["learningLanguage"].lower())[0]
        c["flag"] = FLAG_MAP.get(base_lang, "🌐")
        c["fraction"] = c["xp"] / max_course_xp
    return {
        "valid": True,
        "fromCache": False,
        "username": username,
        "fullname": fullname,
        "avatar": avatar,
        "streak": streak,
        "streakStart": streak_start,
        "streakEndDate": streak_end,
        "hasPlus": has_plus,
        "creationDate": creation_date,
        "longestStreak": longest_streak,
        "totalXp": total_xp,
        "courses": courses,
        "topCourse": courses[0] if courses else None,
        "coursesCount": len(courses),
        "lastUpdated": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
    }


def _cache_write(payload):
    try:
        dirfd = os.open(CACHE_DIR, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
    except OSError:
        try:
            os.makedirs(CACHE_DIR, mode=0o700, exist_ok=True)
            dirfd = os.open(CACHE_DIR, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
        except OSError:
            return
    try:
        atomic_write_dirfd(dirfd, payload, max_bytes=MAX_RESPONSE_BYTES,
                           name=CACHE_NAME)
    except (DuoIOError, OSError):
        pass
    finally:
        os.close(dirfd)


def _cache_read():
    try:
        dirfd = os.open(CACHE_DIR, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
    except OSError:
        return None
    try:
        fd = os.open(CACHE_NAME, os.O_RDONLY | os.O_NOFOLLOW | os.O_CLOEXEC,
                     dir_fd=dirfd)
    except OSError:
        return None
    try:
        st = os.fstat(fd)
        if st.st_size > MAX_RESPONSE_BYTES:
            return None
        raw = read_bounded(fd, MAX_RESPONSE_BYTES)
    except (DuoIOError, OSError):
        return None
    finally:
        os.close(fd)
        os.close(dirfd)
    try:
        data = parse_json(raw.decode("utf-8"))
    except (ValueError, UnicodeDecodeError):
        return None
    # Files written before 1.5.0 hold the raw upstream answer; ignore them.
    if not isinstance(data, dict) or data.get("valid") is not True:
        return None
    if not isinstance(data.get("username"), str) or not USERNAME_RE.match(data["username"]):
        return None
    # Versions before 2.0.1 saved an address from any host.
    data["avatar"] = avatar_url(data.get("avatar"))
    return data


class _RefuseRedirects(urllib.request.HTTPRedirectHandler):
    """A redirect could lead away from Duolingo's hosts; it is an error."""

    def redirect_request(self, *args, **kwargs):
        return None


AVATAR_OPENER = urllib.request.build_opener(_RefuseRedirects)


def fetch_avatar():
    """Return (stdout_text, exit_code) with the local copy of the last account's
    picture, downloaded only when it is not there yet."""
    cached = _cache_read()
    url = cached["avatar"] if cached else ""
    if not url:
        return "", 1
    name = AVATAR_PREFIX + hashlib.sha256(url.encode("utf-8")).hexdigest()[:32]
    try:
        dirfd = os.open(CACHE_DIR, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
    except OSError:
        return "", 1
    try:
        if not _avatar_saved(dirfd, name):
            req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
            with AVATAR_OPENER.open(req, timeout=HTTP_TIMEOUT) as resp:
                data = resp.read(MAX_AVATAR_BYTES + 1)
                missing = resp.length  # not zero when the connection was cut
            if missing or len(data) > MAX_AVATAR_BYTES or not _is_small_picture(data):
                return "", 1
            atomic_write_dirfd(dirfd, data, max_bytes=MAX_AVATAR_BYTES, name=name)
            _drop_other_avatars(dirfd, name)
    except (OSError, ValueError, http.client.HTTPException):
        return "", 1
    finally:
        os.close(dirfd)
    return json.dumps({"avatar": url, "file": Path(CACHE_DIR, name).as_uri()}), 0


def _avatar_saved(dirfd, name):
    try:
        fd = open_regular_nofollow(name, dir_fd=dirfd)
    except DuoIOError:
        return False
    try:
        return _is_small_picture(read_bounded(fd, MAX_AVATAR_BYTES))
    except OSError:
        return False
    finally:
        os.close(fd)


def _drop_other_avatars(dirfd, keep):
    for name in os.listdir(dirfd):
        if name.startswith(AVATAR_PREFIX) and name != keep:
            os.unlink(name, dir_fd=dirfd)


def _is_small_picture(data):
    """Whether this is a whole PNG or JPEG that decodes to a bounded size: a few
    bytes can declare an enormous picture."""
    if not data.endswith((b"IEND\xaeB`\x82", b"\xff\xd9")):
        return False
    size = _png_size(data) or _jpeg_size(data)
    return size is not None and all(0 < side <= MAX_AVATAR_SIDE for side in size)


def _png_size(data):
    if len(data) < 24 or data[:8] != b"\x89PNG\r\n\x1a\n" or data[12:16] != b"IHDR":
        return None
    return int.from_bytes(data[16:20], "big"), int.from_bytes(data[20:24], "big")


def _jpeg_size(data):
    if data[:2] != b"\xff\xd8":
        return None
    pos = 2
    while pos + 9 <= len(data) and data[pos] == 0xFF:
        marker = data[pos + 1]
        # No length follows these, or they do not belong before the frame header.
        # Taking the next bytes for one would let a small header hide the real one.
        if marker < 0xC0 or 0xD0 <= marker <= 0xD9 or marker == 0xFF:
            return None
        # The frame header; C4, C8 and CC in that range are other segments.
        if 0xC0 <= marker <= 0xCF and marker not in (0xC4, 0xC8, 0xCC):
            return (int.from_bytes(data[pos + 7:pos + 9], "big"),
                    int.from_bytes(data[pos + 5:pos + 7], "big"))
        pos += 2 + int.from_bytes(data[pos + 2:pos + 4], "big")
    return None


def main():
    if sys.argv[1:] == ["--avatar"]:
        # Ends the process whatever it is waiting for, name lookup included.
        signal.alarm(AVATAR_SECONDS)
        out, code = fetch_avatar()
        sys.stdout.write(out)
        sys.exit(code)
    username = ""
    no_detect = False
    for arg in sys.argv[1:]:
        if arg == "--no-detect":
            no_detect = True
        elif not username:
            username = arg.strip()
    if not username and not no_detect:
        # Optional local detection (opt-in by caller configuration).
        detect = os.path.join(os.path.dirname(os.path.abspath(__file__)),
                              "detect-user.py")
        try:
            import subprocess
            res = subprocess.run([sys.executable, detect],
                                 capture_output=True, text=True, timeout=3)
            if res.returncode == 0 and res.stdout.strip():
                username = res.stdout.strip()
        except Exception:
            username = ""
    out, code = fetch(username) if username or no_detect else fetch_undetected()
    sys.stdout.write(out + "\n")
    sys.exit(code)


if __name__ == "__main__":
    main()
