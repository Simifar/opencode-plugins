# OpenCode plugins by Simifar

[![CI](https://github.com/Simifar/opencode-plugins/actions/workflows/ci.yml/badge.svg)](https://github.com/Simifar/opencode-plugins/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

Two focused plugins for OpenCode, built for OpenCode Desktop 2.6.7 (GUI contract `1.23`)
and the TUI. English is the default UI language; Russian is included.

![OpenCode Go Usage and Spark Pet](docs/assets/overview.png)

## Plugins

| Plugin | What it does | Package |
| --- | --- | --- |
| **OpenCode Go Usage** | 5-hour, weekly and monthly Go limits in the top bar, with pace forecasts, history chart, limit alerts, a settings dialog and a TUI bar. | [`packages/opencode-go-usage`](packages/opencode-go-usage) |
| **Spark Pet** | A small desk companion in the corner of Desktop that reacts to typing and answers, shows live Go status and gives you quick actions. | [`packages/opencode-composer-spark`](packages/opencode-composer-spark) |

## Install

Requires [OpenCode](https://opencode.ai) and Node.js 22 or newer. Install a package
from a release tag (use the latest tag from [Releases](https://github.com/Simifar/opencode-plugins/releases)):

```sh
opencode plugin add "github:Simifar/opencode-plugins#go-usage-v1.0.0::path:packages/opencode-go-usage"
opencode plugin add "github:Simifar/opencode-plugins#spark-v1.0.0::path:packages/opencode-composer-spark"
```

Or add them to `opencode.json(c)`:

```jsonc
{
  "plugins": [
    "github:Simifar/opencode-plugins#go-usage-v1.0.0::path:packages/opencode-go-usage",
    "github:Simifar/opencode-plugins#spark-v1.0.0::path:packages/opencode-composer-spark"
  ]
}
```

On OpenCode Desktop, approve the plugin once and use **Settings → Extensions → Plugins**
to reload after updates. Approval is tied to the SHA-256 hash of the plugin files.

Pinning an exact tag is recommended. For automatic updates, point at a branch or
range instead of a tag.

## Commands

| Command | Where | Action |
| --- | --- | --- |
| `/go-usage` | Desktop and TUI | Open the Go limits dialog or toast |
| `/spark` | Desktop | Show Spark or open the pet card |

## Privacy and security

- No privileged capabilities are requested in either `plugin.toml`.
- The only request is a local `GET /api/experimental/usage/limits` through
  OpenCode's server client. No data leaves your machine.
- External links open only on click, and only after URL validation.
- Payloads from the usage endpoint are validated before rendering or persisting.
- See [SECURITY.md](SECURITY.md) for the full model and reporting instructions.

## Development

```sh
npm ci
npm run check       # typecheck both plugins and the TUI, run unit tests
npm run pack:dry    # inspect package contents
```

Preview against a live local OpenCode service without installing:

```sh
opencode-desktop --live --plugin-dir packages/opencode-go-usage
# in a second terminal
opencode-desktop --live --plugin-dir packages/opencode-composer-spark
```

The GUI folder is loaded directly by Desktop without a build step. Pure logic,
localization catalogs, canvas art and phrase catalogs are covered by `node --test`.

## Compatibility

Built and visually verified against OpenCode Desktop `2.6.7` on Windows. The GUI
plugin API is experimental and can change between OpenCode releases; the
manifests target contract `1.23`. The TUI bar targets the OpenCode `2.6.x` TUI
plugin API. Please open an issue with your OpenCode version if a newer release
breaks compatibility.

## Repository layout

```text
packages/
  opencode-go-usage/
    gui/          plugin.toml, init.ts, core.ts, locales, tsconfig
    tui/          tui.tsx
    tests/        pure-logic, locale and catalog tests
  opencode-composer-spark/
    gui/          plugin.toml, init.ts, art.ts, logic.ts, phrases.ts, locales
    tests/        mood, usage parsing, art and phrase tests
docs/assets/      screenshots used in the READMEs
.github/workflows CI and tag-based releases
```

## License

[MIT](LICENSE) © Simifar
