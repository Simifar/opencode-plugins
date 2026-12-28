# Spark Pet

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](../../LICENSE)

Spark is a small desk companion for OpenCode Desktop. She lives in the corner of
the window, reacts to what you are doing, and opens a compact card with live Go
status and quick actions.

![Spark Pet](https://raw.githubusercontent.com/Simifar/opencode-plugins/main/docs/assets/overview.png)

## Features

- **Seven moods** driven by real app state: around, listening while you type,
  thinking while a turn runs, delighted after an answer, waiting when the session
  needs your reply, worried when the 5-hour Go limit is high, and dozing when
  things are quiet.
- **Rich textured artwork** drawn with `ui.canvas`: layered gradients, glow,
  rim light, soft blush, mood markers and a quiet blink.
- **Plenty of lines**: 150 English and 150 Russian phrases, with deterministic
  rotation so clicks and petting keep changing the line.
- **Practical card** on click: live Go 5-hour limit with bar and reset countdown,
  weekly and monthly summary, current model and session state.
- **Quick actions**: focus the composer, open the OpenCode Console limits page,
  pet Spark, or hide her from the corner. Bring her back with `/spark`.
- **Respectful motion**: blinking and bounce turn off under reduced motion.
- **Small-window control**: hidden automatically on narrow layouts below 768 px;
  on other small windows use **Hide** in the card and bring Spark back with `/spark`.

## Install

```sh
opencode plugin add "github:Simifar/opencode-plugins#spark-v1.0.0::path:packages/opencode-composer-spark"
```

Or add to `opencode.json(c)`:

```jsonc
{
  "plugins": ["github:Simifar/opencode-plugins#spark-v1.0.0::path:packages/opencode-composer-spark"]
}
```

Use the one-command installer or read the full [installation guide](https://github.com/Simifar/opencode-plugins/blob/main/docs/INSTALL.md).
On Desktop, approve the plugin once and reload it from **Settings → Extensions →
Plugins** after updates. Click Spark to open her card, or run `/spark` from the
command palette. Use **Hide** in the card to dismiss her; `/spark` brings her
back.

## Data and privacy

The plugin reads only local UI state (composer text, model, session status) and
calls `GET /api/experimental/usage/limits` on the local OpenCode service. The
usage payload is validated, and Console links are clean `http(s)` URLs opened
only on click. The single persisted store is `spark.prefs`, which remembers
whether the pet is hidden. No privileged capabilities are declared.

## Compatibility

OpenCode Desktop `2.6.7`, GUI contract `1.23`. The GUI API is experimental and
may change in later OpenCode releases.

## Development

From the repository root:

```sh
npm ci
npm run check
npm run pack:dry
opencode-desktop --live --plugin-dir packages/opencode-composer-spark
```

`gui/art.ts` is the canvas mascot, `gui/phrases.ts` holds both phrase catalogs,
`gui/logic.ts` contains pure mood/usage logic, and `gui/init.ts` wires the slot,
popover and events.
