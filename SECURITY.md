# Security

## Reporting a vulnerability

Please do not open a public issue for security problems. Use the repository's
**Security → Report a vulnerability** form (GitHub private vulnerability
reporting) and include affected versions, reproduction steps and impact.

## Security model

- Both plugins are local UI extensions. They do **not** declare privileged
  `plugin.toml` capabilities.
- The only network request is a same-origin `GET /api/experimental/usage/limits`
  sent through OpenCode's `Server.RequestAsync` to the local OpenCode service.
  No external hosts are contacted by the plugins, and no API keys or tokens are
  read or stored by plugin code.
- External links are opened with `System.OpenExternal` only after an explicit
  user click. URLs are validated as clean `http(s)` links before they are
  rendered or opened; other schemes, credentials, whitespace and control
  characters are rejected.
- Persisted data is limited to UI preferences, alert bookkeeping, monthly cycle
  dates and the 5-hour usage history. Nothing is logged to the console.
- The supply chain surface is kept small: runtime dependency `@opencode/plugin`,
  dev-only TypeScript, Node types and TUI type packages for checking, pinned
  lockfile, and GitHub Actions pinned to commit SHAs with read-only default
  permissions.

The GUI plugin API is experimental. Review changes in `gui/` before updating;
plugin approval in OpenCode Desktop is tied to the SHA-256 hash of the plugin
files.

## Dependency audit

At release time `npm audit` reports advisories in transitive dependencies of
the official `@opencode/plugin` 2.6.7 SDK (for example `glob`, `minimatch`,
`parse5` and `tar`), with no upstream fix available in that pinned version.
Plugin code does not call those packages directly. Re-audit when updating the
SDK and before each release.
