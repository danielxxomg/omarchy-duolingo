# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [2.0.2] - Unreleased

After `omarchy plugin update user.duolingo`, run `omarchy restart shell`.

### Fixed

- **No false alarm without Wi-Fi**: when the computer started or woke up after your reminder hour, one failed request was enough to ask "Did you practice today?", and it used up the reminder of the day. The plugin now asks again every 30 seconds for ten minutes at most, then goes back to its usual refresh. It says that Duolingo cannot be reached only after those ten minutes, and still sends the reminder at the first answer.
- **Up to date after sleep**: Duolingo is asked within 30 seconds of waking up. The bar used to show the answer from before the sleep until the next refresh.
- **Vertical bar**: the widget was wider than the bar and cut off on both sides. Duo now sits above the number, long numbers shrink to fit, and total XP is shortened, as in `22k`.
- **Practice session**: if the clock was set back during a session, Duolingo was asked every minute for much longer than the 45 minutes it should last. The session now ends.
- Temporary files left behind when the shell stops during a save are removed.

## [2.0.1] - 2026-12-30

After `omarchy plugin update user.duolingo`, run `omarchy restart shell`.

### Security

- **Profile picture**: it is now downloaded only from Duolingo's own hosts, without following redirects and within size and time limits, and the panel shows that local copy. Before, the shell loaded whatever https address the answer named, with no limit. Without a valid picture, the panel shows Duo.

### Fixed

- The README said the stats lookup was the only network request. It now lists the profile picture too.

## [2.0.0] - 2026-12-24

The widget becomes a habit coach: it helps you do today's lesson instead of only counting it.

After `omarchy plugin update user.duolingo`, run `omarchy restart shell`: the shell keeps running the previous version until it restarts.

### Added

- **Reminders with buttons**: Practice, In 30 min and Not today. One reminder, then one last call at 22:00, or later when your hour is late. Do Not Disturb is respected, and a shell restart no longer repeats them.
- **Your usual hour**: after seven days of practice, reminders move to the hour you usually study. It is learned and kept on your computer; an hour you chose stays.
- **Practice sessions**: opening Duolingo from the widget watches for your lesson and celebrates it, with something extra on milestones.
- **The day at a glance**: the pill and its tooltip show whether it is early, almost time, time, last call, a day off or done.
- **English and Spanish**, following the language of Omarchy.
- **Terminal commands**: `later`, `skip` and `resume`. `help` and `history` now print their content.

### Changed

- The panel puts today's lesson first, lets a new user connect right there, and uses theme colors, so light themes are readable. The week shows days with a lesson; XP is secondary.
- Reminders no longer talk about keeping a streak of zero days.
- Midnight (0) is a valid reminder hour.
- History names its account, so switching accounts does not change today's numbers.
- A damaged history file is set aside as `history.damaged-*.json` instead of blocking every later save. A very large one drops the oldest course details, never a day.

### Removed

- The overlay window. Its commands stay in the terminal, and a shortcut made for it opens the panel.
- Moving through courses with `j` and `k`, which did not change what was opened.

## [1.5.3] - 2026-12-24

### Fixed

- **Completed lessons are detected again**: Duolingo's public answer has no "done today" flag, so the widget always showed the day as pending and the evening reminder was sent even after a lesson. The streak's end date is used instead, and "done" no longer lasts past midnight.
- **Saved data is no longer shown as current**: without a username, or without a connection, the last saved answer looked live and was written to the history as a new day. It is now marked as offline, never recorded, and never shown for a different account.
- **Reminders check first**: Duolingo is asked again before a reminder unless its last answer is under two minutes old, so a lesson done on your phone minutes ago or while the computer slept no longer triggers one.
- **Local scan stays opt-in**: a username that starts with a dash was ignored and local detection ran without being enabled.
- **Data right after login**: the first request ran before the settings were available, so the bar showed saved data until the next refresh. It now asks as soon as the username is known.
- **Omarchy 4.6**: colors work with Qt 6.12, and settings are found in every bar section, including the tray and both sides of the center.
- **Profile picture**: the picture loads again; Duolingo now requires a size in its address.

### Added

- **One-click reconnect**: if your username is no longer set, the panel offers the last account it tracked.

## [1.5.2] - 2026-09-26

### Fixed

- **Tracking gaps**: Prevent multi-day tracking gaps from artificially inflating `xpToday` and `weekHistory` in `Model.js`.
- **LevelDB & Auto-detection**: Elevate decompression ceiling to 32 MiB and defragment multi-chunk LevelDB WAL records in `bin/detect-user.py`.
- **API resilience**: Support regional language codes (e.g. `nl-NL`, `zh_CN`), truncate polyglot course lists instead of rejecting, and preserve CloudFront avatar URLs up to 1024 characters in `bin/fetch-duo.py`.
- **Persistence deadlock**: Eliminate duplicate `rev` key injection in `Service.qml` and assign executable mode (`100755`) to `bin/state-io.py`.
- **UI & Keyboard focus**: Prevent `PanelKeyCatcher` from intercepting keystrokes when the settings input field has active focus, repair `hoursToMidnight` scope in `BarWidget.qml`, and ensure today's goal progress is visible with auto-detected users.
- **Launchers**: Discover installed freedesktop WebApps (e.g. ICE / Firefox) before falling back to generic browser in `bin/launch-duo.sh`.

### Added

- **Hero Banner**: New retro-pixel-art project branding banner in `preview.png` and preserved overlay screenshot in `assets/screenshot-overlay.webp`.

## [1.5.1] - 2026-09-02

### Changed

- **Consent-first onboarding**: the empty-username prompt now offers both paths ("Enter your Duolingo username in Settings, or enable local detection below"), and the auto-detect toggle discloses that it scans browser/Duolingo app local storage. Panel fallbacks for `autoDetect` now honor the new opt-in default instead of treating an unset value as enabled.
- **Honest states**: hero subtitle shows "Fetching stats..." while a configured username loads and "Set your username in Settings" otherwise; bar tooltip no longer claims "Detecting user account..." when detection is off by default.

## [1.5.0] - 2026-09-02

### Security (marketplace review fixes)

- **Opt-in local scan**: `autoDetect` now defaults to `false`. Enabling the widget never reads local browser/app storage until you explicitly opt in; the manifest label and README Privacy section disclose the exact scanned paths and the single extracted field (`user.username`) before the first scan.
- **Hardened file I/O (`bin/duoio.py`)**: all state/cache access is descriptor-bound (`O_NOFOLLOW|O_NONBLOCK`, fstat-verified regular files — no symlink/fifo races or wedges), size-capped reads, exclusive `0600` atomic writes via rename under a pinned directory fd, revision revalidation before rename, and fsync of file and directory.
- **Bounded scanning (`bin/detect-user.py`)**: base64 decode, gzip expansion (capped at 4 MiB decompressed), JSON parsing, and regex match collection (max 64 per file) now run under hard caps with a 20 s deadline and 16/64 MiB per-file/total budgets, so storage-controlled data cannot expand beyond memory or time bounds.
- **Bounded fetching (`bin/fetch-duo.py`)**: the HTTP response is streamed under a 1 MiB ceiling with a producer deadline instead of an unbounded read; responses are schema-validated (cardinality, field types, string lengths, course count) and projected to a small normalized JSON document, so the QML side never buffers attacker-sized stdout and the raw upstream blob is never cached or emitted.
- **No secrets in argv (`bin/state-io.py`)**: the private history JSON travels to the writer over stdin with a size cap instead of `bash -c` process arguments, which are world-readable via `/proc/<pid>/cmdline`.

### Changed

- Test suite (43 stdlib `unittest` tests) covering the io helper, scanner limits, fetch schema validation, and state I/O including symlink-refusal and revision conflicts.

## [1.4.0] - 2026-09-02

### Added
- **Privacy opt-out (`autoDetect`)**: New boolean setting `autoDetect` (default `true`) to control local username scan. When `username` is empty and `autoDetect` is false, `Service` passes `--no-detect` to `fetch-duo.py` which skips `detect-user.py` LevelDB scan and returns cached data or an error, preserving zero-config while allowing privacy-conscious users to disable local storage access. Panel toggle mirrors `reducedMotion`/`showXp` pattern. Manifest bumped to 1.4.0.

### Fixed
- **Offline reminder catch-up**: Add bounded per-day catch-up (`lastCatchUpDate`) that fires once after `historyLoaded` when the clock is past `remindHour` and the fetch has failed (`lastError` or invalid `userData`), using the restored `history.json` snapshot to check `streakExtendedToday` via `Model.dayKey`. Prevents missed reminders when the PC boots late with no network. Guarded to run only when `userData` is invalid, only once per day, and not when today's snapshot shows the streak already completed.

## [1.3.0] - 2026-09-01

### Added
- **Overlay (`Overlay.qml` + `Commands.js`)**: Full-screen PanelWindow (`WlrLayershell` Overlay/Exclusive, `duolingo-overlay` namespace) with `open(payloadJson)`/`finishClose()->shell.hide("user.duolingo")` lifecycle, focused-screen resolution, dark scrim (0.78) with green gradient, and `Commands.js` verb grammar mirroring hydrate's contract (`score`/`verbScore`/`suggest`/`parse`/`execute`/`contextOf`/`helpRows`).
- **Command palette**: Ghost completion, suggestions list (Up/Down, Tab to accept), live preview row, toast feedback, shake on error, `PgUp`/`PgDn` pane cycling. Panes: `today` (goal + streak + courses), `history` (recent days from `history.json`), `help` (all verbs). `Esc` clears input first, then closes. `Enter` submits. `reducedMotion` disables ignition sweep and shortens transitions.
- **Verbs**: `practice` (launch), `refresh`, `open`/`panel` (close overlay), `username <name>` (persist via `shell.updateEntryInline`, validated `^[A-Za-z0-9_.-]{2,25}$`), `goal <n>` (10-1000, bare number also sets goal), `streak`/`xp`/`today` (read-only info), `history`/`help`/`?` (pane switches), `quit`/`q`/`close`/`exit` (close). Unknown input shows suggestions, never executes.
- **Service IPC**: `shell.toggle("user.duolingo")` overlay entry point, `runCommand(text)` + `IpcHandler` actions `overlay` and `run` (extend `user.duolingo` target). Helpers `setUsername`/`setGoal`/`setSettings` via `updateEntryInline`. Bar tooltip now mentions overlay access.
- **Hero visual**: Large streak number + `xpToday / goalXp` arc (270 degree `Shape` track + progress with glow + tick ring, ignition sweep on open), week strip reuse of `weekHistory`, subtle `duo.svg` feather at low opacity.
- **Manifest**: Added `overlay` to `kinds` and `entryPoints {overlay:"Overlay.qml"}` (order `bar-widget`, `overlay`, `service` like hydrate). Version bump to 1.3.0.

## [1.2.0] - 2026-09-01

### Added
- **Local history**: Daily snapshots persisted to `~/.local/state/duolingo/history.json` with atomic mktemp+mv writes and rev guard; pruned to 366 days.
- **Daily XP goal**: `goalXp` setting (10-1000, default 50) with panel progress bar (green when met, amber otherwise) and bar tooltip `23 / 50 XP today`.
- **Week view**: 7-day compact strip (letter + vertical bar) derived from snapshots; placeholder on first day.
- **Settings face**: All schema keys reachable — username, goalXp presets (20/50/100/200) + stepper, refresh interval, showXp, reminders, remind hour, reducedMotion.
- **Empty states**: Username prompt with settings CTA, first-day placeholder, and preserved error banner.
- **Keyboard help**: `?` toggles aligned KeysCard (j/k, Enter, r, s, ?, Esc); footer hint retained.
- **Reduced motion**: `reducedMotion` setting disables panel animations via Behavior guards.

## [1.1.0] - 2026-09-01

### Fixed
- **Service ownership**: Service is now the single source of truth for data and fetch; BarWidget reads via `serviceFor` and pushes `widgetSettings` (fixes ignored reminders/hour and duplicate fetch).
- **Portability**: Replace hardcoded `HOME/.config/omarchy/plugins/user.duolingo` paths with `pluginDir` derived from `Qt.resolvedUrl(".")`.
- **Cache hygiene**: Move cache to `~/.local/state/duolingo/duolingo-cache.json` with atomic writes; stale fallback only on network/transport errors, not on HTTP 404.
- **Detection hardening**: `detect-user.py` skips symlinks, skips files >16MB and caps total reads at 64MB.
- **IPC consolidation**: Single `IpcHandler` target `user.duolingo` (`status`, `refresh`, `launch`, `streak`); panel toggle via shell id-based handling.
- **Date handling**: Use zero-padded `yyyy-mm-dd` via `Model.dayKey` for reminder gating.
- **Notifications**: Use `x-canonical-private-synchronous:duolingo` for replace semantics and `pluginDir/assets/duo.png` as icon; neutral copy without emoji.
- **Install/Uninstall**: Validate username against `^[A-Za-z0-9_.-]{2,25}$` with safe JSON quoting; uninstall now uses scoped `omarchy plugin disable` and cleans `~/.local/state/duolingo/`.

### Changed
- **Copy pass**: Remove emoji from all visible strings and tooltips; Panel banner surfaces errors and stale state; button labels neutral English.
- **Version**: Bump to 1.1.0, homepage now points to `https://github.com/danielxxomg/omarchy-duolingo`, `.gitignore` adds `.atl/`.

## [1.0.0] - 2026-09-01

### Added
- **Bar Widget (`BarWidget.qml`)**: Real-time streak pill (e.g. `45`) with dynamic color coding (Accent Green for completed, Urgent Amber for pending).
- **Interactive Popup Panel (`Panel.qml`)**:
  - Full multilingua course breakdown with flags (🇬🇧, 🇯🇵, 🇮🇹, 🇧🇷, etc.) and XP progress bars.
  - Keyboard navigation (`j`/`k` to select course, `Enter` to practice, `r` to refresh, `s` for settings, `Esc` to close).
  - One-click launcher for `duolingo-desktop-bin` and PWA webapps.
- **Background Service (`Service.qml`)**:
  - Smart evening streak reminders (notifies user if streak is in danger at 20:00).
  - Background stats synchronization with caching in `~/.local/state/omarchy/duolingo-cache.json`.
- **Zero-Config Auto Detection (`bin/detect-user.py`)**: Automatically detects username from local Duolingo desktop or browser Redux session stores.
- **Interactive Setup Wizard (`install.sh`)**: Built with `gum` to select bar placement (left, center, right) and configure hotkeys (`SUPER + CTRL + D`).
- **Clean Uninstaller (`uninstall.sh`)**: Safely removes plugin, clears bar configuration, and purges state.
