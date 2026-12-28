# Installation guide

Two ways to install: the helper scripts (shortest) or manual `opencode plugin add`
commands. Both install from tagged GitHub releases, not from the moving `main`
branch.

## Requirements

- OpenCode Desktop **2.6.7 or newer** for the GUI plugins, with the `opencode` CLI
  available in `PATH`.
- `git` and network access to GitHub.
- PowerShell 5.1+ for `install.ps1`, or Bash + `curl` for `install.sh`.
- Node.js 22+ and npm only for local development.

## Helper scripts

The scripts resolve the newest published tag for each plugin, run
`opencode plugin add`, and warn if a local plugin folder with the same id already
exists. Use `-DryRun` / `--dry-run` to print commands without changing your
config.

### Windows (PowerShell)

```powershell
irm https://raw.githubusercontent.com/Simifar/opencode-plugins/main/install.ps1 -OutFile install.ps1
.\install.ps1
```

If script execution is blocked by policy:

```powershell
powershell -ExecutionPolicy Bypass -File .\install.ps1
```

Examples:

```powershell
.\install.ps1 -Plugin go
.\install.ps1 -Plugin spark -Version 1.0.0
.\install.ps1 -DryRun
```

### macOS and Linux

```sh
curl -fsSL https://raw.githubusercontent.com/Simifar/opencode-plugins/main/install.sh | bash
```

Pass options through `bash -s --`:

```sh
curl -fsSL https://raw.githubusercontent.com/Simifar/opencode-plugins/main/install.sh | bash -s -- --plugin spark
```

Or download, read, and run it locally:

```sh
curl -fsSL https://raw.githubusercontent.com/Simifar/opencode-plugins/main/install.sh -o install.sh
less install.sh
bash install.sh --plugin both --dry-run
```

### Options

| PowerShell | Bash | Values | Default |
| --- | --- | --- | --- |
| `-Plugin` | `--plugin` | `both`, `go`, `spark` | `both` |
| `-Version` | `--version` | `x.y.z` | newest release |
| `-DryRun` | `--dry-run` | switch | off |

The scripts only call `opencode plugin add` with specs from
`Simifar/opencode-plugins`. They do not edit plugin files or touch secrets.

## Manual install

Replace the tag if you want a specific version (tags are listed in
[Releases](https://github.com/Simifar/opencode-plugins/releases)):

```sh
opencode plugin add "github:Simifar/opencode-plugins#go-usage-v1.0.0::path:packages/opencode-go-usage"
opencode plugin add "github:Simifar/opencode-plugins#spark-v1.0.0::path:packages/opencode-composer-spark"
```

Or edit `opencode.json(c)` yourself:

```jsonc
{
  "plugins": [
    "github:Simifar/opencode-plugins#go-usage-v1.0.0::path:packages/opencode-go-usage",
    "github:Simifar/opencode-plugins#spark-v1.0.0::path:packages/opencode-composer-spark"
  ]
}
```

You can install only one plugin. OpenCode Go Usage also includes the TUI bar;
Spark Pet is Desktop-only.

### Offline or manual tarball

Each release attaches an npm tarball. Extract it and point `plugins` at the
extracted folder using a relative path or `file://` URL, for example:

```jsonc
{
  "plugins": ["./plugins/opencode-go-usage"]
}
```

## Approve and verify

1. Open OpenCode Desktop → **Settings → Extensions → Plugins**.
2. Find **OpenCode Go Usage** and/or **Spark Pet**, review the access summary
   (both request UI and read-only access, with no privileged capabilities), and
   approve.
3. Run `/go-usage` to open the limits dialog. The top bar appears once limits are
   available.
4. Run `/spark` or click the corner mascot to open Spark's card.

Approval is tied to the SHA-256 hash of the plugin files. After updating a
plugin you will be asked to approve the new files and reload it.

## Update

If your `opencode.json(c)` still contains an older exact tag, rerun `install.ps1`
or `install.sh` (or edit the tag in the spec). To see configured entries:

```sh
opencode plugin list
```

Then reload the plugin from **Settings → Extensions → Plugins**. Exact-tag
installs stay on that tag; `opencode plugin update` is useful only if you
configured a moving ref instead of a tag.

## Uninstall

List the configured spec and remove it:

```sh
opencode plugin list
opencode plugin remove "github:Simifar/opencode-plugins#go-usage-v1.0.0::path:packages/opencode-go-usage"
```

Alternatively delete the entry from `plugins` in `opencode.json(c)`, then reload
or restart Desktop. Local folders under `~/.config/opencode/plugins` are loaded
automatically and are not removed by `opencode plugin remove`.

## Troubleshooting

**The plugin asks for approval again after an update.**
Expected: approval is bound to the file hash. Approve the new version and reload.

**Limits show as unavailable or the top bar does not render.**
The usage endpoint requires an active OpenCode Go subscription signed in to the
Console. Click the top bar or run `/go-usage`; the dialog explains whether the
subscription is inactive or the request failed, with a Retry button. No amounts
in money or tokens are shown because the endpoint only returns percentages.

**Both a local copy and an installed release exist.**
Local folders in `~/.config/opencode/plugins/opencode-go-usage` or
`opencode-composer-spark` load automatically alongside the package. Remove the
local folder if you want the released package, or skip installing the package
while developing locally. The install scripts print a warning when they detect
this.

**Spark Pet is missing.**
Spark is hidden automatically on narrow layouts below 768 px, or after you press
**Hide** in her card. Run `/spark` to show her again. She is a Desktop plugin and
does not appear in the terminal UI.

**The TUI bar is missing.**
Only OpenCode Go Usage provides a TUI part. Check that `opencode-go-usage` is in
the plugin list and that the server/TUI has been restarted after installation.

**A newer OpenCode release changed something.**
The GUI plugin API is experimental. The manifests target contract `1.23` and
were tested on OpenCode Desktop 2.6.7. Open an issue with your OpenCode version,
plugin version and a screenshot if possible.

## Local development

```sh
npm ci
npm run check
opencode-desktop --live --plugin-dir packages/opencode-go-usage
opencode-desktop --live --plugin-dir packages/opencode-composer-spark
```

`--plugin-dir` runs one plugin folder for a single launch without installing it.
If other global plugins in `~/.config/opencode/plugins` are awaiting approval,
dismiss their prompt. Build-free GUI folders can also be previewed directly with
`--plugin-dir <folder-of-plugin-folders>`.
