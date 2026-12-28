# Design notes

Both plugins are small, native guests inside OpenCode Desktop. The design goal
is clarity and calm: the host theme supplies color, the plugin adds structure,
one clear accent and a little personality.

## Product truth

- **Primary job:** operate. Usage numbers must be legible at a glance; Spark is a
  companion that stays out of the way but becomes useful when opened.
- **Audience:** developers working in a long-lived desktop window, often at
  night, in dark or light host themes.
- **Tone:** precise for limits, warm and lightly playful for Spark. No fake
  precision, no invented amounts, no hype.

## Visual system

- **Surfaces:** rely on semantic host tokens (`surface-1`, `bg-weak`,
  `border-weak`, `accent-subtle`) instead of fixed palette colors. Semantic
  status colors only for warning/danger/positive states.
- **Typography:** compact UI scale (11–14 px body, 20–26 px for the single
  primary metric). Tabular numerals for all percentages, countdowns and reset
  times. Avoid decorative display fonts inside plugins.
- **Hierarchy:** in Go Usage the 5-hour remaining percentage is the hero. The
  forecast block is secondary, history is supporting evidence, weekly/monthly
  are compact cards, settings are last. In Spark the mascot is the hero; the
  card gives one live status block and one action row.
- **Spacing and shape:** 8 px rhythm inside cards, 12–16 px card padding,
  10–14 px radii, thin 1 px borders. Avoid nested card stacks inside cards.
- **Layout:** components must survive the 480 px tall dialog width. Every flex
  child that contains text gets `minW: 0` and wrapping or truncation. The tall
  dialog body scrolls itself (`maxH: 500`, `scrollY: true`); it is never assumed
  to scroll as a whole.
- **Elevation:** shadow only for floating layers (Spark overlay card, popover).
  Tiles and name plates use subtle borders and the host theme instead of glows.

## Motion

- Motion names a state change: Spark celebrates a completed answer (scale
  1.05 for a moment), reacts to petting, and blinks softly. It never loops
  distracting motion.
- Respect `view.reducedMotion` and `App.ReducedMotion()` for scale, bounce and
  blinking.
- Timed state lives in data, not CSS animation: happy for 3.2 s, poke for 2 s,
  thinking grace 15 s, sleepy after 120 s idle.

## Content and localisation

- English is the source language; Russian ships alongside it in
  `locales/en.json` and `locales/ru.json`. All GUI copy is translated through
  `I18n.T`.
- Spark's phrase catalogue lives in `phrases.ts` with equal counts in both
  languages, deterministic rotation and no real-time random flicker.
- Copy is short, concrete and honest. Forecast copy says "estimate" and explains
  the basis. Empty states explain what will appear and when.
- Do not use long em dashes in Russian copy. Keep button labels as verbs:
  Retry, Refresh, Open in Console, Focus composer, Pet, Hide.

## Accessibility and states

- Interactive controls are real buttons/switches or boxes with `role: "button"`,
  `focusable`, `label` and `help`.
- Every graph has a text `label` and an adjacent legend; every progress bar has
  a label and visible numeric value.
- Loading, error, unavailable, stale-data, alert and empty-history states are
  part of the design, not afterthoughts.
- No color-only meaning: warning/danger states include text and a badge where
  it matters.

## Verification

Each release should pass `npm run check`, package checks, and a live headless
Desktop render (dark and light, 1920×1080 and narrow) before tagging. Screenshots
in `docs/assets` come from live local data, not mock numbers.
