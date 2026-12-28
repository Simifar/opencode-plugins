# Contributing

Thanks for taking a look. Small, focused changes are easiest to review.

## Development

```sh
npm ci
npm run check
npm run pack:dry
```

- `npm run check` runs TypeScript for both GUI plugins and the TUI, all
  `node --test` tests, then `scripts/verify-repo.mjs` (versions, exports,
  stores, locale catalogs, docs and leftover markers).
- Dry-run installers: `pwsh -NoProfile -File ./install.ps1 -DryRun` and
  `bash ./install.sh --dry-run`. CI runs both on Ubuntu and Windows.
- Use `opencode-desktop --live --plugin-dir packages/<package>` to preview a
  plugin against the live local OpenCode service.
- Keep the GUI folder build-free: Desktop loads `plugin.toml`, TypeScript
  modules and `locales/*.json` directly. Do not add runtime dependencies beyond
  the OpenCode SDK without a clear reason.

## Code and copy

- Shared pure logic belongs in `gui/core.ts` (Go Usage) or `gui/logic.ts`,
  `gui/art.ts`, `gui/phrases.ts` (Spark) and should be covered by tests.
- All UI copy belongs in `gui/locales/en.json` and `gui/locales/ru.json` with
  matching keys and `{{placeholders}}`. English is the source language.
- Do not invent usage numbers, prices or model data; render only what the local
  API or host services provide.
- Never read, log or commit secrets. Validate anything received from the usage
  endpoint before rendering or persisting it.

## Releases

1. Update versions in the package `package.json`, `gui/plugin.toml` and
   `CHANGELOG.md`.
2. Merge the release branch through a pull request after CI passes.
3. Tag the merged commit: `go-usage-vX.Y.Z` or `spark-vX.Y.Z`.
4. The `Release` workflow verifies the tag against the package version, runs
   checks, packs the tarball and creates the GitHub release.
