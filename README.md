# Duolingo Plugin for Omarchy

[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)
[![Platform: Omarchy Linux](https://img.shields.io/badge/Platform-Omarchy%20Linux-orange.svg)](https://omarchy.org)
[![Quickshell: QML](https://img.shields.io/badge/Engine-Quickshell%20%2F%20QML-blue.svg)](https://quickshell.outfoxxed.me)
[![CI](https://github.com/danielxxomg/omarchy-duolingo/actions/workflows/ci.yml/badge.svg)](https://github.com/danielxxomg/omarchy-duolingo/actions/workflows/ci.yml)
<p align="center">
  <img src="preview.png" alt="Duolingo for Omarchy" width="760">
</p>

> Track your Duolingo streak in real-time on your status bar, see your week and courses, and get a friendly reminder at the hour you usually study.

## Screenshots

| Popup panel | Settings |
| :---: | :---: |
| ![Popup panel](assets/screenshot.webp) | ![Settings](assets/screenshot-settings.webp) |

---

## Quick Start

### 1. Install Plugin
```bash
omarchy plugin add https://github.com/danielxxomg/omarchy-duolingo --enable
```

### 2. Add Hotkey (`~/.config/hypr/bindings.lua`)
```lua
o.bind("SUPER + CTRL + D", "Duolingo Tracker", "omarchy-shell user.duolingo toggle")
```

### 3. Verify in Terminal
```bash
omarchy-shell user.duolingo status
```

---

## What It Does

A small coach on your bar that helps you do one lesson a day.

1. **It nudges.** An hour before your lesson time the pill changes color and Duo hops now and then.
2. **It reminds, once.** At your hour, a notification with **Practice**, **In 30 min** and **Not today**. If the day is ending, one last call at 22:00. With a late hour, it comes an hour after the reminder; from 22:00 on, the reminder is the last call.
3. **You practice.** One click opens Duolingo. The plugin watches for the lesson, so there is nothing to mark by hand.
4. **It celebrates.** When the lesson is detected, Duo does a flip.

| Good to know | |
| :--- | :--- |
| **Your usual hour** | Reminders start at 20:00. After seven days of practice they move to the hour you usually study, learned on your computer. Pick an hour yourself and it stays there. |
| **Not today** | Silences the rest of the day, last call included. `resume` undoes it. |
| **Do Not Disturb** | Only the bar changes. |
| **Offline** | The last saved data is shown as such, never as current. Without a connection, as when the computer has just started or woken up, the plugin asks again every 30 seconds for ten minutes at most, then goes back to its usual refresh. Only after those ten minutes, and if your reminder is due, does it tell you. |
| **Vertical bar** | Duo sits above the number. Total XP is shortened, as in `22k`. |
| **Languages** | English and Spanish, following the language of Omarchy. To add one, copy a block in `Strings.js`. |
| **Goal** | One lesson a day. XP is shown as a secondary, approximate number. |

---

## Controls & Shortcuts

| Where | Action | Key / Gesture |
| :--- | :--- | :--- |
| Bar | Open or close the panel | Left click |
| Bar | Practice | Right click |
| Bar | Refresh | Middle click |
| Panel | Practice | `Enter` |
| Panel | In 30 minutes, not today | `m`, `n` |
| Panel | Refresh, settings | `r`, `s` |
| Panel | Close | `Esc` or `q` |

---

## Supported Linux Duolingo Ecosystem

This plugin is designed as the status bar companion for all Duolingo tools available on Linux:

| Tool | Role | Installation | Compatibility |
| :--- | :--- | :--- | :--- |
| **[DL-Desktop](https://github.com/hmlendea/dl-desktop)** | Dedicated Electron App | AUR: `yay -S duolingo-desktop-bin`<br>Flatpak: `flatpak install flathub com.github.hmlendea.DL-Desktop` | Full auto-detection & direct launch |
| **Omarchy WebApp** | Native Wayland PWA | `omarchy webapp install "Duolingo" "https://www.duolingo.com"` | Full hardware acceleration & direct launch |
| **[AnkiSyncDuolingo](https://github.com/AnkiSyncDuolingo)** | SRS Vocabulary Sync | GitHub / AnkiWeb Add-on | Recommended companion for long-term memory |

---

## Configuration (`~/.config/omarchy/shell.json`)

Configure it in the panel (`s`) or in `~/.config/omarchy/shell.json`:

```json
{
  "bar": {
    "layout": {
      "right": [
        {
          "id": "user.duolingo",
          "username": "",
          "autoDetect": false,
          "refreshMinutes": 15,
          "showXp": false,
          "remindersEnabled": true,
          "remindHour": 20,
          "goalXp": 50,
          "reducedMotion": false
        }
      ]
    }
  }
}
```

| Key | Type | Default | Description |
| :--- | :--- | :--- | :--- |
| `username` | string | `""` | Duolingo username (recommended). Leave empty only together with `autoDetect: true`. |
| `autoDetect` | boolean | `false` | Opt-in local username scan, OFF by default. When true and `username` is empty, reads only the LevelDB Local Storage folders listed in the Privacy section and extracts only the `user.username` field. |
| `refreshMinutes` | integer | `15` | Polling interval in minutes. If Duolingo cannot be reached, the last saved data is shown as offline. |
| `showXp` | boolean | `false` | When true, renders Total XP on the bar instead of the streak count. |
| `remindersEnabled` | boolean | `true` | Lesson reminders. |
| `remindHour` | integer | `20` | Reminder hour (0-23). |
| `remindAuto` | boolean | | Learn your usual hour. When absent, it is on only while `remindHour` is 20. |
| `goalXp` | integer | `50` | Daily XP goal, shown in the panel. |
| `reducedMotion` | boolean | `false` | No hops, flips or color transitions. |

---

## Terminal commands

Run any of these with `omarchy-shell user.duolingo run "<command>"`:

| Command | Aliases | What it does |
| :--- | :--- | :--- |
| `practice` | `p`, `learn`, `go` | Open Duolingo and watch for your lesson |
| `later` | `snooze` | Remind me in 30 minutes |
| `skip` | `not-today` | No more reminders today |
| `resume` | `remind` | Turn today's reminders back on |
| `today` | `t`, `now` | Today's progress |
| `history` | `h`, `log` | The last seven days |
| `streak`, `xp` |  | Current streak, total XP |
| `refresh` | `r`, `reload`, `sync` | Ask Duolingo again |
| `username <name>` | `user`, `name`, `u` | Set the Duolingo username |
| `goal <n>` | `target` | Set the daily XP goal, 10 to 1000 |
| `open`, `quit` | `panel`; `q`, `close`, `exit` | Open or close the panel |
| `help` | `?` | List every command |

`later`, `skip` and `resume` need the whole word, so a typo never silences your reminders.

A shortcut made for the old overlay window opens the panel. To add one, in `~/.config/hypr/bindings.lua`:

```lua
o.bind("SUPER + CTRL + G", "Duolingo", "omarchy-shell user.duolingo toggle")
```

---

## IPC Reference

Integrate with custom scripts, Waybar, or polybar:

```bash
omarchy-shell user.duolingo toggle            # Toggle popup panel
omarchy-shell user.duolingo launch            # Launch preferred Duolingo client
omarchy-shell user.duolingo refresh           # Refresh stats from API
omarchy-shell user.duolingo status            # Output single-line text summary
omarchy-shell user.duolingo streak            # Output streak count
omarchy-shell user.duolingo run "<command>"   # Run a command from the table above
```

| Version | Manifest kinds | Entry points |
| :--- | :--- | :--- |
| 1.2.0 | `bar-widget`, `service` | `barWidget`, `service` |
| 1.3.0 | `bar-widget`, `overlay`, `service` | `barWidget`, `overlay`, `service` |
| 2.0.0 to 2.0.2 | `bar-widget`, `service` | `barWidget`, `service` |

---

## Updating

```bash
omarchy plugin update user.duolingo
omarchy restart shell
```

Plugins do not update on their own, and `omarchy update` leaves them as they are. The restart matters: until then, the shell keeps running the previous version. Your settings and history stay.

## Removal

```bash
omarchy plugin remove user.duolingo
```

---

## Privacy

The plugin reads **no** Duolingo credentials, cookies, or tokens. What touches local data:

**Optional local username scan (`autoDetect`, OFF by default)**

- Off by default: enabling the widget never scans anything unless you set `autoDetect: true` (or leave `username` empty **and** explicitly opt in).
- Exact paths scanned (read-only):
  - `~/.config/DL: language lessons/Local Storage/leveldb/*` (Duolingo Desktop app)
  - `~/.config/BraveSoftware/Brave-Browser/Default/Local Storage/leveldb/*`
  - `~/.config/google-chrome/Default/Local Storage/leveldb/*`
  - `~/.config/chromium/Default/Local Storage/leveldb/*`
- Single field extracted: `user.username` from Duolingo's redux state blob. Nothing else is read, stored, or transmitted by the scanner.
- The detected username is passed to the public Duolingo stats endpoint (`duolingo.com/2017-06-30/users?username=<name>`), the same data any browser sees on a public profile.

**Local files the plugin writes**

- `~/.local/state/duolingo/duolingo-cache.json` — normalized public stats (username, streak, XP, courses). Created `0600`.
- `~/.local/state/duolingo/history.json` — daily streak and XP snapshots, the minute each lesson was detected (to learn your usual hour), and today's reminder state. Created `0600`.
- `~/.local/state/duolingo/avatar-*` — a copy of your profile picture, replaced when you change it. Created `0600`.

These files live under your user account with `0600` permissions. Uninstalling the plugin does not delete them; remove `~/.local/state/duolingo/` manually if you want the data gone.

**Network requests**

- The public stats lookup for the configured or detected username, at `www.duolingo.com`.
- Your profile picture, when there is no copy of it yet, from the two hosts Duolingo uses for pictures: `simg-ssl.duolingo.com` and `d3gq3s1iyyx31w.cloudfront.net`. Any other address is ignored and redirects are refused. The download stops at 256 KiB or 10 seconds, and only a PNG or JPEG of up to 1024×1024 pixels is shown. Otherwise you see Duo, and it is tried again at the next refresh.

**What is never sent anywhere**: your learning history, course list, or any file contents.

---

## License

MIT License © 2026 danielxxomg.

## Trademarks

Duolingo® and the Duolingo Owl are trademarks of Duolingo, Inc. This plugin is not affiliated with, endorsed by, or sponsored by Duolingo, Inc. The owl glyph (`assets/duo.svg`) comes from [Simple Icons](https://simpleicons.org) and is used for identification only.
