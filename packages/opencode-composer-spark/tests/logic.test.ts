import assert from "node:assert/strict"
import test from "node:test"
import {
  HAPPY_MS,
  IDLE_AFTER_MS,
  POKE_MS,
  WORRY_PERCENT,
  formatTimeLeft,
  moodFor,
  parseUsage,
  pressureColor,
  pressureTone,
  resetLabel,
  safeExternalUrl,
  usageSignature,
  type Meter,
  type MoodInput,
  type TimeWords,
} from "../gui/logic.ts"

const base: MoodInput = {
  at: 1_000_000,
  happyUntil: 0,
  pokeUntil: 0,
  thinkingUntil: 0,
  lastActivityAt: 1_000_000,
  text: "",
}

const meter = (used: number, resetsAt = 2_000_000, limited = false): Meter => ({ used, limited, resetsAt })
const words: TimeWords = { now: "now", soon: "resetting soon", inPrefix: "resets in", day: "d", hour: "h", minute: "m" }

test("safeExternalUrl rejects unsafe and malformed links", () => {
  assert.equal(safeExternalUrl("https://opencode.ai/console/org_1/activity"), "https://opencode.ai/console/org_1/activity")
  assert.equal(safeExternalUrl("http://localhost:4096"), "http://localhost:4096")
  assert.equal(safeExternalUrl("javascript:alert(1)"), undefined)
  assert.equal(safeExternalUrl("https://user@example.com"), undefined)
  assert.equal(safeExternalUrl("https://example.com/a b"), undefined)
  assert.equal(safeExternalUrl("data:text/html,hi"), undefined)
  assert.equal(safeExternalUrl("https://example.com/\n"), undefined)
})

test("parseUsage validates meters and workspace fields", () => {
  const parsed = parseUsage({
    data: {
      workspace: { name: "  Personal  ", usageURL: "https://opencode.ai/console/org_1/activity" },
      go: {
        rolling: { percent: 41.4, limited: false, resetsAt: 123 },
        weekly: { percent: 90, limited: false, resetsAt: 456 },
        monthly: { percent: 3, limited: true, resetsAt: 789 },
      },
    },
  })
  assert.deepEqual(parsed?.rolling, { used: 41, limited: false, resetsAt: 123 })
  assert.deepEqual(parsed?.monthly, { used: 100, limited: true, resetsAt: 789 })
  assert.equal(parsed?.workspaceName, "Personal")
  assert.equal(parsed?.usageURL, "https://opencode.ai/console/org_1/activity")
  assert.equal(parseUsage({ data: { go: {} } }), undefined)
  assert.equal(parseUsage(undefined), undefined)
  assert.equal(parseUsage({ data: { workspace: { name: "x" }, go: { rolling: { percent: 1, resetsAt: 0 } } } })?.rolling, undefined)
})

test("usageSignature changes with meters, URL and workspace", () => {
  const first = { rolling: meter(1), usageURL: "https://opencode.ai/a" }
  assert.equal(usageSignature(first), usageSignature({ ...first, rolling: { ...first.rolling! } }))
  assert.notEqual(usageSignature(first), usageSignature({ ...first, rolling: meter(2) }))
  assert.notEqual(usageSignature(first), usageSignature({ ...first, usageURL: "https://opencode.ai/b" }))
  assert.equal(usageSignature(undefined), "")
})

test("mood priority follows celebration, waiting, work, typing, worry, sleep, idle", () => {
  assert.equal(moodFor({ ...base, happyUntil: base.at + HAPPY_MS, sessionStatus: "waiting-question" }), "happy")
  assert.equal(moodFor({ ...base, pokeUntil: base.at + POKE_MS, text: "hello" }), "happy")
  assert.equal(moodFor({ ...base, sessionStatus: "waiting-permission", text: "hello" }), "waiting")
  assert.equal(moodFor({ ...base, sessionStatus: "waiting-question", sessionBusy: true }), "waiting")
  assert.equal(moodFor({ ...base, sessionBusy: true, text: "hello" }), "thinking")
  assert.equal(moodFor({ ...base, sessionStatus: "busy", text: "hello" }), "thinking")
  assert.equal(moodFor({ ...base, thinkingUntil: base.at + 1, text: "hello" }), "thinking")
  assert.equal(moodFor({ ...base, text: "  hello  ", rolling: meter(95) }), "listening")
  assert.equal(moodFor({ ...base, rolling: meter(WORRY_PERCENT) }), "worried")
  assert.equal(moodFor({ ...base, rolling: meter(10, 2_000_000, true) }), "worried")
  assert.equal(moodFor({ ...base, lastActivityAt: base.at - IDLE_AFTER_MS - 1 }), "sleepy")
  assert.equal(moodFor({ ...base, lastActivityAt: base.at - IDLE_AFTER_MS }), "idle")
  assert.equal(moodFor({ ...base }), "idle")
})

test("time formatting and reset labels are localized from words", () => {
  assert.equal(formatTimeLeft(0, words), "now")
  assert.equal(formatTimeLeft(30_000, words), "1m")
  assert.equal(formatTimeLeft(2 * 60 * 60 * 1000 + 5 * 60 * 1000, words), "2h 5m")
  assert.equal(formatTimeLeft(26 * 60 * 60 * 1000, words), "1d 2h")
  assert.equal(resetLabel(undefined, 100, words), "")
  assert.equal(resetLabel(meter(1, 100), 150, words), "resetting soon")
  assert.equal(resetLabel(meter(1, 100 + 3_600_000), 100, words), "resets in 1h 0m")
})

test("pressure helpers share warning and danger thresholds", () => {
  assert.equal(pressureColor(10, false), "text-strong")
  assert.equal(pressureColor(WORRY_PERCENT, false), "status-warning")
  assert.equal(pressureColor(100, true), "status-danger")
  assert.equal(pressureTone(10, false), "accent")
  assert.equal(pressureTone(WORRY_PERCENT, false), "warning")
  assert.equal(pressureTone(100, true), "danger")
})
