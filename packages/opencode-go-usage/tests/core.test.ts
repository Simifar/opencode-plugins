import assert from "node:assert/strict"
import test from "node:test"
import {
  DAY_MS,
  DEFAULT_PREFS,
  MAX_SAMPLES,
  ROLLING_WINDOW_MS,
  chartFor,
  clampWarnPercent,
  forecastFor,
  formatDuration,
  localDayIndex,
  monthStartEstimate,
  normalizePrefs,
  normalizeStoredData,
  parseLimitsBody,
  pressureOf,
  processAlerts,
  recordHistory,
  safeExternalUrl,
  trackMonthlyCycle,
  type DurationWords,
  type Go,
  type Meter,
  type StoredData,
} from "../gui/core.ts"

const words: DurationWords = { now: "now", day: "d", hour: "h", minute: "m" }
const t = (key: string, args?: Record<string, unknown>) =>
  args ? `${key}:${JSON.stringify(args)}` : key

function meter(percent: number, resetsAt: number, limited = false): Meter {
  return { percent, limited, resetsAt }
}

function go(rolling: Meter, weekly = meter(0, rolling.resetsAt + 10 * DAY_MS), monthly = meter(0, rolling.resetsAt + 20 * DAY_MS)): Go {
  return { rolling, weekly, monthly }
}

test("safeExternalUrl accepts only clean http(s) URLs without credentials", () => {
  assert.equal(safeExternalUrl("https://opencode.ai/console/org_1/activity"), "https://opencode.ai/console/org_1/activity")
  assert.equal(safeExternalUrl("  http://localhost:4096/path?x=1  "), "http://localhost:4096/path?x=1")
  assert.equal(safeExternalUrl("javascript:alert(1)"), undefined)
  assert.equal(safeExternalUrl("https://user:pass@example.com"), undefined)
  assert.equal(safeExternalUrl("https://example.com/a b"), undefined)
  assert.equal(safeExternalUrl("https://example.com/\nnext"), undefined)
  assert.equal(safeExternalUrl(`https://example.com/${"a".repeat(2100)}`), undefined)
  assert.equal(safeExternalUrl(undefined), undefined)
})

test("parseLimitsBody validates meters and strips unsafe workspace fields", () => {
  const resetsAt = 1_800_000_000_000
  const parsed = parseLimitsBody({
    data: {
      workspace: { id: 42, name: "  Personal  ", usageURL: "javascript:alert(1)" },
      go: {
        rolling: { percent: 12.6, limited: false, resetsAt },
        weekly: { percent: 140, limited: false, resetsAt: resetsAt + DAY_MS },
        monthly: { percent: 9, limited: true, resetsAt: resetsAt + 20 * DAY_MS },
      },
      budgets: [{ secret: true }],
    },
  })
  assert.ok(parsed?.go)
  assert.equal(parsed.go.rolling.percent, 13)
  assert.equal(parsed.go.weekly.percent, 100)
  assert.equal(parsed.go.monthly.percent, 9)
  assert.equal(parsed.workspace?.name, "Personal")
  assert.equal(parsed.workspace?.id, undefined)
  assert.equal(parsed.workspace?.usageURL, undefined)
  assert.equal("budgets" in parsed, false)
})

test("parseLimitsBody rejects malformed payloads and incomplete Go data", () => {
  assert.equal(parseLimitsBody(undefined), undefined)
  assert.equal(parseLimitsBody({ data: null }), undefined)
  const partial = parseLimitsBody({ data: { go: { rolling: { percent: 10, resetsAt: 0 } } } })
  assert.equal(partial?.go, undefined)
  const noGo = parseLimitsBody({ data: { workspace: { name: "Work" } } })
  assert.equal(noGo?.go, undefined)
  assert.equal(noGo?.workspace?.name, "Work")
})

test("preference normalization clamps thresholds", () => {
  assert.equal(clampWarnPercent(undefined), 75)
  assert.equal(clampWarnPercent(54), 60)
  assert.equal(clampWarnPercent(77), 75)
  assert.equal(clampWarnPercent(91), 90)
  assert.deepEqual(normalizePrefs({ alerts: false, warnPercent: 100 }), {
    alerts: false,
    warnPercent: 90,
    hideSecondary: false,
  })
  assert.deepEqual(DEFAULT_PREFS, { alerts: true, warnPercent: 75, hideSecondary: false })
})

test("pressure thresholds follow the warning preference", () => {
  assert.equal(pressureOf(undefined, 75), "normal")
  assert.equal(pressureOf(meter(74, 1), 75), "normal")
  assert.equal(pressureOf(meter(75, 1), 75), "warning")
  assert.equal(pressureOf(meter(99, 1, true), 75), "error")
  assert.equal(pressureOf(meter(100, 1), 75), "error")
})

test("duration formatting switches units and handles the reset moment", () => {
  assert.equal(formatDuration(0, words), "now")
  assert.equal(formatDuration(30_000, words), "1m")
  assert.equal(formatDuration(3 * 60 * 60 * 1000 + 5 * 60 * 1000, words), "3h 5m")
  assert.equal(formatDuration(2 * DAY_MS + 60 * 60 * 1000, words), "2d 1h")
})

test("forecast detects early, below, steady and above pace", () => {
  const resetsAt = 1_800_000_000_000
  const start = resetsAt - ROLLING_WINDOW_MS
  const data: StoredData = {}
  const at = (fraction: number) => start + ROLLING_WINDOW_MS * fraction

  const early = forecastFor("rolling", meter(0, resetsAt), at(0.01), 75, data, 0, words)
  assert.equal(early.pace, "early")
  assert.equal(early.exhaustAt, null)

  const below = forecastFor("rolling", meter(10, resetsAt), at(0.5), 75, data, 0, words)
  assert.equal(below.pace, "below")
  assert.equal(below.exhaustAt, null)

  const steady = forecastFor("rolling", meter(50, resetsAt), at(0.5), 75, data, 0, words)
  assert.equal(steady.pace, "steady")

  const above = forecastFor("rolling", meter(78, resetsAt), at(0.5), 75, data, 0, words)
  assert.equal(above.pace, "above")
  assert.ok(above.exhaustAt !== null && above.exhaustAt < resetsAt && above.exhaustAt > at(0.5))
  assert.equal(above.pressure, "warning")
})

test("monthly bounds use the learned billing cycle and fall back to calendar month", () => {
  const resetsAt = Date.UTC(2027, 1, 15, 12, 0, 0)
  const data: StoredData = { monthlyResetsAt: Date.UTC(2027, 0, 15, 12, 0, 0), monthlyCycleMs: 31 * DAY_MS }
  assert.equal(trackMonthlyCycle(data, resetsAt), true)
  assert.equal(data.monthlyCycleMs, 31 * DAY_MS)
  const forecast = forecastFor("monthly", meter(20, resetsAt), Date.UTC(2027, 1, 1, 12, 0, 0), 75, data, 0, words)
  assert.equal(forecast.start, resetsAt - 31 * DAY_MS)
  const estimate = monthStartEstimate(resetsAt, 0)
  assert.equal(estimate, Date.UTC(2027, 0, 15, 12, 0, 0))
  assert.equal(localDayIndex(resetsAt + 3 * 60 * 60 * 1000, 3 * 3600), localDayIndex(resetsAt, 0))
})

test("trackMonthlyCycle ignores resets outside a plausible monthly range", () => {
  const data: StoredData = { monthlyResetsAt: 1000, monthlyCycleMs: 30 * DAY_MS }
  assert.equal(trackMonthlyCycle(data, 1000), false)
  trackMonthlyCycle(data, 1000 + 10 * DAY_MS)
  assert.equal(data.monthlyCycleMs, undefined)
  assert.equal(data.monthlyResetsAt, 1000 + 10 * DAY_MS)
})

test("alerts seed silently, fire once per threshold and report reset notices", () => {
  const resetsAt = 1_800_000_000_000
  const seeded = processAlerts(go(meter(50, resetsAt)), resetsAt - 1000, {}, true)
  assert.equal(seeded.dirty, true)
  assert.equal(seeded.events.length, 0)
  assert.deepEqual(seeded.alerts.rolling?.reached, [])

  const fire = processAlerts(go(meter(81, resetsAt), meter(10, resetsAt + 1000), meter(10, resetsAt + 2000)), resetsAt - 500, seeded.alerts, true)
  assert.equal(fire.dirty, true)
  assert.deepEqual(fire.events, [{ kind: "threshold", key: "rolling", threshold: 80, meter: meter(81, resetsAt) }])

  const again = processAlerts(go(meter(82, resetsAt), meter(10, resetsAt + 1000), meter(10, resetsAt + 2000)), resetsAt - 400, fire.alerts, true)
  assert.equal(again.events.length, 0)
  assert.equal(again.dirty, true)

  const jump = processAlerts(go(meter(99, resetsAt), meter(10, resetsAt + 1000), meter(10, resetsAt + 2000)), resetsAt - 300, again.alerts, true)
  assert.equal(jump.events.length, 1)
  assert.equal(jump.events[0]?.kind === "threshold" && jump.events[0]?.threshold, 95)

  const newWindow = resetsAt + 60_000
  const reset = processAlerts(
    go(meter(1, newWindow), meter(10, resetsAt + 1000), meter(10, resetsAt + 2000)),
    resetsAt + 5 * 60_000,
    jump.alerts,
    true,
  )
  assert.equal(reset.events.length, 1)
  assert.equal(reset.events[0]?.kind, "reset")
  assert.equal(reset.events[0]?.key, "rolling")
  assert.equal(reset.events[0]?.kind === "reset" && reset.events[0]?.previousResetsAt, resetsAt)

  const quiet = processAlerts(
    go(meter(1, newWindow), meter(10, resetsAt + 1000), meter(10, resetsAt + 2000)),
    resetsAt + 5 * 60_000,
    seeded.alerts,
    false,
  )
  assert.equal(quiet.events.length, 0)
})

test("reset notices are skipped outside the window and when nothing was spent", () => {
  const resetsAt = 1_800_000_000_000
  const seeded = processAlerts(go(meter(50, resetsAt)), resetsAt - 1000, {}, true).alerts
  const late = processAlerts(go(meter(1, resetsAt + 1), meter(0, resetsAt + 2), meter(0, resetsAt + 3)), resetsAt + 30 * 60_000, seeded, true)
  assert.equal(late.events.length, 0)
  const spent = processAlerts(go(meter(0, resetsAt)), resetsAt - 1000, {}, true).alerts
  const zero = processAlerts(go(meter(0, resetsAt + 1), meter(0, resetsAt + 2), meter(0, resetsAt + 3)), resetsAt + 60_000, spent, true)
  assert.equal(zero.events.length, 0)
})

test("history keeps samples, deduplicates stable readings and builds a chart", () => {
  const resetsAt = 1_800_000_000_000
  const start = resetsAt - ROLLING_WINDOW_MS
  const first = recordHistory(undefined, meter(5, resetsAt), start)
  assert.equal(first.dirty, true)
  assert.equal(first.history?.samples.length, 1)

  const duplicate = recordHistory(first.history, meter(5, resetsAt), start + 10_000)
  assert.equal(duplicate.dirty, false)
  assert.equal(duplicate.history?.samples.length, 1)

  const second = recordHistory(first.history, meter(8, resetsAt), start + 60_000)
  assert.equal(second.dirty, true)
  assert.equal(second.history?.samples.length, 2)
  const chart = chartFor(second.history, meter(8, resetsAt), start + 2 * 60 * 60 * 1000)
  assert.ok(chart)
  assert.equal(chart.actual.length, 32)
  assert.equal(chart.pace.length, 32)
  assert.equal(chart.elapsedPct, 40)
  assert.equal(chartFor(second.history, meter(8, resetsAt + 1), start + 3_600_000), null)
  assert.equal(chartFor(second.history, meter(8, resetsAt), start + 20_000), null)
})

test("history trims beyond the sample cap and drops old windows", () => {
  const resetsAt = 1_800_000_000_000
  const start = resetsAt - ROLLING_WINDOW_MS
  const samples = Array.from({ length: MAX_SAMPLES + 10 }, (_, index) => ({ at: start + index * 60_000, used: 1 }))
  const trimmed = recordHistory({ resetsAt, samples }, meter(2, resetsAt), start + (MAX_SAMPLES + 10) * 60_000)
  assert.ok(trimmed.history)
  assert.equal(trimmed.history.samples.length, MAX_SAMPLES)
  const nextWindow = recordHistory(trimmed.history, meter(1, resetsAt + 1), resetsAt + 60_000)
  assert.equal(nextWindow.history?.samples.length, 1)
})

test("stored data normalization drops corrupt entries", () => {
  const normalized = normalizeStoredData({
    alerts: { rolling: { resetsAt: 123, reached: [80, "x" as unknown as number], used: 130 } },
    history: { resetsAt: 99, samples: [{ at: 1, used: 3 }, { at: Number.NaN, used: 4 }] },
    monthlyResetsAt: -1,
    monthlyCycleMs: DAY_MS,
  })
  assert.deepEqual(normalized.alerts?.rolling, { resetsAt: 123, reached: [80], used: 100 })
  assert.equal(normalized.history?.samples.length, 1)
  assert.equal(normalized.monthlyResetsAt, undefined)
  assert.equal(normalized.monthlyCycleMs, DAY_MS)
  assert.equal(t("x", { a: 1 }), 'x:{"a":1}')
})
