# OpenCode Go Usage

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](../../LICENSE)

Shows OpenCode Go subscription limits in the OpenCode top bar and TUI, with pace
forecasts, a 5-hour history chart, limit alerts and a settings dialog.

![OpenCode Go Usage dialog](https://raw.githubusercontent.com/Simifar/opencode-plugins/main/docs/assets/go-usage-dialog.png)

## Features

- **Top bar** for 5-hour, weekly and monthly limits. Adapts from a compact
  indicator to a full-width spread; week and month can be hidden.
- **Rich tooltip** with spent/left percentages, absolute reset time, pace and a
  5-hour forecast.
- **Dialog** with a primary 5-hour card, pace estimate, history chart,
  weekly/monthly cards, settings and a Console link.
- **Alerts** at 80%, 95% and 100% once per window, plus a reset notice. Shown as
  an in-app toast and a system notification when the window is unfocused.
- **Settings** persisted with `Store`: notifications, warning threshold
  (60–90%) and whether to show week/month in the top bar.
- **TUI bar** for terminal users with `/go-usage`.
- **English and Russian** Desktop UI. The TUI is English.

All forecasts and pace lines are estimates based on elapsed window time and
current usage; they are labelled as estimates in the UI.

## Install

```sh
opencode plugin add "github:Simifar/opencode-plugins#go-usage-v1.0.0::path:packages/opencode-go-usage"
```

Or add to `opencode.json(c)`:

```jsonc
{
  "plugins": ["github:Simifar/opencode-plugins#go-usage-v1.0.0::path:packages/opencode-go-usage"]
}
```

Use the one-command installer or read the full [installation guide](https://github.com/Simifar/opencode-plugins/blob/main/docs/INSTALL.md).
On Desktop, approve the plugin once and reload it from **Settings → Extensions →
Plugins** after updates. Run `/go-usage` or click the top bar to open details.

## Data and privacy

The plugin calls only `GET /api/experimental/usage/limits` on the local OpenCode
service via `Server.RequestAsync` (or the TUI usage client). The response is
validated: meters must have finite percentages and positive reset times, and
Console links must be clean `http(s)` URLs; the link opens only on click.

Persisted stores:

| Store | Contents |
| --- | --- |
| `go-usage.prefs` | notification toggle, warning threshold, hide week/month |
| `go-usage.data` | alert state per window, 5-hour samples (max 360), learned monthly cycle |

Limits from the endpoint are percentages only; the plugin never displays rubles,
dollars or token counts it does not have. No privileged capabilities are
declared.

## Compatibility

OpenCode Desktop `2.6.7`, GUI contract `1.23`; TUI plugin API `2.6.x`.
The GUI API is experimental and may change in later OpenCode releases.

## Development

From the repository root:

```sh
npm ci
npm run check
npm run pack:dry
opencode-desktop --live --plugin-dir packages/opencode-go-usage
```

`gui/core.ts` contains the pure logic (payload validation, forecasts, alert
planning, history sampling); `gui/init.ts` is the UI and state wiring.
`tui/tui.tsx` is checked by `tsc -p tsconfig.tui.json`.
