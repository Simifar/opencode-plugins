# Changelog

## 1.0.0 — 2026-12-28

- Initial public release.
- Desktop top bar with 5-hour, weekly and monthly limits, compact and spread layouts.
- Rich usage tooltip with reset times, pace and 5-hour forecast estimate.
- Limits dialog with forecast, 5-hour history chart, weekly/monthly cards and Console link.
- Configurable alerts at 80%, 95% and 100% plus reset notices, with system notifications.
- Persisted settings: notifications, warning threshold, hide week/month.
- English and Russian Desktop UI; Localized formatting through the host `I18n` service.
- TUI status bar translated to English with `/go-usage`.
- Split pure logic into `gui/core.ts` with unit tests.
