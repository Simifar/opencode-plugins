# Roadmap

A working plan, not a promise of dates. Items marked **Discovery** need checking
against current OpenCode APIs and real usage before implementation.

## Product direction

Make both plugins feel like one small, trustworthy toolkit: quiet when you are
working, honest about what the API actually reports, and easy to install,
understand and remove. The plugins should stay local-first, avoid privileged
capabilities, and never invent spend or model data.

## v1.1 — daily usability

### OpenCode Go Usage

- **Settings page in host Settings.** Mirror the dialog settings through
  `AddSettingsPage` so notifications, warning threshold and top-bar layout can
  be changed without opening limits. Reuse the existing `go-usage.prefs` store.
- **History controls.** Clear collected samples, show the sampling interval, and
  make the empty-chart explanation actionable.
- **Better narrow layout.** Test 680–1000 px windows with real long localized
  strings and tune the top-bar breakpoints and tooltip width.
- **More pacing context.** Label the forecast confidence ("early", "steady",
  "above") clearly and add a compact legend for what the two chart lines mean.
- **Alert delivery feedback.** After toggling notifications, show a non-blocking
  confirmation toast and explain that system notifications appear only while the
  window is unfocused.

### Spark Pet

- **Context-aware lines.** Add phrase buckets that react to real state already
  available: long idle, repeated errors, first run of the day, waiting for
  permission, exhausted limit. Keep the catalogue deterministic and translatable.
- **Small-window positioning.** Discovery: confirm whether window bounds are
  reliably available without extra capabilities; otherwise add a compact 64 px
  mode or remember a user-chosen corner.
- **More useful quick actions.** Discovery: verify host commands that let Spark
  open a new session, switch panel or copy the last answer without requesting
  `server-write`.
- **Preferences.** A small card toggle for reduced motion and a "quiet while
  focused" option in addition to Hide.

## v1.2 — shared platform

- **One usage poller.** When both plugins are installed, let Go Usage publish its
  parsed limits through a plugin contract and have Spark consume it, falling back
  to its own request only when Go Usage is absent. Discovery: confirm contract
  visibility across window halves and hot reload.
- **Shared formatting and validation helpers.** If a tiny internal package reduces
  drift between the two plugins, split only the genuinely identical parts; keep
  both packages independently installable.
- **More locales.** Add catalogs (`de`, `es`, `zh`, etc.) for the GUI strings and
  Spark phrases. Keep English as the fallback and test placeholder parity.
- **TUI parity.** Check whether the TUI plugin API exposes localization; if so,
  move the English TUI strings into the same catalog workflow.

## Distribution and release engineering

- **npm trusted publishing.** Move beyond GitHub tag installs when ready:
  publish both packages to npm with provenance, then document the shorter
  `opencode plugin add opencode-go-usage` form. Keep the GitHub release tarballs.
- **Update UX.** Add a short "what changed" note to release notes and links to
  compare tags. Explore an in-plugin update indicator only if the host exposes a
  safe version and package identity API.
- **Release validation.** Add manifest schema validation, visual smoke snapshots
  and an installed-package smoke test in CI. The current pipeline runs typecheck,
  28 unit tests, package checks and an install-script dry run.
- **Signed artifacts and SBOM.** Generate release checksums and a CycloneDX SBOM
  in the release workflow once dependency advisories are clean.
- **Repository presentation.** Keep README screenshots current, publish a small
  documentation page or GitHub Pages landing page, and add short demo recordings
  for the dialog, alerts and Spark moods.

## Reliability and security

- Re-audit transitive advisories in `@opencode/plugin` on every SDK update; the
  current advisories are documented in [SECURITY.md](../SECURITY.md).
- Add tests for forecast wording, reset notices around DST changes and malformed
  locale catalogs.
- Keep capabilities empty. Any feature that needs `network`, `windows`,
  `clipboard-read` or `server-write` must justify the permission in the PR and
  docs first.

## Explicit non-goals for now

- Showing fictional money amounts or token budgets not returned by the API.
- Telemetry, accounts or remote sync.
- Auto-modifying `opencode.json(c)` or deleting local plugin folders without the
  user asking.
