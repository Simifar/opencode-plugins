# OpenCode plugins by Simifar

[![CI](https://github.com/Simifar/opencode-plugins/actions/workflows/ci.yml/badge.svg)](https://github.com/Simifar/opencode-plugins/actions/workflows/ci.yml)
[![Latest release](https://img.shields.io/badge/release-v1.0.0-2f6feb)](https://github.com/Simifar/opencode-plugins/releases)
[![OpenCode Desktop 2.6.7](https://img.shields.io/badge/OpenCode%20Desktop-2.6.7-4b5563)](#compatibility)
[![License: MIT](https://img.shields.io/badge/License-MIT-16a34a)](LICENSE)

![OpenCode plugins: Go Usage and Spark Pet](docs/assets/banner.png)

Two small plugins for [OpenCode](https://opencode.ai): a precise limits monitor
for OpenCode Go and a warm little desk companion that is actually useful.

- **OpenCode Go Usage** puts your 5-hour, weekly and monthly Go limits in the top
  bar, adds pace forecasts, a history chart, alerts and a settings dialog, and
  includes a TUI bar.
- **Spark Pet** lives in the corner of OpenCode Desktop, reacts to typing,
  thinking and answers, and opens a compact card with live Go status, model,
  session and quick actions.

English is the default UI language; Russian ships alongside it.

## Quick start

Requires the `opencode` CLI in `PATH` and OpenCode Desktop 2.6.7+ for the GUI
plugins.

**Windows (PowerShell):**

```powershell
irm https://raw.githubusercontent.com/Simifar/opencode-plugins/main/install.ps1 -OutFile install.ps1
.\install.ps1
```

**macOS / Linux:**

```sh
curl -fsSL https://raw.githubusercontent.com/Simifar/opencode-plugins/main/install.sh | bash
```

Both scripts install the latest tagged release of both plugins, warn about local
copies with the same id, and support `go`, `spark`, a pinned version and a dry
run. See [Installation guide](docs/INSTALL.md) for flags, updates, uninstall and
troubleshooting.

Prefer doing it by hand? Install from tags directly:

```sh
opencode plugin add "github:Simifar/opencode-plugins#go-usage-v1.0.0::path:packages/opencode-go-usage"
opencode plugin add "github:Simifar/opencode-plugins#spark-v1.0.0::path:packages/opencode-composer-spark"
```

Then open **Settings → Extensions → Plugins**, approve and reload. Approval is
tied to the SHA-256 hash of the plugin files. Run `/go-usage` and `/spark` to
open each plugin.

## What you get

![OpenCode Go Usage and Spark Pet, live desktop render](docs/assets/overview.png)

### OpenCode Go Usage

| Area | Details |
| --- | --- |
| Top bar | 5-hour, weekly and monthly meters with compact, full and spread layouts; week/month can be hidden. |
| Rich tooltip | Spent/left percentages, absolute reset times, pace and 5-hour forecast estimate. |
| Dialog | Primary 5-hour card, pace estimate, 5-hour history chart, weekly/monthly cards, Console link. |
| Alerts | 80%, 95% and 100% once per limit window, plus a reset notice. Toast plus system notification when unfocused. |
| Settings | Notifications, warning threshold (60–90%), hide week/month. Stored with `Store`. |
| TUI | Top status bar and `/go-usage`. |
| Commands | `/go-usage` |

![OpenCode Go Usage dialog](docs/assets/go-usage-dialog.png)

### Spark Pet

| Area | Details |
| --- | --- |
| Mascot | Layered canvas artwork with gradients, glow, blush and quiet blinking. Seven moods driven by real composer, session and limit state. |
| Lines | 150 English and 150 Russian phrases with deterministic rotation. |
| Card | Live Go 5-hour limit with bar and reset countdown, weekly/monthly summary, current model and session state. |
| Actions | Focus composer, open Console limits page, pet, hide. Bring her back with `/spark`. |
| Behaviour | Reduced-motion support, automatic hiding below 768 px, local-only data. |

## Commands

| Command | Where | Action |
| --- | --- | --- |
| `/go-usage` | Desktop and TUI | Open the Go limits dialog or toast |
| `/spark` | Desktop | Show Spark or open her card |

## Compatibility

Built and visually verified against OpenCode Desktop `2.6.7` on Windows, GUI
contract `1.23`. The TUI bar targets OpenCode `2.6.x`. The GUI plugin API is
experimental and may change between OpenCode releases; open an issue with your
version and a screenshot if a newer release breaks something. See
[Installation guide](docs/INSTALL.md#troubleshooting).

## Privacy and security

- No privileged capabilities are declared in either `plugin.toml`.
- The only request is a local `GET /api/experimental/usage/limits` via OpenCode's
  server client. No data leaves your machine.
- Usage payloads are validated before rendering or persisting. Console links
  must be clean `http(s)` URLs and open only after an explicit click.
- Persisted state is limited to UI preferences, alert bookkeeping and 5-hour
  history. Nothing is logged.
- See [SECURITY.md](SECURITY.md) and [docs/DESIGN.md](docs/DESIGN.md).

## Repository guide

| Document | Purpose |
| --- | --- |
| [docs/INSTALL.md](docs/INSTALL.md) | Install, update, uninstall, local preview, troubleshooting |
| [docs/ROADMAP.md](docs/ROADMAP.md) | Where the plugins go next |
| [docs/DESIGN.md](docs/DESIGN.md) | Visual system, motion, copy and accessibility rules |
| [CONTRIBUTING.md](CONTRIBUTING.md) | Development workflow and release process |
| [SECURITY.md](SECURITY.md) | Security model, audit notes and reporting |
| [CHANGELOG — Go Usage](packages/opencode-go-usage/CHANGELOG.md) | Package release history |
| [CHANGELOG — Spark Pet](packages/opencode-composer-spark/CHANGELOG.md) | Package release history |

```text
packages/
  opencode-go-usage/
    gui/          plugin.toml, init.ts, core.ts, locales, tsconfig
    tui/          tui.tsx
    tests/        pure logic, locale and key-scan tests
  opencode-composer-spark/
    gui/          plugin.toml, init.ts, art.ts, logic.ts, phrases.ts, locales
    tests/        mood, parsing, art, phrase and locale tests
install.ps1/.sh   one-command installers for tagged releases
scripts/          repository invariant checks
docs/             install, roadmap, design notes and screenshots
```

## Development

```sh
npm ci
npm run check       # typecheck GUI + TUI, unit tests, repository checks
npm run pack:dry    # inspect package contents
opencode-desktop --live --plugin-dir packages/opencode-go-usage
opencode-desktop --live --plugin-dir packages/opencode-composer-spark
```

The GUI folder is loaded directly by Desktop without a build step. Pure logic,
localization catalogs, canvas art and phrase catalogs are covered by
`node --test`. CI also dry-runs both installers on Ubuntu and Windows.

## License

[MIT](LICENSE) © Simifar
